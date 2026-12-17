const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PushWorker } = require('../apps/backend/dist/orders/notifications');

module.exports = async function shippingTests(t, { app, db, root, network, headers, post, buyer, a, b, x, push, admin, buy, payments }) {
  const worker = app.get(PushWorker);
  const token = 'ExpoPushToken[' + randomUUID() + ']';
  const registration = (action, user, value = token) => network(root + '/notifications/' + action, {
    method: 'POST', headers: { ...headers(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: value, language: 'te' }),
  });
  const create = async () => {
    const response = await post('', { requestId: randomUUID(), paymentMethod: 'COD', shippingAddress: 'home',
      buyerPhone: '12345', items: [{ productId: x.id, quantity: 1 }] });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  const change = (id, user, status, extra = {}) => network(root + '/orders/' + id + '/status', {
    method: 'PATCH', headers: { ...headers(user), 'Content-Type': 'application/json' },
    body: JSON.stringify({ status, ...extra }),
  });
  const dispatch = { carrier: 'Shiprocket', trackingNumber: 'KV-' + randomUUID(), estimatedDelivery: '2099-01-15' };
  const track = (stage, key = process.env.SHIPROCKET_WEBHOOK_TOKEN, awb = dispatch.trackingNumber) =>
    network(root + '/webhooks/tracking', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ awb, shipment_status: stage }),
    });
  const jobs = () => db.pushJob.findMany({ where: { device: { token } } });
  const due = () => db.pushJob.updateMany({ where: { device: { token } }, data: { dueAt: new Date(0) } });
  await t.test('push opt-in validates token, isolates accounts and drops stale jobs', async () => {
    assert.equal((await registration('register', a, 'bad')).status, 400);
    assert.equal((await registration('register', a)).status, 200);
    await create();
    assert.equal((await jobs()).length, 1);
    await registration('register', buyer);
    assert.equal((await jobs()).length, 0);
    await registration('unregister', a);
    assert.equal((await db.pushDevice.findUnique({ where: { token } })).userId, buyer);
  });
  const id = await create();
  await t.test('dispatch requires the assigned seller, a tracking number and a valid ETA', async () => {
    assert.equal((await change(id, b, 'CONFIRMED')).status, 403);
    assert.equal((await change(id, a, 'CONFIRMED')).status, 200);
    assert.equal((await change(id, buyer, 'SHIPPED', dispatch)).status, 403);
    assert.equal((await change(id, a, 'SHIPPED')).status, 400);
    assert.equal((await change(id, a, 'SHIPPED', { ...dispatch, estimatedDelivery: '2099-02-30' })).status, 400);
    assert.equal((await change(id, a, 'SHIPPED', { ...dispatch, estimatedDelivery: '2000-01-01' })).status, 400);
    const response = await change(id, a, 'SHIPPED', dispatch);
    assert.equal(response.status, 200);
    const order = await response.json();
    assert.equal(order.shipment.carrier, 'SHIPROCKET');
    assert.equal(order.shipment.estimatedDelivery, dispatch.estimatedDelivery);
    assert.equal((await jobs()).length, 2);
  });
  await t.test('Expo transient failures retry and successful receipts clear queued jobs', async () => {
    push.mode = 'offline';
    await worker.flush();
    assert.ok((await jobs()).every(j => j.attempts === 1 && !j.ticket));
    await due();
    push.mode = 'ok';
    await Promise.all([worker.flush(), worker.flush()]);
    assert.equal(push.sent.length, 2);
    assert.ok(push.sent.some(p => p.body === 'పంపబడింది'));
    assert.ok(push.sent.every(p => !JSON.stringify(p).includes('12345')));
    assert.ok((await jobs()).every(j => !!j.ticket));
    await due();
    await worker.flush();
    assert.equal((await jobs()).length, 0);
  });
  await t.test('tracking authenticates the courier and ignores repeated or stale scans', async () => {
    assert.equal((await track('DELIVERED', 'wrong')).status, 403);
    assert.equal((await (await track('IN TRANSIT')).json()).updated, true);
    assert.equal((await (await track('IN TRANSIT')).json()).updated, false);
    await track('OUT FOR DELIVERY');
    assert.equal((await (await track('IN TRANSIT')).json()).updated, false);
    await track('DELIVERED');
    assert.equal((await db.order.findUnique({ where: { id } })).status, 'SHIPPED');
    const orders = await (await network(root + '/orders/buyer', { headers: headers(buyer) })).json();
    const shipment = orders.find(o => o.id === id).shipment;
    assert.deepEqual(shipment.history.map(e => e.stage),
      ['PLACED','CONFIRMED','SHIPPED','IN_TRANSIT','OUT_FOR_DELIVERY','ARRIVED']);
  });
  await t.test('seller and unrelated accounts cannot self-confirm delivery', async () => {
    assert.equal((await change(id, a, 'DELIVERED')).status, 403);
    assert.equal((await change(id, b, 'DELIVERED')).status, 403);
    assert.equal((await change(id, buyer, 'DELIVERED')).status, 200);
    assert.equal((await change(id, buyer, 'DELIVERED')).status, 400);
    assert.equal((await (await track('RTO DELIVERED')).json()).updated, false);
  });
  await t.test('invalid Expo registration is removed along with pending jobs', async () => {
    push.mode = 'unregistered';
    await worker.flush();
    assert.equal(await db.pushDevice.findUnique({ where: { token } }), null);
    assert.equal((await jobs()).length, 0);
  });
  await t.test('returned shipment cannot be marked delivered', async () => {
    const other = await create();
    const awb = 'KV-' + randomUUID();
    await change(other, a, 'CONFIRMED');
    await change(other, a, 'SHIPPED', { ...dispatch, trackingNumber: awb });
    assert.equal((await (await track('RTO DELIVERED', undefined, awb)).json()).updated, true);
    assert.equal((await change(other, buyer, 'DELIVERED')).status, 400);
    const stock = async () => (await db.product.findUnique({ where: { id: x.id } })).availableStock;
    const before = await stock();
    const path = '/' + other + '/resolve-return';
    assert.equal((await post(path, {}, a)).status, 403);
    assert.equal((await post(path, {}, admin)).status, 200);
    assert.equal((await post(path, {}, admin)).status, 400);
    assert.equal(await stock(), before + 1);
  });
  await t.test('prepaid return requires admin inspection and a processed refund', async () => {
    const order = await buy();
    payments[order.payment.razorpayOrderId].status = 'captured';
    await post('/' + order.id + '/reconcile');
    const awb = 'KV-' + randomUUID();
    await change(order.id, a, 'CONFIRMED');
    await change(order.id, a, 'SHIPPED', { ...dispatch, trackingNumber: awb });
    await track('RTO DELIVERED', undefined, awb);
    assert.equal((await post('/' + order.id + '/cancel')).status, 400);
    const res = await post('/' + order.id + '/resolve-return', {}, admin);
    assert.equal((await res.json()).status, 'REFUNDED');
    assert.equal((await db.order.findUnique({ where: { id: order.id } })).status, 'CANCELLED');
  });
};
