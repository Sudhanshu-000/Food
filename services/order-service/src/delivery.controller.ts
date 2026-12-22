import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  orderIdParamSchema,
  toggleRiderStatusSchema,
  updateOrderStatusSchema,
  type OrderStatus,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { DeliveryService } from './delivery.service';

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

@Controller('delivery')
@Roles('DELIVERY_PARTNER')
export class DeliveryController {
  constructor(private readonly delivery: DeliveryService) {}

  @Patch('status')
  toggleStatus(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(toggleRiderStatusSchema)) input: { isOnline: boolean },
  ) {
    return this.delivery.toggleStatus(user, input);
  }

  @Get('summary')
  summary(@CurrentUser() user: GatewayUser) {
    return this.delivery.summary(user);
  }

  @Get('orders/available')
  listAvailable(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(paginationSchema)) query: { page: number; limit: number },
  ) {
    return this.delivery.listAvailable(user, query.page, query.limit);
  }

  @Get('orders/active')
  listActive(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(paginationSchema)) query: { page: number; limit: number },
  ) {
    return this.delivery.listActive(user, query.page, query.limit);
  }

  @Get('orders/history')
  listHistory(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(paginationSchema)) query: { page: number; limit: number },
  ) {
    return this.delivery.listHistory(user, query.page, query.limit);
  }

  @Post('orders/:orderId/accept')
  acceptOrder(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
  ) {
    return this.delivery.acceptOrder(user, params.orderId);
  }

  @Get('orders/:orderId')
  getOrder(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
  ) {
    return this.delivery.getOrder(user, params.orderId);
  }

  @Post('orders/:orderId/status')
  updateStatus(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(updateOrderStatusSchema))
    input: { status: OrderStatus; note?: string; deliveryOtp?: string },
  ) {
    return this.delivery.updateStatus(user, params.orderId, input);
  }
}
