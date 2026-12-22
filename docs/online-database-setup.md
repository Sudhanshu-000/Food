# Online Database Setup — Supabase Free Tier (Mumbai)

Is project ka database **Supabase PostgreSQL + PostGIS** par chalta hai. Ab humne
database ko online karne ke liye ek **one-command setup script** bana diya hai:

```powershell
pnpm db:online
```

Ye script:
1. Root `.env` banati/update karti hai (local JWT/encryption secrets auto-generate).
2. Supabase par **free project** banati hai (`ghar-ka-khana`, region **Mumbai `ap-south-1`**).
3. Database password generate karke pooler connection strings nikaalti hai.
4. `.env` me `DATABASE_URL` (runtime pooler, port 6543) + `DIRECT_URL` (migration session pooler, port 5432) save karti hai.
5. **PostGIS** enable karti hai.
6. Prisma schema push karti hai (`db:push`).
7. Geo triggers + GIST indexes lagati hai (`db:geo`).
8. Admin user seed karti hai (`seed:admin`) aur login credentials print karti hai.

---

## Kya ek cheez aapko karni hogi (2 minute)

Supabase account aapke naam/email ka hota hai, isliye **account login main aapke
bina nahi kar sakta**. Bas ek baar free account banayein aur ek token copy karein:

1. https://supabase.com/dashboard kholें → **Sign up** (GitHub / Google / email — free, **credit card nahi chahiye**).
2. https://supabase.com/dashboard/account/tokens kholें → **Create legacy token** (regular "Generate new token" nahi) → naam `ghar-ka-khana` → copy karein (`sbp_...` se shuru hota hai).
   - Legacy token isliye ki script naya free organization + project dono khud bana sake.
   - Agar organization pehle se dashboard me bana hua hai to **Organization → Full access** wala scoped token bhi chalega.
3. First time organization banane ko kahe to naam `Ghar Ka Khana` daal dein (free plan default) — ya script khud bhi bana legi.

Phir PowerShell me:

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
$env:SUPABASE_ACCESS_TOKEN="sbp_yahan_apna_token_paste_karein"
pnpm db:online
```

> Token sirf project banane ke liye use hota hai. Kaam hone ke baad
> https://supabase.com/dashboard/account/tokens se **Revoke** kar sakte hain.
> Token kisi ke saath publicly share na karein (haan, aap chahein to mujhe bhej
> sakte hain, main script chala dunga — phir turant revoke kar dein).

Script 2–5 minute leti hai (Supabase project start hone ka wait). End me admin
login email/phone/password print karega — use note kar lein.

---

## Option B — Manual (agar token nahi dena chahte)

1. https://supabase.com/dashboard → **New project**
   - Name: `ghar-ka-khana`
   - Database Password: strong password set karein (yaad rakhein)
   - Region: **Mumbai (ap-south-1)**
   - Plan: **Free**
2. Project ready hone ke baad: **Connect** (top bar) → **Connection string** → **ORMs** → **Prisma**.
   Aapko do strings milengi (Transaction pooler port `6543` aur Session pooler port `5432`).
   Root `.env` me paste karein:

```env
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"
DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
```

> Note: URL me `&schema=public` / `?schema=public` **na lagayein** — usse PostGIS
> (`extensions` schema) chhup jata hai aur `type "geography" does not exist` error
> aata hai. `pnpm db:apply` khud bhi inhe normalize kar deta hai.

3. PostGIS enable karein (agar error aaye): Supabase Dashboard → **Database** → **Extensions** → `postgis` search → **Enable**. (Script/SQL bhi try karta hai.)
4. Ab chalayein:

```powershell
pnpm db:apply
```

`db:apply` = `db:postgis` → `db:push` → `db:geo` → `seed:admin`.

---

## Free plan limits (Supabase)

| Cheez | Free tier |
| --- | --- |
| Database size | 500 MB |
| Projects | 2 active |
| Bandwidth / egress | 5 GB / month |
| PostGIS | ✅ Included |
| Credit card | ❌ Nahi chahiye |
| Inactivity pause | ⚠️ 7 din koi activity nahi to project pause ho jata hai |

**Pause hone par kya karein?** Data safe rehta hai. Supabase Dashboard → project
par **Restore project** click karein, 1–2 min me wapas online ho jata hai. Regular
use karte rahein to pause nahi hoga.

---

## Redis bhi online karein (Upstash Free — zaroori for OTP/Login)

Backend services OTP, sessions, rate limiting aur live rider cache ke liye Redis
use karti hain. Local machine par Redis nahi hai, isliye **Upstash free Redis**
banayein (credit card nahi chahiye):

1. https://console.upstash.com → Sign up (GitHub/Google/email).
2. **Create Database** → Name `ghar-ka-khana` → Region **Mumbai (ap-south-1)** ya **Singapore** → Free plan.
3. Database kholें → **Connect** tab:
   - **TCP URL** (TLS): `rediss://default:...@...upstash.io:6379` → root `.env` me `REDIS_URL` me daalein.
   - **REST URL** + **REST TOKEN** → `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` me daalein.

Root `.env` me:

```env
REDIS_URL="rediss://default:<password>@<host>.upstash.io:6379"
UPSTASH_REDIS_REST_URL="https://<host>.upstash.io"
UPSTASH_REDIS_REST_TOKEN="<token>"
```

> Jab tak Redis set nahi hota, `pnpm dev` par auth/OTP endpoints error denge.

---

## MCP se Supabase connect (future ke liye)

Pi me Supabase MCP server add kar diya gaya hai:

```powershell
pi mcp add supabase --url https://mcp.supabase.com/mcp
pi mcp login supabase   # ek baar browser me Supabase login karna hoga
```

Login ke baad Pi ke naye session me `mcp__supabase__*` tools available honge
(project list, SQL query, migrations, logs, etc.). OAuth login bhi aapke browser
se hi complete hoga kyunki wo aapke Supabase account se juda hai. Daily setup ke
liye upar wala `pnpm db:online` script zyada fast hai.

---

## Kahin se bhi connect kaise karein?

- **Database:** Supabase cloud par hai, isliye kisi bhi PC/laptop se root `.env`
  me wahi `DATABASE_URL` + `DIRECT_URL` rakh kar `pnpm db:push`, `pnpm db:studio`,
  `pnpm dev` sab kaam karega — local Postgres ki zaroorat nahi.
- **Backend APIs/web apps ko bhi internet se access karna ho** (sirf localhost se
  nahi), to unhe deploy karna padega (Render/Railway/Fly/Vercel free tier).
  Wo Phase 6 (deployment) ka kaam hai — DB ab ready rahega.
- **Security:** root `.env` `.gitignore` me hai, kabhi GitHub par commit nahi hoga.
  Admin login ke baad password change kar lein (`SUPER_ADMIN_PASSWORD` root `.env`
  me badal kar `pnpm seed:admin` dobara chala sakte hain).

---

## Useful Commands

```powershell
pnpm db:online          # Supabase project create/reuse + .env + schema + PostGIS + admin seed
pnpm db:apply           # Already configured .env par schema + PostGIS + admin seed apply
pnpm db:postgis         # Sirf PostGIS enable
pnpm db:push            # Prisma schema push
pnpm db:geo             # Triggers + GIST indexes + discovery functions
pnpm seed:admin         # Admin user create/update
pnpm db:verify          # Online DB connection + tables + PostGIS + admin check
pnpm db:studio          # Online DB browser UI
pnpm --filter @ghar-ka-khana/database db:validate
```
