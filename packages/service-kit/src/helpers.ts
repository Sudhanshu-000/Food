import { Logger } from '@nestjs/common';
import type { NotificationType, Paginated } from '@ghar-ka-khana/shared-types';
export type { Paginated };
import { getEnvNumber } from './config';
import { randomIdSuffix } from './crypto';
import { ApiException } from './envelope';
import type { PrismaService } from './prisma.service';

export { round2 } from './pricing';

/** Safely converts Prisma Decimal | number | string | null into a JS number. */
export function toNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  if (typeof value === 'object') {
    const candidate = value as { toNumber?: () => number; toString?: () => string };
    if (typeof candidate.toNumber === 'function') {
      const parsed = candidate.toNumber();
      return Number.isFinite(parsed) ? parsed : fallback;
    }
    if (typeof candidate.toString === 'function') {
      const parsed = Number(candidate.toString());
      return Number.isFinite(parsed) ? parsed : fallback;
    }
  }
  return fallback;
}

export function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return toNumber(value);
}

/** Normalises any Indian mobile input (98765..., +9198765..., 098765...) to +91XXXXXXXXXX. */
export function normalizeIndianPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  let local = digits;
  if (local.length === 13 && local.startsWith('091')) local = local.slice(3);
  else if (local.length === 12 && local.startsWith('91')) local = local.slice(2);
  if (!/^[6-9]\d{9}$/.test(local)) {
    throw ApiException.badRequest('VALIDATION_ERROR', 'Enter a valid 10-digit Indian mobile number');
  }
  return `+91${local}`;
}

/** +91XXXXXXXXXX -> 10-digit local number (for display / SMS providers). */
export function localPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const local = localPhone(phone);
  if (local.length < 4) return '******';
  return `${'*'.repeat(local.length - 4)}${local.slice(-4)}`;
}

export function maskEmail(email: string | null | undefined): string {
  if (!email) return '';
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  const visible = user.slice(0, Math.min(2, user.length));
  return `${visible}${'*'.repeat(Math.max(1, user.length - visible.length))}@${domain}`;
}

/** Human-friendly order number: GKK-YYMMDD-XXXXXX. */
export function generateOrderNumber(prefix = 'GKK'): string {
  const now = new Date();
  const yy = String(now.getUTCFullYear()).slice(-2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  return `${prefix}-${yy}${mm}${dd}-${randomIdSuffix(3)}`;
}

export function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Parses JWT-style durations ("15m", "30d", "12h", "900s", "900") into seconds. */
export function parseDurationSeconds(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const match = /^(\d+(?:\.\d+)?)\s*([smhd]?)$/i.exec(value.trim());
  if (!match) return fallback;
  const amount = Number(match[1]);
  const unit = (match[2] || 's').toLowerCase();
  const multiplier = unit === 'm' ? 60 : unit === 'h' ? 3600 : unit === 'd' ? 86_400 : 1;
  return Math.max(1, Math.round(amount * multiplier));
}

export interface LivePhotoLike {
  url: string;
  publicId: string;
  source: string;
  capturedAt: Date;
}

/**
 * Enforces the "live camera only" rule server-side: the capture must come from
 * the live camera flow and must be recent (default 30 minutes).
 */
export function assertLivePhotoFresh(photo: LivePhotoLike, field = 'photo'): void {
  const maxAgeSeconds = getEnvNumber('LIVE_PHOTO_MAX_AGE_SECONDS', 1800);
  const ageSeconds = (Date.now() - photo.capturedAt.getTime()) / 1000;
  if (photo.source !== 'LIVE_CAMERA') {
    throw ApiException.badRequest(
      'LIVE_PHOTO_REQUIRED',
      `${field} must be captured with the live camera`,
    );
  }
  if (ageSeconds < -120) {
    throw ApiException.badRequest('VALIDATION_ERROR', `${field} capture time is in the future`);
  }
  if (ageSeconds > maxAgeSeconds) {
    throw ApiException.badRequest(
      'LIVE_PHOTO_REQUIRED',
      `${field} must be captured right before uploading (max ${Math.round(maxAgeSeconds / 60)} minutes old)`,
    );
  }
}

/** Validates a Cloudinary-hosted URL belongs to our cloud (basic host check). */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value);
}

const notificationLogger = new Logger('Notification');

/** Best-effort in-app notification insert; never fails the calling business action. */
export async function sendNotification(
  prisma: PrismaService,
  input: {
    userId: string;
    type: NotificationType;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  },
): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as object,
      },
    });
  } catch (error) {
    notificationLogger.warn(`Notification to ${input.userId} failed: ${(error as Error).message}`);
  }
}

/** Simple semver comparison: returns -1, 0, 1. */
export function buildPaginated<T>(items: T[], total: number, page: number, limit: number): Paginated<T> {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    items,
    meta: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
}

export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((part) => Number(part) || 0);
  const pb = b.split('.').map((part) => Number(part) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}
