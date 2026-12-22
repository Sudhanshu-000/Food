import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  acceptBidSchema,
  bidIdParamSchema,
  createCustomMealRequestSchema,
  customMealIdParamSchema,
  customMealListQuerySchema,
  type AcceptBidInput,
  type CreateCustomMealRequestInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  Roles,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import { CustomMealsService } from './custom-meals.service';

@Controller('custom-meals')
@Roles('CUSTOMER')
export class CustomMealsController {
  constructor(private readonly customMeals: CustomMealsService) {}

  @Post()
  create(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(createCustomMealRequestSchema)) input: CreateCustomMealRequestInput,
  ) {
    return this.customMeals.createRequest(user, input);
  }

  @Get()
  list(
    @CurrentUser() user: GatewayUser,
    @Query(new ZodValidationPipe(customMealListQuerySchema))
    query: z.infer<typeof customMealListQuerySchema>,
  ) {
    return this.customMeals.listMine(user, query);
  }

  @Get(':requestId')
  getOne(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(customMealIdParamSchema)) params: { requestId: string },
  ) {
    return this.customMeals.getOne(user, params.requestId);
  }

  @Post(':requestId/accept-bid')
  acceptBid(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(customMealIdParamSchema)) params: { requestId: string },
    @Body(new ZodValidationPipe(acceptBidSchema)) input: AcceptBidInput,
  ) {
    return this.customMeals.acceptBid(user, params.requestId, input);
  }

  @Post(':requestId/bids/:bidId/reject')
  rejectBid(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(z.object({ requestId: customMealIdParamSchema.shape.requestId, bidId: bidIdParamSchema.shape.bidId })))
    params: { requestId: string; bidId: string },
  ) {
    return this.customMeals.rejectBid(user, params.requestId, params.bidId);
  }

  @Post(':requestId/cancel')
  cancel(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(customMealIdParamSchema)) params: { requestId: string },
  ) {
    return this.customMeals.cancelRequest(user, params.requestId);
  }
}
