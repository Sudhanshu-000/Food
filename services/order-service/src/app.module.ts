import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService, RedisService, RolesGuard } from '@ghar-ka-khana/service-kit';
import { AdminOrdersController } from './admin.controller';
import { AdminOrdersService } from './admin-orders.service';
import { CatalogService } from './catalog.service';
import { CustomMealsController } from './custom-meals.controller';
import { CustomMealsService } from './custom-meals.service';
import { DeliveryController } from './delivery.controller';
import { DeliveryService } from './delivery.service';
import { HealthController } from './health.controller';
import { InternalOrdersController } from './internal.controller';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PaymentClient } from './payment.client';
import { SellerController } from './seller.controller';
import { SellerOrdersService } from './seller-orders.service';
import { SweeperService } from './sweeper.service';

@Module({
  controllers: [
    HealthController,
    SellerController,
    OrdersController,
    CustomMealsController,
    DeliveryController,
    AdminOrdersController,
    InternalOrdersController,
  ],
  providers: [
    PrismaService,
    RedisService,
    PaymentClient,
    CatalogService,
    SellerOrdersService,
    OrdersService,
    CustomMealsService,
    DeliveryService,
    AdminOrdersService,
    SweeperService,
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
