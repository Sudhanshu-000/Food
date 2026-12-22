import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  adminCreateUserSchema,
  adminResetPasswordSchema,
  adminSellerDecisionSchema,
  adminUpdateUserSchema,
  adminUserListQuerySchema,
  approvalQueueQuerySchema,
  sellerIdParamSchema,
  toggleKitchenStatusSchema,
  toggleRiderStatusSchema,
  userIdParamSchema,
  type AdminCreateUserInput,
  type AdminSellerDecisionInput,
  type AdminUpdateUserInput,
  type UserRole,
} from '@ghar-ka-khana/shared-types';
import { CurrentUser, Roles, ZodValidationPipe, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { AdminService } from './admin.service';

const deliveryIdParamSchema = z.object({ deliveryProfileId: z.string().uuid() });

@Controller('admin')
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('users')
  listUsers(@Query(new ZodValidationPipe(adminUserListQuerySchema)) query: z.infer<typeof adminUserListQuerySchema>) {
    return this.admin.listUsers({
      role: query.role as UserRole | undefined,
      status: query.status,
      search: query.search,
      page: query.page,
      limit: query.limit,
    });
  }

  @Post('users')
  createUser(
    @CurrentUser() admin: GatewayUser,
    @Body(new ZodValidationPipe(adminCreateUserSchema)) input: AdminCreateUserInput,
  ) {
    return this.admin.createUser(admin.id, input);
  }

  @Patch('users/:userId')
  updateUser(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(userIdParamSchema)) params: { userId: string },
    @Body(new ZodValidationPipe(adminUpdateUserSchema)) input: AdminUpdateUserInput,
  ) {
    return this.admin.updateUser(admin.id, params.userId, input);
  }

  @Post('users/:userId/reset-password')
  resetPassword(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(userIdParamSchema)) params: { userId: string },
    @Body(new ZodValidationPipe(adminResetPasswordSchema)) body: { newPassword: string },
  ) {
    return this.admin.resetUserPassword(admin.id, params.userId, body.newPassword);
  }

  @Get('sellers')
  listSellers(
    @Query(new ZodValidationPipe(approvalQueueQuerySchema))
    query: z.infer<typeof approvalQueueQuerySchema>,
  ) {
    return this.admin.listSellers({
      approvalStatus: query.approvalStatus,
      search: query.search,
      page: query.page,
      limit: query.limit,
    });
  }

  @Post('sellers/:sellerId/decision')
  decideSeller(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(sellerIdParamSchema)) params: { sellerId: string },
    @Body(new ZodValidationPipe(adminSellerDecisionSchema)) input: AdminSellerDecisionInput,
  ) {
    return this.admin.decideSeller(admin.id, params.sellerId, input);
  }

  @Patch('sellers/:sellerId/kitchen-status')
  setSellerKitchenStatus(
    @Param(new ZodValidationPipe(sellerIdParamSchema)) params: { sellerId: string },
    @Body(new ZodValidationPipe(toggleKitchenStatusSchema))
    input: { kitchenStatus: 'ONLINE' | 'OFFLINE' },
  ) {
    return this.admin.setSellerKitchenStatus(params.sellerId, input.kitchenStatus);
  }

  @Get('deliveries')
  listDeliveries(
    @Query(new ZodValidationPipe(approvalQueueQuerySchema))
    query: z.infer<typeof approvalQueueQuerySchema>,
  ) {
    return this.admin.listDeliveries({
      approvalStatus: query.approvalStatus,
      search: query.search,
      page: query.page,
      limit: query.limit,
    });
  }

  @Post('deliveries/:deliveryProfileId/decision')
  decideDelivery(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(deliveryIdParamSchema)) params: { deliveryProfileId: string },
    @Body(new ZodValidationPipe(adminSellerDecisionSchema)) input: AdminSellerDecisionInput,
  ) {
    return this.admin.decideDelivery(admin.id, params.deliveryProfileId, input);
  }

  @Patch('deliveries/:deliveryProfileId/online-status')
  setDeliveryOnlineStatus(
    @Param(new ZodValidationPipe(deliveryIdParamSchema)) params: { deliveryProfileId: string },
    @Body(new ZodValidationPipe(toggleRiderStatusSchema)) input: { isOnline: boolean },
  ) {
    return this.admin.setDeliveryOnlineStatus(params.deliveryProfileId, input.isOnline);
  }
}
