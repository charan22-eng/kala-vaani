# Seller insights, buyer alerts and public sharing

## Seller tools

Analytics shows the five bestsellers by delivered units from orders placed in the last 30 days and the five most saved published crafts by current wishlist count. The seller only sees totals. Online orders without a payment ID are excluded. Restock guidance rounds 14 days of demand up to whole units and subtracts stock on hand. Sold-out items without recent sales prompt a manual review. These are estimates and never change inventory.

My Items lets the seller change the INR unit price of a published craft. The server checks ownership and the previous price to avoid overwriting concurrent changes. Existing orders keep their purchase-time prices.

## Buyer alerts

Save a craft and open Wishlist. Enable price monitoring or, if sold out, price and restock monitoring. The server records the current price and whether the craft was sold out. Refresh the wishlist, return to the app or sign in to check for changes. A banner links to the wishlist when any monitored item is cheaper or available again. Reset the baseline, disable monitoring, or remove the wishlist item to stop an alert.

These are in-app comparisons against the saved baseline. Changes that reverse between checks can be missed. No external messages are sent and order-notification consent is unchanged.

## Public pages

Share the store from My Items, or share a published item from the seller catalog or buyer product detail screen. The public pages work without a login. An active seller needs at least one published item for a storefront. Public profile fields include business name or display name, region, craft and biography. Keep private details out of those fields. The pages omit contact records, shipping addresses, drafts and internal costs.

## Rollout and checks

Apply [Phase 7](packages/database/prisma/phase7_wishlist.sql) if needed and then [Phase 9](packages/database/prisma/phase9_alerts.sql) to the application schema before deploying the API. Regenerate Prisma and check readiness. Existing wishlist items remain opted out. Configure the mobile release with a public HTTPS API base URL before sharing links. Test app opening on signed Android and iOS builds.

Use the [disposable database setup](PHASE6.md) with the current schema, then run `npm run test:phase9` and `npm run export:mobile`. External services are simulated during tests.

## Suggested next investment

Measure discovery and sales with anonymous aggregate counts for storefront visits, recommendation opens, product views, cart additions and delivered orders. Distinguish sources and deduplicate order events. Compare conversion over the same time window and exclude cancellations, test orders and returns. Avoid storing customer contact details or raw share URLs. Use those results to decide whether to invest next in guest checkout, repeat ordering or opt-in push alerts.
