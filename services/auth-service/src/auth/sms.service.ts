import { Injectable, Logger } from '@nestjs/common';
import type { OtpPurpose } from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  getEnv,
  IS_PRODUCTION,
  localPhone,
} from '@ghar-ka-khana/service-kit';

/**
 * Server-side SMS OTP delivery.
 *
 * Production notes:
 *  - Preferred path: `FIREBASE_CLIENT_SIDE_PHONE_AUTH=true` — the mobile app runs
 *    Firebase Phone Auth and the backend only verifies the resulting ID token.
 *  - Fallback path: set SMS_WEBHOOK_URL to a provider bridge (MSG91/Twilio/Gupshup
 *    adapter) that accepts `{ phone, otp, purpose, message }`.
 *  - In development without a webhook, the OTP is logged and returned only when
 *    OTP_DEV_MODE is enabled.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);

  /** Returns true when the OTP was actually handed to an SMS provider. */
  async sendOtp(
    phone: string,
    otp: string,
    purpose: OtpPurpose,
    ttlSeconds: number,
  ): Promise<{ delivered: boolean }> {
    const local = localPhone(phone);
    const webhook = getEnv('SMS_WEBHOOK_URL');
    const message = `${otp} is your Ghar Ka Khana verification code for ${purpose}. Valid for ${Math.max(1, Math.round(ttlSeconds / 60))} minutes. Do not share it with anyone.`;

    if (!webhook) {
      if (IS_PRODUCTION()) {
        throw ApiException.internal(
          'SMS provider is not configured. Enable Firebase client-side phone auth or set SMS_WEBHOOK_URL.',
        );
      }
      this.logger.warn(`[DEV SMS] to=+91${local} purpose=${purpose} otp=${otp}`);
      return { delivered: false };
    }

    const token = getEnv('SMS_WEBHOOK_TOKEN');
    let response: Response;
    try {
      response = await fetch(webhook, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ phone: `+91${local}`, otp, purpose, message }),
      });
    } catch (error) {
      this.logger.error(`SMS webhook failed: ${(error as Error).message}`);
      throw ApiException.internal('Failed to send SMS OTP');
    }

    if (!response.ok) {
      this.logger.error(`SMS webhook error ${response.status}`);
      throw ApiException.internal('Failed to send SMS OTP');
    }
    return { delivered: true };
  }
}
