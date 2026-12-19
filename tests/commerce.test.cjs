const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { PrismaService } = require('../apps/backend/dist/database/prisma.service');
const { configureApi } = require('../apps/backend/dist/runtime');
const { validTestDatabase } = require('../scripts/check-test-db.cjs');
test('release validation blocks missing secrets, test payments and insecure endpoints', () => {
  const {check}=require('../scripts/release-check.cjs');
  const server={DATABASE_URL:'postgresql://db.internal/store',DIRECT_URL:'postgresql://db.internal/store',
    PUBLIC_API_URL:'https://store.test/api/v1',SUPABASE_URL:'https://shop.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY:'test-service',SUPABASE_JWT_SECRET:'test-secret'};
  assert.deepEqual(check(server,'server'),[]);
  assert.ok(check({...server,RAZORPAY_KEY_ID:'rzp_test_1'},'server').includes('RAZORPAY_KEY_ID'));
  assert.ok(check({...server,PUBLIC_API_URL:'http://store.test/api/v1'},'server').includes('PUBLIC_API_URL'));
  assert.ok(check(server,'full').includes('EXPO_PUBLIC_SUPABASE_ANON_KEY'));
});

test('shopping, campaigns, verification and returns with PostgreSQL', async t => {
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
      await db.order.deleteMany({ where: { artisanId: seller } });
      await db.trafficDay.deleteMany({where:{artisanId:seller}});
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
    return Response.json({ id, app_metadata: { roles: [id === third ? 'ADMIN' : id === buyer ? 'BUYER' : id === other ? 'B2B_BUYER' : 'ARTISAN'] } });
  });
  const call = (path, user, method = 'GET', data) => network(root + path, {
    method, headers: { ...(user && { Authorization: 'Bearer ' + user }), 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
  });
  await db.user.createMany({ data: ids.map(id => ({id})) });
  await db.profile.create({ data: { userId:seller,fullName:'Test Artist',businessName:'Earth Studio' } });
  const p = await db.product.create({ data: { artisanId:seller, category:'Pottery',status:'PUBLISHED',
    translations:{create:{languageCode:'en',title:'Clay vessel'}},availableStock:8,baseStock:6,
    pricing:{create:{aiRecommendedPrice:101.25}} } });
  const web = async (path, data, cookie) => network(root+'/shop'+path, {
    headers:{ 'Content-Type':'application/json','X-KV-Shop':'1', ...(cookie && {cookie}) },
    method:data?'POST':'GET',body:data && JSON.stringify(data),
  });
  const session = async () => (await web('/session',{})).headers.get('set-cookie').split(';')[0];
  const cookie = await session(), stranger = await session();
  const campaign = '/shop/campaign/'+p.id;
  const offer = {code:'DIWALI',percent:10,days:3};
  const items=[{productId:p.id,quantity:2,expectedPrice:101.25}];
  const dto={items,requestId:randomUUID(),shippingAddress:'3, Test Road, Mysuru 570001',buyerPhone:'9000000000',
    coupon:offer.code,quotedPaise:18226,paymentMethod:'COD'};
  let orderId;
  await t.test('public shop, search entry point and QR follow verification status',async()=>{
    assert.match(await (await web('')).text(),/Shopping bag|Guest checkout/);
    assert.match(await (await web('/client.js')).text(),/SpeechRecognition/);
    const url='/showcase/certificate/'+p.id;
    assert.equal((await call(url)).status,404);
    const review=await db.sellerReview.create({data:{sellerId:seller,status:'APPROVED',sampleId:p.id,
      fullName:'Test Artist',businessName:'Earth Studio',statement:'Handmade',sampleTitle:'Clay'}});
    assert.match(await (await call(url)).text(),/data:image\/png;base64/);
    await db.sellerReview.update({where:{id:review.id},data:{status:'REVOKED'}});
    assert.equal((await call(url)).status,404);
  });
  await t.test('seller-owned coupons round per unit and expire',async()=>{
    assert.equal((await call(campaign,maker,'PATCH',offer)).status,404);
    assert.equal((await call(campaign,seller,'PATCH',{...offer,percent:101})).status,400);
    assert.equal((await call(campaign,seller,'PATCH',offer)).status,200);
    const quote=await web('/quote',{items,coupon:offer.code});
    assert.deepEqual(await quote.json(),{quotedPaise:18226,savings:20.24});
    await db.pricing.update({where:{productId:p.id},data:{promoEnd:new Date(0)}});
    assert.equal((await web('/checkout',dto,cookie)).status,400);
    await call(campaign,seller,'PATCH',offer);
    assert.equal((await web('/checkout',{...dto,quotedPaise:1},cookie)).status,400);
  });
  await t.test('guest orders require a session and are isolated, priced and replay safe',async()=>{
    assert.equal((await web('/checkout',dto)).status,403);
    const response=await web('/checkout',dto,cookie);
    assert.equal(response.status,201);
    const receipt=await response.json();
    assert.equal(receipt.totalAmount,182.26);
    orderId=receipt.orderIds[0];
    assert.deepEqual(await (await web('/checkout',dto,cookie)).json(),receipt);
    assert.deepEqual(await (await web('/orders',undefined,stranger)).json(),[]);
    const order=await db.order.findUniqueOrThrow({where:{id:orderId}});
    ids.push(order.buyerId);
    assert.equal(order.coupon,offer.code);
    assert.equal((await db.product.findUnique({where:{id:p.id}})).availableStock,6);
    assert.equal((await web('/orders/'+orderId+'/cancel',{},stranger)).status,404);
  });
  await t.test('aggregate traffic uses the product owner and delivered web orders',async()=>{
    for(const kind of ['views','adds']) assert.equal((await web('/event',{productId:p.id,kind,source:'web'})).status,201);
    await db.order.update({where:{id:orderId},data:{status:'SHIPPED',shippingStage:'SHIPPED'}});
    assert.equal((await web('/orders/'+orderId+'/received',{},cookie)).status,201);
    const analytics=await (await call('/orders/artisan/analytics',seller)).json();
    assert.deepEqual(analytics.conversion.find(c=>c.source==='web'),{source:'web',views:1,adds:1,orders:1,delivered:1});
    assert.equal((await web('/event',{productId:p.id,kind:'other',source:'web'})).status,400);
  });
  await t.test('return review requires independent staff and restores stock once after repayment',async()=>{
    const issue={body:'Received a different product'};
    const path='/orders/'+orderId+'/return';
    assert.equal((await web(path,issue,stranger)).status,400);
    assert.equal((await web(path,issue,cookie)).status,201);
    assert.equal((await web(path,issue,cookie)).status,400);
    const decide=(action,user=third)=>call(path+'/decision',user,'POST',{action,note:'Reviewed'});
    assert.equal((await decide('APPROVED',maker)).status,403);
    assert.equal((await decide('COD_REPAID')).status,400);
    for (const action of ['APPROVED','RECEIVED','COD_REPAID']) assert.equal((await decide(action)).status,201);
    assert.equal((await decide('COD_REPAID')).status,400);
    assert.equal((await db.product.findUnique({where:{id:p.id}})).availableStock,8);
    assert.equal((await db.order.findUnique({where:{id:orderId}})).returnState,'REFUNDED');
    const dispute=await call('/support',buyer,'POST',{category:'DISPUTE',subject:'Payment issue',body:'Details here'});
    assert.equal(dispute.status,201);
  });
});
