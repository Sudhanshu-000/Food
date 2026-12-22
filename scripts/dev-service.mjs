#!/usr/bin/env node
/**
 * Dev runner for NestJS services.
 *
 * Why not tsx? tsx/esbuild does not emit TypeScript decorator metadata, so
 * NestJS constructor injection gets "undefined" dependencies at runtime.
 * This runner compiles once with tsc (which emits decorator metadata), then
 * watches with tsc --watch and runs node --watch dist/main.js.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serviceDir = process.cwd();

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

const tscCandidates = [
  path.join(serviceDir, 'node_modules', 'typescript', 'bin', 'tsc'),
  path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc'),
];
const tscPath = tscCandidates.find((candidate) => existsSync(candidate));
if (!tscPath) {
  console.error('[dev] TypeScript compiler not found. Run pnpm install first.');
  process.exit(1);
}

console.log('[dev] Building', path.basename(serviceDir), 'with tsc...');
const firstBuild = spawnSync(process.execPath, [tscPath, '-p', 'tsconfig.json'], {
  cwd: serviceDir,
  stdio: 'inherit',
  env: process.env,
});
if (firstBuild.status !== 0) process.exit(firstBuild.status ?? 1);

const tscWatch = spawn(
  process.execPath,
  [tscPath, '-p', 'tsconfig.json', '--watch', '--preserveWatchOutput'],
  { cwd: serviceDir, stdio: 'inherit', env: process.env },
);
const app = spawn(process.execPath, ['--watch', 'dist/main.js'], {
  cwd: serviceDir,
  stdio: 'inherit',
  env: process.env,
});

let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  tscWatch.kill();
  app.kill();
  process.exit(code ?? 0);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
tscWatch.on('exit', (code) => {
  if (!stopping && code) stop(code);
});
app.on('exit', (code) => {
  if (!stopping) {
    tscWatch.kill();
    process.exit(code ?? 0);
  }
});
