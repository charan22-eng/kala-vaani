# Phase 6 release guide

## Automated checks

The [release workflow](.github/workflows/release.yml) runs on pushes to main or by manual dispatch on main. It provisions a temporary PostgreSQL service, installs locked dependencies, generates Prisma, builds the API and database packages, checks mobile types, runs the test suites and exports both mobile bundles. It uses test credentials only. The exports check bundling and do not produce signed apps.

To reproduce locally, use Node 24 and a **disposable** PostgreSQL instance bound to 127.0.0.1. Set DATABASE_URL, DIRECT_URL and PHASE1_TEST_URL to the same URL, for example `postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?schema=kv_phase1`. Use the actual test instance credentials. Run these commands from the repository root.

```sh
npm ci
npm run generate -w @artisan/database
node scripts/check-test-db.cjs
npm run push -w @artisan/database -- --skip-generate
npm run test:phase6
npm run export:mobile
```

Stop on any failure. The push command above initializes the local test schema. Never point it at a deployed database. No new production database migration is required for Phase 6.

## Deployment

- The [Render blueprint](render.yaml) requests deployment after passing checks on the linked branch. Confirm the linked repository, main branch and deployment trigger when syncing an existing Render service. See the [Render blueprint reference](https://render.com/docs/blueprint-spec).
- Keep API_PREFIX at `api/v1` or update the Render health path and mobile API URL together. Configure the backend with the service's private environment settings. Production disables Swagger by default. Set ENABLE_SWAGGER=true only if you intend to expose it.
- Native clients need no browser origin setting. Set CORS_ORIGINS to a comma-separated list of exact HTTPS origins for browser clients, without trailing slashes or paths. A blank list in production disables cross-origin browser access.
- Before a mobile release, verify the EAS profile targets your deployed API, supply the public Supabase URL and anonymous key, and test a signed build on a device. Keep service credentials out of mobile builds.

## Operations

| Probe | Expected response | Meaning |
| --- | --- | --- |
| GET /api/v1/health/live | 200 alive | The API process responds. |
| GET /api/v1/health/ready | 200 ready | PostgreSQL can resolve selected inventory, order and support columns. |
| GET /api/v1/health/ready | 503 | A database check failed or exceeded 2.5 seconds. |

Readiness does not call payment, messaging, storage or AI providers. Check those integrations separately before rollout. If readiness fails, inspect database availability, connection settings and schema migrations. Concurrent checks share the pending query. The HTTP deadline does not cancel the database operation.

For API failures, use the X-Request-Id response header or requestId in the JSON error to locate the corresponding error log. Avoid sharing tokens or customer data. If a release breaks readiness or checkout, restore the last working service build and verify both health routes before resuming rollout.
