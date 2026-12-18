# Buyer discovery and wishlists

Buyers can tap a heart on a feed card, search result or product page. The heart beside the search bar switches between the marketplace and the wishlist. Pull down to refresh the current prices, stock and saved items. Changes require connectivity. Saved products belong to the signed-in buyer and are available on other devices after refresh.

Only published products appear. Unpublishing hides a saved craft until the seller republishes it. Deleting the product removes its saved references. Saving a craft does not reserve inventory.

Load more crafts fetches the next 20 products. Category and price filters apply to the loaded cards. Search checks product details, artisan names and regions. When the embedding provider is unavailable, the API falls back to keyword search.

## Rollout

1. Apply [phase7_wishlist.sql](packages/database/prisma/phase7_wishlist.sql) to the application schema before deploying the backend. The script adds the wishlist table with row-level security. The server database role must have access to this table. Mobile clients use authenticated API calls.
2. Regenerate the Prisma client and deploy the API. Check the readiness endpoint from the [release guide](PHASE6.md).
3. Release the updated mobile app. Verify saving on one device and refreshing on a second device using the same buyer account.

## Checks

Use the disposable PostgreSQL setup in [Phase 6](PHASE6.md) with the current schema. Run `npm run test:phase7` followed by `npm run export:mobile`. The workflow runs these checks on main.
