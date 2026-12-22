import { Injectable, Logger } from '@nestjs/common';
import type { OtpPurpose } from '@ghar-ka-khana/shared-types';
import { ApiException, getEnv, IS_PRODUCTION } from '@ghar-ka-khana/service-kit';

interface ResendEmailPayload {
  from: string;
  to: string[];
  subject: string;
  html: string;
  reply_to?: string;
}

/** Transactional email via Resend (OTP, password reset). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  async sendOtp(
    to: string,
    otp: string,
    purpose: OtpPurpose,
    ttlSeconds: number,
  ): Promise<{ delivered: boolean }> {
    const devOverride = getEnv('DEV_EMAIL_OVERRIDE');
    const recipient = devOverride ?? to;
    const subject = `${otp} is your Ghar Ka Khana verification code`;
    const minutes = Math.max(1, Math.round(ttlSeconds / 60));
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto">
        <h2 style="color:#E25822;margin-bottom:4px">Ghar Ka Khana</h2>
        <p style="color:#374151">Your verification code for <strong>${purpose.replace(/_/g, ' ').toLowerCase()}</strong> is:</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;color:#111827">${otp}</p>
        <p style="color:#6B7280;font-size:13px">This code expires in ${minutes} minute${minutes === 1 ? '' : 's'}. Never share it with anyone — Ghar Ka Khana staff will never ask for your OTP.</p>
      </div>
    `;
    const apiKey = getEnv('RESEND_API_KEY');

    if (!apiKey || apiKey.startsWith('re_your')) {
      if (IS_PRODUCTION()) {
        throw ApiException.internal('Email provider (Resend) is not configured');
      }
      this.logger.warn(`[DEV EMAIL] to=${recipient} purpose=${purpose} otp=${otp}`);
      return { delivered: false };
    }

    const payload: ResendEmailPayload = {
      from: getEnv('EMAIL_FROM') ?? 'Ghar Ka Khana <onboarding@resend.dev>',
      to: [recipient],
      subject,
      html,
    };
    const replyTo = getEnv('EMAIL_REPLY_TO');
    if (replyTo) payload.reply_to = replyTo;

    let response: Response;
    try {
      response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      this.logger.error(`Resend request failed: ${(error as Error).message}`);
      throw ApiException.internal('Failed to send email OTP');
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.error(`Resend error ${response.status}: ${text.slice(0, 500)}`);
      throw ApiException.internal('Failed to send email OTP');
    }
    return { delivered: true };
  }
}
