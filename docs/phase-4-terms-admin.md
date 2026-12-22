# Phase 4 - Terms & Conditions Gate + Admin Master Dashboard

Phase 4 added a mandatory **Terms & Conditions acceptance** step after OTP verification for every
role, a complete admin system for editing and versioning legal copy, the admin master dashboard, the
customer profile onboarding step, and the delivery partner web app.

## 1. New onboarding flow (all roles)

```
Register / Login
   |
   v
VERIFY_MOBILE -> VERIFY_EMAIL -> ACCEPT_TERMS -> role-specific step
                                                   |
        +------------------------------------------+---------------------------+
        v                                          v                           v
CUSTOMER: COMPLETE_CUSTOMER_PROFILE    SELLER: COMPLETE_SELLER_PROFILE   DELIVERY: COMPLETE_DELIVERY_PROFILE
        |                                          |                           |
        v                                          v                           v
       DONE                           WAIT_FOR_ADMIN_APPROVAL -> DONE   WAIT_FOR_ADMIN_APPROVAL -> DONE
```

- `nextStep` returns `ACCEPT_TERMS` until the user accepts the active T&C version for their role.
- After T&C acceptance:
  - **Customer** -> customer profile step (`name`, `dietaryPreference`, optional `gender`,
    `dateOfBirth`, `preferredLanguage`) -> `PUT /auth/customer/profile` -> `DONE`.
  - **Seller** -> kitchen KYC form -> admin approval wait.
  - **Delivery partner** -> rider KYC form -> admin approval wait.
  - **Admin / Super Admin** -> dashboard directly after Terms acceptance.
- When an admin publishes a **new T&C version**, all users of that audience must accept it again
  on next login/refresh.

## 2. Backend changes

### Database (`packages/database/prisma/schema.prisma`)

- New enum: `TermsAudience { CUSTOMER SELLER DELIVERY_PARTNER ADMIN }`
- New model `LegalDocument` (`legal_documents`):
  `id`, `audience`, `version`, `title`, `summary`, `content`, `isActive`, `effectiveAt`,
  `publishedById`, timestamps; `@@unique([audience, version])`
- New model `TermsAcceptance` (`terms_acceptances`):
  `id`, `userId`, `documentId`, `audience`, `version`, `acceptedAt`, `ipAddress`, `userAgent`;
  `@@unique([userId, audience, version])`
- `CustomerProfile.profileCompletedAt DateTime?` - set when customer profile onboarding completes.

### Shared types (`packages/shared-types/src/legal.ts`)

- Zod schemas: `publishLegalDocumentSchema`, `acceptTermsSchema`, `adminLegalListQuerySchema`,
  `legalAudienceParamSchema`, `upsertCustomerProfileSchema`, etc.
- Constants: `TERMS_AUDIENCES`, `TERMS_AUDIENCE_LABELS`, `CUSTOMER_DIETARY_PREFERENCES`,
  `CUSTOMER_GENDERS`, `termsAudienceForRole(role)`.
- `AuthSessionResponse.nextStep` includes `ACCEPT_TERMS` and `COMPLETE_CUSTOMER_PROFILE`.

### auth-service

- `src/legal/legal.defaults.ts` - default English T&C markdown content per audience;
  `ensureDefaults()` creates them at startup.
- `src/legal/legal.service.ts`
  - `termsStatus(userId)` / `getTermsForUser(userId, audience)`
  - `acceptTerms(userId, input, meta)` - version mismatch returns `TERMS_VERSION_CHANGED`;
    audience must match the user's role.
  - `publishDocument(adminId, input)` - deactivates the old active document and creates a new
    version (`max + 1`) in a transaction.
  - `activateDocument(documentId)` - rollback/reactivate an older version.
- Endpoints:
  - `GET /legal/terms/:audience` - active document plus `accepted`, `acceptedVersion`,
    `acceptedAt`, `needsAcceptance` for the logged-in user.
  - `POST /legal/terms/accept` - `{ audience, version }`; stores IP and user agent.
  - `PUT /auth/customer/profile` - completes customer profile (`profileCompletedAt` set).
  - Admin legal endpoints:
    - `GET /admin/legal-documents?audience=CUSTOMER` - history and acceptance counts.
    - `POST /admin/legal-documents` - publish a new version.
    - `POST /admin/legal-documents/:documentId/activate` - activate a version.
    - `GET /admin/legal-documents/audiences` - audiences and labels.
- `auth.service.ts`: `nextStepFor()` is async and follows
  `VERIFY_MOBILE -> VERIFY_EMAIL -> ACCEPT_TERMS -> role logic`. `getMe` includes a `terms` block.

### Admin user and operation endpoints (auth-service)

- Users: `GET /admin/users`, `POST /admin/users` (create any role except `SUPER_ADMIN`),
  `PATCH /admin/users/:userId`, `POST /admin/users/:userId/reset-password`.
- Sellers: `GET /admin/sellers`, `POST /admin/sellers/:sellerId/decision`
  (`APPROVE`, `REJECT`, `SUSPEND`, `REINSTATE`),
  `PATCH /admin/sellers/:sellerId/kitchen-status` (`{ kitchenStatus: 'ONLINE' | 'OFFLINE' }`;
  only approved kitchens can go online).
- Delivery partners: `GET /admin/deliveries`,
  `POST /admin/deliveries/:deliveryProfileId/decision`,
  `PATCH /admin/deliveries/:deliveryProfileId/online-status` (`{ isOnline: boolean }`; only approved
  riders can go online).

### order-service admin endpoints

- `GET /admin/orders`, `GET /admin/orders/:orderId`,
  `POST /admin/orders/:orderId/status` (state-machine validated with reason requirements),
  `POST /admin/orders/:orderId/assign-rider` (admin can assign an approved rider).
- `GET /admin/dishes`, `POST /admin/dishes/:dishId/decision`,
  `GET /admin/analytics/overview`, `GET /admin/riders/nearby`.

### payment-coupon-service admin endpoints

- Coupons CRUD, payout decision, platform settings (`PUT /admin/settings/:key`).

### api-gateway

Routes in `services/api-gateway/src/routes.ts` include `PUT /auth/customer/profile`,
`GET /legal/terms/:audience`, `POST /legal/terms/accept`, all `/admin/legal-documents*` routes, and
the admin user/seller/delivery/order/coupon/payout/settings routes (`ADMIN`/`SUPER_ADMIN` only).

## 3. Shared Web Kit (`packages/web-kit`)

- `src/terms.tsx` - shared `<TermsAcceptance audience="..." onDone={...} />`: fetches the active
  T&C, renders content, posts acceptance after the checkbox, calls `refreshMe()` and passes the
  next step to the callback.
- `format.ts`: `nextStepLabel` labels for `ACCEPT_TERMS` and `COMPLETE_CUSTOMER_PROFILE`;
  `postAuthPath(step, identifier?)` maps `VERIFY_*` -> `/verify?step=...`, `ACCEPT_TERMS` ->
  `/terms`, otherwise `/dashboard`.
- `auth.tsx`: typed `MeResponse.terms`.

## 4. Web Apps

### customer-web (port 3000)

- `/terms` - customer T&C acceptance gate.
- `/dashboard` - redirects to `/terms` when `nextStep === 'ACCEPT_TERMS'`; shows
  `<CustomerOnboarding />` when `COMPLETE_CUSTOMER_PROFILE` (name, dietary preference, optional
  gender/DOB, language). Submit -> `PUT /auth/customer/profile` -> dashboard tabs.
- `/login` and `/verify` use `postAuthPath()`.

### seller-web (port 3001)

- `/terms` - seller T&C gate (shared component).
- `/dashboard` - `/terms` redirect on `ACCEPT_TERMS`; after Terms, existing KYC/kitchen dashboard flow.
- `/login` and `/verify` use `postAuthPath()`.

### delivery-web (port 3003)

- Same auth/T&C flow for `DELIVERY_PARTNER`, rider KYC form with live camera photos
  (`RIDER_PROFILE`, `RIDER_LICENSE`, `RIDER_GOVT_ID`), dashboard with online toggle, location
  pings, available/active/history orders, delivery OTP completion.

### admin-web (port 3002)

Master dashboard tabs:

| Tab | Function |
| --- | --- |
| **Overview** | Orders, revenue, commission, AOV, pending approvals, users, 7-day chart |
| **Terms & Conditions** | Edit active T&C per audience, **Publish new version**, view version history, **Activate** old version (rollback) |
| **Users** | Search/filter all roles, suspend/activate, reset password, add/edit any user |
| **Sellers / Kitchens** | KYC queue, approve/reject/suspend/reinstate with reason, switch kitchen online/offline |
| **Delivery partners** | Rider KYC queue, approve/reject/suspend/reinstate, switch rider online/offline |
| **Dishes** | Dish approval queue, reject reason, out-of-stock, archive |
| **Orders** | Filter/search all orders, support status transitions with reason, assign rider, cancel order |
| **Coupons** | Create/activate/deactivate/delete platform coupons |
| **Payouts** | Approve/reject/mark paid (UTR) seller/rider payout requests |
| **Platform settings** | Commission %, delivery fee slabs, COD on/off + disabled pincodes, rider base fee, seller response timeout, support phone |

Admin auth flow: `/login` -> `/verify` (if pending) -> `/terms` -> `/dashboard`.

## 5. Admin account seed

```powershell
# Root .env values used by the seed script:
# SUPER_ADMIN_EMAIL=admin@gharkakhana.local
# SUPER_ADMIN_PHONE=9999999999
# SUPER_ADMIN_PASSWORD=<strong password>
# SUPER_ADMIN_NAME=Ghar Ka Khana Admin

pnpm seed:admin
```

`services/auth-service/src/scripts/seed-admin.ts` creates or updates a user with `role: ADMIN`,
`status: ACTIVE`, verified email/phone and bcrypt password hash. It is idempotent.

## 6. Database apply

```powershell
pnpm install
pnpm --filter @ghar-ka-khana/database build
pnpm db:apply
pnpm legal:sync
```

For production, generate migrations with `prisma migrate dev` and deploy with
`pnpm db:migrate:deploy && pnpm db:geo`.

## 7. Run commands

```powershell
# 1) All backend services (from repo root)
pnpm dev

# 2) Web apps (separate terminals)
pnpm --filter @ghar-ka-khana/customer-web dev   # http://localhost:3000
pnpm --filter @ghar-ka-khana/seller-web dev     # http://localhost:3001
pnpm --filter @ghar-ka-khana/admin-web dev      # http://localhost:3002
pnpm --filter @ghar-ka-khana/delivery-web dev   # http://localhost:3003
```

Web apps proxy `/api/*` through Next.js rewrite to the API gateway (`API_GATEWAY_URL`, default
`http://127.0.0.1:8080`) so HTTP-only auth cookies remain same-origin. Set `API_GATEWAY_URL` and
`NEXT_PUBLIC_GATEWAY_URL` in `.env` or `apps/*/.env.local` as needed.

## 8. Verification

- Per-package typechecks pass for all workspace packages.
- Production builds pass for customer-web, seller-web, admin-web and delivery-web.
- Admin login and the admin create/update user flow were verified end-to-end.

## 9. Next (Phase 5)

- Mobile app in `apps/mobile` (Expo + Expo Router): role-based Customer / Seller / Delivery UI.
- T&C gate (`ACCEPT_TERMS`) + customer profile step + rider KYC in mobile.
- Live camera capture only (no gallery) in mobile, GPS permissions, realtime tracking and calling.
