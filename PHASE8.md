# Buyer recommendations

Explore keeps the standard marketplace feed. For you requests personalized suggestions for the signed-in retail or B2B buyer. Pull down to refresh after changing the wishlist. A failed request offers a retry and the public catalog remains available through Explore. Product pages show up to six similar crafts.

## How suggestions work

- The API uses up to 30 recent saves and 30 recent delivered order lines for published crafts. Online orders must have a payment ID. Cancelled and undelivered orders do not influence the ranking.
- Candidates must be published, priced and in stock. The personalized list excludes the buyer’s products, current saves and eligible past purchases. Product pages exclude the open craft.
- The API checks up to 120 recent matching listings plus 36 recent eligible items for discovery. Each matching craft type earns five points, category three and artisan two per source item. A first pass promotes distinct matching artisans. The strongest individual match supplies the explanation. New buyers see recent listings.
- The personalized endpoint returns up to 20 suggestions. It reads existing data on request and does not create a browsing history, contact a model provider or save results in the public offline cache. The similar crafts endpoint uses only the current product.
- The interface supports English, Hindi and Telugu. Apply filters to the current set of suggestions or switch to Explore to browse further.

## Verification and rollout

Phase 8 requires the [Phase 7 wishlist migration](packages/database/prisma/phase7_wishlist.sql) and adds no tables. Deploy the backend before the mobile client. Use the disposable PostgreSQL setup in [the release guide](PHASE6.md), then run `npm run test:phase8` and `npm run export:mobile`.

On a device, check a new buyer, save a craft, refresh For you and open a related product. Switch accounts and verify the first buyer’s recommendations are gone. Check both a failed network request and a successful retry.
