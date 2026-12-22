import { createHmac } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ApiException, getEnv, safeEqualHex } from '@ghar-ka-khana/service-kit';

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

export interface RazorpayRefund {
  id: string;
  amount: number;
  status: string;
}

/** Minimal Razorpay REST client (no SDK) with HMAC SHA256 signature checks. */
@Injectable()
export class RazorpayClient {
  private readonly logger = new Logger(RazorpayClient.name);

  private credentials(): { keyId: string; keySecret: string } {
    const keyId = getEnv('RAZORPAY_KEY_ID');
    const keySecret = getEnv('RAZORPAY_KEY_SECRET');
    if (!keyId || !keySecret || keyId.startsWith('your_') || keySecret.startsWith('your_')) {
      throw ApiException.badRequest(
        'PAYMENT_FAILED',
        'Online payments are not configured yet. Please choose Cash on Delivery or Wallet.',
      );
    }
    return { keyId, keySecret };
  }

  publicKeyId(): string {
    return this.credentials().keyId;
  }

  private async request<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
    const { keyId, keySecret } = this.credentials();
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    let response: Response;
    try {
      response = await fetch(`https://api.razorpay.com/v1${path}`, {
        method,
        headers: {
          authorization: `Basic ${auth}`,
          'content-type': 'application/json',
          accept: 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      this.logger.error(`Razorpay request failed: ${(error as Error).message}`);
      throw ApiException.badRequest('PAYMENT_FAILED', 'Payment gateway is unreachable. Please try again.');
    }

    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const description =
        (parsed as { error?: { description?: string } } | null)?.error?.description ??
        `Razorpay responded ${response.status}`;
      this.logger.error(`Razorpay ${method} ${path} failed: ${description}`);
      throw ApiException.badRequest('PAYMENT_FAILED', description);
    }
    return parsed as T;
  }

  async createOrder(input: {
    amountInPaise: number;
    receipt: string;
    notes?: Record<string, string>;
  }): Promise<RazorpayOrder> {
    return this.request<RazorpayOrder>('/orders', 'POST', {
      amount: Math.round(input.amountInPaise),
      currency: 'INR',
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
      payment_capture: 1,
    });
  }

  async refundPayment(
    razorpayPaymentId: string,
    amountInPaise?: number,
    notes?: Record<string, string>,
  ): Promise<RazorpayRefund> {
    return this.request<RazorpayRefund>(`/payments/${encodeURIComponent(razorpayPaymentId)}/refund`, 'POST', {
      ...(amountInPaise !== undefined ? { amount: Math.round(amountInPaise) } : {}),
      notes: notes ?? {},
      speed: 'normal',
    });
  }

  verifyPaymentSignature(input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  }): boolean {
    const { keySecret } = this.credentials();
    const expected = createHmac('sha256', keySecret)
      .update(`${input.razorpayOrderId}|${input.razorpayPaymentId}`)
      .digest('hex');
    return safeEqualHex(expected, input.razorpaySignature);
  }

  verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined): boolean {
    const secret = getEnv('RAZORPAY_WEBHOOK_SECRET');
    if (!secret || secret.startsWith('your_')) {
      throw ApiException.internal('Razorpay webhook secret is not configured');
    }
    if (!signature) return false;
    const body = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
    const expected = createHmac('sha256', secret).update(body).digest('hex');
    return safeEqualHex(expected, signature);
  }
}
