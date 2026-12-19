const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { PrismaService } = require('../apps/backend/dist/database/prisma.service');
const { configureApi } = require('../apps/backend/dist/runtime');
const { validTestDatabase } = require('../scripts/check-test-db.cjs');
test('seller insights, buyer alerts and public pages with PostgreSQL', async t => {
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
  const root = await app.getUrl() + '/api/v1';
  const network = global.fetch;
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.ok(String(url).startsWith('https://mock.supabase.co/auth/v1/user'));
    const id = new Headers(options.headers).get('authorization').slice(7);
    return Response.json({ id, app_metadata: { roles: [id === buyer ? 'BUYER' : id === other ? 'B2B_BUYER' : 'ARTISAN'] } });
  });
  const call = (path, user, method = 'GET', data) => network(root + path, {
    method, headers: { ...(user && { Authorization: 'Bearer ' + user }), 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
  });
  await db.user.createMany({ data: ids.map(id => ({id})) });
  await db.user.update({ where: { id: seller }, data: { email: 'private@example.com', phone: '1234567890',
    profile: { create: { fullName: 'Anita', region: 'Kutch', businessName: 'Craft & Co', address: 'Secret Street', bio: '<script>alert(1)</script>' } },
  } });
  const product = await db.product.create({ data: {
    artisanId: seller, category: 'Clay', status: 'PUBLISHED', availableStock: 0, baseStock: 10,
    translations: { create: { title: 'Vase <A>', languageCode: 'en', shortDescription: '<script>bad()</script>' } },
    pricing: { create: { aiRecommendedPrice: 250 } },
  } });
  const id = product.id;
  const hidden = await db.product.create({ data: { artisanId: seller, category: 'Secret draft' } });
  const alerts = '/wishlist/' + id + '/alerts';
  const list = async account => (await call('/wishlist', account)).json();
  const update = (user, previous, price) => call('/catalog/' + id + '/price', user, 'PATCH', { previous, price });

  await t.test('watching a craft requires ownership of the saved item and is off by default', async () => {
    assert.equal((await call(alerts, undefined, 'PUT')).status, 401);
    assert.equal((await call(alerts, seller, 'PUT')).status, 403);
    assert.equal((await call(alerts, buyer, 'PUT')).status, 404);
    await call('/wishlist/' + id, buyer, 'PUT');
    assert.equal((await list(buyer))[0].baseline, null);
    assert.equal((await call(alerts, buyer, 'PUT')).status, 200);
    await call(alerts, other, 'DELETE');
    const [row] = await list(buyer);
    assert.equal(row.baseline, 250);
    assert.equal(row.watchRestock, true);
    assert.equal(row.restocked, false);
    assert.equal(row.priceDropped, false);
  });

  await t.test('only the listing owner can set a valid current price, with one winner for competing edits', async () => {
    assert.equal((await update(maker, 250, '100')).status, 400);
    for (const price of ['0', '2.001', '-1', '100-200', 'NaN']) {
      assert.equal((await update(seller, 250, price)).status, 400);
    }
    const result = await Promise.all(['200.50','210.75'].map(price => update(seller, 250, price)));
    assert.deepEqual(result.map(r => r.status).sort(), [200,400]);
    assert.equal((await update(seller, 250, '100')).status, 400);
    const [row] = await list(buyer);
    assert.equal(row.priceDropped, true);
    assert.ok([200.50,210.75].includes(row.price));
    assert.equal(row.restocked, false);
  });

  await t.test('restocks, resetting alert thresholds and opt-out are reflected on refresh', async () => {
    const res = await call('/catalog/' + id + '/stock', seller, 'PATCH', { previous: 0, availableStock: 2 });
    assert.equal(res.status, 200);
    assert.equal((await list(buyer))[0].restocked, true);
    await call(alerts, buyer, 'PUT');
    const [row] = await list(buyer);
    assert.equal(row.priceDropped, false);
    assert.equal(row.restocked, false);
    assert.equal(row.baseline, row.price);
    await call(alerts, buyer, 'DELETE');
    await update(seller, row.price, '100');
    assert.equal((await list(buyer))[0].priceDropped, false);
  });

  await t.test('seller insights use recent delivered units and never disclose wishlist identities', async () => {
    for (const [status, extra] of [['DELIVERED', {}], ['CANCELLED', {}], ['PENDING', {}],
      ['DELIVERED', { razorpayOrderId: randomUUID() }],
      ['DELIVERED', { createdAt: new Date(Date.now() - 31 * 86400000) }]]) {
      await db.order.create({ data: { buyerId: buyer, artisanId: seller, status, totalAmount: 3000,
        items: { create: { productId: id, priceAtPurchase: 100, quantity: 30 } }, ...extra } });
    }
    const stats = await (await call('/orders/artisan/analytics', seller)).json();
    assert.deepEqual(stats.bestsellers, [{ id, title:'Vase <A>', sold:30, stock:2, saves:1, restock:12 }]);
    assert.deepEqual(stats.mostSaved, stats.bestsellers);
    assert.deepEqual(stats.replenish, stats.bestsellers);
    assert.ok(!JSON.stringify(stats).includes(buyer));
    const otherStats = await (await call('/orders/artisan/analytics', maker)).json();
    assert.deepEqual(otherStats.bestsellers, []);
    assert.deepEqual(otherStats.mostSaved, []);
  });

  await t.test('public HTML escapes text, omits sensitive fields and rejects hidden listings and inactive shops', async () => {
    for (const path of ['/showcase/shop/' + seller, '/showcase/craft/' + id]) {
      const res = await call(path);
      assert.equal(res.status, 200);
      assert.match(res.headers.get('content-type'), /text\/html/);
      assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
      const content = await res.text();
      assert.match(content, /Vase &lt;A&gt;/);
      assert.match(content, /Craft &amp; Co/);
      assert.doesNotMatch(content, /Secret draft|Secret Street|1234567890|private@example|<script>/);
      assert.ok(content.includes(path.includes('/shop/') ? '../craft/' + id : '../shop/' + seller));
    }
    assert.equal((await call('/showcase/craft/' + hidden.id)).status, 404);
    assert.equal((await call('/showcase/shop/' + maker)).status, 404);
    await db.user.update({ where: { id: seller }, data: { isActive: false } });
    assert.equal((await call('/showcase/shop/' + seller)).status, 404);
    assert.equal((await call('/showcase/craft/' + id)).status, 404);
  });
});
