import { buildIngredientLockedIdeas, genericMealIdeas } from '../../../lib/mealCoach';

export const runtime = 'nodejs';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_LENGTH = { question: 500, ingredients: 300, avoid: 200, meal: 30, dietary: 30 } as const;
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const DIETS = ['None', 'Vegetarian', 'Vegan', 'Dairy-free'];

function json(payload: object, status = 200) {
  return Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
}
function error(message: string, status = 400) {
  return json({ error: message }, status);
}

export async function POST(req: Request) {
  const mediaType = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') return error('Send a JSON request.', 415);
  const announced = req.headers.get('content-length');
  if (announced && Number(announced) > MAX_BODY_BYTES) return error('Request is too large.', 413);
  if (!req.body) return error('Invalid request.');

  let body: unknown;
  const reader = req.body.getReader();
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    let raw = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return error('Request is too large.', 413);
      }
      raw += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(raw + decoder.decode()) as unknown;
  } catch {
    void reader.cancel().catch(() => {});
    return error('Invalid request.');
  } finally {
    reader.releaseLock();
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) return error('Invalid request.');
  const input = body as Record<string, unknown>;
  const text = {} as Record<keyof typeof MAX_LENGTH, string>;
  for (const field of Object.keys(MAX_LENGTH) as Array<keyof typeof MAX_LENGTH>) {
    const value = input[field];
    if (value !== undefined && (typeof value !== 'string' || value.length > MAX_LENGTH[field])) {
      return error('Check the length and format of your meal inputs.');
    }
    text[field] = typeof value === 'string' ? value.trim() : '';
  }
  const { question, ingredients, avoid } = text;
  const meal = text.meal || 'Dinner';
  const dietary = text.dietary || 'None';
  if (!question) return error('Ask a meal question first.');
  if (!MEALS.includes(meal) || !DIETS.includes(dietary)) return error('Choose a supported meal and dietary preference.');

  const { remainingCalories = 0, remainingProtein = 0 } = input;
  if (typeof remainingCalories !== 'number' || !Number.isFinite(remainingCalories) || remainingCalories < 0 ||
      typeof remainingProtein !== 'number' || !Number.isFinite(remainingProtein) || remainingProtein < 0) {
    return error('Nutrition totals must be non-negative numbers.');
  }

  // Keep suggestions built-in. An environment key alone must never activate paid AI.
  if (ingredients) return json({
    answer: buildIngredientLockedIdeas(ingredients, dietary, meal, Math.min(10000, remainingCalories), Math.min(500, remainingProtein), avoid),
    mode: 'smart',
    notice: 'Ingredient-locked mode: only listed foods plus cooking water. Always check individual ingredients and labels; this is not an allergy safety verifier.',
  });
  if (avoid) return json({
    answer: 'List the ingredients you have on hand so I can offer ingredient-matched ideas. Built-in general suggestions cannot check an exclusion list. Always check ingredients and labels.',
    mode: 'smart',
  });
  return json({ answer: genericMealIdeas(meal, dietary), mode: 'smart' });
}
