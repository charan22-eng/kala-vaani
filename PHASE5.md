# Offline listings and AI assistance

Deploy the updated API before distributing this app. Older servers ignore the draft ID and cannot deduplicate retries. No database migration is required.

## Seller workflow

1. Sign in online. Take a product photo and optionally record a voice note. Choose manual entry on the voice screen to skip online analysis.
2. Save a draft from review. Media is copied to the app documents directory. Form data, captions and calculator inputs stay in local app storage, separate for each account. Unsaved edits are lost on exit. Local drafts remain after sign-out and can be deleted on the dashboard. Clearing app data can erase them.
3. Publish requests are saved locally before upload. On a network failure, reopen the seller dashboard online. It retries on focus and every minute while focused. Saved drafts require explicit publication. Rejected listings go back to review. Deleting a local copy cannot undo a request already processed by the server.
4. A buyer can revisit up to 100 recent public feed entries on this device. Product images may need a connection. Check the timestamp and refresh online for current stock and prices. Checkout and payment require connectivity.

## AI and pricing

The existing server GEMINI_API_KEY enables online photo and voice analysis. The app requests English, Hindi or Telugu and displays questions to verify uncertain details. Review suggested text, tags and prices before sharing or publishing. Cost and markup calculations run locally. The app sends only the approved price or range to the marketplace.

## Verification

Run npm run test:phase5 with Node 24 and a disposable local PostgreSQL database using the Phase 4 schema. Set PHASE1_TEST_URL, DATABASE_URL and DIRECT_URL to the same localhost database using 127.0.0.1 and schema kv_phase1. Without PHASE1_TEST_URL the database tests are skipped.

On a phone, save a photo and voice draft in airplane mode, restart the app, reopen the draft, change the caption and queue publication. Restore connectivity and open the dashboard. Confirm only one item appears in the seller catalog. Check the buyer feed online, then offline. Repeat with a second account to check that private drafts remain separate.
