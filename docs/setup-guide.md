# Ghar Ka Khana - Complete Setup, Database, Go-Live and Login/OTP Guide

This guide covers: (1) local setup and database connection, (2) production deployment,
(3) login and OTP behavior for every role, and (4) common problems.

## 0. One-time local setup

```powershell
$git  = "C:\Program Files\Git\cmd\git.exe"
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
Set-Location D:\web-and-android-with-ios\ghar-ka-khana

& $pnpm install
Copy-Item .env.example .env
# Open .env in Notepad/VS Code and fill the values listed below
```

### Required `.env` values

| Key | What to put |
| --- | --- |
| `DATABASE_URL` | Supabase transaction pooler (port 6543) URL used at runtime |
| `DIRECT_URL` | Supabase direct/session (port 5432) URL used for migrations |
| `REDIS_URL` | Upstash Redis `rediss://...` URL (OTP, sessions, rate limits) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Two different 64-character random hex strings |
| `ENCRYPTION_KEY` | 32-byte (64 hex chars) random key for encrypting sensitive fields |
| `HASH_PEPPER` | Random secret string for OTP hashing |
| `INTERNAL_SERVICE_TOKEN` | Long random secret for internal service-to-service calls |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary dashboard values (live camera photos) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend email OTP configuration |
| `FIREBASE_CLIENT_SIDE_PHONE_AUTH` | `false` for web; `true` for mobile Firebase Phone Auth |
| `OTP_DEV_MODE` | `true` locally (shows `devOtp` on screen); `false` in production |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003` |
| `COOKIE_DOMAIN` / `COOKIE_SECURE` / `COOKIE_SAME_SITE` | Local: `localhost` / `false` / `lax`; production: `.yourdomain.com` / `true` / `lax` or `none` |

Generate random secrets:

```powershell
node -e "const c=require('crypto'); for (const k of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','ENCRYPTION_KEY','HASH_PEPPER','INTERNAL_SERVICE_TOKEN']) console.log(k+'='+c.randomBytes(32).toString('hex'))"
```

## 1. Database connection

### A. Supabase project + PostGIS

1. Sign in at https://supabase.com and create a **New project** (Mumbai/Singapore region, strong DB password).
2. Open **Database -> Extensions**, search for `postgis` and enable it (schema `extensions`).
   Alternatively paste `packages/database/prisma/sql/01_postgis_extension.sql` in the SQL Editor.
3. Open **Project Settings -> Database -> Connection string -> ORMs (Prisma)**:
   - **Transaction pooler** (`...pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1`)
     goes to `DATABASE_URL`.
   - **Direct / Session** (`...pooler.supabase.com:5432/postgres`) goes to `DIRECT_URL`.
   - Replace the password placeholder.
   - Do **not** add `?schema=public` or `&schema=public`; this hides the PostGIS `extensions` schema.

### B. Local PostgreSQL (optional, with PostGIS)

```powershell
docker run --name gkk-postgres -e POSTGRES_USER=gkk -e POSTGRES_PASSWORD=gkk -e POSTGRES_DB=ghar_ka_khana -p 5432:5432 -d postgis/postgis:16-3.4
# .env
# DATABASE_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana"
# DIRECT_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana"
```

### C. Apply schema and PostGIS triggers

```powershell
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
Set-Location D:\web-and-android-with-ios\ghar-ka-khana

& $pnpm db:apply
```

Or run the individual steps:

```powershell
& $pnpm db:postgis    # Enable PostGIS extension
& $pnpm db:push       # Push Prisma schema (first-time tables/enums)
& $pnpm db:geo        # PostGIS triggers, functions and indexes
& $pnpm seed:admin    # Create/update the admin user
& $pnpm db:verify     # Verify connection, tables, PostGIS and admin
```

For production migrations:

```powershell
# Once locally
& $pnpm --filter @ghar-ka-khana/database exec dotenv -e ../../.env -- prisma migrate dev --name init
# On deploy
& $pnpm db:migrate:deploy
& $pnpm db:geo
```

Keep `.env` in the repo root; database scripts load `../../.env` automatically.

### D. Upstash Redis

1. Create a free database at https://console.upstash.com in the region closest to Supabase.
2. From **Connect**, copy the **TCP URL (`rediss://...`)** into `REDIS_URL`.
3. Copy the REST URL and token into `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (optional for current services).

### E. Regenerate Prisma client

After schema changes, run `pnpm db:generate`. Backend services use the generated Prisma client.

## 2. Production deployment

Architecture:

```
Web apps (Vercel) --HTTPS--> api-gateway (Render/Railway/Fly, public 8080)
                                  | private network
        +-------------------------+-------------------------+
  auth-service(4001)  location-service(4002)  order-service(4003)
  payment-coupon-service(4004)                 ui-config-service(4005)
                                  |
                   Supabase Postgres+PostGIS and Upstash Redis
```

### Step 1 - Prepare Supabase and Upstash for production

- Enable PostGIS on the production project and apply `pnpm db:migrate:deploy` (or `db:push`) plus `pnpm db:geo`.

### Step 2 - Deploy backend services (Render / Railway / Fly.io)

Create one web service per service:

- **Build command** (from repo root): `pnpm install --frozen-lockfile && pnpm build`
- **Start commands**:
  - `node services/auth-service/dist/main.js`
  - `node services/location-service/dist/main.js`
  - `node services/order-service/dist/main.js`
  - `node services/payment-coupon-service/dist/main.js`
  - `node services/ui-config-service/dist/main.js`
  - `node services/api-gateway/dist/main.js` (public only)
- **Ports:** platform-provided `PORT` or the `*_PORT` env values. Keep the gateway public on `8080`
  and the other services on the private network (4001-4005).
- **Env vars** (same root values on all services):
  - `NODE_ENV=production`
  - `DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`
  - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `HASH_PEPPER`, `INTERNAL_SERVICE_TOKEN`
  - `AUTH_SERVICE_URL`, `LOCATION_SERVICE_URL`, `ORDER_SERVICE_URL`, `PAYMENT_COUPON_SERVICE_URL`, `UI_CONFIG_SERVICE_URL`
  - `API_GATEWAY_PUBLIC_URL=https://api.yourdomain.com`
  - `CORS_ORIGINS=https://yourdomain.com,https://seller.yourdomain.com,https://admin.yourdomain.com,https://delivery.yourdomain.com`
  - `COOKIE_DOMAIN=.yourdomain.com`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`
  - `OTP_DEV_MODE=false`, `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` (web OTP webhook mode; configure mobile separately)
  - `RESEND_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_*`, `RAZORPAY_*`, `GOOGLE_MAPS_*`, `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN`
- **Razorpay webhook:** set `https://api.yourdomain.com/payments/webhook/razorpay` in the Razorpay
  dashboard for payment captured/failed/refund events, matching `RAZORPAY_WEBHOOK_SECRET`.
- **Health check:** `GET https://api.yourdomain.com/health`

### Step 3 - Deploy web apps (Vercel)

Create a separate Vercel project for each app (repo root = `ghar-ka-khana`):

| App | Root directory | Env vars |
| --- | --- | --- |
| Customer | `apps/customer-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |
| Seller | `apps/seller-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |
| Admin | `apps/admin-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |
| Delivery | `apps/delivery-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |

- Vercel build: install with `pnpm install`, build with `pnpm --filter @ghar-ka-khana/<app> build`
  (workspace root detection enabled).
- Custom domains: `yourdomain.com` (customer), `seller.yourdomain.com`, `admin.yourdomain.com`,
  `delivery.yourdomain.com`.
- Leave `NEXT_PUBLIC_API_BASE_URL` empty (default `/api`); Next rewrites `/api/*` to the gateway.
- Set `NEXT_PUBLIC_GATEWAY_URL=https://api.yourdomain.com` for future realtime socket use.
- Cookies work across subdomains with `COOKIE_DOMAIN=.yourdomain.com` and all origins in gateway
  `CORS_ORIGINS`.

### Step 4 - Post-deploy checklist

- [ ] `GET https://api.yourdomain.com/health` returns 200
- [ ] Customer web registration delivers an email OTP
- [ ] Seller web registration -> KYC (live camera photos upload to Cloudinary) -> admin approval
- [ ] Admin approves seller/rider in the admin dashboard
- [ ] Seller kitchen goes ONLINE -> appears within 2 KM -> customer places order -> Razorpay/COD works

## 3. Login and OTP behavior for every role

The auth flow is shared across roles (`auth-service` + gateway):

**Register -> verify mobile -> verify email -> accept Terms -> role-specific onboarding -> dashboard.**

`POST /auth/login` sets HTTP-only cookies (`gkk_access_token` for 15 minutes,
`gkk_refresh_token` for 30 days). Refresh tokens rotate automatically (single use); logout revokes
the session.

### Customer (`apps/customer-web`, port 3000)

- `/register` (`role: CUSTOMER`) dispatches mobile and email OTPs.
- `/verify` verifies **mobile OTP** (`VERIFY_MOBILE`) first, then **email OTP** (`VERIFY_EMAIL`).
- `/login` accepts email or phone + password. Unverified accounts are routed to `/verify` with
  error codes `PHONE_NOT_VERIFIED` or `EMAIL_NOT_VERIFIED`.
- `/forgot-password` resets the password using email OTP and revokes existing sessions.
- After verification, the user accepts Terms and completes the customer profile.

### Seller (`apps/seller-web`, port 3001)

- `/register` (`role: SELLER`) follows the same mobile + email OTP verification.
- After verification: Terms acceptance -> kitchen KYC form.
- KYC submission -> `PENDING` admin approval -> `APPROVED` -> add dishes and switch kitchen ONLINE
  -> accept orders.

### Delivery partner (`apps/delivery-web`, port 3003)

- `/register` (`role: DELIVERY_PARTNER`) follows the same verification flow.
- After verification: Terms acceptance -> rider KYC form (profile photo, license, vehicle, payout details).
- KYC submission -> `PENDING` admin approval -> `APPROVED` -> go ONLINE and accept nearby orders.

### Admin (web-only, `apps/admin-web`, port 3002)

- Admin accounts use `role: ADMIN` or `SUPER_ADMIN` and the same login/OTP verification.
- Seed or update the admin user with `pnpm seed:admin` using `SUPER_ADMIN_EMAIL`,
  `SUPER_ADMIN_PHONE` and `SUPER_ADMIN_PASSWORD` from `.env`.
- The admin dashboard covers users, sellers/kitchens, delivery partners, dishes, orders, coupons,
  payouts, platform settings and Terms & Conditions.

### Where does the email OTP come from? (Resend)

- Set `RESEND_API_KEY=re_...` and `EMAIL_FROM="Ghar Ka Khana <no-reply@your-verified-domain.com>"`.
- Verify your domain (SPF/DKIM) in Resend. In test mode `EMAIL_FROM` can be `onboarding@resend.dev`
  (delivers only to the Resend account owner's email).
- With valid configuration, email OTPs arrive in the inbox (`delivered: true`, no `devOtp`).
- If `RESEND_API_KEY` is missing/placeholder and `OTP_DEV_MODE=true` (non-production), backend logs
  show `[DEV EMAIL] ... otp=123456` and the UI shows `devOtp`.

### Where does the mobile OTP come from? (two modes)

1. **Web/server OTP mode (recommended for web apps):**
   - `.env`: `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false`
   - Configure `SMS_WEBHOOK_URL` (your MSG91/Twilio/Gupshup adapter receiving
     `{phone, otp, purpose, message}`) plus `SMS_WEBHOOK_TOKEN`.
   - Locally, leave `SMS_WEBHOOK_URL` empty and set `OTP_DEV_MODE=true`; the mobile OTP appears as
     `devOtp` in the UI and backend console.
2. **Firebase Phone Auth mode (for the mobile app):**
   - `FIREBASE_CLIENT_SIDE_PHONE_AUTH=true`
   - The mobile app obtains a Firebase Phone Auth ID token and calls `POST /auth/verify-phone/firebase`.
   - The web verify page does not implement Firebase web phone auth; use mode 1 for web.

**Summary for local dev:** `OTP_DEV_MODE=true`, `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false`, empty
`RESEND_API_KEY`; both OTPs appear on screen as `devOtp`. In production use Resend email OTP and an
SMS webhook (or Firebase for the mobile app).

## 4. Common problems

| Problem | Fix |
| --- | --- |
| `git` command not found | Use the full path: `& "C:\Program Files\Git\cmd\git.exe"` |
| `pnpm` command not found | `$pnpm = "$env:APPDATA\npm\pnpm.cmd"; & $pnpm ...` |
| Live photo upload fails | Check `CLOUDINARY_*` keys and restart `auth-service` |
| Email OTP not arriving | Verify `RESEND_API_KEY` and `EMAIL_FROM`; for dev use `devOtp` in UI/console |
| Mobile OTP not arriving | Set `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` + `SMS_WEBHOOK_URL` (prod) or `OTP_DEV_MODE=true` (dev) |
| Cookies not saved after login | Add the app origin to gateway `CORS_ORIGINS`; in production set `COOKIE_SECURE=true`, `COOKIE_DOMAIN=.yourdomain.com` |
| Kitchen outside 2 KM not visible | Seller KYC lat/lng must be within 2 KM of customer location; kitchen must be `ONLINE`, `APPROVED`, with approved dishes |
| Admin PATCH kitchen/rider status fails | Backend must be rebuilt/restarted; only `APPROVED` sellers/riders can be switched online |
