# Phase 3 - Web Apps (`feat/web-apps`)

Phase 3 added the customer web app, the seller (home chef) web app, and the shared `web-kit`
package. A delivery partner web app (`apps/delivery-web`, port 3003) was added later alongside
Phase 4.

## What was built

### 1. `packages/web-kit` - shared web client kit

| File | Purpose |
| --- | --- |
| `src/api.ts` | `apiFetch` / `api.get/post/patch/put/delete` - gateway calls with credentials (HTTP-only cookies), envelope unwrapping, `ApiError`, `errorMessage()` |
| `src/auth.tsx` | `AuthProvider` + `useAuth()` - `/auth/me` + silent `/auth/refresh` bootstrap, `login`, `register`, `verifyOtp`, `sendOtp`, `logout`, `refreshMe` |
| `src/ui.tsx` | Tailwind UI primitives - `Logo`, `Button`, `Input`, `Textarea`, `Select`, `Field`, `Card`, `Alert`, `Badge`, `Spinner`, `FullPageLoader`, `AuthGuard` (role-based) |
| `src/live-photo.tsx` | `LiveCameraCapture` (getUserMedia, no gallery/file picker) + signed Cloudinary upload (`POST /auth/photos/sign`) |
| `src/razorpay.ts` | Razorpay Checkout script loader + `openRazorpayCheckout()` |
| `src/terms.tsx` | Shared `TermsAcceptance` component |
| `src/format.ts` | INR/date/distance formatting, `nextStepLabel`, `postAuthPath`, order status labels and tones |
| `src/socket.ts` | `createGatewaySocket()` (Socket.IO at gateway `/ws`; web apps currently use polling) |

**Important backend fix:** Cloudinary signed uploads require `context` in the signature request.
`PhotoUploadSignature` (shared-types) and `auth-service/src/profile/photo-signature.service.ts`
include it.

### 2. `apps/customer-web` (port 3000)

Pages:
- `/` - landing page
- `/login` - email or mobile + password login; unverified accounts are sent to `/verify`
- `/register` - customer signup (`role: CUSTOMER`), email + mobile OTP dispatch
- `/verify` - sequential mobile OTP -> email OTP verification, resend cooldown, dev OTP display
- `/forgot-password` - password reset via email OTP
- `/terms` - customer Terms & Conditions acceptance gate
- `/dashboard` - `AuthGuard role="CUSTOMER"` with onboarding gate and tabs:
  - **Kitchens** - browser GPS or manual lat/lng -> `GET /location/sellers/nearby` (hard-capped 2 KM),
    seller cards (distance, rating, prep time), seller panel with dishes, cart, address and
    COD/WALLET/RAZORPAY checkout
  - **My orders** - `GET /orders` (20s polling), status, pricing breakdown, delivery OTP, cancel eligible orders
  - **Profile** - account info, verification status, wallet balance

### 3. `apps/seller-web` (port 3001)

Pages: `/`, `/login`, `/register` (`role: SELLER`), `/verify`, `/forgot-password`, `/terms`, `/dashboard`.

Seller dashboard (`AuthGuard role="SELLER"`) gating:
1. **Verification pending** -> link to `/verify`
2. **Suspended** -> suspension notice
3. **No profile / REJECTED** -> Kitchen KYC form:
   - Live camera photos (`KITCHEN_HYGIENE`, `SELLER_PROFILE`, `GOVT_ID`, `FSSAI_CERTIFICATE`)
   - Kitchen details + private address + "Use my location" GPS + prep time + hours + daily limit
   - `POST /auth/seller/kyc`; resubmission with rejection reason supported
4. **PENDING approval** -> submitted profile summary + "Check status" (`refreshMe`)
5. **APPROVED** -> three tabs:
   - **Orders** (`GET /sellers/me/orders`, 20s polling) - Accept/Reject pending orders,
     `Start preparing`, `Mark ready for pickup`, cancel order; customer address/phone remain private
     (area/city only); rider phone click-to-call allowed
   - **Menu & dishes** - filter/search, new dish form with live-camera dish photo (`DISH_IMAGE`),
     portions daily update (`PATCH /sellers/me/dishes/:dishId/portions`), archive dish
   - **Kitchen** - ONLINE/OFFLINE toggle (`PATCH /sellers/me/kitchen-status`), profile summary,
     wallet balance, trust & safety notes

All web apps use Next.js `rewrites()` to proxy `/api/:path*` to `API_GATEWAY_URL` (default
`http://127.0.0.1:8080`) so HTTP-only auth cookies remain same-origin.

## Local run

```powershell
# repo root: D:\web-and-android-with-ios\ghar-ka-khana
$pnpm = "$env:APPDATA\npm\pnpm.cmd"

# 1) Backend services (separate terminals or background)
& $pnpm --filter @ghar-ka-khana/auth-service dev
& $pnpm --filter @ghar-ka-khana/location-service dev
& $pnpm --filter @ghar-ka-khana/order-service dev
& $pnpm --filter @ghar-ka-khana/payment-coupon-service dev
& $pnpm --filter @ghar-ka-khana/ui-config-service dev
& $pnpm --filter @ghar-ka-khana/api-gateway dev

# 2) Web apps
& $pnpm --filter @ghar-ka-khana/customer-web dev   # http://localhost:3000
& $pnpm --filter @ghar-ka-khana/seller-web dev     # http://localhost:3001
& $pnpm --filter @ghar-ka-khana/admin-web dev      # http://localhost:3002
& $pnpm --filter @ghar-ka-khana/delivery-web dev   # http://localhost:3003
```

## Verification status

- Per-package typechecks pass for all apps, services and packages.
- Production builds pass for customer-web, seller-web, admin-web and delivery-web.

## Env keys (root `.env`)

`DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
`ENCRYPTION_KEY`, `HASH_PEPPER`, `INTERNAL_SERVICE_TOKEN`, `CLOUDINARY_*`, `RESEND_API_KEY`,
`EMAIL_FROM`, `FIREBASE_CLIENT_SIDE_PHONE_AUTH=false` (web), `OTP_DEV_MODE=true`, `CORS_ORIGINS`.

Full steps are in `docs/setup-guide.md`.

## Next

- Phase 5: `apps/mobile` (Expo + Expo Router, role-based Customer / Seller / Delivery UI).
