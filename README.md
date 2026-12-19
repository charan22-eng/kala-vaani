# 🎨 Kala Vaani (कलावाणी)

[Production rollout and commerce guide](RELEASE.md) · [Seller insights and buyer alerts](PHASE9.md)

> **Empowering Marginalized Artisans Through Multimodal Generative AI***

[![Expo](https://img.shields.io/badge/Expo-React%20Native-000020?logo=expo)](https://expo.dev/)
[![NestJS](https://img.shields.io/badge/NestJS-Backend-E0234E?logo=nestjs)](https://nestjs.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?logo=supabase)](https://supabase.com/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma)](https://www.prisma.io/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](#-license)

Kala Vaani is an **AI-powered digital business platform** that enables rural and marginalized artisans to transform handcrafted products into professional digital catalogs using **voice, images, and Generative AI**.

The platform simplifies product onboarding, automates marketing content creation, recommends fair pricing, and connects artisans directly with retail and B2B buyers.

---

# 🌟 Problem Statement

Millions of Indian artisans produce exceptional handmade products but struggle with:

- Low digital literacy
- Poor product presentation
- Language barriers
- Lack of professional marketing
- Limited online visibility
- Unfair pricing

Kala Vaani bridges this gap using **Multimodal AI**.

---

# ✨ Key Features

## 🎙️ Voice-First Smart Cataloging

- Speak naturally in Hindi or English
- Upload a single product photo
- Gemini extracts:
  - Product title
  - Category
  - Materials
  - Craft story
  - Product description
  - Tags

---

## 🖼️ AI Product Studio

Generate professional product assets from one image:

- Clean Background Removal
- 45° Isometric View
- Flat Lay View
- Macro Close-up

---

## 📢 AI Marketing Generator

Automatically creates:

- WhatsApp Posters
- Social Media Posters
- Product Caption
- Marketing Descriptions

---

## 💰 Fair Wage Pricing Engine

Transparent pricing based on:

- Raw materials
- Labour hours
- Minimum wages
- Profit margin

---

## 🔍 AI Semantic Marketplace

Powered by:

- PostgreSQL
- pgvector
- Vector Embeddings

Buyers can search naturally:

> "Handmade bamboo baskets under ₹1000"

instead of exact keyword matching.

---

## 📦 Order Management

Supports

- Retail Orders
- Wholesale Orders
- Order Tracking
- Delivery Status
- B2B Inquiries

---

# 🏗️ Architecture

```
kala-vaani/
│
├── apps/
│   ├── backend/
│   └── mobile/
│
├── packages/
│   └── database/
│
└── README.md
```

---

# 🛠 Tech Stack

## Frontend

- Expo
- React Native
- Expo Router
- NativeWind
- TailwindCSS
- Zustand

## Backend

- NestJS
- Node.js
- TypeScript

## Database

- PostgreSQL
- Supabase
- Prisma ORM
- pgvector

## AI Stack

- Google Gemini 1.5 Flash
- Pollinations AI
- Stability AI
- Background Removal API

---

# 🗄 Database Overview

Core entities:

- Users
- Profiles
- Products
- Product Metadata
- Media
- Pricing
- Orders

Supported Roles:

- Artisan
- Buyer
- Admin

---

# 🚀 Getting Started

## Prerequisites

- Node.js 18+
- npm
- Expo Go
- Supabase Project

---

# Clone Repository

```bash
git clone https://github.com/charan22-eng/kala-vaani.git

cd kala-vaani
```

---

# Install Dependencies

```bash
npm install
```

or

```bash
pnpm install
```

---

# Environment Variables

## Backend

Create

```
apps/backend/.env
```

```env
PORT=3000

DATABASE_URL=

DIRECT_URL=

SUPABASE_URL=

SUPABASE_SERVICE_ROLE_KEY=

SUPABASE_JWT_SECRET=

GEMINI_API_KEY=

BG_REMOVAL_API_KEY=

STABLE_DIFFUSION_API_KEY=
```

---

## Mobile

Create

```
apps/mobile/.env
```

```env
EXPO_PUBLIC_API_URL=

EXPO_PUBLIC_SUPABASE_URL=

EXPO_PUBLIC_SUPABASE_ANON_KEY=
```

---

# Database Setup

```bash
cd packages/database

npx prisma db push

npx prisma generate
```

---

# Run Backend

```bash
cd apps/backend

npm install

npm run start:dev
```

Backend

```
http://localhost:3000/api/v1
```

See the [release guide](PHASE6.md) for automated checks, health probes and production settings.

Swagger (development)

```
http://localhost:3000/api/docs
```

---

# Run Mobile App

```bash
cd apps/mobile

npm install

npx expo start -c
```

Scan the QR code using **Expo Go**.

---

# 📱 User Flow

### Artisan

```
Register

↓

Capture Product

↓

Voice Description

↓

AI Processing

↓

Review Generated Catalog

↓

Generate Posters

↓

Publish

↓

Receive Orders
```

---

### Buyer

```
Browse Products

↓

AI Search

↓

View Product

↓

Place Order

↓

Track Order
```

---

---

# 🔮 Future Scope

- Regional Language Expansion
- ONDC Integration
- AI Sales Analytics
- Voice Commerce
- QR-Based Artisan Profiles
- AI Inventory Forecasting

---

# 👨‍💻 Team

**Team Name:** Kala Vaani

### Original project team

- Revanth


---

# 📄 License

This project is developed for **Smart India Hackathon (SIH)**.

```
MIT License
```

---

# ⭐ Support

If you like this project,

⭐ Star this repository.

---

> **Kala Vaani — Preserving India's Craft Heritage through AI.**

## Repository setup

This standalone snapshot includes the checkout, payments and delivery updates described below. Copy the backend and mobile environment templates to local .env files and supply your own Supabase project details. Link the mobile app to your own Expo project with EAS before enabling notifications.

## Phase 1 checkout and inventory

For existing PostgreSQL installations, pause checkout, back up the database and apply [phase1_inventory.sql](packages/database/prisma/phase1_inventory.sql) once before deploying the updated API and app. Fresh installations using the updated Prisma schema already contain the columns. Regenerate the database client with `npm run generate -w @artisan/database`.

- Existing products start with zero available retail units. The old `baseStock` field is a per-order cap, not a physical count. Sellers should enter the actual unreserved quantity in Catalog before retail sales resume. Reconcile legacy open orders separately. Cancelling a legacy order does not credit inventory that was never deducted.
- New listings accept a positive INR unit price or a range. The range midpoint rounds to the nearest paise. Accepted wholesale quotes are made to order and use the negotiated quantity and price.
- Checkout creates one order per artisan. The result includes all order IDs, the combined total and a single optional Razorpay payment. An unchanged retry on the same checkout screen reuses the request ID. Pending online orders hold units for 30 minutes. The API checks expired reservations every minute while running and releases them only if the gateway reports no payments or only failed attempts. Reconcile unresolved transactions before releasing them. Phase 2 adds pre-shipment refunds for paid online orders.

### Regression tests

Run `npm run test:phase1` from the repository root after generating Prisma Client. This builds both TypeScript packages, checks the mobile app and runs the Node tests. PostgreSQL tests are skipped unless `PHASE1_TEST_URL` points to a disposable local database with the schema name `kv_phase1`. The payment gateway and mobile storage are simulated.

Example PowerShell setup for a disposable local PostgreSQL instance with a configured test account

```powershell
$env:PHASE1_TEST_URL = 'postgresql://testuser:testpassword@127.0.0.1:5432/testdb?schema=kv_phase1'
$env:DATABASE_URL = $env:PHASE1_TEST_URL
$env:DIRECT_URL = $env:PHASE1_TEST_URL
npx prisma db push --schema packages/database/prisma/schema.prisma
npm run test:phase1
```

## Phase 2 payment operations and server-side catalog AI

Apply [phase2_payments.sql](packages/database/prisma/phase2_payments.sql) once to a Phase 1 database before updating the server. For a new database use the current Prisma schema. Regenerate Prisma Client. Keep all credentials on the API host. Supply a real SUPABASE_JWT_SECRET, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Only server-managed Supabase app metadata may grant ADMIN.

- Set GEMINI_API_KEY on the server and optionally GEMINI_MODEL. Revoke and replace any provider key used in a distributed mobile build. The app sends a photo and optional voice note to authenticated POST /api/v1/catalog/analyze with a 7 MiB limit per file.
- Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET. Start with test credentials. Use automatic capture. Register the HTTPS endpoint /api/v1/webhooks/razorpay for payment.captured, order.paid, refund.created, refund.processed, refund.failed and available transfer events. Preserve the raw request body for [signature validation](https://razorpay.com/docs/webhooks/validate-test/).
- Set RAZORPAY_LINKED_ACCOUNTS to a JSON object mapping artisan UUIDs to verified Razorpay Route linked account IDs. Leave it empty to disable transfers. Confirm Route is enabled before testing. This implementation transfers the full delivered seller subtotal in INR. It does not compute platform fees, taxes or COD remittances.

### Operations

All paths below use the default /api/v1 prefix. Order actions require a bearer token.

| Endpoint | Scope | Behaviour |
|---|---|---|
| POST /orders/:id/reconcile | Buyer | Check the entire checkout against captured gateway funds |
| POST /orders/:id/cancel | Buyer | Cancel a pending or confirmed COD order or initiate a [refund](https://razorpay.com/docs/api/refunds/create-normal/) of that seller's online subtotal |
| GET /orders/finance?after=UUID | Admin | List up to 100 open exceptions, movements and eligible transfers. Omit after for the first page |
| POST /orders/:id/settle | Admin | Start a [Route transfer](https://razorpay.com/docs/api/payments/route/create-transfers-payments/) for a delivered, paid order |
| POST /orders/:id/movement/:reference | Admin | Verify an existing refund or transfer reference against provider data |

The API polls open transactions every minute while running. A processed transfer stays TRANSFERRED until the provider reports settlement. Uncertain responses enter REVIEW. Look up the original transaction in the provider dashboard using the kala_order note before attaching its reference. Never resubmit an uncertain debit. A late payment on a cancelled or COD checkout is flagged LATE_CAPTURE for manual reconciliation. Failed movements without a valid reference and late captures require operator resolution. Post-shipment returns, reversals and chargebacks remain manual.

### Verification

Use the disposable PostgreSQL instructions above and run `npm run test:phase2` to build, type-check and run both suites. The HTTP suite uses local Nest routes and simulated Supabase Auth, Razorpay and Gemini responses. PostgreSQL tests skip when PHASE1_TEST_URL is unset. Before production, verify the full payment lifecycle in a provider test account with a reachable webhook endpoint and linked accounts.

## Phase 3 shipping and order alerts

For an existing Phase 2 database, apply [phase3_shipping.sql](packages/database/prisma/phase3_shipping.sql) once and regenerate Prisma Client. The SQL migration protects the three new tables with row-level security. The API database role must own these tables or have the required server-side access. On a fresh database created with Prisma db push, apply the three ENABLE ROW LEVEL SECURITY statements separately before exposing Supabase APIs.

### Dispatch and delivery

1. Book shipment outside Kala Vaani. The artisan confirms the order, then submits a courier name and tracking number. The optional delivery date uses YYYY-MM-DD and cannot precede today in India. Each seller order has its own tracking history.
2. For [Shiprocket tracking](https://apidocs.shiprocket.in/), enter Shiprocket as the carrier and the assigned AWB as the tracking number. Configure the same strong secret in the provider webhook settings and SHIPROCKET_WEBHOOK_TOKEN. Send tracking callbacks to HTTPS POST /api/v1/webhooks/tracking with the x-api-key header. Other carriers use manual tracking. No courier bookings, labels or shipping charges are generated.
3. In transit, out for delivery, courier-reported arrival and return-to-origin delivery appear in order history. An arrival scan alone does not enable settlement. The buyer confirms receipt from their order screen, or an admin verifies delivery via PATCH /api/v1/orders/:id/status. Older shipped orders can still be confirmed.
4. Returned parcels appear in GET /api/v1/orders/finance. After inspecting a restockable return, an admin can POST /api/v1/orders/:id/resolve-return. COD cancellation restores stock immediately. Prepaid stock is restored after refund processing. Damaged parcels and other exceptions require manual review.

### Push setup

Configure [Expo push credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/) for the EAS project, including the registered iOS bundle identifier and Android Firebase settings. Rebuild the native app with the notifications plugin. Add EXPO_ACCESS_TOKEN if Expo push security is enabled, then set EXPO_PUSH_ENABLED=true on the API to start the sender. The worker is off by default. A signed-in user can opt in or out on the Orders tab.

Each device receives order updates in the language selected at registration. The API queues notifications in the order transaction, retries failed sends, checks [Expo receipts](https://docs.expo.dev/push-notifications/sending-notifications/) and removes unregistered devices. A push contains no delivery address, name or phone number. Order history remains available without notifications.

Run `npm run test:phase3` with the local test schema and PHASE1_TEST_URL described above. The suite uses simulated courier callbacks and Expo send and receipt responses. Before launch, verify opt-in, notification taps, a test shipment and delivery on physical Android and iOS devices.

## Phase 4 administration, seller reviews and support

Apply [phase4_operations.sql](packages/database/prisma/phase4_operations.sql) once after Phase 3 and regenerate Prisma Client. The script creates the seller review, support ticket and message tables with row-level security enabled. If using Prisma db push on a fresh database, apply the three ENABLE ROW LEVEL SECURITY statements separately. The backend database role needs access to these tables. Keep mobile users on the authenticated API.

### Access and daily use

- **Admin dashboard** is available from Profile when the signed-in Supabase account has ADMIN in its server-managed app_metadata.roles array. Provision that role through a trusted administrator, preserve any existing buyer or artisan role, then refresh the session. No default administrator is created. The dashboard shows delivered INR sales, platform counts, seller applications, the support inbox, pending craft approvals and a read-only finance queue. This does not change the existing publishing policy.
- **Seller verification** is available to artisans from Profile. Choose a published craft and describe how it was made. A reviewer sees a snapshot of the profile name, shop, selected craft, available original photo and explanation. Only another administrator can make the decision. Rejection or revocation requires a reason. Changing the profile or business name removes the badge and allows a new application. The badge appears on product detail pages. This voluntary review does not establish legal identity, certify product authenticity or authorize payouts.
- **Customer support** is available from Profile or Help with this order on an order card. Only the author and administrators can access a ticket. A linked order must belong to the requester. Include a message when replying, resolving or reopening. Refresh to see new responses. Never submit passwords, government ID numbers or banking details.

### Testing

Run `npm run test:phase4` with the disposable PostgreSQL setup described above and PHASE1_TEST_URL set. It runs the full build and regression suite, including [Phase 4 HTTP tests](tests/operations.cjs). Without a test URL the database suites are skipped. The test server simulates Supabase authentication and external providers. Before rollout, verify access with separate test accounts for a buyer, an artisan and an administrator on native devices.
