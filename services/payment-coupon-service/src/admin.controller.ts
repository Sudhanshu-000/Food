import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  adminPayoutDecisionSchema,
  couponIdParamSchema,
  couponListQuerySchema,
  createCouponSchema,
  updateCouponSchema,
  type CreateCouponInput,
  type UpdateCouponInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { CouponService } from './coupon.service';
import { PayoutService } from './payout.service';
import { SettingsService } from './settings.service';

const payoutListQuerySchema = z.object({
  status: z.enum(['PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const payoutIdParamSchema = z.object({ payoutId: z.string().uuid() });
const settingKeyParamSchema = z.object({ key: z.string().trim().min(2).max(80) });
const putSettingSchema = z.object({
  value: z.custom<unknown>((v) => v !== undefined, { message: 'value is required' }),
  description: z.string().trim().max(300).optional(),
});

@Controller('admin')
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminController {
  constructor(
    private readonly coupons: CouponService,
    private readonly payouts: PayoutService,
    private readonly settings: SettingsService,
  ) {}

  // ── Coupons ───────────────────────────────────────────────────────────────

  @Get('coupons')
  listCoupons(@Query(new ZodValidationPipe(couponListQuerySchema)) query: z.infer<typeof couponListQuerySchema>) {
    return this.coupons.list(query);
  }

  @Post('coupons')
  createCoupon(
    @CurrentUser() admin: GatewayUser,
    @Body(new ZodValidationPipe(createCouponSchema)) input: CreateCouponInput,
  ) {
    return this.coupons.create(admin.id, input);
  }

  @Patch('coupons/:couponId')
  updateCoupon(
    @Param(new ZodValidationPipe(couponIdParamSchema)) params: { couponId: string },
    @Body(new ZodValidationPipe(updateCouponSchema)) input: UpdateCouponInput,
  ) {
    return this.coupons.update(params.couponId, input);
  }

  @Delete('coupons/:couponId')
  deactivateCoupon(@Param(new ZodValidationPipe(couponIdParamSchema)) params: { couponId: string }) {
    return this.coupons.deactivate(params.couponId);
  }

  // ── Payouts ───────────────────────────────────────────────────────────────

  @Get('payouts')
  listPayouts(@Query(new ZodValidationPipe(payoutListQuerySchema)) query: z.infer<typeof payoutListQuerySchema>) {
    return this.payouts.adminList(query);
  }

  @Post('payouts/:payoutId/decision')
  decidePayout(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(payoutIdParamSchema)) params: { payoutId: string },
    @Body(new ZodValidationPipe(adminPayoutDecisionSchema)) input: z.infer<typeof adminPayoutDecisionSchema>,
  ) {
    return this.payouts.decide(admin.id, params.payoutId, input);
  }

  // ── Platform settings (COD toggle, pricing, support number) ───────────────

  @Get('settings')
  listSettings() {
    return this.settings.list();
  }

  @Put('settings/:key')
  putSetting(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(settingKeyParamSchema)) params: { key: string },
    @Body(new ZodValidationPipe(putSettingSchema)) input: z.infer<typeof putSettingSchema>,
  ) {
    return this.settings.put(admin.id, params.key, input);
  }
}
