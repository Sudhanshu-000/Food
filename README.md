# Ghar Ka Khana — Hyperlocal Home-Cooked Food Delivery Platform

A production-ready, 100% TypeScript monorepo where home chefs (housewives) cook fresh meals at
home and customers within a **hard-capped 2 km radius** order regular or fully customized meals.

> **Status:** Phase 1 complete — monorepo scaffold, database schema (PostgreSQL + PostGIS via
> Prisma), shared type/validation contracts, and environment template.
> Phase 2 (NestJS microservices) starts after confirmation.

---

## 1. Architecture at a glance

```
                                ┌──────────────────────────────┐
   Customers  ──────────────►   │  apps/mobile-app (Expo)      │
   Home Chefs ──────────────►   │  Customer · Seller · Delivery│
   Delivery   ──────────────►   │  (RBAC dynamic UI + routing) │
                                └──────────────┬───────────────┘
   Web                         ┌───────────────┴───────────────┐
   ├─ apps/customer-web  ────► │  Next.js 14+ App Router       │
   ├─ apps/seller-web    ────► │  Tailwind CSS + Shadcn UI     │
   └─ apps/admin-web     ────► │  Super Admin Dashboard (web)  │
                                └──────────────┬───────────────┘
                                               │ HTTPS / WSS
                                  ┌────────────▼────────────┐
                                  │  services/api-gateway   │  JWT verify · RBAC · rate limit
                                  │  NestJS + WebSockets    │  request routing · WS fan-out
                                  └────────────┬────────────┘
        ┌───────────────┬─────────────────────┼───────────────────────┬──────────────────┐
        ▼               ▼                     ▼                       ▼                  ▼
  auth-service   location-service      order-service      payment-coupon-service   ui-config-service
  OTP · OAuth    PostGIS 2 km · Maps   orders · bids      Razorpay · wallet        SDUI config
  JWT · KYC      live rider WS         state machine      coupons · payouts        for web/Android/iOS

        └───────────────┴─────────────────────┴───────────────────────┴──────────────────┘
                                               │
            ┌──────────────────────────────────┼──────────────────────────────────┐
            ▼                                  ▼                                  ▼
   Supabase PostgreSQL + PostGIS      Upstash Redis (OTP, cache,        Cloudinary (live-camera
   (Prisma ORM, packages/database)    rate limits, rider locations)     photos only)
```

### Monorepo layout

```
ghar-ka-khana/
├── apps/
│   ├── admin-web/              # Next.js Super Admin Dashboard         (Phase 4)
│   ├── customer-web/           # Next.js Customer Website              (Phase 3)
│   ├── seller-web/             # Next.js Home Chef Web Portal          (Phase 3)
│   └── mobile-app/             # Expo React Native: Customer/Seller/Delivery (Phase 5)
├── services/
│   ├── api-gateway/            # NestJS Gateway + WebSockets           (Phase 2)
│   ├── auth-service/           # OTP, Google OAuth, JWT, KYC           (Phase 2)
│   ├── location-service/       # PostGIS 2 km radius & Google Maps     (Phase 2)
│   ├── order-service/          # Orders, custom meal bidding, approvals(Phase 2)
│   ├── payment-coupon-service/ # Razorpay, wallet ledger, coupons      (Phase 2)
│   └── ui-config-service/      # Server-Driven UI controller           (Phase 2)
├── packages/
│   ├── database/               # Prisma schema + PostGIS SQL + helpers (Phase 1 ✅)
│   └── shared-types/           # Shared enums, DTOs & Zod schemas      (Phase 1 ✅)
├── .env.example                # Every required key, labelled         (Phase 1 ✅)
├── pnpm-workspace.yaml
├── turbo.json
└── tsconfig.base.json
```

### Roadmap / branches

| Phase | Branch              | Scope                                                              |
| ----- | ------------------- | ------------------------------------------------------------------ |
| 1     | `feat/database`     | Monorepo scaffold, Prisma schema + PostGIS, shared-types, env      |
| 2     | `feat/backend`      | API gateway + 5 NestJS microservices, Redis, Razorpay webhooks     |
| 3     | `feat/web-apps`     | customer-web + seller-web (Next.js, Tailwind, Shadcn)              |
| 4     | `feat/admin-web`    | Super Admin dashboard (approvals, coupons, SDUI controller, payouts)|
| 5     | `feat/mobile-app`   | Expo app with role-based routing, live camera, GPS, calling        |

Feature branches merge into `dev`; releases are fast-forwarded/merged into `main`.

---

## 2. Non-negotiable product rules encoded in this repo

1. **2 km discovery** — `findNearbySellers()` caps `radiusMeters` at 2000 (a client can never ask
   for a larger radius). Backed by a PostGIS `geography(Point,4326)` column, GIST indexes and
   `ST_DWithin`.
2. **Address privacy** — the customer-facing seller projection contains **only** `areaName`,
   `city` and a distance label (`"1.3 km away"`). `addressLine1/2`, `landmark`, `pincode` and
   coordinates are never selected. The assigned delivery partner receives both full addresses
   from the `Order.pickup*` / `Order.drop*` snapshots.
3. **Live-camera-only verification photos** — `livePhotoSchema` requires `source: "LIVE_CAMERA"`,
   a Cloudinary `publicId` and a fresh `capturedAt`. Uploads are signed server-side; gallery/file
   pickers are disabled in the clients and rejected by the API.
4. **Dual verification for every role** — email OTP + mobile OTP (or Google OAuth + mobile OTP)
   before a `User` becomes `ACTIVE`. Sellers/riders stay `PENDING` until admin approval; new
   dishes stay `PENDING_APPROVAL` until admin approval.
5. **Money is append-only** — `Wallet.balance` only changes together with a `WalletLedger` row
   carrying `balanceAfter` and an `idempotencyKey`.
6. **Role-based calling matrix** — defined in `packages/shared-types/src/support.ts`
   (`CALL_PERMISSIONS`): rider → customer/seller/support, customer → rider/support,
   seller → rider/support.

---

## 3. Database schema (packages/database)

`prisma/schema.prisma` (PostgreSQL 15+, Supabase-compatible) contains **23 models** and **25
enums** (validated with Prisma 6.19.3):

| Domain      | Models                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------- |
| Identity    | `User`, `Session`, `CustomerProfile`, `Address`                                              |
| Sellers     | `SellerProfile`, `Dish`                                                                      |
| Delivery    | `DeliveryProfile`                                                                            |
| Orders      | `Order`, `OrderItem`, `CustomMealRequest`, `CustomMealBid`                                   |
| Money       | `PaymentTransaction`, `Wallet`, `WalletLedger`, `PayoutRequest`                              |
| Promotions  | `Coupon`, `CouponUsage`                                                                      |
| Trust       | `RatingReview`, `SupportTicket`, `SupportTicketMessage`                                      |
| Platform    | `UIConfig`, `PlatformSetting`, `Notification`                                                |

### PostGIS strategy

Prisma has no native `geography` type, so geo columns are declared as
`Unsupported("geography(Point, 4326)")?`. Two idempotent SQL files are applied after the Prisma
migration:

- `prisma/sql/01_postgis_extension.sql` — creates the `extensions` schema + PostGIS extension and
  ensures `search_path` includes `extensions`.
- `prisma/sql/02_geo_triggers_and_indexes.sql` — BEFORE INSERT/UPDATE triggers that derive
  `location` / `pickupLocation` / `dropLocation` / `currentLocation` from the plain lat/lng
  columns (`ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography`), GIST indexes for
  `ST_DWithin`, partial indexes for online kitchens/riders, and `gkk_nearby_sellers` /
  `gkk_nearby_riders` SQL functions.

Prisma never writes `Unsupported` columns; the triggers guarantee they are always populated.

### Typed geo helpers (`packages/database/src/geo.ts`)

- `findNearbySellers(prisma, { latitude, longitude, category?, limit? })` → privacy-safe rows.
- `findNearbyRiders(prisma, { latitude, longitude })` → dispatch candidates.
- `updateRiderLocation()`, `distanceBetweenKm()`, `formatDistanceKm()`, `pointSql()`.

---

## 4. Local setup

### Prerequisites

- Node.js **20.11+** (`.nvmrc` = 20)
- pnpm **9+** → `corepack enable && corepack prepare pnpm@9.15.0 --activate`
- Git
- A Supabase project (free tier) **or** local PostGIS:
  `docker run --name gkk-postgis -e POSTGRES_PASSWORD=gkk -e POSTGRES_USER=gkk -e POSTGRES_DB=ghar_ka_khana -p 5432:5432 -d postgis/postgis:16-3.4`

### Steps

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Configure environment
cp .env.example .env
#    → fill DATABASE_URL, DIRECT_URL, JWT secrets, ENCRYPTION_KEY, etc.

# 3. Validate & generate the Prisma client
pnpm db:validate
pnpm db:generate

# 4. Create tables (first time: generates prisma/migrations)
pnpm --filter @ghar-ka-khana/database db:migrate -- --name init

# 5. Apply PostGIS extension, triggers, GIST indexes & discovery functions
pnpm db:geo
```

> On Supabase, make sure PostGIS is available (it is pre-installed on all projects). If the
> `ALTER DATABASE ... search_path` step is skipped due to privileges, confirm that `extensions`
> is in the role search path (Supabase default: `"$user", public, extensions`).

### Useful scripts

```bash
pnpm db:studio     # Prisma Studio
pnpm db:geo        # re-apply PostGIS SQL (idempotent)
pnpm typecheck     # tsc across the workspace
pnpm format        # prettier
pnpm build         # turbo build (packages + whatever exists)
```

---

## 5. Environment variables

See [`.env.example`](./.env.example) — every key is grouped and labelled:

| Group | Keys |
| ----- | ---- |
| Runtime / URLs | `NODE_ENV`, `*_WEB_URL`, `API_GATEWAY_PUBLIC_URL`, `CORS_ALLOWED_ORIGINS` |
| Ports / internal mesh | `*_SERVICE_PORT`, `*_SERVICE_URL`, `INTERNAL_SERVICE_TOKEN` |
| Supabase Postgres | `DATABASE_URL` (pooler 6543), `DIRECT_URL` (5432) |
| Upstash Redis | `REDIS_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, OTP TTLs |
| Security | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `HASH_PEPPER`, cookie vars |
| Google Maps | server + web + Android + iOS keys |
| Cloudinary | cloud name, API key/secret, folder, upload limits |
| Firebase Phone Auth | project id, client email, private key, web API key |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM` |
| Google OAuth | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Business rules | radius, commission, delivery fees, COD toggle, payout limits, masked calling hook |
| Rate limiting | window, global / OTP / auth caps |
| Seed | `SUPER_ADMIN_*`, `SUPPORT_PHONE` |

**Never commit `.env`.** `.gitignore` excludes every `.env*` except `.env.example`.

---

## 6. Shared types & validation (`packages/shared-types`)

- `enums.ts` — runtime arrays + union types mirroring every Prisma enum.
- `common.ts` — Indian mobile / PIN code / coordinates / OTP / money schemas, `ERROR_CODES`,
  API envelope + pagination types.
- `auth.ts` — register, login, send/verify OTP, forgot/reset/change password, Google OAuth,
  refresh/logout, JWT payloads, gateway headers.
- `seller.ts` — live-photo descriptor, signed upload request, seller onboarding, kitchen toggle,
  dish CRUD, portion limits, custom-meal bids.
- `order.ts` — order creation, seller accept/reject, status updates, cancellation, rider
  assignment, ratings, custom meal requests, **order state machine** (`ORDER_TRANSITIONS`,
  `canTransition`), customer/delivery order DTOs.
- `payment.ts` — Razorpay checkout session, signature verification, refunds, wallet top-up,
  webhook event shape, payment options.
- `coupon.ts` — admin coupon CRUD, validate/apply, wallet ledger query, payout request & admin
  payout decision.
- `ui-config.ts` — SDUI theme, banners, categories, announcement, sections, publish payload,
  response DTO, safe default config.
- `support.ts` — tickets, messages, admin triage, **role-based call permission matrix**.

---

## 7. Phase plan

- **Phase 1 (this branch: `feat/database`)** ✅ monorepo scaffold · Prisma schema + PostGIS SQL ·
  geo helpers · shared-types contracts · `.env.example` · docs.
- **Phase 2 (`feat/backend`)** — API gateway (JWT, RBAC, rate limiting, proxy, WS) and the five
  NestJS services with real OTP/Redis, Google OAuth, Cloudinary signed uploads, Razorpay
  orders/webhooks/refunds, coupon engine, wallet ledger, order state machine, custom meal
  bidding, SDUI endpoints.
- **Phase 3 (`feat/web-apps`)** — customer-web & seller-web.
- **Phase 4 (`feat/admin-web`)** — super admin dashboard (analytics, approvals, coupons,
  commission/fees, payouts, live SDUI editor).
- **Phase 5 (`feat/mobile-app`)** — Expo Router app with role-based routing, startup GPS
  permission, live-camera capture, WebSocket rider tracking, one-tap calling.
- **Phase 6** — hardening: e2e tests, CI (GitHub Actions), deployment runbooks.

See [`docs/phase-1-setup.md`](./docs/phase-1-setup.md) for the exact terminal commands to create
the repository, branches, and push Phase 1 to GitHub.
