const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { PrismaService } = require('../apps/backend/dist/database/prisma.service');
const { configureApi } = require('../apps/backend/dist/runtime');
const { validTestDatabase } = require('../scripts/check-test-db.cjs');
const { rankCrafts } = require('../apps/backend/dist/marketplace/recommendations.controller');

test('ranking prioritizes craft, category and artisan matches with varied makers and stable ties', () => {
  const product = (id, artisanId, category, craftType) => ({ id, artisanId, category, metadata: { craftType } });
  const signals = [{ product: product(0, 'a', 'Art', 'Clay'), reason: 'wishlist' }];
  const items = [product(1,'b','Other'), product(2,'a','Other'), product(3,'c','Art'),
    product(4,'a','art','CLAY'), product(5,'d','Art')];
  const ranked = rankCrafts(items, signals, 5);
  assert.deepEqual(ranked.map(row => row.item.id), [4,3,5,2,1]);
  assert.equal(ranked.at(-1).reason, 'recent');
  assert.equal(rankCrafts(items, signals, 10, true).length, 4);
  assert.deepEqual(rankCrafts(items, [], 2).map(row => row.item.id), [1,2]);
});

test('recommendations API respects buyer history and inventory', async t => {
  assert.ok(validTestDatabase(process.env));
  Object.assign(process.env, { SUPABASE_URL: 'https://mock.supabase.co', SUPABASE_JWT_SECRET: randomUUID(),
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(), EXPO_PUSH_ENABLED: 'false' });
  const { AppModule } = require('../apps/backend/dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  const db = app.get(PrismaService);
  const ids = Array.from({length:5}, () => randomUUID());
  const [buyer, other, seller, maker, third] = ids;
  t.after(async () => {
    try {
      await db.order.deleteMany({ where: { buyerId: buyer } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    } finally { await app.close(); }
  });
  configureApi(app, { NODE_ENV: 'production' });
  await app.listen(0, '127.0.0.1');
  const root = await app.getUrl() + '/api/v1/recommendations';
  const network = global.fetch;
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.ok(String(url).startsWith('https://mock.supabase.co/auth/v1/user'));
    const id = new Headers(options.headers).get('authorization').slice(7);
    return Response.json({ id, app_metadata: { roles: [id === buyer ? 'BUYER' : id === other ? 'B2B_BUYER' : 'ARTISAN'] } });
  });
  const get = user => network(root, { headers: user ? { Authorization: 'Bearer ' + user } : {} });
  const similar = id => network(root + '/similar/' + id);
  await db.user.createMany({ data: ids.map(id => ({id})) });
  const create = async (artisanId, category, craftType, overrides = {}) => {
    const product = await db.product.create({ data: {
      artisanId, category, status: 'PUBLISHED', availableStock: 2, baseStock: 10,
      translations: { create: { title: category, languageCode: 'en' } },
      metadata: { create: { craftType } }, pricing: { create: { aiRecommendedPrice: 210 } }, ...overrides,
    } });
    return product.id;
  };
  const saved = await create(seller, 'Art', 'Wood');
  const bought = await create(maker, 'Home', 'Clay');
  const match = await create(third, 'Art', 'wood');
  const fromOrder = await create(maker, 'Home', 'Clay');
  const unrelated = await create(third, 'Rugs', 'Silk');
  const hidden = await create(seller, 'Art', 'Wood', { status: 'DRAFT' });
  const unavailable = [
    hidden, await create(seller, 'Art', 'Wood', { availableStock: 0 }),
    await create(seller, 'Art', 'Wood', { baseStock: 0 }),
    await create(seller, 'Art', 'Wood', { pricing: undefined }),
    await create(seller, 'Art', 'Wood', { pricing: { create: { aiRecommendedPrice: 0 } } }),
  ];
  await db.wishlistItem.create({ data: { buyerId: buyer, productId: saved } });
  const order = async (productId, status, artisanId, extra = {}) => db.order.create({ data: {
    buyerId: buyer, artisanId, totalAmount: 210, status,
    items: { create: { productId, priceAtPurchase: 210 } }, ...extra,
  } });
  await order(bought, 'DELIVERED', maker);
  await order(unrelated, 'CANCELLED', third);
  await order(unrelated, 'DELIVERED', third, { razorpayOrderId: randomUUID() });

  await t.test('personalized history requires buyer access and stays private across accounts', async () => {
    assert.equal((await get()).status, 401);
    assert.equal((await get(seller)).status, 403);
    const response = await get(other);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const rows = await response.json();
    assert.ok(rows.every(row => row.reason === 'recent'));
    assert.ok(rows.some(row => row.id === saved));
    assert.ok(rows.some(row => row.id === bought));
    assert.ok(!rows.some(row => unavailable.includes(row.id)));
  });
  await t.test('saved and delivered items inform recommendations without repeating purchases', async () => {
    const res = await get(buyer);
    assert.equal(res.status, 200);
    const rows = await res.json();
    const reasons = new Map(rows.map(item => [item.id, item.reason]));
    assert.equal(reasons.size, rows.length);
    assert.equal(reasons.get(match), 'wishlist');
    assert.equal(reasons.get(fromOrder), 'purchase');
    assert.equal(reasons.get(unrelated), 'recent');
    for (const id of [saved, bought, ...unavailable]) assert.ok(!reasons.has(id));
    assert.ok(!JSON.stringify(rows).includes(buyer));
    await db.wishlistItem.deleteMany({ where: { buyerId: buyer } });
    const updated = await (await get(buyer)).json();
    assert.ok(updated.every(row => row.reason !== 'wishlist'));
  });
  await t.test('similar crafts exclude the original and unrelated or unavailable products', async () => {
    assert.equal((await similar(hidden)).status, 404);
    assert.equal((await similar('invalid')).status, 400);
    const rows = await (await similar(saved)).json();
    assert.deepEqual(rows.map(item => item.id), [match]);
    assert.equal(rows[0].reason, 'related');
  });
});
