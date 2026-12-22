import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  payoutRequestSchema,
  validateCouponSchema,
  walletLedgerQuerySchema,
  type PayoutRequestInput,
  type ValidateCouponInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { CouponService } from './coupon.service';
import { PayoutService } from './payout.service';

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@Controller('coupons')
export class CouponsController {
  constructor(private readonly coupons: CouponService) {}

  @Post('validate')
  validate(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(validateCouponSchema)) input: ValidateCouponInput,
  ) {
    return this.coupons.validate({ ...input, userId: user.id });
  }
}

@Controller('payments/payouts')
export class PayoutsController {
  constructor(private readonly payouts: PayoutService) {}

  @Post()
  @Roles('SELLER', 'DELIVERY_PARTNER')
  request(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(payoutRequestSchema)) input: PayoutRequestInput,
  ) {
    return this.payouts.requestPayout(user, input);
  }

  @Get('me')
  @Roles('SELLER', 'DELIVERY_PARTNER')
  listMine(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(paginationSchema)) query: z.infer<typeof paginationSchema>,
  ) {
    return this.payouts.listMine(user.id, query.page, query.limit);
  }
}

export { walletLedgerQuerySchema };
