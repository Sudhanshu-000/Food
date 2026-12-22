#!/usr/bin/env node
/**
 * Runs a .sql file against the DIRECT_URL (session pooler / direct connection).
 * `prisma db execute` uses the runtime DATABASE_URL (transaction pooler) when
 * given --schema, which can hang on DDL/extension statements with Supabase.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(pkgRoot, '..', '..');
const envPath = path.join(repoRoot, '.env');
const sqlRelative = process.argv[2];

if (!sqlRelative) {
  console.error('Usage: node scripts/run-sql.mjs <sql-file>');
  process.exit(1);
}

function readEnvValue(content, key) {
  const match = content.match(new RegExp(`^${key}=(.*)$`, 'm'));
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

const envContent = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
const url =
  process.env.DIRECT_URL ||
  readEnvValue(envContent, 'DIRECT_URL') ||
  process.env.DATABASE_URL ||
  readEnvValue(envContent, 'DATABASE_URL');

if (!url) {
  console.error('DATABASE_URL / DIRECT_URL root .env me nahi mila.');
  process.exit(1);
}
if (/:6543\//.test(url)) {
  console.warn('⚠️  DIRECT_URL port 6543 (transaction pooler) par hai — SQL DDL ke liye 5432 use karein.');
}

const sqlFile = path.resolve(pkgRoot, sqlRelative);
if (!existsSync(sqlFile)) {
  console.error(`SQL file nahi mili: ${sqlFile}`);
  process.exit(1);
}

const prismaJs = path.join(pkgRoot, 'node_modules', 'prisma', 'build', 'index.js');
const args = ['db', 'execute', '--file', sqlFile, '--url', url];
const result = existsSync(prismaJs)
  ? spawnSync(process.execPath, [prismaJs, ...args], { cwd: pkgRoot, stdio: 'inherit' })
  : spawnSync(process.platform === 'win32' ? 'prisma.cmd' : 'prisma', args, {
      cwd: pkgRoot,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });

if (result.error) {
  console.error(`Prisma execute start nahi hua: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
