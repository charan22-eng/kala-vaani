const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { PrismaService } = require('../apps/backend/dist/database/prisma.service');
const { EmbeddingService } = require('../apps/backend/dist/search/embedding.service');
const { configureApi } = require('../apps/backend/dist/runtime');
const { validTestDatabase } = require('../scripts/check-test-db.cjs');
const ts = require('typescript');
const fs = require('node:fs');

function mobile(file) {
  const code = ts.transpileModule(fs.readFileSync(require.resolve('../apps/mobile/src/' + file + '.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const result = {};
  new Function('require', 'exports', code)(name => name === 'zustand' ? require(name) : { getApiBaseUrl: () => 'https://mock.invalid' }, result);
  return result;
}

test('feed pagination retains order and refreshes overlapping cards', async t => {
  const { mergePage, nextPage } = mobile('lib/publicFeed');
  t.mock.method(global, 'fetch', async url => {
    assert.match(url, /page=2&limit=20$/);
    return Response.json([{id: 2, price: 40}, {id: 3}]);
  });
  assert.deepEqual(mergePage([{id: 1}, {id: 2}], await nextPage('api', 2)),
    [{id: 1}, {id: 2, price: 40}, {id: 3}]);
});

test('wishlist ignores stale sessions, waits for confirmation and preserves saves on failed changes', async t => {
  const { loadWishlist, toggleSaved, useWishlist } = mobile('store/useWishlist');
  const state = useWishlist.getState;
  let finish;
  let failed = false;
  const methods = [];
  t.mock.method(global, 'fetch', async (_, req) => {
    if (req.headers.Authorization === 'Bearer old') return new Promise(resolve => { finish = resolve; });
    methods.push(req.method);
    return Response.json([], { status: failed ? 503 : 200 });
  });
  const old = loadWishlist('a', 'old');
  await loadWishlist('b', 'new');
  finish(Response.json([{id:'private'}]));
  await old;
  assert.deepEqual(state().items, []);
  const item = {id: 'craft'};
  await toggleSaved('a', 'old', item);
  await Promise.all([toggleSaved('b', 'new', item), toggleSaved('b', 'new', item)]);
  assert.deepEqual(methods, ['GET', 'PUT']);
  failed = true;
  await assert.rejects(toggleSaved('b', 'new', item));
  assert.deepEqual(state().items, [item]);
  failed = false;
  await toggleSaved('b', 'new', item);
  assert.equal(methods.at(-1), 'DELETE');
  assert.deepEqual(state().items, []);
  await loadWishlist(null);
  assert.equal(state().ready, false);
});

test('buyer discovery and wishlist API with PostgreSQL', async t => {
  assert.ok(validTestDatabase(process.env));
  Object.assign(process.env, { SUPABASE_URL: 'https://mock.supabase.co', SUPABASE_JWT_SECRET: randomUUID(),
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(), EXPO_PUSH_ENABLED: 'false' });
  const { AppModule } = require('../apps/backend/dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(PrismaService);
  const [buyer, second, seller] = [randomUUID(), randomUUID(), randomUUID()];
  t.after(async () => {
    try { await db.user.deleteMany({ where: { id: { in: [buyer,second,seller] } } }); }
    finally { await app.close(); }
  });
  configureApi(app, { NODE_ENV: 'production' });
  await app.listen(0, '127.0.0.1');
  const root = await app.getUrl() + '/api/v1';
  const network = global.fetch;
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.ok(String(url).startsWith('https://mock.supabase.co/auth/v1/user'));
    const id = new Headers(options.headers).get('authorization').slice(7);
    return Response.json({ id, app_metadata: { roles: [id === seller ? 'ARTISAN' : id === buyer ? 'BUYER' : 'B2B_BUYER'] } });
  });
  t.mock.method(app.get(EmbeddingService), 'generateEmbedding', async () => { throw Error('offline'); });
  const call = (path, user, method = 'GET') => network(root + path, {
    method, headers: user ? { Authorization: 'Bearer ' + user } : {},
  });
  const list = async user => (await call('/wishlist', user)).json();
  await db.user.create({ data: { id: seller, profile: { create: { fullName: 'Anita', region: 'Kutch' } } } });
  const create = (title, languageCode) => db.product.create({ data: {
    artisanId: seller, category: 'Textiles', status: 'PUBLISHED', availableStock: 2, baseStock: 4,
    translations: { create: { title, languageCode } }, pricing: { create: { aiRecommendedPrice: 510 } },
  } });
  const a = await create('చీర', 'te');
  const b = await create('शाल', 'hi');
  const path = '/wishlist/' + a.id;
  await t.test('rejects anonymous, seller, malformed and nonexistent saves', async () => {
    assert.equal((await call('/wishlist')).status, 401);
    assert.equal((await call(path, seller, 'PUT')).status, 403);
    assert.equal((await call('/wishlist/invalid', buyer, 'PUT')).status, 400);
    assert.equal((await call('/wishlist/' + randomUUID(), buyer, 'PUT')).status, 404);
  });
  await t.test('concurrent saves are unique, private and show live stock and price', async () => {
    const res = await Promise.all([call(path, buyer, 'PUT'), call(path, buyer, 'PUT')]);
    assert.deepEqual(res.map(r => r.status), [200,200]);
    assert.deepEqual(await list(second), []);
    assert.equal((await call(path, second, 'PUT')).status, 200);
    await call(path, second, 'DELETE');
    await call(path, second, 'DELETE');
    assert.deepEqual(await list(second), []);
    const items = await list(buyer);
    assert.equal(items.length, 1);
    assert.equal(items[0].price, 510);
    assert.equal(items[0].baseStock, 2);
    assert.equal(items[0].title, 'చీర');
  });
  await t.test('published feed pages and regional search work without embeddings', async () => {
    const feed = '/marketplace/feed?limit=1&page=';
    assert.equal((await call(feed + '-1')).status, 400);
    assert.equal((await call('/marketplace/search?q=x&limit=101')).status, 400);
    const pages = await Promise.all([1,2].map(async n => (await call(feed+n)).json()));
    assert.equal(new Set(pages.flat().map(i => i.id)).size, 2);
    for (const [term, id] of [['చీర',a.id], ['शाल',b.id], ['kutch',b.id], ['anita',a.id]]) {
      const found = await (await call('/marketplace/search?q=' + encodeURIComponent(term))).json();
      assert.ok(found.some(i => i.id === id));
    }
  });
  await t.test('hidden products disappear and deleting a product cleans saved references', async () => {
    await db.product.update({ where: { id: a.id }, data: { status: 'DRAFT' } });
    assert.deepEqual(await list(buyer), []);
    assert.equal((await call(path, second, 'PUT')).status, 404);
    await db.product.delete({ where: { id: a.id } });
    assert.equal(await db.wishlistItem.count({ where: { productId: a.id } }), 0);
  });
});
