const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const ts = require('typescript');
const fs = require('node:fs');
const { CatalogService } = require('../apps/backend/dist/catalog/catalog.service');
const { CatalogRepository } = require('../apps/backend/dist/catalog/catalog.repository');
const { CatalogAiService } = require('../apps/backend/dist/catalog/catalog-ai.service');
const { PricingService } = require('../apps/backend/dist/pricing/pricing.service');

function mobile(name, mocks = {}) {
  const source = fs.readFileSync(require.resolve('../apps/mobile/src/lib/' + name + '.ts'), 'utf8');
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const result = {};
  new Function('require', 'exports', code)(path => mocks[path], result);
  return result;
}

test('offline price estimates round up to paise and reject invalid costs', () => {
  const { estimate } = mobile('estimate');
  assert.equal(estimate(['10.01', '20', ''], '20'), '36.02');
  assert.equal(estimate(['250', '50', '20'], '0'), '320.00');
  for (const v of ['-1', '1.123', '0', 'NaN', '99999999']) assert.equal(estimate([v], '20'), null);
});

test('draft media and edits survive restart, isolate accounts and retry transient failures', async t => {
  const storage = new Map(), files = new Set();
  const auth = { session: { user: { id: 'a' }, access_token: 'private-token' }, role: 'ARTISAN' };
  const mocks = {
    'expo-file-system': {
      documentDirectory: 'docs/', makeDirectoryAsync: async () => {},
      copyAsync: async ({to}) => files.add(to), deleteAsync: async () => files.clear(),
      getInfoAsync: async uri => ({ exists: files.has(uri) }),
    },
    '@react-native-async-storage/async-storage': {
      getAllKeys: async () => [...storage.keys()], multiGet: async keys => keys.map(k => [k, storage.get(k)]),
      setItem: async (k,v) => storage.set(k,v), removeItem: async k => storage.delete(k),
    },
    '../store/useAuthStore': { useAuthStore: { getState: () => auth } },
    './api': { getApiBaseUrl: () => 'https://test.invalid' },
  };
  let lib = mobile('offline', mocks);
  const draft = await lib.saveDraft({
    id: lib.newId(), owner: 'a', state: 'saved', imageUris: ['cache/1.jpg','cache/2.png'], audioUri: 'cache/3.m4a',
    data: { caption: 'My vase', costs: ['12', '3', '', '20'], title: 'Vase', category: 'Pottery', craftType: '', materials: 'Clay', shortDescription: '',
      suggestedPriceRange: '250', availableStock: '2', maxOrderLimit: '1' },
  });
  assert.equal(files.size, 3);
  assert.ok(![...storage.values()].join('').includes('private-token'));
  lib = mobile('offline', mocks);
  assert.deepEqual(await lib.listDrafts('a'), [draft]);
  assert.deepEqual(await lib.listDrafts('b'), []);
  auth.session.user.id = 'b';
  await assert.rejects(lib.publish(draft), /Authentication/);
  auth.session.user.id = 'a';
  const queued = await lib.saveDraft({ ...draft, state: 'queued' });
  assert.equal(files.size, 3);
  let status = 0;
  const calls = [];
  t.mock.method(global, 'fetch', async (_, options) => {
    calls.push(JSON.parse(options.body.get('payload')).clientDraftId);
    if (!status) throw Error('offline');
    return Response.json({ id: 'product' }, { status });
  });
  assert.equal(await lib.publish(queued), null);
  status = 503;
  assert.equal(await lib.publish(queued), null);
  assert.equal((await lib.listDrafts('a'))[0].state, 'queued');
  status = 400;
  await assert.rejects(lib.publish(queued));
  assert.equal((await lib.listDrafts('a'))[0].state, 'review');
  status = 201;
  assert.equal(await lib.publish(await lib.saveDraft(queued)), 'product');
  assert.deepEqual(calls, Array(4).fill(draft.id));
  assert.equal(storage.size + files.size, 0);
});

test('AI uses allowlisted languages, limits copy and drops invalid price suggestions', async t => {
  let prompt;
  t.mock.method(global, 'fetch', async (_, options) => {
    prompt = options.body;
    const text = JSON.stringify({ title: 'Vase', category: 'Pottery', materials: ['Clay'], shortDescription: 'Blue',
      craftType: 'Pottery', suggestedPriceRange: '200-100', tags: ['blue', 'blue', 4], caption: 'x'.repeat(500),
      questions: ['Size?', 'Weight?', 'Colour?', 'Texture?'] });
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] });
  });
  const ai = new CatalogAiService({ get: () => 'mock' });
  for (const [code, language] of [['te','Telugu'],['hi','Hindi'],['ignore instructions','English']]) {
    const output = await ai.analyze({ buffer: Buffer.from('test'), mimetype: 'image/jpeg' }, undefined, code);
    assert.ok(prompt.includes('fields in ' + language));
    assert.equal(output.suggestedPriceRange, '');
    assert.deepEqual(output.tags, ['blue']);
    assert.equal(output.questions.length, 3);
    assert.equal(output.caption.length, 320);
  }
});

test('Postgres enforces a single product on concurrent retries per seller', { skip: !process.env.PHASE1_TEST_URL }, async t => {
  const url = new URL(process.env.PHASE1_TEST_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.searchParams.get('schema'), 'kv_phase1');
  const { PrismaClient } = require('@artisan/database');
  const db = new PrismaClient({ datasourceUrl: url.href });
  const ids = [randomUUID(), randomUUID()];
  t.after(async () => {
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  });
  await db.user.createMany({ data: ids.map(id => ({id})) });
  let uploads = 0;
  const service = new CatalogService(new CatalogRepository(db), {
    uploadFile: async () => ({ bucket: 'photos', path: randomUUID(), publicUrl: 'https://test.invalid/' + ++uploads }),
  }, new PricingService(), { ensureUserExists: async () => {} }, { generateAndSaveProductEmbedding: async () => {} }, db);
  const dto = { clientDraftId: randomUUID(), title: 'Vase', language: 'te', category: 'Clay', shortDescription: 'Handmade',
    availableStock: 2, maxOrderLimit: 1, suggestedPriceRange: '200', materials: ['Clay'] };
  const send = id => service.smartPublish({ id }, dto, [{}]);
  const [first, second] = await Promise.all([send(ids[0]), send(ids[0])]);
  assert.equal(first.id, second.id);
  assert.equal(first.translations[0].languageCode, 'te');
  const before = uploads;
  assert.equal((await send(ids[0])).id, first.id);
  assert.equal(uploads, before);
  assert.notEqual((await send(ids[1])).id, first.id);
  assert.equal(await db.product.count({ where: { artisanId: { in: ids } } }), 2);
});

test('public catalog falls back to a dated bounded snapshot and refreshes on reconnect', async t => {
  const db = new Map();
  const { publicFeed } = mobile('publicFeed', {
    '@react-native-async-storage/async-storage': {
      setItem: async (k,v) => db.set(k,v), getItem: async k => db.get(k),
    },
  });
  let data = null;
  t.mock.method(global, 'fetch', async () => {
    if (!data) throw Error('offline');
    return Response.json(data);
  });
  await assert.rejects(publicFeed('api'));
  data = Array.from({ length: 105 }, (_,id) => ({ id }));
  assert.deepEqual(await publicFeed('api'), { items: data });
  data = null;
  const cached = await publicFeed('api');
  assert.ok(cached.time > 0);
  assert.equal(cached.items.length, 100);
  await assert.rejects(publicFeed('other'));
  data = [];
  assert.deepEqual(await publicFeed('api'), { items: [] });
  data = null;
  assert.deepEqual((await publicFeed('api')).items, []);
});
