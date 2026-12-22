import { z } from 'zod';
import { isoDateTimeSchema, moneySchema, uuidSchema } from './common';
import { COUPON_SCOPES, DISCOUNT_TYPES, type DiscountType } from './enums';

export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,30}$/, 'Code may contain A-Z, 0-9, _ and - (3–30 chars)');

/** Admin: create a coupon. */
export const createCouponSchema = z
  .object({
    code: couponCodeSchema,
    title: z.string().trim().max(100).optional(),
    description: z.string().trim().max(500).optional(),
    discountType: z.enum(DISCOUNT_TYPES),
    /** Percentage => 1..100. FLAT => rupees (both expressed in INR). */
    discountValue: moneySchema.refine((v) => v > 0, 'Discount value must be greater than 0'),
    /** Cap for PERCENTAGE coupons, e.g. "20% OFF up to ₹50". */
    maxDiscountAmount: moneySchema.optional(),
    minOrderValue: moneySchema.default(0),
    isFirstOrderOnly: z.boolean().default(false),
    scope: z.enum(COUPON_SCOPES).default('PLATFORM'),
    sellerId: uuidSchema.optional(),
    validFrom: isoDateTimeSchema.optional(),
    validUntil: isoDateTimeSchema,
    totalUsageLimit: z.number().int().min(1).max(1_000_000).optional(),
    perUserUsageLimit: z.number().int().min(1).max(100).default(1),
    isActive: z.boolean().default(true),
  })
  .superRefine((value, ctx) => {
    if (value.discountType === 'PERCENTAGE' && value.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Percentage discount cannot exceed 100',
        path: ['discountValue'],
      });
    }
    if (value.scope === 'SELLER' && !value.sellerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sellerId is required when scope is SELLER',
        path: ['sellerId'],
      });
    }
    if (value.scope === 'PLATFORM' && value.sellerId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'sellerId must not be set when scope is PLATFORM',
        path: ['sellerId'],
      });
    }
    if (value.validFrom && value.validFrom >= value.validUntil) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'validUntil must be after validFrom',
        path: ['validUntil'],
      });
    }
  });
export type CreateCouponInput = z.infer<typeof createCouponSchema>;

/** Admin: edit a coupon. Code itself is immutable once created. */
export const updateCouponSchema = createCouponSchema.innerType().partial().omit({ code: true });
export type UpdateCouponInput = z.infer<typeof updateCouponSchema>;

export const couponIdParamSchema = z.object({ couponId: uuidSchema });

export const couponListQuerySchema = z.object({
  isActive: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  search: z.string().trim().min(1).max(50).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Customer checkout: validate a coupon against the live cart. */
export const validateCouponSchema = z.object({
  code: couponCodeSchema,
  sellerId: uuidSchema,
  itemsSubtotal: moneySchema,
  /** Optional for a dry-run against a specific cart. */
  addressId: uuidSchema.optional(),
});
export type ValidateCouponInput = z.infer<typeof validateCouponSchema>;

export interface CouponValidationResult {
  valid: boolean;
  code: string;
  discountAmount: number;
  discountType: DiscountType;
  message: string;
  breakdown?: {
    itemsSubtotal: number;
    discountAmount: number;
    payableAmount: number;
    maxDiscountApplied: boolean;
  };
}

export const applyCouponSchema = z.object({
  code: couponCodeSchema,
  orderId: uuidSchema,
});
export type ApplyCouponInput = z.infer<typeof applyCouponSchema>;

/** Customer wallet / admin views. */
export const walletLedgerQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const payoutRequestSchema = z
  .object({
    amount: moneySchema.refine((v) => v >= 100, 'Minimum payout is ₹100'),
    method: z.enum(['UPI', 'BANK_TRANSFER']).default('UPI'),
    upiId: z
      .string()
      .trim()
      .regex(/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/, 'Enter a valid UPI ID')
      .optional(),
    bankAccountNumber: z.string().trim().regex(/^\d{9,18}$/).optional(),
    bankIfsc: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code')
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.method === 'UPI' && !value.upiId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'upiId is required', path: ['upiId'] });
    }
    if (value.method === 'BANK_TRANSFER' && (!value.bankAccountNumber || !value.bankIfsc)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'bankAccountNumber and bankIfsc are required',
        path: ['bankAccountNumber'],
      });
    }
  });
export type PayoutRequestInput = z.infer<typeof payoutRequestSchema>;

export const adminPayoutDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'MARK_PAID']),
  remarks: z.string().trim().max(300).optional(),
  utrNumber: z.string().trim().max(40).optional(),
});
