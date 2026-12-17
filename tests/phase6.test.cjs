const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { NestFactory } = require('@nestjs/core');
const { validTestDatabase } = require('../scripts/check-test-db.cjs');
const { runtimeOptions, configureApi } = require('../apps/backend/dist/runtime');
const { HealthController } = require('../apps/backend/dist/health.controller');

test('release checks refuse missing, external or mismatched database destinations', () => {
  const env = value => ({ PHASE1_TEST_URL: value, DATABASE_URL: value, DIRECT_URL: value });
  const url = 'postgresql://postgres@127.0.0.1:5432/postgres?schema=kv_phase1';
  assert.ok(validTestDatabase(env(url)));
  for (const value of [undefined, 'invalid', url.replace('127.0.0.1', 'example.com'),
    url.replace('kv_phase1', 'public'), url + '&schema=public', url.replace('postgres?', 'live?')]) {
    assert.equal(validTestDatabase(env(value)), false);
  }
  assert.equal(validTestDatabase({ ...env(url), DIRECT_URL: 'another' }), false);
});

test('production API defaults close docs and browser access, local development keeps docs', () => {
  const prod = { NODE_ENV: 'production' };
  assert.deepEqual(runtimeOptions(prod), { docs: false, prefix: 'api/v1', origin: false });
  assert.equal(runtimeOptions({}).docs, true);
  assert.equal(runtimeOptions({ ...prod, ENABLE_SWAGGER: 'true' }).docs, true);
  for (const origin of ['*', 'http://example.com', 'https://example.com/path', 'null']) {
    assert.throws(() => runtimeOptions({ ...prod, CORS_ORIGINS: origin }), /CORS_ORIGINS/);
  }
});

test('production Nest app boots and probes PostgreSQL, including outage and recovery', async t => {
  assert.ok(validTestDatabase(process.env));
  Object.assign(process.env, {
    NODE_ENV: 'production', SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: randomUUID(), SUPABASE_JWT_SECRET: randomUUID(),
    EXPO_PUSH_ENABLED: 'false',
  });
  const { AppModule } = require('../apps/backend/dist/app.module');
  const app = await NestFactory.create(AppModule, { rawBody: true, logger: false, abortOnError: false });
  t.after(() => app.close());
  const allowed = 'https://dashboard.example.com';
  configureApi(app, { NODE_ENV: 'production', CORS_ORIGINS: allowed });
  const secret = randomUUID();
  app.getHttpAdapter().get('/fault', () => { throw Error(secret); });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const get = (path, origin = allowed) => fetch(base + path, { headers: { Origin: origin } });
  const ready = () => get('/api/v1/health/ready');
  const live = '/api/v1/health/live';
  // Node's method mocks need an own property descriptor. Prisma supplies a proxy.
  const health = app.get(HealthController);
  const prisma = health.db;
  const db = { $queryRaw: (...args) => prisma.$queryRaw(...args) };
  health.db = db;
  await t.test('healthy schema, request IDs, headers and browser restrictions', async () => {
    const first = await ready();
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { status: 'ready' });
    assert.equal(first.headers.get('access-control-allow-origin'), allowed);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal(first.headers.get('x-powered-by'), null);
    assert.equal(first.headers.get('x-content-type-options'), 'nosniff');
    const other = await get(live, 'https://unknown.example.com');
    assert.equal(other.headers.get('access-control-allow-origin'), null);
    assert.notEqual(other.headers.get('x-request-id'), first.headers.get('x-request-id'));
    assert.equal((await get('/api/docs')).status, 404);
    assert.equal((await get('/api/v1/catalog/my-crafts')).status, 401);
  });
  await t.test('unexpected errors exclude exception details and query strings', async () => {
    const res = await get('/fault?echo=' + secret);
    const data = await res.json();
    assert.equal(res.status, 500);
    assert.equal(data.path, '/fault');
    assert.ok(!JSON.stringify(data).includes(secret));
    assert.ok(data.requestId);
    assert.equal(data.requestId, res.headers.get('x-request-id'));
  });
  await t.test('database errors return 503 without exposing private diagnostic data', async t => {
    t.mock.method(db, '$queryRaw', async () => { throw Error(secret); });
    const res = await ready();
    assert.equal(res.status, 503);
    assert.ok(!(await res.text()).includes(secret));
    assert.equal((await get(live)).status, 200);
  });
  await t.test('stalled probes share one query, time out and subsequently recover', async t => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const probe = t.mock.method(db, '$queryRaw', () => pending);
    const results = await Promise.all([ready(), ready()]);
    assert.deepEqual(results.map(res => res.status), [503, 503]);
    assert.equal(probe.mock.callCount(), 1);
    finish([]);
    await pending;
  });
  assert.equal((await ready()).status, 200);
});
