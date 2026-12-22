import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import { requireEnv } from './config';

/** SHA-256 hex digest (used for refresh tokens & checksums). */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** HMAC-SHA256 hex digest with an explicit secret. */
export function hmacHex(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

/** Deterministic keyed hash (HMAC with HASH_PEPPER) for OTPs / lookup keys. */
export function pepperedHash(value: string): string {
  return hmacHex(value, requireEnv('HASH_PEPPER'));
}

export function randomToken(bytes = 48): string {
  return randomBytes(bytes).toString('hex');
}

export function randomDigits(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += String(randomInt(0, 10));
  }
  return out;
}

export function randomIdSuffix(bytes = 3): string {
  return randomBytes(bytes).toString('hex').toUpperCase();
}

/** Constant-time comparison of two hex-encoded strings (e.g. HMAC signatures). */
export function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-fA-F]+$/.test(a) || !/^[0-9a-fA-F]+$/.test(b)) return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

/** Constant-time comparison of two UTF-8 strings. */
export function safeEqualString(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function encryptionKey(): Buffer {
  const raw = requireEnv('ENCRYPTION_KEY');
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('ENCRYPTION_KEY must be base64-encoded 32 bytes (AES-256-GCM)');
  }
  return key;
}

/**
 * AES-256-GCM encryption for sensitive identifiers (govt ID, licence number,
 * bank/UPI details). Output format: `v1.<iv>.<ciphertext>.<authTag>` (base64url).
 */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    encrypted.toString('base64url'),
    tag.toString('base64url'),
  ].join('.');
}

export function decryptSecret(payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Unsupported encrypted payload format');
  }
  const iv = Buffer.from(parts[1], 'base64url');
  const encrypted = Buffer.from(parts[2], 'base64url');
  const tag = Buffer.from(parts[3], 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

/** Mask an encrypted value for admin/support views without exposing plaintext. */
export function maskSecretTail(plaintext: string, visible = 4): string {
  if (plaintext.length <= visible) return '*'.repeat(plaintext.length);
  return `${'*'.repeat(Math.max(4, plaintext.length - visible))}${plaintext.slice(-visible)}`;
}
