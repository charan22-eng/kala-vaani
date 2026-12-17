const assert = require('node:assert/strict');
const { MarketplaceService } = require('../apps/backend/dist/marketplace/marketplace.service');
const { UserRepository } = require('../apps/backend/dist/users/users.repository');

module.exports = async function operationsTests(t, { db, root, headers, network, a, b, admin, buyer, x, y }) {
  const request = (user, path, body, method = 'POST') => network(root + path, {
    method: body ? method : 'GET', headers: { ...headers(user), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const ok = async response => {
    const data = await response.json();
    assert.ok(response.ok, JSON.stringify(data));
    return data;
  };
  const profile = new UserRepository(db);
  const market = new MarketplaceService(db, {});
  const sample = { sampleId: x.id, statement: 'I shape the pot by hand and fire it in my workshop.' };
  const apply = () => request(a, '/verification', sample);
  const review = (id, status, reason, user = admin) => request(user, '/admin/verifications/' + id, { status, reason }, 'PATCH');
  await db.profile.create({ data: { userId: a, fullName: 'Test maker', businessName: 'Clay studio' } });
  await t.test('admin routes require trusted server roles and correct sales totals', async () => {
    assert.equal((await network(root + '/admin/stats')).status, 401);
    for (const path of ['/admin/stats','/admin/verifications','/admin/support','/admin/products/pending']) {
      assert.equal((await request(buyer, path)).status, 403);
    }
    const outsider = require('node:crypto').randomUUID();
    try {
      const fresh = await ok(await request(outsider, '/support', { category: 'ACCOUNT', subject: 'Unable to onboard', body: 'Please help with my profile.' }));
      assert.equal((await ok(await request(outsider, '/support/' + fresh.id))).mine, true);
    } finally { await db.user.deleteMany({ where: { id: outsider } }); }
    const stats = await ok(await request(admin, '/admin/stats'));
    const delivered = await db.order.findMany({ where: { status: 'DELIVERED' } });
    assert.equal(stats.totalRevenueINR, delivered.reduce((n, o) => n + Number(o.totalAmount), 0));
    assert.ok(stats.totalOrders > delivered.length);
  });
  await t.test('only an artisan can submit their own published work once', async () => {
    assert.equal((await request(buyer,'/verification',sample)).status, 403);
    assert.equal((await request(a,'/verification',{ ...sample, sampleId: y.id })).status, 400);
    assert.equal((await request(a,'/verification',{ ...sample, status: 'APPROVED' })).status, 400);
    assert.equal((await request(a,'/verification',{ ...sample, statement: ' '.repeat(30) })).status, 400);
    const replies = await Promise.all([apply(), apply()]);
    assert.deepEqual(replies.map(r => r.status).sort(), [201,409]);
    assert.equal((await ok(await request(admin,'/admin/stats'))).pendingSellers, 1);
  });
  await t.test('review reasons, resubmission, approval races, revocation and badge visibility', async () => {
    const [first] = await ok(await request(admin,'/admin/verifications'));
    assert.equal((await review(first.id,'APPROVED',undefined,a)).status,403);
    assert.equal((await review(first.id,'REJECTED')).status,400);
    await ok(await review(first.id,'REJECTED','Explain the firing method.'));
    assert.equal((await ok(await request(a,'/verification'))).application.reason,'Explain the firing method.');
    const second = await ok(await apply());
    const attempts = await Promise.all([review(second.id,'APPROVED'),review(second.id,'APPROVED')]);
    assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
    const detail = await market.getProductDetail(x.id);
    assert.equal(detail.artisan.verified,true);
    assert.equal(JSON.stringify(detail).includes(sample.statement),false);
    assert.equal((await review(second.id,'REVOKED')).status,400);
    await ok(await review(second.id,'REVOKED','Please verify the shop again.'));
    assert.equal((await market.getProductDetail(x.id)).artisan.verified,false);
    const last = await ok(await apply());
    await ok(await review(last.id,'APPROVED'));
    await profile.updateProfile(a, { businessName: 'Another shop' });
    assert.equal((await market.getProductDetail(x.id)).artisan.verified,false);
    assert.equal((await ok(await request(a,'/verification'))).application.status,'REVOKED');
  });
  await t.test('an administrator cannot approve their own application', async () => {
    const own = await db.sellerReview.create({ data: { ...sample, sellerId: admin, activeSellerId: admin, fullName: 'Admin', sampleTitle: 'Test' } });
    assert.equal((await review(own.id,'APPROVED')).status,403);
  });
  await t.test('only pending crafts can be approved', async () => {
    const url = '/admin/products/' + y.id + '/approve';
    assert.equal((await request(admin, url, {}, 'PATCH')).status,404);
    await db.product.update({ where: { id: y.id }, data: { status: 'IN_REVIEW' } });
    assert.equal((await request(b,url,{},'PATCH')).status,403);
    await ok(await request(admin,url,{},'PATCH'));
    assert.equal((await db.product.findUnique({where:{id:y.id}})).status, 'PUBLISHED');
  });
  const order = await db.order.findFirstOrThrow({ where: { artisanId: a, buyerId: buyer } });
  const issue = { orderId: order.id, subject: 'Missing parcel', category: 'DELIVERY', body: 'Please check the tracking number.' };
  await t.test('ticket ownership and order privacy persist across the conversation', async () => {
    assert.equal((await request(b,'/support',issue)).status,404);
    assert.equal((await request(buyer,'/support',{...issue,staff:true})).status,400);
    const ticket = await ok(await request(buyer,'/support',issue));
    const path = '/support/' + ticket.id;
    assert.equal((await request(a,path)).status,404);
    assert.equal((await ok(await request(a,'/support'))).length,0);
    const send = (user, revision, action='REPLY') => request(user,path+'/messages',{ revision, action, body:'Tracking checked.' });
    assert.equal((await send(a,0)).status,404);
    const replies = await Promise.all([send(admin,0),send(admin,0)]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[201,409]);
    assert.equal((await ok(await request(buyer,path))).status,'ANSWERED');
    assert.equal((await ok(await send(buyer,1))).status,'OPEN');
    assert.equal((await ok(await send(admin,2,'RESOLVE'))).status,'RESOLVED');
    assert.equal((await send(buyer,3)).status,409);
    await ok(await send(buyer,3,'REOPEN'));
    const final = await ok(await request(buyer,path));
    assert.deepEqual(final.messages.map(m=>m.staff),[false,true,false,true,false]);
    assert.equal(final.status,'OPEN');
    assert.equal((await ok(await request(admin,'/admin/support')))[0].id,ticket.id);
    assert.equal((await ok(await request(admin,'/admin/stats'))).openTickets,1);
  });
};
