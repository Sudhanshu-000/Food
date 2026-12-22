# Phase 3 — Web Apps (`feat/web-apps`)

Is phase mein humne **customer web app** aur **seller (home chef) web app** banaye, saath mein ek shared
`web-kit` package jo dono apps (aur aage admin-web) use karenge.

## Kya bana?

### 1. `packages/web-kit` — shared web client kit

| File | Kaam |
| --- | --- |
| `src/api.ts` | `apiFetch` / `api.get/post/patch/put/delete` — credentials (HTTP-only cookies) ke saath gateway call, envelope unwrap, `ApiError`, `errorMessage()` |
| `src/auth.tsx` | `AuthProvider` + `useAuth()` — `/auth/me` + silent `/auth/refresh` bootstrap, `login`, `register`, `verifyOtp`, `sendOtp`, `logout`, `refreshMe` |
| `src/ui.tsx` | Tailwind UI primitives — `Logo`, `Button`, `Input`, `Textarea`, `Select`, `Field`, `Card`, `Alert`, `Badge`, `Spinner`, `AuthGuard` (role-based) |
| `src/live-photo.tsx` | `LiveCameraCapture` (getUserMedia, no gallery/file picker) + signed Cloudinary upload (`POST /auth/photos/sign`) |
| `src/razorpay.ts` | Razorpay Checkout script loader + `openRazorpayCheckout()` |
| `src/format.ts` | INR/date/distance formatting, order status labels & tones |
| `src/socket.ts` | `createGatewaySocket()` (Socket.IO gateway ke `/ws` par; abhi web apps polling use karte hain) |

**Important backend fix:** Cloudinary signed upload mein `context` bhi bhejna zaroori tha, warna signature
mismatch hota. Isliye `PhotoUploadSignature` (shared-types) aur `auth-service/src/profile/photo-signature.service.ts`
mein `context` add kiya gaya.

### 2. `apps/customer-web` (port 3000)

Pages:
- `/` — landing page
- `/login` — email ya mobile + password login; unverified account ko `/verify` bhejta hai
- `/register` — customer signup (`role: CUSTOMER`), email + mobile OTP dispatch
- `/verify` — mobile OTP → email OTP sequential verification, resend cooldown, dev OTP display
- `/forgot-password` — email OTP se password reset
- `/dashboard` — `AuthGuard role="CUSTOMER"` ke andar 3 tabs:
  - **Kitchens** — browser GPS ya manual lat/lng → `GET /location/sellers/nearby` (hard-capped 2 KM), seller cards (distance label, rating, prep time), seller panel mein dishes + cart + address + COD/WALLET/RAZORPAY checkout
  - **My orders** — `GET /orders` (20s polling), status, pricing breakdown, delivery OTP, cancel eligible orders
  - **Profile** — account info, verification status, wallet balance

### 3. `apps/seller-web` (port 3001)

Pages: `/`, `/login`, `/register` (`role: SELLER`), `/verify`, `/forgot-password`, `/dashboard`.

Seller dashboard (`AuthGuard role="SELLER"`) gating:
1. **Verification pending** → verify page link
2. **Suspended** → suspension notice
3. **No profile / REJECTED** → Kitchen KYC form:
   - Live camera photos (`KITCHEN_HYGIENE`, `SELLER_PROFILE`, `GOVT_ID`, `FSSAI_CERTIFICATE`)
   - Kitchen details + private address + "Use my location" GPS + prep time + hours + daily limit
   - `POST /auth/seller/kyc`, rejection reason ke saath resubmit supported
4. **PENDING approval** → submitted profile summary + "Check status" (`refreshMe`)
5. **APPROVED** → 3 tabs:
   - **Orders** (`GET /sellers/me/orders`, 20s polling) — Accept/Reject pending orders, `Start preparing`,
     `Mark ready for pickup`, cancel order; customer address/phone private rehta hai (sirf area/city);
     rider ka phone click-to-call allowed
   - **Menu & dishes** — filter/search, new dish form with live-camera dish photo (`DISH_IMAGE`),
     portions daily update (`PATCH /sellers/me/dishes/:dishId/portions`), archive dish
   - **Kitchen** — ONLINE/OFFLINE toggle (`PATCH /sellers/me/kitchen-status`), profile summary,
     wallet balance, trust & safety notes

Dono apps Next.js `rewrites()` se `/api/:path*` ko `API_GATEWAY_URL` (default `http://127.0.0.1:8080`)
par proxy karte hain — isse HTTP-only auth cookies same-origin rehte hain.

## Local run

```powershell
# repo root: D:\web-and-android-with-ios\ghar-ka-khana
$pnpm = "$env:APPDATA\npm\pnpm.cmd"

# 1) Backend services (alag terminals ya background)
& $pnpm --filter @ghar-ka-khana/auth-service dev
& $pnpm --filter @ghar-ka-khana/location-service dev
& $pnpm --filter @ghar-ka-khana/order-service dev
& $pnpm --filter @ghar-ka-khana/payment-coupon-service dev
& $pnpm --filter @ghar-ka-khana/ui-config-service dev
& $pnpm --filter @ghar-ka-khana/api-gateway dev

# 2) Web apps
& $pnpm --filter @ghar-ka-khana/customer-web dev   # http://localhost:3000
& $pnpm --filter @ghar-ka-khana/seller-web dev     # http://localhost:3001
```

## Verification status

- `pnpm turbo typecheck` → **16/16 tasks successful**
- `pnpm --filter @ghar-ka-khana/customer-web build` → ✅ (9 routes)
- `pnpm --filter @ghar-ka-khana/seller-web build` → ✅ (9 routes)

## Env keys (root `.env`)

`DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`,
`HASH_PEPPER`, `INTERNAL_SERVICE_TOKEN`, `CLOUDINARY_*`, `RESEND_API_KEY`, `EMAIL_FROM`,
`FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` (web dev ke liye), `OTP_DEV_MODE=true`, `CORS_ORIGINS`.

Full steps `docs/setup-guide.md` mein hain.

## Next

- Phase 4: `apps/admin-web` (admin login same auth APIs, master dashboard, approvals, SDUI, payouts, orders, users)
- Phase 5: `apps/mobile-app` (Expo — Customer / Seller / Delivery role-based UI)
