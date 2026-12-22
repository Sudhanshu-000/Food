import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService, RedisService, RolesGuard } from '@ghar-ka-khana/service-kit';
import { AdminController } from './admin.controller';
import { CouponService } from './coupon.service';
import { CouponsController, PayoutsController } from './coupons-payouts.controller';
import { HealthController } from './health.controller';
import { InternalController } from './internal.controller';
import { PaymentService } from './payment.service';
import { PaymentsController } from './payments.controller';
import { PayoutService } from './payout.service';
import { RazorpayClient } from './razorpay.client';
import { SettingsService } from './settings.service';
import { SettlementService } from './settlement.service';
import { WalletService } from './wallet.service';

@Module({
  controllers: [
    HealthController,
    PaymentsController,
    CouponsController,
    PayoutsController,
    AdminController,
    InternalController,
  ],
  providers: [
    PrismaService,
    RedisService,
    RazorpayClient,
    WalletService,
    CouponService,
    PaymentService,
    SettlementService,
    PayoutService,
    SettingsService,
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
