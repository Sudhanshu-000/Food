#!/usr/bin/env node
/**
 * Normalizes Supabase connection URLs in root .env:
 *  - DIRECT_URL must use session pooler port 5432 (not 6543 transaction pooler)
 *  - removes Prisma's ?schema=public / &schema=public because it forces
 *    search_path=public and hides the PostGIS `extensions` schema
 *    (geography / ST_* functions live there).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(repoRoot, '.env');
if (!existsSync(envPath)) process.exit(0);

function stripSchemaParam(url) {
  if (!url) return url;
  let next = url;
  if (/[?&]schema=public&/.test(next)) {
    next = next.replace(/([?&])schema=public&/, '$1');
  }
  next = next.replace(/[?&]schema=public$/, '');
  return next;
}

const before = readFileSync(envPath, 'utf8');
let changed = false;
const after = before.replace(
  /^((?:DATABASE_URL|DIRECT_URL)=")([^"]+)(")$/gm,
  (match, prefix, url, suffix, offset, whole) => {
    void match;
    const key = /^DATABASE_URL/.test(whole.slice(offset))
      ? 'DATABASE_URL'
      : /^DIRECT_URL/.test(whole.slice(offset))
        ? 'DIRECT_URL'
        : '';
    let next = stripSchemaParam(url);
    if (key === 'DIRECT_URL' && /:6543\//.test(next)) {
      next = next.replace(':6543/', ':5432/');
    }
    if (next !== url) changed = true;
    return `${prefix}${next}${suffix}`;
  },
);

if (changed) {
  writeFileSync(envPath, after, 'utf8');
  console.log('🔧 .env URLs normalize kiye (DIRECT_URL session pooler 5432, schema=public hataya).');
}
