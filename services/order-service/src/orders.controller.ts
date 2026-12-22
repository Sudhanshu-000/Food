import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  callContactQuerySchema,
  cancelOrderSchema,
  createOrderSchema,
  orderIdParamSchema,
  orderListQuerySchema,
  rateOrderSchema,
  type CreateOrderInput,
  type RateOrderInput,
} from '@ghar-ka-khana/shared-types';
import { uuidSchema } from '@ghar-ka-khana/shared-types';
import { orderItemInputSchema } from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { OrdersService } from './orders.service';

const quoteSchema = z.object({
  sellerId: uuidSchema,
  addressId: uuidSchema,
  items: z.array(orderItemInputSchema).min(1).max(30),
  couponCode: z.string().trim().toUpperCase().min(3).max(30).optional(),
});

@Controller('orders')
@Roles('CUSTOMER')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post('quote')
  quote(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(quoteSchema)) input: z.infer<typeof quoteSchema>,
  ) {
    return this.orders.quote(user, input);
  }

  @Post()
  create(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(createOrderSchema)) input: CreateOrderInput,
  ) {
    return this.orders.createOrder(user, input);
  }

  @Get()
  list(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(orderListQuerySchema)) query: z.infer<typeof orderListQuerySchema>,
  ) {
    return this.orders.listOrders(user, query);
  }

  /** Any order participant (customer/seller/rider) resolves calls per CALL_PERMISSIONS. */
  @Get('call-contact')
  @Roles('CUSTOMER', 'SELLER', 'DELIVERY_PARTNER')
  callContact(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(callContactQuerySchema)) query: z.infer<typeof callContactQuerySchema>,
  ) {
    return this.orders.callContact(user, query);
  }

  @Get(':orderId')
  getOne(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
  ) {
    return this.orders.getOrder(user, params.orderId);
  }

  @Post(':orderId/cancel')
  cancel(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(cancelOrderSchema)) input: { reason: string },
  ) {
    return this.orders.cancelOrder(user, params.orderId, input.reason);
  }

  @Post(':orderId/rate')
  rate(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(rateOrderSchema)) input: RateOrderInput,
  ) {
    return this.orders.rateOrder(user, params.orderId, input);
  }
}
