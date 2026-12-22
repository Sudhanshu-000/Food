# Online Database Setup - Supabase Free Tier (Mumbai)

The project database runs on **Supabase PostgreSQL + PostGIS** with **Upstash Redis** for OTP,
sessions, rate limits and rider cache. A one-command setup script is available:

```powershell
pnpm db:online
```

The script:

1. Creates or updates the root `.env` (auto-generates local JWT/encryption secrets).
2. Creates a **free Supabase project** (`ghar-ka-khana`, region **Mumbai `ap-south-1`**).
3. Generates a database password and derives the pooler connection strings.
4. Saves `DATABASE_URL` (runtime pooler, port 6543) and `DIRECT_URL` (migration session pooler,
   port 5432) in `.env`.
5. Enables **PostGIS**.
6. Pushes the Prisma schema (`db:push`).
7. Applies geo triggers and GIST indexes (`db:geo`).
8. Seeds the admin user (`seed:admin`) and prints login credentials.

---

## Option A - Automated setup (about 2 minutes)

Supabase accounts belong to your email, so the automation needs a personal access token:

1. Open https://supabase.com/dashboard and **Sign up** (GitHub / Google / email; free, no credit card).
2. Open https://supabase.com/dashboard/account/tokens -> **Create legacy token** (not "Generate new
   token") -> name it `ghar-ka-khana` -> copy the `sbp_...` token.
   - The legacy token lets the script create a free organization and project.
   - If you already have an organization, a scoped **Organization -> Full access** token also works.
3. If the first run asks for an organization name, enter `Ghar Ka Khana` or let the script create one.

Then run in PowerShell:

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
$env:SUPABASE_ACCESS_TOKEN="sbp_paste_your_token_here"
pnpm db:online
```

> Use the token only for provisioning. Revoke it afterwards at
> https://supabase.com/dashboard/account/tokens. Never share it publicly or commit it.

The script takes about 2-5 minutes while the Supabase project starts. Note the admin
email/phone/password printed at the end.

### Option B - Manual setup

1. Open https://supabase.com/dashboard -> **New project**
   - Name: `ghar-ka-khana`
   - Database password: strong password (save it)
   - Region: **Mumbai (ap-south-1)**
   - Plan: **Free**
2. When ready, open **Connect** -> **Connection string** -> **ORMs** -> **Prisma**.
   Copy the transaction pooler (port `6543`) and session pooler (port `5432`) strings into root `.env`:

```env
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"
DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
```

> Do **not** add `&schema=public` or `?schema=public` to the URL; it hides PostGIS (`extensions`)
> and causes `type "geography" does not exist`. `pnpm db:apply` normalizes the URLs as well.

3. Enable PostGIS if needed: Supabase Dashboard -> **Database** -> **Extensions** -> search `postgis`
   -> **Enable**. The SQL script also attempts this.
4. Run:

```powershell
pnpm db:apply
```

`db:apply` = `db:postgis` -> `db:push` -> `db:geo` -> `seed:admin`.

---

## Free plan limits (Supabase)

| Item | Free tier |
| --- | --- |
| Database size | 500 MB |
| Projects | 2 active |
| Bandwidth / egress | 5 GB per month |
| PostGIS | Included |
| Credit card | Not required |
| Inactivity pause | Project pauses after 7 days without activity |

If the project pauses, data is preserved. Open the Supabase Dashboard, select the project and click
**Restore project**; it returns online in 1-2 minutes.

---

## Online Redis (Upstash Free - required for OTP/login)

Backend services use Redis for OTP, sessions, rate limiting and live rider cache. Upstash provides a
free Redis without a credit card:

1. Sign up at https://console.upstash.com.
2. **Create Database** -> name `ghar-ka-khana` -> region **Mumbai (ap-south-1)** or **Singapore**
   -> Free plan.
3. Open the database -> **Connect** tab:
   - **TCP URL (TLS)**: `rediss://default:...@...upstash.io:6379` -> root `.env` `REDIS_URL`.
   - **REST URL** and **REST TOKEN** -> `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.

```env
REDIS_URL="rediss://default:<password>@<host>.upstash.io:6379"
UPSTASH_REDIS_REST_URL="https://<host>.upstash.io"
UPSTASH_REDIS_REST_TOKEN="<token>"
```

> Auth/OTP endpoints fail until Redis is configured.

---

## Supabase MCP (optional, for future work)

The Pi agent supports a Supabase MCP server:

```powershell
pi mcp add supabase --url https://mcp.supabase.com/mcp
pi mcp login supabase   # one-time browser login
```

After login, new Pi sessions have `mcp__supabase__*` tools for project list, SQL queries,
migrations and logs. The `pnpm db:online` script remains faster for daily setup.

---

## Connecting from any machine

- The database is in Supabase cloud, so any PC/laptop with the same `DATABASE_URL` + `DIRECT_URL`
  in root `.env` can run `pnpm db:push`, `pnpm db:studio` and `pnpm dev` without local Postgres.
- To access backend APIs and web apps over the internet, deploy them (Render/Railway/Fly/Vercel
  free tiers). See `docs/remote-access-and-deploy.md`.
- Security: root `.env` is gitignored and never committed. Change the admin password after login
  (update `SUPER_ADMIN_PASSWORD` in `.env` and re-run `pnpm seed:admin`).

## Useful commands

```powershell
pnpm db:online          # Create/reuse Supabase project + .env + schema + PostGIS + admin seed
pnpm db:apply           # Apply schema + PostGIS + admin seed to configured .env
pnpm db:postgis         # Enable PostGIS only
pnpm db:push            # Push Prisma schema
pnpm db:geo             # Triggers + GIST indexes + discovery functions
pnpm seed:admin         # Create/update admin user
pnpm db:verify          # Check connection, tables, PostGIS and admin
pnpm db:studio          # Prisma Studio
pnpm --filter @ghar-ka-khana/database db:validate
```
