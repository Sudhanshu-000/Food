import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  assignRiderSchema,
  bidIdParamSchema,
  createCustomMealBidSchema,
  createDishSchema,
  customMealIdParamSchema,
  customMealRequestSellerListQuery,
  dishIdParamSchema,
  orderIdParamSchema,
  orderListQuerySchema,
  sellerDishQuerySchema,
  sellerOrderDecisionSchema,
  toggleKitchenStatusSchema,
  updateDishSchema,
  updateOrderStatusSchema,
  updatePortionsSchema,
  type AssignRiderInput,
  type CreateCustomMealBidInput,
  type CreateDishInput,
  type OrderStatus,
  type ToggleKitchenStatusInput,
  type UpdateDishInput,
  type UpdatePortionsInput,
} from '@ghar-ka-khana/shared-types';
import { z } from 'zod';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { CatalogService } from './catalog.service';
import { SellerOrdersService } from './seller-orders.service';

const bidsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

@Controller('sellers/me')
@Roles('SELLER')
export class SellerController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly sellerOrders: SellerOrdersService,
  ) {}

  // ── Dishes & kitchen ───────────────────────────────────────────────────────

  @Get('dishes')
  listDishes(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(sellerDishQuerySchema)) query: z.infer<typeof sellerDishQuerySchema>,
  ) {
    return this.catalog.listDishes(user.id, query);
  }

  @Post('dishes')
  createDish(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(createDishSchema)) input: CreateDishInput,
  ) {
    return this.catalog.createDish(user.id, input);
  }

  @Patch('dishes/:dishId')
  updateDish(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(dishIdParamSchema)) params: { dishId: string },
    @Body(new ZodValidationPipe(updateDishSchema)) input: UpdateDishInput,
  ) {
    return this.catalog.updateDish(user.id, params.dishId, input);
  }

  @Patch('dishes/:dishId/portions')
  updatePortions(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(dishIdParamSchema)) params: { dishId: string },
    @Body(new ZodValidationPipe(updatePortionsSchema)) input: UpdatePortionsInput,
  ) {
    return this.catalog.updatePortions(user.id, params.dishId, input);
  }

  @Delete('dishes/:dishId')
  archiveDish(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(dishIdParamSchema)) params: { dishId: string },
  ) {
    return this.catalog.archiveDish(user.id, params.dishId);
  }

  @Patch('kitchen-status')
  setKitchenStatus(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(toggleKitchenStatusSchema)) input: ToggleKitchenStatusInput,
  ) {
    return this.catalog.setKitchenStatus(user.id, input);
  }

  // ── Orders ─────────────────────────────────────────────────────────────────

  @Get('orders')
  listOrders(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(orderListQuerySchema))
    query: z.infer<typeof orderListQuerySchema>,
  ) {
    return this.sellerOrders.listOrders(user, query);
  }

  @Post('orders/:orderId/decision')
  decideOrder(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(sellerOrderDecisionSchema))
    input: z.infer<typeof sellerOrderDecisionSchema>,
  ) {
    return this.sellerOrders.decideOrder(user, params.orderId, input);
  }

  @Post('orders/:orderId/status')
  updateOrderStatus(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(updateOrderStatusSchema))
    input: { status: OrderStatus; note?: string },
  ) {
    return this.sellerOrders.updateStatus(user, params.orderId, input);
  }

  @Post('orders/:orderId/assign-rider')
  assignRider(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @Body(new ZodValidationPipe(assignRiderSchema)) input: z.infer<typeof assignRiderSchema>,
  ) {
    return this.sellerOrders.assignRider(user, params.orderId, input.deliveryProfileId);
  }

  // ── Custom meal requests & bids ────────────────────────────────────────────

  @Get('custom-meals')
  listCustomMealRequests(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(customMealRequestSellerListQuery))
    query: z.infer<typeof customMealRequestSellerListQuery>,
  ) {
    return this.sellerOrders.listCustomMealRequests(user, query);
  }

  @Get('bids')
  listMyBids(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(bidsQuerySchema)) query: { page: number; limit: number },
  ) {
    return this.sellerOrders.listMyBids(user, query.page, query.limit);
  }

  @Post('custom-meals/:requestId/bids')
  placeBid(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(customMealIdParamSchema)) params: { requestId: string },
    @Body(new ZodValidationPipe(createCustomMealBidSchema)) input: CreateCustomMealBidInput,
  ) {
    return this.sellerOrders.placeBid(user, params.requestId, input);
  }

  @Patch('bids/:bidId/withdraw')
  withdrawBid(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(bidIdParamSchema)) params: { bidId: string },
  ) {
    return this.sellerOrders.withdrawBid(user, params.bidId);
  }
}

export type { AssignRiderInput };
