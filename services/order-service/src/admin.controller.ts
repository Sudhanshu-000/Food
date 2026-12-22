import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  adminDishDecisionSchema,
  adminDishListQuerySchema,
  adminOrderListQuerySchema,
  assignRiderSchema,
  dishIdParamSchema,
  orderIdParamSchema,
  updateOrderStatusSchema,
  type AdminDishListQuery,
  type AdminOrderListQuery,
  type OrderStatus,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { AdminOrdersService } from './admin-orders.service';

const nearbyRidersQuerySchema = z.object({
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(200).max(10000).default(5000),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@Controller('admin')
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminOrdersController {
  constructor(private readonly adminOrders: AdminOrdersService) {}

  @Get('orders')
  listOrders(
    @Query(new ZodValidationPipe(adminOrderListQuerySchema)) query: AdminOrderListQuery,
  ) {
    return this.adminOrders.listOrders(query);
  }

  @Get('orders/:orderId')
  getOrder(@Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string }) {
    return this.adminOrders.getOrder(params.orderId);
  }

  @Post('orders/:orderId/status')
  updateStatus(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(updateOrderStatusSchema))
    input: { status: OrderStatus; note?: string },
  ) {
    return this.adminOrders.updateStatus(user, params.orderId, input);
  }

  @Post('orders/:orderId/assign-rider')
  assignRider(
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(assignRiderSchema)) input: z.infer<typeof assignRiderSchema>,
  ) {
    return this.adminOrders.assignRider(params.orderId, input.deliveryProfileId);
  }

  @Get('dishes')
  listDishes(@Query(new ZodValidationPipe(adminDishListQuerySchema)) query: AdminDishListQuery) {
    return this.adminOrders.listDishes(query);
  }

  @Post('dishes/:dishId/decision')
  decideDish(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(dishIdParamSchema)) params: { dishId: string },
    @Body(new ZodValidationPipe(adminDishDecisionSchema))
    input: z.infer<typeof adminDishDecisionSchema>,
  ) {
    return this.adminOrders.decideDish(user, params.dishId, input);
  }

  @Get('analytics/overview')
  analyticsOverview() {
    return this.adminOrders.analyticsOverview();
  }

  @Get('riders/nearby')
  nearbyRiders(
    @Query(new ZodValidationPipe(nearbyRidersQuerySchema)) query: z.infer<typeof nearbyRidersQuerySchema>,
  ) {
    return this.adminOrders.nearbyRiders(query.latitude, query.longitude, query.radiusMeters, query.limit);
  }
}
