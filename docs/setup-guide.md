# Ghar Ka Khana — Complete Setup, Database, Go-Live & Login/OTP Guide

Yeh guide Hinglish mein hai: (1) Database kaise connect karna hai, (2) live deployment kaise karna hai,
(3) teeno roles (customer / seller / admin) ka login + OTP kaise kaam karta hai.

---

## 0) One-time local setup

```powershell
$git  = "C:\Program Files\Git\cmd\git.exe"
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
Set-Location D:\web-and-android-with-ios\ghar-ka-khana

& $pnpm install
copy .env.example .env
# .env ko Notepad/VS Code mein khol kar values bharein (neeche list)
```

### `.env` mein zaroori values

| Key | Kya dalna hai |
| --- | --- |
| `DATABASE_URL` | Supabase **pooler (6543)** URL — app runtime isko use karti hai |
| `DIRECT_URL` | Supabase **direct (5432)** URL — migrations isko use karti hain |
| `REDIS_URL` | Upstash Redis ka `rediss://...` URL (OTP, sessions, rate limit) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | 2 alag 64-char random hex strings |
| `ENCRYPTION_KEY` | 32-byte (64 hex chars) random key — sensitive fields encrypt karta hai |
| `HASH_PEPPER` | random secret string — OTP hashing ke liye |
| `INTERNAL_SERVICE_TOKEN` | random long secret — services ke beech internal calls |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary dashboard se (live camera photos) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend se email OTP ke liye |
| `FIREBASE_CLIENT_SIDE_PHONE_AUTH` | Web ke liye `false`; mobile Firebase Phone Auth ke liye `true` |
| `OTP_DEV_MODE` | Local dev mein `true` (screen par devOtp dikhega), production mein `false` |
| `CORS_ORIGINS` | `http://localhost:3000,http://localhost:3001,http://localhost:3002` |
| `COOKIE_DOMAIN` / `COOKIE_SECURE` / `COOKIE_SAME_SITE` | Local: `localhost` / `false` / `lax`; Production: `.yourdomain.com` / `true` / `lax` ya `none` |

Random secret generate karne ke liye:

```powershell
node -e "const c=require('crypto'); for (const k of ['JWT_ACCESS_SECRET','JWT_REFRESH_SECRET','ENCRYPTION_KEY','HASH_PEPPER','INTERNAL_SERVICE_TOKEN']) console.log(k+'='+c.randomBytes(32).toString('hex'))"
```

---

## 1) Database kaise connect hoga?

### A. Supabase project + PostGIS

1. https://supabase.com par login → **New project** (region: Mumbai/Singapore, strong DB password).
2. Supabase Dashboard → **Database → Extensions** → `postgis` search karke **Enable** karein
   (schema `extensions`).
   - Ya SQL Editor mein `packages/database/prisma/sql/01_postgis_extension.sql` paste karke Run karein.
3. Supabase Dashboard → **Project Settings → Database → Connection string → ORMs (Prisma)**:
   - **Transaction pooler** URL (`...pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&schema=public`)
     → `.env` ke `DATABASE_URL` mein.
   - **Direct / Session** URL (`...supabase.com:5432/postgres?schema=public`) → `.env` ke `DIRECT_URL` mein.
   - Password placeholders replace karein.

### B. Local PostgreSQL (optional, PostGIS ke saath)

```powershell
# Docker example
docker run --name gkk-postgres -e POSTGRES_USER=gkk -e POSTGRES_PASSWORD=gkk -e POSTGRES_DB=ghar_ka_khana -p 5432:5432 -d postgis/postgis:16-3.4
# .env
# DATABASE_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana?schema=public"
# DIRECT_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana?schema=public"
```

### C. Schema + PostGIS triggers apply karna

```powershell
$pnpm = "$env:APPDATA\npm\pnpm.cmd"
Set-Location D:\web-and-android-with-ios\ghar-ka-khana

& $pnpm db:generate
& $pnpm --filter @ghar-ka-khana/database db:push   # tables/enums banata hai (first-time)
& $pnpm db:geo                                     # PostGIS extension + geo triggers/functions/indexes
```

Production ke liye migrations use karein:

```powershell
# Ek baar local par migration files generate karein aur git mein commit karein
& $pnpm --filter @ghar-ka-khana/database exec dotenv -e ../../.env -- prisma migrate dev --name init
# Deploy par:
& $pnpm db:migrate:deploy
& $pnpm db:geo
```

> `.env` root mein hi rakhein; `packages/database` scripts `dotenv -e ../../.env` khud load karte hain.

### D. Upstash Redis

1. https://console.upstash.com → **Create Database** (region closest to Supabase).
2. Redis Connect section se **TCP URL (`rediss://...`)** copy karke `REDIS_URL` mein daalein.
3. REST URL/token `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` mein (optional for current services).

### E. Prisma generate dobara

Schema change ke baad: `& $pnpm db:generate`. Services `@prisma/client` generated client use karti hain.

---

## 2) Live (production) kaise jayega?

Architecture:

```
Web apps (Vercel)  ──HTTPS──▶  api-gateway (Render/Railway/Fly, public 8080)
                                   │  private network
          ┌────────────────────────┼─────────────────────────┐
   auth-service(4001)   location-service(4002)   order-service(4003)
   payment-coupon-service(4004)                  ui-config-service(4005)
                                   │
                    Supabase Postgres+PostGIS · Upstash Redis
```

### Step 1 — Supabase + Upstash (production) ready karein

- Production project mein PostGIS enable, schema apply: `pnpm db:migrate:deploy` (ya `db:push`) + `pnpm db:geo`.

### Step 2 — Backend services deploy karein (Render / Railway / Fly.io)

Har service ka apna web service banayein:

- **Build command** (root repo se):
  ```bash
  pnpm install --frozen-lockfile && pnpm build
  ```
- **Start command** (example):
  ```bash
  node services/auth-service/dist/main.js        # auth-service
  node services/location-service/dist/main.js    # location-service
  node services/order-service/dist/main.js       # order-service
  node services/payment-coupon-service/dist/main.js
  node services/ui-config-service/dist/main.js
  node services/api-gateway/dist/main.js         # sirf isko PUBLIC karein
  ```
- **Ports:** `PORT` env (hosting platform deta hai) ya `.env` ke `*_PORT` values.
  Gateway public port `8080`; baaki 4001–4005 private/internal network par rakhein.
- **Env vars** (sab services par same root env values):
  - `NODE_ENV=production`
  - `DATABASE_URL` (pooler), `DIRECT_URL`
  - `REDIS_URL`
  - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`, `HASH_PEPPER`, `INTERNAL_SERVICE_TOKEN`
  - Service URLs (private/internal addresses):
    `AUTH_SERVICE_URL`, `LOCATION_SERVICE_URL`, `ORDER_SERVICE_URL`, `PAYMENT_COUPON_SERVICE_URL`, `UI_CONFIG_SERVICE_URL`
  - `API_GATEWAY_PUBLIC_URL=https://api.yourdomain.com`
  - `CORS_ORIGINS=https://yourdomain.com,https://seller.yourdomain.com,https://admin.yourdomain.com`
  - `COOKIE_DOMAIN=.yourdomain.com`, `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=lax`
  - `OTP_DEV_MODE=false`, `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` (web OTP SMS webhook mode) — mobile app ke liye alag config
  - `RESEND_API_KEY`, `EMAIL_FROM`, `CLOUDINARY_*`, `RAZORPAY_*`, `GOOGLE_MAPS_*`, `SMS_WEBHOOK_URL`/`SMS_WEBHOOK_TOKEN`
- **Razorpay webhook**: Razorpay Dashboard → Webhooks → URL `https://api.yourdomain.com/payments/webhook/razorpay`,
  events payment captured/failed/refund; webhook secret `.env` ke `RAZORPAY_WEBHOOK_SECRET` mein match ho.
- **Health check**: `GET https://api.yourdomain.com/health`

### Step 3 — Web apps deploy karein (Vercel)

Har app ke liye alag Vercel project (repo root = `ghar-ka-khana`):

| App | Root directory | Env vars |
| --- | --- | --- |
| Customer | `apps/customer-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |
| Seller | `apps/seller-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |
| Admin (Phase 4) | `apps/admin-web` | `API_GATEWAY_URL=https://api.yourdomain.com` |

- Vercel build: Install `pnpm install`, Build `pnpm --filter @ghar-ka-khana/<app> build` (workspace root detection on).
- Custom domains: `yourdomain.com` (customer), `seller.yourdomain.com`, `admin.yourdomain.com`.
- `NEXT_PUBLIC_API_BASE_URL` khali chhod dein (default `/api`), kyunki Next rewrite `/api/*` ko gateway par proxy karta hai.
- `NEXT_PUBLIC_GATEWAY_URL=https://api.yourdomain.com` (future socket realtime ke liye).
- Cookies cross-subdomain kaam karenge: `COOKIE_DOMAIN=.yourdomain.com` + gateway `CORS_ORIGINS` mein teeno origins.

### Step 4 — Deploy ke baad checklist

- [ ] `GET https://api.yourdomain.com/health` → 200
- [ ] Customer web par register → email OTP mail par aaya
- [ ] Seller web par register → KYC (live camera photos Cloudinary par upload) → admin approval
- [ ] Admin approve kare (admin dashboard Phase 4 mein; tab tak admin APIs/DB se)
- [ ] Seller kitchen ONLINE → customer ko 2 KM mein dikhe → order place → Razorpay/COD test

---

## 3) Teeno apps/roles mein login + OTP kaise kaam karega?

Auth flow sab roles ke liye same hai (`auth-service` + gateway):

**Register → mobile verify → email verify → role-specific onboarding → dashboard.**
Login POST `/auth/login` HTTP-only cookies set karta hai (`gkk_access_token` 15m, `gkk_refresh_token` 30d).
Refresh automatic rotate hota hai (single-use) aur logout session revoke karta hai.

### Customer (`apps/customer-web`, port 3000)

- `/register` (role `CUSTOMER`) → 2 OTP dispatch: mobile + email.
- `/verify` → pehle **mobile OTP** (`VERIFY_MOBILE`), phir **email OTP** (`VERIFY_EMAIL`).
- `/login` → email ya phone + password. Agar verify baaki ho to login error code (`PHONE_NOT_VERIFIED` / `EMAIL_NOT_VERIFIED`)
  ke saath `/verify` bheja jata hai.
- `/forgot-password` → email OTP se reset, reset ke baad sab sessions revoke.

### Seller (`apps/seller-web`, port 3001)

- `/register` (role `SELLER`) → same mobile + email OTP verification.
- Verify ke baad `nextStep = COMPLETE_SELLER_PROFILE` → dashboard KYC form dikhata hai.
- KYC submit → `PENDING` (admin approval wait) → approve hone par `APPROVED` → dishes + kitchen ONLINE →
  orders accept karna shuru.

### Admin (web-only — `apps/admin-web` Phase 4 mein banega)

- Auth APIs bilkul same hain: admin account `role: ADMIN` / `SUPER_ADMIN` ke saath login karega,
  email + mobile OTP verification same rahega. Admin dashboard `AuthGuard roles={['ADMIN','SUPER_ADMIN']}` use karega.
- Admin account kaise banega: Phase 4 mein admin seed script/CLI add hoga (ya DB mein user create karke
  role `ADMIN` set karke `/auth/login` + `/auth/otp/verify`).
- Tab tak admin actions gateway APIs se ho sakte hain (e.g. `POST /admin/sellers/:sellerId/decision`).

### Email OTP kahan aayega? (Resend)

- `.env` mein `RESEND_API_KEY=re_...` aur `EMAIL_FROM="Ghar Ka Khana <no-reply@your-verified-domain.com>"`.
- Resend dashboard mein apna domain verify karein (SPF/DKIM). Test mode mein `EMAIL_FROM` `onboarding@resend.dev`
  ho sakta hai (sirf apne Resend account ke email par deliver hota hai).
- Sahi config ke saath email OTP **sach mein mail inbox** par aata hai (`delivered: true`, `devOtp` nahi milta).
- Agar `RESEND_API_KEY` nahi hai/placeholder hai aur `OTP_DEV_MODE=true` (aur production nahi):
  backend log mein `[DEV EMAIL] ... otp=123456` aur UI par **devOtp** dikhta hai.

### Mobile OTP kahan aayega? (do modes)

1. **Web / server OTP mode (web apps ke liye recommended):**
   - `.env`: `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false`
   - `SMS_WEBHOOK_URL` set karein (MSG91/Twilio/Gupshup ka apna adapter endpoint jo `{phone, otp, purpose, message}`
     POST receive kare) + `SMS_WEBHOOK_TOKEN`.
   - Local dev mein `SMS_WEBHOOK_URL` khali rakhein + `OTP_DEV_MODE=true` → mobile OTP UI par `devOtp` ke roop mein dikhega
     (backend console log mein bhi).
2. **Firebase Phone Auth mode (mobile app ke liye):**
   - `FIREBASE_CLIENT_SIDE_PHONE_AUTH=true` (default)
   - Mobile app Firebase Phone Auth se ID token leta hai, phir `POST /auth/verify-phone/firebase`.
   - Web verify page abhi Firebase web phone auth implement nahi karta — isliye web par mode 1 use karein
     (warna page `requiresFirebase` notice dikhayega).

**Summary:** local dev mein sabse aasan — `OTP_DEV_MODE=true`, `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false`,
`RESEND_API_KEY` khali → dono OTP screen par `devOtp` se verify honge. Production mein email Resend se,
mobile SMS webhook (ya mobile app Firebase) se.

---

## Common problems

| Problem | Fix |
| --- | --- |
| `git` command not found | Full path use karein: `& "C:\Program Files\Git\cmd\git.exe"` |
| pnpm command not found | `$pnpm = "$env:APPDATA\npm\pnpm.cmd"; & $pnpm ...` |
| Live photo upload fail | `CLOUDINARY_*` keys check karein; `npm`/backend `auth-service` restart karein |
| Email OTP nahi aa raha | `RESEND_API_KEY` + verified `EMAIL_FROM`; dev mein `devOtp` UI/console se dekhein |
| Mobile OTP nahi aa raha | `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` + `SMS_WEBHOOK_URL` (prod) ya `OTP_DEV_MODE=true` (dev) |
| Cookies login ke baad save nahi ho rahe | Gateway `CORS_ORIGINS` mein app origin ho; production mein `COOKIE_SECURE=true`, `COOKIE_DOMAIN=.yourdomain.com` |
| 2 KM ke bahar kitchen nahi dikh raha | Seller KYC ka lat/lng customer location se 2 KM ke andar hona chahiye; kitchen `ONLINE` + `APPROVED` + dish `APPROVED` |
