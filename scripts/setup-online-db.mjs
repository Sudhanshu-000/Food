#!/usr/bin/env node
/**
 * Ghar Ka Khana — online database setup (Supabase free tier).
 *
 * Usage:
 *   A) Fully automatic (needs a Supabase Personal Access Token):
 *        PowerShell: $env:SUPABASE_ACCESS_TOKEN="sbp_..."; pnpm db:online
 *      Creates a free project (Mumbai / ap-south-1 by default) if needed,
 *      fetches pooler credentials, writes root .env, then applies Prisma
 *      schema + PostGIS triggers/indexes + admin seed.
 *
 *   B) Manual (project already created in Supabase dashboard):
 *      Put DATABASE_URL (transaction pooler 6543) + DIRECT_URL (session 5432)
 *      in root .env, then run: pnpm db:apply
 *
 * Options:
 *   --no-apply        Only provision project + write .env (skip schema/seed)
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = path.join(ROOT, '.env');
const EXAMPLE_PATH = path.join(ROOT, '.env.example');
const API_BASE = 'https://api.supabase.com/v1';
const flags = new Set(process.argv.slice(2));
const skipApply = flags.has('--no-apply');

const log = (...parts) => console.log(...parts);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(message) {
  console.error(`\n❌ ${message}`);
  process.exit(1);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readEnvValue(content, key) {
  const match = content.match(new RegExp(`^${escapeRegex(key)}=(.*)$`, 'm'));
  if (!match) return undefined;
  let value = match[1].trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value;
}

function setEnvValue(content, key, value) {
  const line = `${key}="${String(value).replace(/"/g, '\\"')}"`;
  const pattern = new RegExp(`^${escapeRegex(key)}=.*$`, 'm');
  if (pattern.test(content)) return content.replace(pattern, line);
  return `${content}${content.endsWith('\n') ? '' : '\n'}${line}\n`;
}

function isPlaceholder(value) {
  if (!value) return true;
  return /replace_with|change_me|YOUR_|your_|PROJECT_REF|YOUR_DB_PASSWORD|your-region|your_cloud/i.test(
    value,
  );
}

function isRealPostgresUrl(value) {
  return (
    typeof value === 'string' &&
    /^postgres(ql)?:\/\//i.test(value) &&
    !/YOUR_DB_PASSWORD|PROJECT_REF|replace_with|your_|YOUR_/i.test(value)
  );
}

function stripPublicSchemaParam(url) {
  if (typeof url !== 'string') return url;
  return url.replace(/[?&]schema=public(?=&|$)/g, (match, offset, whole) => {
    void offset;
    void whole;
    return match.startsWith('?') ? '?' : '';
  }).replace(/\?$/, '');
}

async function supabaseFetch(token, pathname, options = {}) {
  const response = await fetch(`${API_BASE}${pathname}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const detail = typeof data === 'string' ? data : JSON.stringify(data);
    if (response.status === 401) {
      fail('Supabase token invalid ya expire ho gaya. Naya token banayein: https://supabase.com/dashboard/account/tokens');
    }
    fail(`Supabase API error ${response.status} (${pathname}): ${detail}`);
  }
  return data;
}

function generateDbPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(randomBytes(24))
    .map((byte) => alphabet[byte % alphabet.length])
    .join('');
}

async function provisionSupabase(token, envFile) {
  const projectName =
    process.env.SUPABASE_PROJECT_NAME || envFile('SUPABASE_PROJECT_NAME') || 'ghar-ka-khana';
  const region = process.env.SUPABASE_REGION || envFile('SUPABASE_REGION') || 'ap-south-1';
  let ref = process.env.SUPABASE_PROJECT_REF || envFile('SUPABASE_PROJECT_REF');
  let dbPass = process.env.SUPABASE_DB_PASSWORD || envFile('SUPABASE_DB_PASSWORD');

  if (ref) {
    log(`♻️  Existing Supabase project ref use ho raha hai: ${ref}`);
  } else {
    const projects = await supabaseFetch(token, '/projects');
    const existing = (Array.isArray(projects) ? projects : []).find(
      (project) => project.name === projectName,
    );
    if (existing?.ref) {
      ref = existing.ref;
      log(`♻️  Supabase project "${projectName}" pehle se hai — use kar rahe hain (${ref}).`);
    } else {
      const organizations = await supabaseFetch(token, '/organizations');
      let orgSlug =
        process.env.SUPABASE_ORG_SLUG ||
        envFile('SUPABASE_ORG_SLUG') ||
        (Array.isArray(organizations) ? organizations[0]?.slug : undefined);
      if (!orgSlug) {
        const orgName =
          process.env.SUPABASE_ORG_NAME || envFile('SUPABASE_ORG_NAME') || 'Ghar Ka Khana';
        log(`🏢 Koi organization nahi mila — free organization "${orgName}" create kar rahe hain...`);
        const createdOrg = await supabaseFetch(token, '/organizations', {
          method: 'POST',
          body: JSON.stringify({ name: orgName }),
        });
        orgSlug = createdOrg?.slug;
      }
      if (!orgSlug) {
        fail(
          'Supabase organization create nahi hua. Dashboard me free organization banayein ya SUPABASE_ORG_SLUG set karein.',
        );
      }
      if (!dbPass) {
        dbPass = generateDbPassword();
        log('🔑 Naya strong DB password generate kiya (root .env me save hoga).');
      }
      log(`🚀 Free Supabase project create ho raha hai: "${projectName}" (${region})...`);
      const created = await supabaseFetch(token, '/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: projectName,
          organization_slug: orgSlug,
          region,
          db_pass: dbPass,
        }),
      });
      ref = created?.ref || created?.id;
      if (!ref) fail('Project create response me ref nahi mila.');
      log(`📦 Project ref: ${ref}`);
    }
  }

  if (!dbPass) {
    fail(
      'Existing project ka database password chahiye. Supabase Dashboard > Project Settings > Database me password reset karke root .env me SUPABASE_DB_PASSWORD=... daalein, phir dobara chalayein.',
    );
  }

  log('⏳ Supabase project ready hone ka wait (2–5 min lag sakte hain)...');
  let project = null;
  for (let attempt = 0; attempt < 120; attempt += 1) {
    project = await supabaseFetch(token, `/projects/${ref}`);
    if (project?.status === 'ACTIVE_HEALTHY') break;
    if (['INIT_FAILED', 'REMOVED', 'INACTIVE'].includes(project?.status)) {
      fail(`Project ready nahi hua (status: ${project?.status}). Dashboard check karein.`);
    }
    if (attempt % 6 === 0) log(`   status: ${project?.status ?? 'UNKNOWN'} ...`);
    await sleep(5000);
  }
  if (project?.status !== 'ACTIVE_HEALTHY') {
    fail(
      `Project abhi "${project?.status}" hai. Thodi der baad root .env ke saath "pnpm db:apply" chalayein.`,
    );
  }

  const poolerResponse = await supabaseFetch(token, `/projects/${ref}/config/database/pooler`);
  const poolerList = Array.isArray(poolerResponse)
    ? poolerResponse
    : poolerResponse
      ? [poolerResponse]
      : [];
  const primary = poolerList.filter(
    (item) => !item.database_type || item.database_type === 'PRIMARY',
  );
  const transaction =
    primary.find((item) => item.pool_mode === 'transaction') ?? primary[0] ?? null;
  if (!transaction) fail('Database pooler config nahi mila.');
  const session =
    primary.find((item) => item.pool_mode === 'session') ??
    primary.find((item) => item !== transaction) ??
    null;

  const encode = encodeURIComponent;
  const dbName = transaction.db_name || 'postgres';
  const password = encode(dbPass);
  const databaseUrl = `postgresql://${encode(transaction.db_user)}:${password}@${transaction.db_host}:${
    transaction.db_port || 6543
  }/${dbName}?pgbouncer=true&connection_limit=1`;
  const directUrl = `postgresql://${encode(session?.db_user || transaction.db_user)}:${password}@${
    session?.db_host || transaction.db_host
  }:${session?.db_port || 5432}/${session?.db_name || dbName}`;

  return { ref, databaseUrl, directUrl, dbPass };
}

function run(command, commandArgs, extraEnv = {}) {
  log(`\n▶ ${command} ${commandArgs.join(' ')}`);
  const result = spawnSync(command, commandArgs, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
  if (result.error) fail(`Command start nahi hua: ${command} (${result.error.message})`);
  if (result.status !== 0) {
    fail(`Command fail ho gaya: ${command} ${commandArgs.join(' ')} (exit ${result.status})`);
  }
}

function printManualGuide() {
  log(`
Online database setup ke 2 tarike:

A) AUTOMATIC (recommended — Supabase Personal Access Token)
   1. https://supabase.com/dashboard par ek free account banayein (GitHub/email se 1 min).
   2. https://supabase.com/dashboard/account/tokens -> "Generate new token" -> copy karein (sbp_...).
   3. PowerShell me chalayein:
        $env:SUPABASE_ACCESS_TOKEN="sbp_..."
        pnpm db:online
      Script khud free project (Mumbai region) banayega, root .env me connection strings
      likhega, PostGIS enable karega, schema push karega aur admin seed karega.

B) MANUAL (Supabase dashboard se project banakar)
   1. https://supabase.com/dashboard -> New project -> region "Mumbai (ap-south-1)" ->
      database password set karein.
   2. Project -> Connect -> Connection string -> ORMs -> Prisma (ya Session/Transaction pooler).
      root .env me ye 2 lines paste karein (schema=public hata kar):
        DATABASE_URL="postgresql://postgres.<ref>:<pass>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"
        DIRECT_URL="postgresql://postgres.<ref>:<pass>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
   3. Phir chalayein:
        pnpm db:apply
`);
}

async function main() {
  if (!existsSync(ENV_PATH)) {
    copyFileSync(EXAMPLE_PATH, ENV_PATH);
    log('📝 root .env banaya gaya (.env.example se copy).');
  }

  let envContent = readFileSync(ENV_PATH, 'utf8');
  const envFile = (key) => readEnvValue(envContent, key);

  const secretGenerators = [
    ['JWT_ACCESS_SECRET', () => randomBytes(32).toString('hex')],
    ['JWT_REFRESH_SECRET', () => randomBytes(32).toString('hex')],
    ['ENCRYPTION_KEY', () => randomBytes(32).toString('base64')],
    ['HASH_PEPPER', () => randomBytes(32).toString('hex')],
    ['INTERNAL_SERVICE_TOKEN', () => randomBytes(32).toString('hex')],
  ];
  const generatedSecrets = [];
  for (const [key, generate] of secretGenerators) {
    if (isPlaceholder(envFile(key))) {
      envContent = setEnvValue(envContent, key, generate());
      generatedSecrets.push(key);
    }
  }
  if (generatedSecrets.length > 0) {
    log(`🔐 Local secrets generate kiye: ${generatedSecrets.join(', ')}`);
  }

  const currentAdminPassword = envFile('SUPER_ADMIN_PASSWORD');
  if (isPlaceholder(currentAdminPassword) || currentAdminPassword === 'ChangeMe@12345') {
    const freshPassword = `Gkk@${randomBytes(6).toString('hex')}`;
    envContent = setEnvValue(envContent, 'SUPER_ADMIN_PASSWORD', freshPassword);
    if (envFile('ADMIN_PASSWORD')) {
      envContent = setEnvValue(envContent, 'ADMIN_PASSWORD', freshPassword);
    }
    log('🔐 Admin password generate kiya (seed script chalte waqt print hoga).');
  }

  let databaseUrl = envFile('DATABASE_URL');
  let directUrl = envFile('DIRECT_URL');
  let projectRef = envFile('SUPABASE_PROJECT_REF');
  const token = (process.env.SUPABASE_ACCESS_TOKEN || envFile('SUPABASE_ACCESS_TOKEN') || '').trim();

  if (isRealPostgresUrl(databaseUrl) && isRealPostgresUrl(directUrl)) {
    if (/:6543\//.test(directUrl)) {
      directUrl = directUrl.replace(':6543/', ':5432/');
      log('🔧 DIRECT_URL ko session pooler port 5432 par set kiya.');
    }
    databaseUrl = stripPublicSchemaParam(databaseUrl);
    directUrl = stripPublicSchemaParam(directUrl);
    log('🗄️  root .env me database URLs pehle se hain — unhi ko use kar rahe hain.');
  } else if (token) {
    if (
      !token.startsWith('sbp_') ||
      /yahan|paste|placeholder|your_token|example/i.test(token) ||
      token.length < 20
    ) {
      fail(
        'SUPABASE_ACCESS_TOKEN placeholder ya adhura lag raha hai. Supabase Access Tokens page se asli token copy karein (sbp_... wala lamba token) aur usi PowerShell window me daal kar dobara "pnpm db:online" chalayein.',
      );
    }
    const provisioned = await provisionSupabase(token, envFile);
    databaseUrl = provisioned.databaseUrl;
    directUrl = provisioned.directUrl;
    projectRef = provisioned.ref;
    if (provisioned.dbPass) {
      envContent = setEnvValue(envContent, 'SUPABASE_DB_PASSWORD', provisioned.dbPass);
    }
  } else {
    writeFileSync(ENV_PATH, envContent, 'utf8');
    printManualGuide();
    process.exit(1);
  }

  envContent = setEnvValue(envContent, 'DATABASE_URL', databaseUrl);
  envContent = setEnvValue(envContent, 'DIRECT_URL', directUrl);
  if (projectRef) envContent = setEnvValue(envContent, 'SUPABASE_PROJECT_REF', projectRef);
  writeFileSync(ENV_PATH, envContent, 'utf8');
  log('💾 root .env me DATABASE_URL + DIRECT_URL save ho gaye.');

  if (isPlaceholder(readEnvValue(envContent, 'REDIS_URL'))) {
    log(
      '\n⚠️  REDIS_URL abhi placeholder hai. Backend services (OTP/login) ke liye Upstash free Redis banayein: https://upstash.com -> Redis -> copy REDIS_URL (rediss://...) root .env me daalein.',
    );
  }

  if (skipApply) {
    log('\n✅ .env ready. Ab chalayein: pnpm db:apply');
    return;
  }

  log('\n🛠️  Step 1/4: PostGIS extension enable...');
  run('pnpm', ['db:postgis']);

  log('\n🛠️  Step 2/4: Prisma schema push...');
  run('pnpm', ['db:push']);

  log('\n🛠️  Step 3/4: Geo triggers + GIST indexes...');
  run('pnpm', ['db:geo']);

  log('\n👤 Step 4/4: Admin user seed...');
  run('pnpm', ['seed:admin']);

  log(`
🎉 Online database ready hai!

Agle steps:
  1. Upstash Redis free banayein aur root .env me REDIS_URL + UPSTASH_REDIS_REST_URL/TOKEN daalein.
  2. Backend chalayein: pnpm dev
  3. Web apps chalayein: customer-web (3000), seller-web (3001), admin-web (3002)
  4. Seed script ne jo admin email/phone/password print kiya hai usse admin-web me login karein.
`);
}

main().catch((error) => {
  console.error(`\n❌ ${error?.message ?? error}`);
  process.exit(1);
});
