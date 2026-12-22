#!/usr/bin/env node
/**
 * Publishes the current English legal defaults as a new active version whenever
 * the live database still holds older copy (for example Hinglish seed rows).
 *
 * Safe to re-run: if the active version already matches the defaults, nothing
 * is changed. Previous versions stay in the database as inactive history.
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadRootEnv() {
  const envPath = path.join(repoRoot, '.env');
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    let value = line.slice(idx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) process.env[key] = value;
  }
}

loadRootEnv();

const { PrismaClient } = require(path.join(repoRoot, 'packages', 'database', 'dist', 'index.js'));
const { DEFAULT_LEGAL_DOCUMENTS } = require(
  path.join(repoRoot, 'services', 'auth-service', 'dist', 'legal', 'legal.defaults.js'),
);

const prisma = new PrismaClient();

async function main() {
  let changed = 0;
  for (const doc of DEFAULT_LEGAL_DOCUMENTS) {
    const latest = await prisma.legalDocument.findFirst({
      where: { audience: doc.audience },
      orderBy: { version: 'desc' },
      select: { id: true, version: true, title: true, summary: true, content: true, isActive: true },
    });

    if (!latest) {
      await prisma.legalDocument.create({
        data: {
          audience: doc.audience,
          version: 1,
          title: doc.title,
          summary: doc.summary,
          content: doc.content,
          isActive: true,
        },
      });
      console.log(`${doc.audience}: created v1 (English defaults)`);
      changed += 1;
      continue;
    }

    if (
      latest.isActive &&
      latest.title === doc.title &&
      (latest.summary ?? null) === (doc.summary ?? null) &&
      latest.content === doc.content
    ) {
      console.log(`${doc.audience}: v${latest.version} already up to date`);
      continue;
    }

    const nextVersion = latest.version + 1;
    await prisma.$transaction(async (tx) => {
      await tx.legalDocument.updateMany({
        where: { audience: doc.audience, isActive: true },
        data: { isActive: false },
      });
      await tx.legalDocument.create({
        data: {
          audience: doc.audience,
          version: nextVersion,
          title: doc.title,
          summary: doc.summary,
          content: doc.content,
          isActive: true,
          effectiveAt: new Date(),
        },
      });
    });
    console.log(`${doc.audience}: published v${nextVersion} (English defaults)`);
    changed += 1;
  }
  console.log(`Done. Updated audiences: ${changed}`);
}

main()
  .catch((error) => {
    console.error('Failed to sync legal copy:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
