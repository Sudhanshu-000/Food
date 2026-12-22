import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { CurrentUser, InternalGuard, PrismaService, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { orderIdParamSchema } from '@ghar-ka-khana/shared-types';
import { ZodValidationPipe } from '@ghar-ka-khana/service-kit';

@Controller('internal/orders')
@UseGuards(InternalGuard)
export class InternalOrdersController {
  constructor(private readonly prisma: PrismaService) {}

  /** Allows the gateway to authorise Socket.IO room subscriptions. */
  @Get(':orderId/access')
  async access(
    @Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string },
    @CurrentUser() user: GatewayUser,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        customerId: true,
        seller: { select: { userId: true } },
        deliveryPartner: { select: { userId: true } },
      },
    });
    if (!order) return { orderId: params.orderId, allowed: false };
    const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
    const allowed =
      isAdmin ||
      order.customerId === user?.id ||
      order.seller.userId === user?.id ||
      order.deliveryPartner?.userId === user?.id;
    return { orderId: order.id, allowed };
  }

  @Get(':orderId')
  async summary(@Param(new ZodValidationPipe(orderIdParamSchema)) params: { orderId: string }) {
    const order = await this.prisma.order.findUnique({
      where: { id: params.orderId },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        totalAmount: true,
        customerId: true,
        seller: { select: { id: true, userId: true, kitchenName: true } },
        deliveryPartner: { select: { id: true, userId: true } },
      },
    });
    if (!order) return null;
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      paymentMethod: order.paymentMethod,
      totalAmount: order.totalAmount,
      customerId: order.customerId,
      sellerId: order.seller.id,
      sellerUserId: order.seller.userId,
      kitchenName: order.seller.kitchenName,
      deliveryPartnerId: order.deliveryPartner?.id ?? null,
      deliveryPartnerUserId: order.deliveryPartner?.userId ?? null,
    };
  }
}
