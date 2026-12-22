import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { couponCodeSchema, moneySchema, uuidSchema } from '@ghar-ka-khana/shared-types';
import {
  InternalGuard,
  loadPricingConfig,
  PrismaService,
  ZodValidationPipe,
} from '@ghar-ka-khana/service-kit';
import { CouponService } from './coupon.service';
import { SettlementService } from './settlement.service';
import { SettingsService } from './settings.service';
import { WalletService } from './wallet.service';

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

const validateCouponInternalSchema = z.object({
  code: couponCodeSchema,
  userId: uuidSchema,
  sellerId: uuidSchema,
  itemsSubtotal: moneySchema,
});
const consumeCouponInternalSchema = validateCouponInternalSchema.extend({ orderId: uuidSchema });
const releaseCouponInternalSchema = z.object({ orderId: uuidSchema });
const walletMutationSchema = z.object({
  userId: uuidSchema,
  amount: moneySchema.refine((v) => v > 0, 'Amount must be greater than 0'),
  category: z.enum(LEDGER_CATEGORIES),
  description: z.string().trim().min(2).max(300),
  orderId: uuidSchema.optional(),
  payoutRequestId: uuidSchema.optional(),
  referenceType: z.string().trim().max(50).optional(),
  referenceId: z.string().trim().max(100).optional(),
  idempotencyKey: z.string().trim().min(3).max(160).optional(),
});
const orderIdSchema = z.object({ orderId: uuidSchema });
const refundSchema = z.object({
  orderId: uuidSchema,
  amount: moneySchema.refine((v) => v > 0).optional(),
  reason: z.string().trim().min(3).max(300).optional(),
  toWallet: z.boolean().default(false),
});
const pincodeQuerySchema = z.object({ pincode: z.string().regex(/^[1-9][0-9]{5}$/) });

@Controller('internal')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(
    private readonly coupons: CouponService,
    private readonly wallets: WalletService,
    private readonly settlements: SettlementService,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('coupons/validate')
  validateCoupon(@Body(new ZodValidationPipe(validateCouponInternalSchema)) body: z.infer<typeof validateCouponInternalSchema>) {
    return this.coupons.validate(body);
  }

  @Post('coupons/consume')
  consumeCoupon(@Body(new ZodValidationPipe(consumeCouponInternalSchema)) body: z.infer<typeof consumeCouponInternalSchema>) {
    return this.coupons.consume(body);
  }

  @Post('coupons/release')
  releaseCoupon(@Body(new ZodValidationPipe(releaseCouponInternalSchema)) body: z.infer<typeof releaseCouponInternalSchema>) {
    return this.coupons.release(body.orderId);
  }

  @Post('wallets/debit')
  debitWallet(@Body(new ZodValidationPipe(walletMutationSchema)) body: z.infer<typeof walletMutationSchema>) {
    return this.wallets.debit(body);
  }

  @Post('wallets/credit')
  creditWallet(@Body(new ZodValidationPipe(walletMutationSchema)) body: z.infer<typeof walletMutationSchema>) {
    return this.wallets.credit(body);
  }

  @Post('settlements/order-settled')
  settleOrder(@Body(new ZodValidationPipe(orderIdSchema)) body: z.infer<typeof orderIdSchema>) {
    return this.settlements.settleOrder(body.orderId);
  }

  @Post('refunds/order')
  refundOrder(@Body(new ZodValidationPipe(refundSchema)) body: z.infer<typeof refundSchema>) {
    return this.settlements.refundOrder(body);
  }

  @Get('pricing/config')
  pricingConfig() {
    return loadPricingConfig(this.prisma);
  }

  @Get('cod-eligibility')
  codEligibility(@Query(new ZodValidationPipe(pincodeQuerySchema)) query: z.infer<typeof pincodeQuerySchema>) {
    return this.settings.codEligibility(query.pincode);
  }
}
