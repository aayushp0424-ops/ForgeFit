// node --test app/api/meal-coach/route.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');

function loadRoute() {
  const transpile = (source) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const prev = require.extensions['.ts'];
  require.extensions['.ts'] = (module, filename) => module._compile(transpile(fs.readFileSync(filename, 'utf8')), filename);
  try {
    return require('./route.ts');
  } finally {
    if (prev) require.extensions['.ts'] = prev;
    else delete require.extensions['.ts'];
  }
}

const { POST } = loadRoute();
const url = 'https://forgefit.example/api/meal-coach';
const call = (body, headers = {}) => POST(new Request(url, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}));
const model = { question: 'What can I make?', meal: 'Dinner', dietary: 'None', remainingCalories: 500, remainingProtein: 30 };

test('serves built-in generic and ingredient-matched suggestions without outbound calls', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('Unexpected network call'); });
  const response = await call(model);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match((await response.json()).answer, /General dinner ideas/);
  const pantry = await call({ ...model, ingredients: 'chicken, rice, broccoli' });
  assert.equal(pantry.status, 200);
  assert.match((await pantry.json()).answer, /Using only your listed ingredients/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('does not offer unfiltered generic meals when exclusions are supplied', async () => {
  const response = await call({ ...model, avoid: 'chicken' });
  assert.equal(response.status, 200);
  assert.match((await response.json()).answer, /List the ingredients/);
});

test('returns JSON input errors for unsupported media, object shape, and invalid fields', async () => {
  const wrongType = await call(model, { 'Content-Type': 'text/plain' });
  assert.equal(wrongType.status, 415);
  for (const body of ['{', null, [], { question: ' ' }, { ...model, question: 42 }, { ...model, question: 'a'.repeat(501) },
    { ...model, meal: 'other' }, { ...model, dietary: 'other' }, { ...model, remainingCalories: -1 },
    { ...model, remainingProtein: '30' }]) {
    const response = await call(body);
    assert.equal(response.status, 400);
    assert.equal(typeof (await response.json()).error, 'string');
  }
});

test('caps UTF-8 body size even without an announced length', async () => {
  const body = new TextEncoder().encode(JSON.stringify({ ...model, extras: 'é'.repeat(9000) }));
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(body.slice(0, 10000)); controller.enqueue(body.slice(10000)); controller.close(); },
  });
  const response = await POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half' }));
  assert.equal(response.status, 413);
  assert.equal((await call(model, { 'Content-Length': '16385' })).status, 413);
});
