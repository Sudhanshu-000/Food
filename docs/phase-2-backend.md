# Phase 2 — Backend Microservices

All backend services are NestJS apps inside the Turborepo monorepo, sharing
`@ghar-ka-khana/database`, `@ghar-ka-khana/shared-types` and `@ghar-ka-khana/service-kit`.

## Services & ports

| Service | Port | Responsibility |
| --- | --- | --- |
| `api-gateway` | 8080 | Single public entrypoint: routing, CORS, JWT/RBAC, Redis rate limiting, Razorpay webhook passthrough (raw body), Socket.IO realtime (`/ws`), `/internal/broadcast` |
| `auth-service` | 4001 | Register/login (mobile OTP + email OTP or Google), refresh rotation via HTTP-only cookies, forgot/reset password, role profiles & KYC, admin user/seller/rider approvals |
| `location-service` | 4002 | 2 KM discovery via PostGIS, address book, rider location pings & nearby riders |
| `order-service` | 4003 | Seller catalog/dishes, order lifecycle, custom meal requests & bidding, delivery partner workflow, admin order/dishes/analytics, background sweeper |
| `payment-coupon-service` | 4004 | Razorpay orders/verify/webhook, wallet ledger, coupon engine, settlements/refunds, payouts, platform settings (pricing/COD) |
| `ui-config-service` | 4005 | Versioned SDUI configs with checksum + force update |

## Key flows

- **Order creation**: gateway → order-service → validates 2 KM radius, dish portions
  (atomic decrement), coupon dry-run (`/internal/coupons/validate`), pricing config
  (`/internal/pricing/config`), COD policy (`/internal/cod-eligibility`), then creates
  the order (WALLET debits via `/internal/wallets/debit`, RAZORPAY via
  `POST /payments/create-order`, COD marked PENDING) and consumes the coupon.
  Failures compensate stock, coupon and order atomically.
- **Seller approval**: seller accepts/rejects within `sellerResponseDeadline`
  (default 180s). Timeouts are swept every 60s by a Redis-leader-elected sweeper
  which restores stock, releases coupons and auto-refunds prepaid orders.
- **Delivery**: riders see unassigned orders within dispatch radius (5 KM), accept
  atomically, navigate with Google Maps URLs, and complete delivery with the 4-digit
  OTP. COD is captured on delivery; settlement/refund calls are idempotent.
- **Custom meals**: customer requests (30 min lead time, bidding window), sellers
  within 2 KM bid, customer accepts a bid which converts the request into an order
  with wallet/COD handling.
- **Realtime**: services push events through `POST /internal/broadcast` (internal
  token protected) to rooms `user:*`, `order:*`, `seller:*`, `riders:*`,
  `custom-meal:*`. Clients subscribe to `order:{id}` only after order-service
  authorization (`GET /internal/orders/:orderId/access`).
- **Privacy**: seller exact address is never included in customer views; seller
  views null the customer phone (`CALL_PERMISSIONS` matrix governs click-to-call).

## Local run

```powershell
# from ghar-ka-khana/
pnpm install
pnpm --filter @ghar-ka-khana/database db:generate
pnpm -r --filter "./packages/*" --filter "./services/*" build

# run each service (separate terminals) or use root turbo dev
pnpm --filter @ghar-ka-khana/api-gateway dev
pnpm --filter @ghar-ka-khana/auth-service dev
pnpm --filter @ghar-ka-khana/location-service dev
pnpm --filter @ghar-ka-khana/order-service dev
pnpm --filter @ghar-ka-khana/payment-coupon-service dev
pnpm --filter @ghar-ka-khana/ui-config-service dev
```

Environment variables are documented in `.env.example` (copy to `.env`).
