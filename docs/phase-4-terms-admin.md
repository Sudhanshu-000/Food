# Phase 4 — Terms & Conditions Gate + Admin Master Dashboard

Phase 4 mein humne **teeno apps** (customer-web, seller-web, admin-web) ke liye
OTP verification ke baad **Terms & Conditions acceptance** step add kiya, aur
admin panel se **har role ke T&C content ko customize** karne ki poori system
banayi. Customer ke liye Terms ke baad **profile step** compulsory hai.

---

## 1. Naya Onboarding Flow (sab roles ke liye)

```
Register / Login
   │
   ▼
VERIFY_MOBILE  →  VERIFY_EMAIL  →  ACCEPT_TERMS  →  role-specific step
                                                   │
              ┌────────────────────────────────────┼────────────────────────────┐
              ▼                                    ▼                            ▼
   CUSTOMER: COMPLETE_CUSTOMER_PROFILE      SELLER: COMPLETE_SELLER_PROFILE   DELIVERY: COMPLETE_DELIVERY_PROFILE
              │                                    │                            │
              ▼                                    ▼                            ▼
            DONE                         WAIT_FOR_ADMIN_APPROVAL → DONE   WAIT_FOR_ADMIN_APPROVAL → DONE
```

- `nextStep` ab `ACCEPT_TERMS` return karta hai jab tak user us role ke
  **active T&C version** ko accept nahi kar leta.
- T&C accept karne ke baad:
  - **Customer** → customer profile step (`name`, `dietaryPreference`, optional
    `gender`, `dateOfBirth`, `preferredLanguage`) → `PUT /auth/customer/profile`
    → `DONE`.
  - **Seller** → kitchen KYC form (existing) → admin approval wait.
  - **Delivery partner** → rider KYC form (mobile app mein Phase 5) → admin approval wait.
  - **Admin / Super Admin** → seedha dashboard (Terms accept karne ke baad).
- Agar admin koi **naya T&C version publish** karta hai, to us audience ke sabhi
  users ko next login/refresh par dobara accept karna hoga.

---

## 2. Backend changes

### Database (`packages/database/prisma/schema.prisma`)

- Naya enum: `TermsAudience { CUSTOMER SELLER DELIVERY_PARTNER ADMIN }`
- Naya model `LegalDocument` (`legal_documents`):
  - `id`, `audience`, `version`, `title`, `summary`, `content`, `isActive`,
    `effectiveAt`, `publishedById`, timestamps
  - `@@unique([audience, version])`
- Naya model `TermsAcceptance` (`terms_acceptances`):
  - `id`, `userId`, `documentId`, `audience`, `version`, `acceptedAt`,
    `ipAddress`, `userAgent`
  - `@@unique([userId, audience, version])`
- `CustomerProfile.profileCompletedAt DateTime?` — customer profile step complete
  hone par set hota hai.

### Shared types (`packages/shared-types/src/legal.ts`)

- Zod schemas: `publishLegalDocumentSchema`, `acceptTermsSchema`,
  `adminLegalListQuerySchema`, `legalAudienceParamSchema`, `upsertCustomerProfileSchema`, etc.
- Constants: `TERMS_AUDIENCES`, `TERMS_AUDIENCE_LABELS`, `CUSTOMER_DIETARY_PREFERENCES`,
  `CUSTOMER_GENDERS`, `termsAudienceForRole(role)`.
- `AuthSessionResponse.nextStep` union mein `ACCEPT_TERMS` aur
  `COMPLETE_CUSTOMER_PROFILE` add hua.

### auth-service

- `src/legal/legal.defaults.ts` — har audience ke liye default Hinglish T&C
  markdown content (`ensureDefaults()` app start par create karta hai).
- `src/legal/legal.service.ts`
  - `termsStatus(userId)` / `getTermsForUser(userId, audience)`
  - `acceptTerms(userId, input, meta)` — version mismatch par
    `TERMS_VERSION_CHANGED` error; audience role se match hona zaroori.
  - `publishDocument(adminId, input)` — transaction mein purana active doc
    deactivate + `version = max + 1` naya doc create.
  - `activateDocument(documentId)` — rollback / kisi purane version ko wapas active karna.
- Endpoints:
  - `GET /legal/terms/:audience` — logged-in user apne audience ka active doc +
    `accepted / acceptedVersion / acceptedAt / needsAcceptance`.
  - `POST /legal/terms/accept` — `{ audience, version }`, IP + user-agent store karta hai.
  - `PUT /auth/customer/profile` — customer profile complete karta hai
    (`profileCompletedAt` set).
  - Admin:
    - `GET /admin/legal-documents?audience=CUSTOMER` — history + acceptance counts.
    - `POST /admin/legal-documents` — naya version publish.
    - `POST /admin/legal-documents/:documentId/activate` — version activate.
    - `GET /admin/legal-documents/audiences` — audiences + labels.
- `auth.service.ts`: `nextStepFor()` async ho gaya, order:
  `VERIFY_MOBILE → VERIFY_EMAIL → ACCEPT_TERMS → role logic`. `getMe` response
  mein `terms` block bhi aata hai.

### api-gateway

Naye routes `services/api-gateway/src/routes.ts` mein add hue:
`PUT /auth/customer/profile`, `GET /legal/terms/:audience`,
`POST /legal/terms/accept`, aur sabhi `/admin/legal-documents*` routes
(`ADMIN`/`SUPER_ADMIN` only).

---

## 3. Shared Web Kit (`packages/web-kit`)

- `src/terms.tsx` — shared `<TermsAcceptance audience="..." onDone={...} />`
  component: active T&C fetch karta hai, markdown/plain content dikhata hai,
  checkbox ke baad `POST /legal/terms/accept` karta hai, `refreshMe()` call
  karta hai aur next step callback deta hai.
- `format.ts`:
  - `nextStepLabel` mein `ACCEPT_TERMS` + `COMPLETE_CUSTOMER_PROFILE` labels.
  - `postAuthPath(step, identifier?)` — `VERIFY_*` → `/verify?step=...`,
    `ACCEPT_TERMS` → `/terms`, warna `/dashboard`.
- `auth.tsx`: `MeResponse.terms` typed.

---

## 4. Web Apps

### customer-web (port 3000)

- `/terms` page — customer T&C acceptance gate.
- `/dashboard` — agar `nextStep === 'ACCEPT_TERMS'` ho to `/terms` par redirect;
  agar `COMPLETE_CUSTOMER_PROFILE` ho to `<CustomerOnboarding />` dikhata hai
  (naam, dietary preference, optional gender/DOB, language). Submit →
  `PUT /auth/customer/profile` → dashboard tabs.
- `/login` + `/verify` ab `postAuthPath()` use karte hain.

### seller-web (port 3001)

- `/terms` page — seller T&C gate (shared component).
- `/dashboard` — `ACCEPT_TERMS` par `/terms` redirect; Terms ke baad existing
  KYC / kitchen dashboard flow.
- `/login` + `/verify` `postAuthPath()` use karte hain.

### admin-web (port 3002) — naya app

Master dashboard with tabs:

| Tab | Kya karta hai |
| --- | --- |
| **Overview** | Orders, revenue, commission, AOV, pending approvals, users, 7-day chart |
| **Terms & Conditions** | Har audience (Customer / Seller / Delivery Partner / Admin) ka active T&C edit karein, **Publish new version**, version history dekhein aur purana version **Activate** (rollback) karein |
| **Users** | Sabhi roles search/filter, suspend/activate, admin password reset |
| **Sellers / Kitchens** | KYC queue, approve / reject / suspend / reinstate (reason ke saath) |
| **Delivery partners** | Rider KYC queue, approve / reject / suspend / reinstate |
| **Dishes** | Dish approval queue, reject reason, out-of-stock, archive |
| **Orders** | Sabhi orders filter/search, support se confirm/cancel/deliver/refund |
| **Coupons** | Platform coupons create, activate/deactivate, delete |
| **Payouts** | Seller/rider payout requests approve / reject / mark paid (UTR) |
| **Platform settings** | commission %, delivery fee slabs, COD on/off + disabled pincodes, rider base fee, seller response timeout, support phone |

Admin auth flow bhi same hai: `/login` → `/verify` (agar pending) → `/terms`
(admin T&C accept) → `/dashboard`.

---

## 5. Admin Account Seed

Admin panel mein login karne ke liye ek ADMIN user seed karein:

```powershell
# root .env mein chahiye (optional, defaults neeche diye hain):
# ADMIN_EMAIL=admin@gharkakhana.local
# ADMIN_PHONE=9000000001
# ADMIN_PASSWORD=Admin@12345
# ADMIN_NAME=Ghar Ka Khana Admin

pnpm seed:admin
```

Script: `services/auth-service/src/scripts/seed-admin.ts` — user create ya update
karta hai `role: ADMIN`, `status: ACTIVE`, verified email/phone aur bcrypt password
hash ke saath. Ye idempotent hai (dobara chalane par password update kar deta hai).

Default login:
- URL: `http://localhost:3002/login`
- Email: `admin@gharkakhana.local`
- Mobile: `9000000001`
- Password: `Admin@12345`

---

## 6. Database Apply Karna (zaroori)

Schema mein naye models add hue hain, isliye DB par apply karein:

```powershell
pnpm install
pnpm --filter @ghar-ka-khana/database build
pnpm db:push        # dev / Supabase ke liye
pnpm db:geo         # PostGIS triggers + indexes
pnpm seed:admin
```

Production ke liye `prisma migrate dev --name phase4_terms_and_admin` se migration
banayein aur deploy par `pnpm db:migrate:deploy && pnpm db:geo` chalayein.

---

## 7. Run Commands

```powershell
# 1) Saare backend services (root se)
pnpm dev

# 2) Web apps (alag terminals)
pnpm --filter @ghar-ka-khana/customer-web dev   # http://localhost:3000
pnpm --filter @ghar-ka-khana/seller-web dev     # http://localhost:3001
pnpm --filter @ghar-ka-khana/admin-web dev      # http://localhost:3002
```

> Web apps `/api/*` ko Next.js rewrite ke through API gateway
> (`API_GATEWAY_URL`, default `http://127.0.0.1:8080`) par bhejte hain, isliye
> HTTP-only auth cookies same-origin rehti hain.
> `.env` / `apps/*/.env.local` mein `API_GATEWAY_URL` aur
> `NEXT_PUBLIC_GATEWAY_URL` set karein.

---

## 8. Phase 4 Verification

- `pnpm turbo typecheck` → **17/17 successful**
- `pnpm --filter @ghar-ka-khana/customer-web build` → ✅ 10 routes
- `pnpm --filter @ghar-ka-khana/seller-web build` → ✅ 10 routes
- `pnpm --filter @ghar-ka-khana/admin-web build` → ✅ 9 routes

---

## 9. Aage Kya (Phase 5)

- Mobile app (`feat/mobile-app`, Expo + Expo Router): role-based Customer /
  Seller / Delivery UI.
- Mobile mein bhi T&C gate (`ACCEPT_TERMS`) + customer profile step + rider KYC
  form (delivery-boy T&C already backend/admin se ready hai).
- Live camera capture only (no gallery) mobile mein.
