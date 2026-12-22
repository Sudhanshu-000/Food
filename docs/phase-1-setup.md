# Phase 1 — Setup, Database & Git Workflow

This document contains the exact terminal commands for Phase 1:

- **Part A** — create the `ghar-ka-khana` folder, initialise Turborepo + pnpm workspaces, initialise
  Git and create all branches (the canonical from-scratch path).
- **Part B** — install & apply the already-scaffolded Phase 1 files (database schema, PostGIS,
  shared types).
- **Part C** — commit and push Phase 1 to GitHub.

Commands are shown for **PowerShell (Windows)** and **bash (macOS/Linux)**. Pick one column and
run them **from the folder that will contain `ghar-ka-khana`**.

---

## 0. Prerequisites (one-time)

| Tool    | Required | Install                                                                 |
| ------- | -------- | ----------------------------------------------------------------------- |
| Node.js | ≥ 20.11  | https://nodejs.org (or `nvm install 20`)                                |
| pnpm    | ≥ 9      | `corepack enable` then `corepack prepare pnpm@9.15.0 --activate`        |
| Git     | any      | https://git-scm.com/downloads                                           |

Verify:

```bash
node --version    # v20.x or newer
pnpm --version    # 9.x
git --version
```

> If `git` / `pnpm` are "not recognized", open a **new** terminal after installing them, or run
> the commands from "Git Bash".

---

## Part A — Create the project, Turborepo & branches

### A.1 Create the root folder (already done if you have the scaffold)

**PowerShell**

```powershell
cd D:\web-and-android-with-ios
mkdir ghar-ka-khana
cd ghar-ka-khana
```

**bash**

```bash
cd ~/projects            # or wherever you keep code
mkdir ghar-ka-khana
cd ghar-ka-khana
```

### A.2 Initialise Turborepo

`create-turbo` normally scaffolds example apps. To start from a clean root we create the minimal
Turborepo workspace manually (identical to what `create-turbo` generates, minus sample apps):

**PowerShell**

```powershell
npx --yes create-turbo@latest . --manager pnpm --example basic
# When prompted about a non-empty directory, choose to continue.
# Then remove the starter apps (Phase 1 only ships packages/):
Remove-Item -Recurse -Force apps, packages -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force apps, services, packages, docs | Out-Null
```

**bash**

```bash
npx --yes create-turbo@latest . --manager pnpm --example basic
rm -rf apps packages
mkdir -p apps services packages docs
```

> If you already have the Phase 1 scaffold (this repository), **skip A.2** — `package.json`,
> `pnpm-workspace.yaml`, `turbo.json` and `tsconfig.base.json` are already in place and correct.

### A.3 Initialise Git and create all branches

**PowerShell**

```powershell
git init -b main
git add .
git commit -m "chore: bootstrap turborepo monorepo"

# develop branch
git checkout -b dev

# feature branches (all created from dev)
git branch feat/database
git branch feat/backend
git branch feat/admin-web
git branch feat/web-apps
git branch feat/mobile-app

# start working on Phase 1
git checkout feat/database
```

**bash**

```bash
git init -b main
git add .
git commit -m "chore: bootstrap turborepo monorepo"

git checkout -b dev
git branch feat/database
git branch feat/backend
git branch feat/admin-web
git branch feat/web-apps
git branch feat/mobile-app
git checkout feat/database
```

Branch model:

```
main ──●────────────────────────●────────────► (releases)
        \                      /
dev ─────●──●──●──●──●────────●──────────────► (integration)
          \  \  \  \  \
           │  │  │  │  └── feat/mobile-app     (Phase 5)
           │  │  │  └───── feat/web-apps       (Phase 3)
           │  │  └──────── feat/admin-web      (Phase 4)
           │  └─────────── feat/backend        (Phase 2)
           └────────────── feat/database       (Phase 1 · current)
```

### A.4 Connect to GitHub

```powershell
# Create an EMPTY repo named ghar-ka-khana on github.com first (no README/.gitignore), then:
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/ghar-ka-khana.git
git push -u origin main
git push -u origin dev
git push -u origin feat/database feat/backend feat/admin-web feat/web-apps feat/mobile-app
```

---

## Part B — Install & apply Phase 1 (already-scaffolded files)

These are the files this phase delivers:

```
ghar-ka-khana/
├── package.json                       # root scripts + turbo/prettier/typescript
├── pnpm-workspace.yaml                # apps/*, services/*, packages/*
├── turbo.json                         # task pipeline
├── tsconfig.base.json                 # shared strict TS config
├── .env.example                       # every key, grouped & labelled
├── .gitignore / .editorconfig / .prettierrc.json / .nvmrc
├── README.md
├── docs/phase-1-setup.md
└── packages/
    ├── database/
    │   ├── package.json
    │   ├── tsconfig.json
    │   ├── prisma/
    │   │   ├── schema.prisma          # 23 models, 25 enums, PostGIS columns
    │   │   └── sql/
    │   │       ├── 01_postgis_extension.sql
    │   │       └── 02_geo_triggers_and_indexes.sql
    │   └── src/
    │       ├── index.ts
    │       ├── client.ts
    │       ├── constants.ts
    │       └── geo.ts                 # privacy-safe 2 km discovery helpers
    └── shared-types/
        ├── package.json
        ├── tsconfig.json
        └── src/                       # enums, auth, seller, order, payment, coupon,
            ...                          ui-config, support, common + index
```

### B.1 Install dependencies

```bash
cd ghar-ka-khana
pnpm install
```

### B.2 Configure environment

```powershell
Copy-Item .env.example .env
# then edit .env and fill in real credentials
notepad .env
```

```bash
cp .env.example .env
nano .env
```

Minimum required to validate the schema: `DATABASE_URL` and `DIRECT_URL` (dummy values are fine
for `prisma validate` / `prisma generate`; a real Postgres/PostGIS is needed for migrations).

Generate the secrets you must not invent by hand:

```bash
node -e "console.log('JWT_ACCESS_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log('HASH_PEPPER=' + require('crypto').randomBytes(24).toString('hex'))"
```

### B.3 Validate & generate Prisma client

```bash
pnpm db:validate
pnpm db:generate
```

### B.4 Create tables & apply PostGIS

With a real database in `.env` (Supabase or local `postgis/postgis:16-3.4`):

```bash
# Create the initial migration and apply it
pnpm --filter @ghar-ka-khana/database db:migrate -- --name init

# Apply PostGIS extension + sync triggers + GIST indexes + discovery functions
pnpm db:geo
```

On an existing environment (staging/production):

```bash
pnpm db:migrate:deploy
pnpm db:geo
```

### B.5 Local PostGIS (optional, free)

```bash
docker run --name gkk-postgis \
  -e POSTGRES_USER=gkk -e POSTGRES_PASSWORD=gkk -e POSTGRES_DB=ghar_ka_khana \
  -p 5432:5432 -d postgis/postgis:16-3.4
```

Then set in `.env`:

```env
DATABASE_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana?schema=public"
DIRECT_URL="postgresql://gkk:gkk@localhost:5432/ghar_ka_khana?schema=public"
```

### B.6 Verify everything compiles

```bash
pnpm --filter @ghar-ka-khana/shared-types build
pnpm --filter @ghar-ka-khana/database build
pnpm typecheck
```

---

## Part C — Commit & push Phase 1

You are on `feat/database`. Commit the Phase 1 work:

**PowerShell**

```powershell
cd D:\web-and-android-with-ios\ghar-ka-khana
git checkout feat/database

git status

git add package.json pnpm-workspace.yaml turbo.json tsconfig.base.json `
  .gitignore .editorconfig .prettierrc.json .prettierignore .nvmrc `
  .env.example README.md docs/phase-1-setup.md `
  packages/database/package.json packages/database/tsconfig.json `
  packages/database/prisma/schema.prisma `
  packages/database/prisma/sql/01_postgis_extension.sql `
  packages/database/prisma/sql/02_geo_triggers_and_indexes.sql `
  packages/database/src/index.ts packages/database/src/client.ts `
  packages/database/src/constants.ts packages/database/src/geo.ts `
  packages/shared-types/package.json packages/shared-types/tsconfig.json `
  packages/shared-types/src

git commit -m "feat(database): add Prisma+PostGIS schema, geo helpers, shared-types contracts and env template"

git push -u origin feat/database
```

**bash**

```bash
cd ~/projects/ghar-ka-khana
git checkout feat/database
git status

git add package.json pnpm-workspace.yaml turbo.json tsconfig.base.json \
  .gitignore .editorconfig .prettierrc.json .prettierignore .nvmrc \
  .env.example README.md docs/phase-1-setup.md \
  packages/database/package.json packages/database/tsconfig.json \
  packages/database/prisma/schema.prisma \
  packages/database/prisma/sql/01_postgis_extension.sql \
  packages/database/prisma/sql/02_geo_triggers_and_indexes.sql \
  packages/database/src \
  packages/shared-types/package.json packages/shared-types/tsconfig.json \
  packages/shared-types/src

git commit -m "feat(database): add Prisma+PostGIS schema, geo helpers, shared-types contracts and env template"

git push -u origin feat/database
```

> Quick alternative once the remote exists: `git add -A && git commit -m "..." && git push -u origin feat/database`
> — `.gitignore` guarantees `.env` and `node_modules` are never staged (double-check with `git status`).

### Optional: merge Phase 1 into `dev`

```bash
git checkout dev
git merge --no-ff feat/database -m "merge: phase 1 database + shared types"
git push -u origin dev
```

**Stop here.** Phase 2 (API gateway + auth / location / order / payment-coupon / ui-config
microservices) starts on `feat/backend` after confirmation.
