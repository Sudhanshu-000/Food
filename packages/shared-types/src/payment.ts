import { z } from 'zod';
import { moneySchema, uuidSchema } from './common';
import { PAYMENT_METHODS } from './enums';

export const createPaymentOrderSchema = z.object({
  orderId: uuidSchema,
});
export type CreatePaymentOrderInput = z.infer<typeof createPaymentOrderSchema>;

/** Client-side Razorpay checkout result posted back after the modal resolves. */
export const verifyPaymentSchema = z.object({
  orderId: uuidSchema,
  razorpayOrderId: z.string().min(5),
  razorpayPaymentId: z.string().min(5),
  razorpaySignature: z.string().min(10),
});
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;

export interface RazorpayCheckoutSession {
  orderId: string;
  amount: number;
  amountInPaise: number;
  currency: 'INR';
  razorpayOrderId: string;
  razorpayKeyId: string;
  /** Customer details prefilled in checkout. */
  prefill: { name: string; email?: string; contact: string };
}

export const refundSchema = z.object({
  orderId: uuidSchema,
  /** Omit for a full refund. */
  amount: moneySchema.optional(),
  reason: z.string().trim().min(3).max(300),
  /** Refund to wallet instead of the original payment instrument. */
  toWallet: z.boolean().default(false),
});
export type RefundInput = z.infer<typeof refundSchema>;

export const walletTopupOrderSchema = z.object({
  amount: moneySchema.refine((v) => v >= 10, 'Minimum wallet top-up is ₹10'),
});
export type WalletTopupOrderInput = z.infer<typeof walletTopupOrderSchema>;

/** Raw Razorpay webhook event envelope (trimmed to the fields we consume). */
export interface RazorpayWebhookEvent {
  entity: 'event';
  account_id: string;
  event: string;
  contains: string[];
  payload: Record<string, { entity: Record<string, unknown> }>;
  created_at: number;
}

/** Payment method availability for a given customer/area (COD toggle). */
export interface PaymentOptionsResponse {
  codEnabled: boolean;
  onlineEnabled: boolean;
  walletEnabled: boolean;
  walletBalance: number;
  minWalletTopup: number;
}

export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export const orderIdBodySchema = z.object({ orderId: uuidSchema });
