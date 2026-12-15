import type { Nutrients } from './foods';

export type Goal = { calories: number; protein: number; carbs: number; fat: number };
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'] as const;
export type MealName = typeof MEALS[number];
export type NutritionPreferences = {
  weekdays: Partial<Record<number, Goal>>;
  meals: Partial<Record<MealName, number>>;
  dashboard: 'macros' | 'heart' | 'carb';
  netCarbs: boolean;
};
export const EMPTY_NUTRITION: NutritionPreferences = { weekdays: {}, meals: {}, dashboard:'macros', netCarbs:false };
const bounded = (n: unknown, max = 100000) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
function isGoal(x: unknown): x is Goal {
  if (!x || typeof x !== 'object') return false;
  const g = x as Goal;
  return bounded(g.calories) && g.calories >= 1 && [g.protein,g.carbs,g.fat].every(n => bounded(n));
}
export function readNutrition(value: Partial<NutritionPreferences> | undefined): NutritionPreferences {
  const weekdays: NutritionPreferences['weekdays'] = {};
  const meals: NutritionPreferences['meals'] = {};
  for (const i of DAYS.keys()) {
    const goal = value?.weekdays?.[i];
    if (isGoal(goal)) weekdays[i] = goal;
  }
  for (const meal of MEALS) {
    const n = value?.meals?.[meal];
    if (typeof n === 'number' && bounded(n) && n > 0) meals[meal] = n;
  }
  return {weekdays,meals,dashboard:value?.dashboard === 'heart' || value?.dashboard === 'carb' ? value.dashboard : 'macros',netCarbs:value?.netCarbs === true};
}
export function validDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(day + 'T12:00:00Z');
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10) === day;
}
export function goalsForDay(day: string, fallback: Goal, prefs: NutritionPreferences): Goal {
  return validDay(day) ? prefs.weekdays[new Date(day+'T12:00:00Z').getUTCDay()] ?? fallback : fallback;
}
export function fromPercent(calories: number, protein: number, carbs: number, fat: number): Goal | null {
  if (!bounded(calories) || calories < 1 || ![protein,carbs,fat].every(n=>bounded(n,100)) || Math.abs(protein+carbs+fat-100)>1e-7) return null;
  const grams = (pct: number, energy: number) => Math.round(calories*pct/energy)/100;
  return {calories,protein:grams(protein,4),carbs:grams(carbs,4),fat:grams(fat,9)};
}
export function netCarbEstimate(foods: Array<{carbs:number;servings:number;nutrients?:Nutrients;source?:string}>) {
  return foods.reduce((a,f)=>{
    // International labels in the Open Food Facts catalog can already exclude fiber.
    // Without a reliable total-carb field, don't risk subtracting it a second time.
    if (f.source === 'Open Food Facts' || f.nutrients?.fiber == null) return {...a,missingFiber:a.missingFiber+1};
    return {grams:a.grams+Math.max(0,f.carbs-f.nutrients.fiber-(f.nutrients.sugarAlcohol??0))*f.servings,missingFiber:a.missingFiber,missingAlcohol:a.missingAlcohol+(f.nutrients.sugarAlcohol==null&&f.carbs>0?1:0)};
  },{grams:0,missingFiber:0,missingAlcohol:0});
}
