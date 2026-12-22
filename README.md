# Ghar Ka Khana - Hyperlocal Home-Cooked Food Delivery Platform

A production-ready, 100% TypeScript monorepo where home chefs cook fresh meals at home and customers
within a **hard-capped 2 KM radius** order regular or fully customized meals.

**Current status:** Phase 1 (monorepo, database, shared types), Phase 2 (6 NestJS backend services),
Phase 3 (customer + seller web apps), Phase 4 (Terms & Conditions gate, admin master dashboard,
English UI, admin user management), the delivery partner web app, and the first Expo + Expo Router
mobile app milestone (auth, OTP, Terms, customer discovery, seller console, delivery console) are
implemented. Live-camera mobile KYC upload and full ordering flows are next.

## 1. Architecture

- **Web apps (Next.js 14 App Router + Tailwind):**
  - `apps/customer-web` - port `3000`
  - `apps/seller-web` - port `3001`
  - `apps/admin-web` - port `3002` (admin is web-only)
  - `apps/delivery-web` - port `3003` (delivery partner dashboard)
  - `apps/mobile` - Expo + Expo Router (Customer / Seller / Delivery, in progress)
- **Backend microservices (NestJS):**
  - `services/api-gateway` - port `8080` (single public entrypoint: JWT, RBAC, rate limiting, proxy, WebSocket)
  - `services/auth-service` - port `4001` (OTP, Google OAuth, JWT, profiles, KYC, admin approvals, legal)
  - `services/location-service` - port `4002` (2 KM PostGIS discovery, addresses, rider location)
  - `services/order-service` - port `4003` (orders, custom meal bidding, delivery workflow, admin orders)
  - `services/payment-coupon-service` - port `4004` (Razorpay, wallet, coupons, payouts, settings)
  - `services/ui-config-service` - port `4005` (server-driven UI configs)
- **Infrastructure:**
  - Supabase PostgreSQL + PostGIS (Prisma ORM)
  - Upstash Redis (OTP, cache, rate limits, rider locations)
  - Cloudinary (live-camera photos only)

### Monorepo layout

```
ghar-ka-khana/
  apps/
    admin-web/          # Next.js admin master dashboard (port 3002)
    customer-web/       # Next.js customer website (port 3000)
    seller-web/         # Next.js home chef portal (port 3001)
    delivery-web/       # Next.js delivery partner portal (port 3003)
    mobile/             # Expo React Native app (in progress)
  services/
    api-gateway/
    auth-service/
    location-service/
    order-service/
    payment-coupon-service/
    ui-config-service/
  packages/
    database/           # Prisma schema + PostGIS SQL + helpers
    shared-types/       # Shared enums, DTOs and Zod schemas
    service-kit/        # Shared NestJS infrastructure helpers
    web-kit/            # Shared Next.js API/auth/UI/camera/terms kit
  docs/
  scripts/
```

## 2. Non-negotiable product rules

1. **2 KM discovery** - `findNearbySellers()` caps `radiusMeters` at 2000. Backed by PostGIS
   `geography(Point,4326)`, GIST indexes and `ST_DWithin`.
2. **Address privacy** - customer-facing seller projections contain only `areaName`, `city` and a
   distance label. Exact addresses are never exposed to customers. Riders receive both pickup and
   drop addresses with Google Maps navigation links.
3. **Live-camera-only verification photos** - uploads require `source: "LIVE_CAMERA"`, a Cloudinary
   `publicId` and a fresh `capturedAt`; gallery/file pickers are not offered.
4. **Dual verification for every role** - email OTP + mobile OTP (or Google OAuth + mobile OTP)
   before a user becomes `ACTIVE`. Sellers and riders stay pending until admin approval; new dishes
   stay `PENDING_APPROVAL` until admin approval.
5. **Money is append-only** - `Wallet.balance` changes only together with a `WalletLedger` row
   carrying `balanceAfter` and an `idempotencyKey`.
6. **Role-based calling matrix** - defined in `packages/shared-types/src/support.ts`
   (`CALL_PERMISSIONS`).
7. **Terms acceptance gate** - every role must accept the active Terms & Conditions version before
   onboarding continues. Admins can publish new versions and reactivate older ones.

## 3. Database

`packages/database/prisma/schema.prisma` targets PostgreSQL 15+ (Supabase-compatible) with PostGIS.

Because Prisma has no native `geography` type, geo columns use
`Unsupported("geography(Point, 4326)")?`. Two idempotent SQL files are applied after schema push:

- `prisma/sql/01_postgis_extension.sql` - creates the `extensions` schema, enables PostGIS and sets
  the search path.
- `prisma/sql/02_geo_triggers_and_indexes.sql` - sync triggers from lat/lng columns, GIST indexes,
  partial indexes and `gkk_nearby_sellers` / `gkk_nearby_riders` functions.

Typed geo helpers live in `packages/database/src/geo.ts`:
`findNearbySellers`, `findNearbyRiders`, `updateRiderLocation`, `distanceBetweenKm`,
`formatDistanceKm`, `pointSql`.

## 4. Local setup

Prerequisites: Node.js 20.11+, pnpm 9+, Git, and a Supabase project (free tier) or local PostGIS.

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
& $pnpm install
Copy-Item .env.example .env
# Fill in .env (database, Redis, JWT/encryption secrets, Cloudinary, Resend, etc.)
& $pnpm db:apply
```

`pnpm db:apply` runs PostGIS setup, Prisma schema push, geo triggers/indexes and admin seeding.

Useful scripts:

```powershell
& $pnpm db:verify      # Check DB connection, tables, PostGIS and admin user
& $pnpm db:studio      # Prisma Studio
& $pnpm legal:sync     # Republish English default Terms & Conditions
& $pnpm share-web.ps1 -Port 3000  # Helper for Cloudflare quick tunnel (see docs)
```

See `docs/setup-guide.md`, `docs/online-database-setup.md`, and
`docs/remote-access-and-deploy.md` for detailed English guides.

## 5. Environment variables

See `.env.example` for the full grouped list:

- Runtime/URLs, ports/internal mesh, `INTERNAL_SERVICE_TOKEN`
- Supabase Postgres (`DATABASE_URL`, `DIRECT_URL`)
- Upstash Redis (`REDIS_URL`, REST variables)
- Security (`JWT_*`, `ENCRYPTION_KEY`, `HASH_PEPPER`, cookie settings)
- Cloudinary, Firebase Phone Auth, Resend, Google OAuth, Razorpay, Google Maps
- Business rules, rate limiting, seed admin and support phone

**Never commit `.env`.** `.gitignore` excludes all `.env*` files except `.env.example`.

## 6. Shared types and validation

`packages/shared-types/src` contains runtime arrays + union types mirroring every Prisma enum,
Indian mobile/PIN/coordinates/OTP/money schemas, API envelope/pagination types, auth DTOs, seller,
order state machine, payment, coupon, UI config and support contracts.

## 7. Phase plan

- **Phase 1 (`feat/database`)** - monorepo scaffold, Prisma schema + PostGIS SQL, geo helpers,
  shared-types, env template, docs. Complete.
- **Phase 2 (`feat/backend`)** - gateway + five NestJS services with OTP/Redis, Google OAuth,
  Cloudinary signed uploads, Razorpay, coupons, wallet ledger, order state machine, bidding, SDUI.
  Complete.
- **Phase 3 (`feat/web-apps`)** - customer-web and seller-web. Complete.
- **Phase 4 (`feat/admin-web`)** - Terms & Conditions gate, admin master dashboard, user CRUD,
  English UI/copy, public tunnel helper, delivery-web. Complete.
- **Phase 5 (`feat/mobile-app`)** - Expo Router app with role-based routing, GPS permission,
  live-camera capture, realtime tracking and one-tap calling. In progress.
- **Phase 6** - hardening: e2e tests, CI, production deployment runbooks.

## 8. Documentation

- `docs/setup-guide.md` - setup, database, deployment and login/OTP behavior
- `docs/online-database-setup.md` - Supabase + PostGIS + Upstash automation
- `docs/remote-access-and-deploy.md` - free public URL via Cloudflare Quick Tunnel and deployment options
- `docs/phase-1-setup.md`, `docs/phase-2-backend.md`, `docs/phase-3-web.md`,
  `docs/phase-4-terms-admin.md` - phase notes
- `docs/mobile-app.md` - Expo mobile app setup, implemented flows and next steps
- `PUBLIC-URLS.txt` - current local and public URLs for all apps
