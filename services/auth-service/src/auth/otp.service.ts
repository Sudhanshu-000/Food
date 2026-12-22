import { HttpStatus, Injectable } from '@nestjs/common';
import type { OtpChannel, OtpPurpose } from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  getEnvNumber,
  normalizeIndianPhone,
  pepperedHash,
  randomDigits,
  RedisService,
  safeEqualString,
} from '@ghar-ka-khana/service-kit';

export interface IssuedOtp {
  otp: string;
  ttlSeconds: number;
  resendAfterSeconds: number;
}

export function normalizeOtpIdentifier(channel: OtpChannel, identifier: string): string {
  const trimmed = identifier.trim();
  if (channel === 'MOBILE') return normalizeIndianPhone(trimmed);
  return trimmed.toLowerCase();
}

/**
 * Redis-backed OTP storage:
 *  - `otp:{purpose}:{channel}:{identifier}`  -> HMAC hash of the code (TTL 5 min)
 *  - `otp:cooldown:{purpose}:{channel}:{identifier}` -> resend cooldown
 *  - `otp:attempts:{purpose}:{channel}:{identifier}` -> failed attempt counter
 */
@Injectable()
export class OtpService {
  constructor(private readonly redis: RedisService) {}

  private otpKey(purpose: OtpPurpose, channel: OtpChannel, identifier: string): string {
    return `otp:${purpose}:${channel}:${identifier}`;
  }

  private cooldownKey(purpose: OtpPurpose, channel: OtpChannel, identifier: string): string {
    return `otp:cooldown:${purpose}:${channel}:${identifier}`;
  }

  private attemptsKey(purpose: OtpPurpose, channel: OtpChannel, identifier: string): string {
    return `otp:attempts:${purpose}:${channel}:${identifier}`;
  }

  private hash(purpose: OtpPurpose, channel: OtpChannel, identifier: string, otp: string): string {
    return pepperedHash(`${purpose}:${channel}:${identifier}:${otp}`);
  }

  async getCooldownRemaining(
    purpose: OtpPurpose,
    channel: OtpChannel,
    identifier: string,
  ): Promise<number> {
    const ttl = await this.redis.client.ttl(this.cooldownKey(purpose, channel, identifier));
    return ttl > 0 ? ttl : 0;
  }

  async issue(purpose: OtpPurpose, channel: OtpChannel, identifier: string): Promise<IssuedOtp> {
    const ttlSeconds = getEnvNumber('OTP_TTL_SECONDS', 300);
    const resendAfterSeconds = getEnvNumber('OTP_RESEND_COOLDOWN_SECONDS', 30);

    const remaining = await this.getCooldownRemaining(purpose, channel, identifier);
    if (remaining > 0) {
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMITED',
        `Please wait ${remaining}s before requesting another OTP`,
        { retryAfterSeconds: remaining },
      );
    }

    const otp = randomDigits(6);
    await this.redis.set(
      this.otpKey(purpose, channel, identifier),
      JSON.stringify({ hash: this.hash(purpose, channel, identifier, otp) }),
      ttlSeconds,
    );
    await this.redis.del(this.attemptsKey(purpose, channel, identifier));
    await this.redis.set(
      this.cooldownKey(purpose, channel, identifier),
      '1',
      resendAfterSeconds,
    );

    return { otp, ttlSeconds, resendAfterSeconds };
  }

  async verify(
    purpose: OtpPurpose,
    channel: OtpChannel,
    identifier: string,
    otp: string,
  ): Promise<void> {
    const maxAttempts = getEnvNumber('OTP_MAX_ATTEMPTS', 5);
    const otpKey = this.otpKey(purpose, channel, identifier);
    const attemptsKey = this.attemptsKey(purpose, channel, identifier);

    const storedRaw = await this.redis.get(otpKey);
    if (!storedRaw) {
      throw ApiException.badRequest('OTP_EXPIRED', 'OTP has expired. Please request a new one.');
    }

    const attempts = Number((await this.redis.get(attemptsKey)) ?? '0');
    if (attempts >= maxAttempts) {
      await this.redis.del(otpKey, attemptsKey);
      throw new ApiException(
        HttpStatus.TOO_MANY_REQUESTS,
        'OTP_MAX_ATTEMPTS',
        'Too many incorrect attempts. Please request a new OTP.',
      );
    }

    let storedHash = '';
    try {
      storedHash = (JSON.parse(storedRaw) as { hash?: string }).hash ?? '';
    } catch {
      storedHash = '';
    }

    const expected = this.hash(purpose, channel, identifier, otp);
    if (!storedHash || !safeEqualString(storedHash, expected)) {
      const nextAttempts = await this.redis.client.incr(attemptsKey);
      if (nextAttempts === 1) {
        await this.redis.client.expire(attemptsKey, getEnvNumber('OTP_TTL_SECONDS', 300));
      }
      if (nextAttempts >= maxAttempts) {
        await this.redis.del(otpKey, attemptsKey);
        throw new ApiException(
          HttpStatus.TOO_MANY_REQUESTS,
          'OTP_MAX_ATTEMPTS',
          'Too many incorrect attempts. Please request a new OTP.',
        );
      }
      throw ApiException.badRequest('OTP_INVALID', 'Incorrect OTP. Please try again.');
    }

    // Single-use code: clear immediately on success.
    await this.redis.del(otpKey, attemptsKey);
  }

  async clear(purpose: OtpPurpose, channel: OtpChannel, identifier: string): Promise<void> {
    await this.redis.del(
      this.otpKey(purpose, channel, identifier),
      this.attemptsKey(purpose, channel, identifier),
    );
  }
}
