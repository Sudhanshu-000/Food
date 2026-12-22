import { Injectable, Logger } from '@nestjs/common';
import { getEnv, servicePort, ServiceClient } from '@ghar-ka-khana/service-kit';

export interface CouponQuote {
  valid: boolean;
  code: string;
  discountAmount: number;
  discountType: 'PERCENTAGE' | 'FLAT';
  message: string;
  couponId: string | null;
  breakdown?: {
    itemsSubtotal: number;
    discountAmount: number;
    payableAmount: number;
    maxDiscountApplied: boolean;
  };
}

export interface WalletMutationResult {
  walletId: string;
  balance: number;
  ledgerId: string;
  duplicate: boolean;
}

export interface RefundResult {
  refunded: boolean;
  method: 'COD' | 'WALLET' | 'RAZORPAY';
  amount: number;
  toWallet: boolean;
  message: string;
}

const LEDGER_CATEGORIES = [
  'ORDER_PAYMENT',
  'ORDER_REFUND',
  'CASHBACK',
  'SELLER_EARNING',
  'RIDER_EARNING',
  'COMMISSION',
  'PAYOUT',
  'TOPUP',
  'ADJUSTMENT',
  'CANCELLATION_FEE',
] as const;
export type LedgerCategoryName = (typeof LEDGER_CATEGORIES)[number];

/** Typed wrapper around payment-coupon-service internal endpoints. */
@Injectable()
export class PaymentClient {
  private readonly logger = new Logger(PaymentClient.name);
  private readonly client: ServiceClient;

  constructor() {
    const baseUrl =
      getEnv('PAYMENT_COUPON_SERVICE_URL') ??
      `http://127.0.0.1:${servicePort('PAYMENT_COUPON_SERVICE_PORT', 4004)}`;
    this.client = new ServiceClient(baseUrl);
  }

  validateCoupon(input: {
    code: string;
    userId: string;
    sellerId: string;
    itemsSubtotal: number;
  }): Promise<CouponQuote> {
    return this.client.post<CouponQuote>('/internal/coupons/validate', input);
  }

  consumeCoupon(input: {
    code: string;
    userId: string;
    sellerId: string;
    itemsSubtotal: number;
    orderId: string;
  }): Promise<{ discountAmount: number; couponId: string }> {
    return this.client.post('/internal/coupons/consume', input);
  }

  async releaseCoupon(orderId: string): Promise<void> {
    try {
      await this.client.post('/internal/coupons/release', { orderId });
    } catch (error) {
      this.logger.warn(`Coupon release failed for order ${orderId}: ${(error as Error).message}`);
    }
  }

  debitWallet(input: {
    userId: string;
    amount: number;
    orderId: string;
    idempotencyKey: string;
    description: string;
  }): Promise<WalletMutationResult> {
    return this.client.post<WalletMutationResult>('/internal/wallets/debit', {
      ...input,
      category: 'ORDER_PAYMENT',
    });
  }

  creditWallet(input: {
    userId: string;
    amount: number;
    orderId?: string;
    category: LedgerCategoryName;
    idempotencyKey: string;
    description: string;
  }): Promise<WalletMutationResult> {
    return this.client.post<WalletMutationResult>('/internal/wallets/credit', input);
  }

  refundOrder(input: {
    orderId: string;
    amount?: number;
    reason?: string;
    toWallet?: boolean;
  }): Promise<RefundResult> {
    return this.client.post<RefundResult>('/internal/refunds/order', input);
  }

  settleOrder(orderId: string): Promise<unknown> {
    return this.client.post('/internal/settlements/order-settled', { orderId });
  }
}
