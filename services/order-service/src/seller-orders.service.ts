import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import {
  canTransition,
  type CreateCustomMealBidInput,
  type CustomMealRequestView,
  type OrderStatus,
  type SellerOrderView,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  PrismaService,
  sendNotification,
  toNumber,
  type GatewayUser,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import {
  broadcastOrderEvent,
  ORDER_FULL_INCLUDE,
  restoreOrderStock,
  toSellerOrderView,
  type OrderFull,
} from './order-mappers';
import { PaymentClient } from './payment.client';

@Injectable()
export class SellerOrdersService {
  private readonly logger = new Logger(SellerOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentClient,
  ) {}

  private async requireSellerProfile(userId: string) {
    const seller = await this.prisma.sellerProfile.findUnique({ where: { userId } });
    if (!seller) throw ApiException.notFound('NOT_FOUND', 'Complete your kitchen profile first');
    return seller;
  }

  async listOrders(
    user: GatewayUser,
    query: { status?: OrderStatus; page: number; limit: number },
  ): Promise<Paginated<SellerOrderView>> {
    const seller = await this.requireSellerProfile(user.id);
    const where: Prisma.OrderWhereInput = { sellerId: seller.id };
    if (query.status) where.status = query.status;
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: ORDER_FULL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return buildPaginated(orders.map((order) => toSellerOrderView(order as OrderFull)), total, query.page, query.limit);
  }

  async decideOrder(
    user: GatewayUser,
    orderId: string,
    input: { action: 'ACCEPT' | 'REJECT'; reason?: string; estimatedPrepMinutes?: number },
  ): Promise<SellerOrderView> {
    const seller = await this.requireSellerProfile(user.id);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, sellerId: seller.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (order.status !== 'PENDING_SELLER_APPROVAL') {
      throw ApiException.conflict(
        'INVALID_ORDER_TRANSITION',
        `Order is already ${order.status.toLowerCase().replace(/_/g, ' ')}`,
      );
    }

    if (input.action === 'ACCEPT') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, status: 'PENDING_SELLER_APPROVAL' },
          data: {
            status: 'CONFIRMED',
            acceptedAt: new Date(),
            estimatedPrepMinutes: input.estimatedPrepMinutes ?? seller.prepTimeMinutes,
          },
        });
        if (claimed.count === 0) {
          throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order was already processed');
        }
        return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
      });

      await sendNotification(this.prisma, {
        userId: order.customerId,
        type: 'ORDER_UPDATE',
        title: 'Order confirmed',
        body: `${updated.seller.kitchenName} accepted your order ${updated.orderNumber}.`,
        data: { orderId: updated.id, status: updated.status },
      });
      await broadcastOrderEvent(
        [`order:${updated.id}`, `user:${order.customerId}`],
        'order:updated',
        { orderId: updated.id, status: updated.status },
      );
      return toSellerOrderView(updated as OrderFull);
    }

    // REJECT
    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: 'PENDING_SELLER_APPROVAL' },
        data: {
          status: 'SELLER_REJECTED',
          rejectedAt: new Date(),
          cancelledAt: new Date(),
          cancelledByRole: 'SELLER',
          cancellationReason: input.reason ?? 'Rejected by kitchen',
        },
      });
      if (claimed.count === 0) {
        throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order was already processed');
      }
      await restoreOrderStock(tx, order.items);
      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
    });

    await this.payments.releaseCoupon(order.id);
    await this.afterCancellation(updated as OrderFull, 'Kitchen could not accept your order');
    return toSellerOrderView(updated as OrderFull);
  }

  async updateStatus(
    user: GatewayUser,
    orderId: string,
    input: { status: OrderStatus; note?: string },
  ): Promise<SellerOrderView> {
    const seller = await this.requireSellerProfile(user.id);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, sellerId: seller.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');

    const allowed: OrderStatus[] = ['PREPARING', 'READY_FOR_PICKUP', 'CANCELLED_BY_SELLER'];
    if (!allowed.includes(input.status)) {
      throw ApiException.forbidden('FORBIDDEN', 'Sellers can only mark orders preparing, ready or cancelled');
    }
    if (!canTransition(order.status, input.status)) {
      throw ApiException.badRequest(
        'INVALID_ORDER_TRANSITION',
        `Cannot move order from ${order.status} to ${input.status}`,
      );
    }

    const now = new Date();
    if (input.status === 'CANCELLED_BY_SELLER') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, status: order.status },
          data: {
            status: 'CANCELLED_BY_SELLER',
            cancelledAt: now,
            cancelledByRole: 'SELLER',
            cancellationReason: input.note ?? 'Cancelled by kitchen',
          },
        });
        if (claimed.count === 0) throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order status changed');
        await restoreOrderStock(tx, order.items);
        return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
      });
      await this.payments.releaseCoupon(order.id);
      await this.afterCancellation(updated as OrderFull, 'Your order was cancelled by the kitchen');
      return toSellerOrderView(updated as OrderFull);
    }

    const timestampField =
      input.status === 'PREPARING' ? { preparingAt: now } : input.status === 'READY_FOR_PICKUP' ? { readyForPickupAt: now } : {};
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { status: input.status, ...timestampField },
      include: ORDER_FULL_INCLUDE,
    });

    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: input.status === 'PREPARING' ? 'Your food is being prepared' : 'Order ready for pickup',
      body:
        input.status === 'PREPARING'
          ? `Order ${order.orderNumber} is being freshly cooked.`
          : `Order ${order.orderNumber} is packed and waiting for a delivery partner.`,
      data: { orderId: order.id, status: input.status },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, 'riders:available'],
      'order:updated',
      { orderId: order.id, status: input.status },
    );
    return toSellerOrderView(updated as OrderFull);
  }

  async assignRider(user: GatewayUser, orderId: string, deliveryProfileId: string): Promise<SellerOrderView> {
    const seller = await this.requireSellerProfile(user.id);
    const order = await this.prisma.order.findFirst({ where: { id: orderId, sellerId: seller.id } });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    const rider = await this.prisma.deliveryProfile.findUnique({
      where: { id: deliveryProfileId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!rider || rider.approvalStatus !== 'APPROVED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Selected delivery partner is not approved');
    }
    if (order.status !== 'RIDER_ASSIGNED' && !canTransition(order.status, 'RIDER_ASSIGNED')) {
      throw ApiException.badRequest('INVALID_ORDER_TRANSITION', `Cannot assign a rider to a ${order.status} order`);
    }
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: {
        deliveryPartnerId: rider.id,
        status: 'RIDER_ASSIGNED',
        riderAssignedAt: new Date(),
      },
      include: ORDER_FULL_INCLUDE,
    });
    await sendNotification(this.prisma, {
      userId: rider.userId,
      type: 'ORDER_UPDATE',
      title: 'New delivery assigned',
      body: `Order ${order.orderNumber} has been assigned to you.`,
      data: { orderId: order.id },
    });
    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: 'Delivery partner assigned',
      body: `${rider.user.name ?? 'Your delivery partner'} will pick up order ${order.orderNumber}.`,
      data: { orderId: order.id },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `user:${rider.userId}`],
      'order:updated',
      { orderId: order.id, status: 'RIDER_ASSIGNED' },
    );
    return toSellerOrderView(updated as OrderFull);
  }

  private async afterCancellation(order: OrderFull, customerMessage: string): Promise<void> {
    if (order.paymentMethod === 'COD') {
      await sendNotification(this.prisma, {
        userId: order.customerId,
        type: 'ORDER_UPDATE',
        title: 'Order cancelled',
        body: `${customerMessage} (${order.orderNumber}).`,
        data: { orderId: order.id, status: order.status },
      });
      await broadcastOrderEvent([`order:${order.id}`, `user:${order.customerId}`], 'order:updated', {
        orderId: order.id,
        status: order.status,
      });
      return;
    }

    try {
      const refund = await this.payments.refundOrder({
        orderId: order.id,
        reason: customerMessage,
      });
      if (refund.refunded && canTransition(order.status, 'REFUNDED')) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
        });
      }
      await sendNotification(this.prisma, {
        userId: order.customerId,
        type: 'PAYMENT',
        title: 'Order cancelled & refund initiated',
        body: `${customerMessage} (${order.orderNumber}). â‚¹${refund.amount.toFixed(2)} is being refunded to your ${refund.method === 'WALLET' ? 'wallet' : 'payment method'}.`,
        data: { orderId: order.id },
      });
    } catch (error) {
      this.logger.error(`Auto-refund failed for order ${order.id}: ${(error as Error).message}`);
      await sendNotification(this.prisma, {
        userId: order.customerId,
        type: 'PAYMENT',
        title: 'Order cancelled',
        body: `${customerMessage} (${order.orderNumber}). Your refund is being processed.`,
        data: { orderId: order.id },
      });
    }
    await broadcastOrderEvent([`order:${order.id}`, `user:${order.customerId}`], 'order:updated', {
      orderId: order.id,
      status: order.status,
    });
  }

  // â”€â”€ Custom meal requests & bids (seller side) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  private haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  private serializeRequest(
    request: Prisma.CustomMealRequestGetPayload<{
      include: {
        address: { select: { areaName: true; city: true; pincode: true } };
        bids: true;
        order: { select: { id: true } };
        _count: { select: { bids: true } };
      };
    }>,
    myBid?: Prisma.CustomMealBidGetPayload<Record<string, never>> | null,
  ): CustomMealRequestView {
    return {
      id: request.id,
      customerId: request.customerId,
      sellerId: request.sellerId,
      addressId: request.addressId,
      title: request.title,
      description: request.description,
      mealType: request.mealType,
      servings: request.servings,
      dietaryNotes: request.dietaryNotes,
      budgetMin: request.budgetMin === null ? null : toNumber(request.budgetMin),
      budgetMax: request.budgetMax === null ? null : toNumber(request.budgetMax),
      requiredBy: request.requiredBy.toISOString(),
      expiresAt: request.expiresAt.toISOString(),
      status: request.status,
      dropAreaName: request.address?.areaName ?? null,
      dropCity: request.address?.city ?? null,
      dropPincode: request.address?.pincode ?? null,
      bidCount: request._count.bids,
      ...(myBid
        ? {
            bids: [
              {
                id: myBid.id,
                requestId: myBid.requestId,
                seller: {
                  id: myBid.sellerId,
                  kitchenName: '',
                  areaName: '',
                  profilePhotoUrl: null,
                  ratingAverage: 0,
                  ratingCount: 0,
                },
                amount: toNumber(myBid.amount),
                prepTimeMinutes: myBid.prepTimeMinutes,
                message: myBid.message,
                status: myBid.status,
                expiresAt: myBid.expiresAt.toISOString(),
                createdAt: myBid.createdAt.toISOString(),
              },
            ],
          }
        : {}),
      orderId: request.order?.id ?? null,
      createdAt: request.createdAt.toISOString(),
    };
  }

  async listCustomMealRequests(
    user: GatewayUser,
    query: { mealType?: string; status?: 'OPEN' | 'BIDDING' },
  ): Promise<CustomMealRequestView[]> {
    const seller = await this.requireSellerProfile(user.id);
    const requests = await this.prisma.customMealRequest.findMany({
      where: {
        status: query.status ?? { in: ['OPEN', 'BIDDING'] },
        expiresAt: { gt: new Date() },
        ...(query.mealType ? { mealType: query.mealType as Prisma.EnumMealTypeFilter['equals'] } : {}),
        OR: [{ sellerId: seller.id }, { sellerId: null }],
      },
      include: {
        address: { select: { areaName: true, city: true, pincode: true } },
        bids: { where: { sellerId: seller.id } },
        order: { select: { id: true } },
        _count: { select: { bids: true } },
      },
      orderBy: [{ requiredBy: 'asc' }],
      take: 100,
    });

    const visible = requests.filter((request) => {
      if (request.sellerId === seller.id) return true;
      if (request.dropLatitude === null || request.dropLongitude === null) return false;
      return this.haversineKm(seller.latitude, seller.longitude, request.dropLatitude, request.dropLongitude) <= 2;
    });

    return visible.map((request) => this.serializeRequest(request, request.bids[0] ?? null));
  }

  async listMyBids(user: GatewayUser, page: number, limit: number) {
    const seller = await this.requireSellerProfile(user.id);
    const where = { sellerId: seller.id };
    const [bids, total] = await this.prisma.$transaction([
      this.prisma.customMealBid.findMany({
        where,
        include: {
          request: {
            include: {
              address: { select: { areaName: true, city: true, pincode: true } },
              order: { select: { id: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.customMealBid.count({ where }),
    ]);
    const items = bids.map((bid) => ({
      id: bid.id,
      amount: toNumber(bid.amount),
      prepTimeMinutes: bid.prepTimeMinutes,
      message: bid.message,
      status: bid.status,
      expiresAt: bid.expiresAt,
      createdAt: bid.createdAt,
      request: {
        id: bid.request.id,
        title: bid.request.title,
        description: bid.request.description,
        mealType: bid.request.mealType,
        servings: bid.request.servings,
        requiredBy: bid.request.requiredBy,
        status: bid.request.status,
        dropAreaName: bid.request.address?.areaName ?? null,
        dropCity: bid.request.address?.city ?? null,
        dropPincode: bid.request.address?.pincode ?? null,
        orderId: bid.request.order?.id ?? null,
      },
    }));
    return buildPaginated(items, total, page, limit);
  }

  async placeBid(user: GatewayUser, requestId: string, input: CreateCustomMealBidInput) {
    const seller = await this.requireSellerProfile(user.id);
    if (seller.approvalStatus !== 'APPROVED') {
      throw ApiException.forbidden('ACCOUNT_PENDING_APPROVAL', 'Your kitchen is awaiting admin approval');
    }
    const request = await this.prisma.customMealRequest.findUnique({ where: { id: requestId } });
    if (!request) throw ApiException.notFound('NOT_FOUND', 'Custom meal request not found');
    if (!['OPEN', 'BIDDING'].includes(request.status) || request.expiresAt.getTime() < Date.now()) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This request is no longer accepting bids');
    }
    if (request.sellerId && request.sellerId !== seller.id) {
      throw ApiException.forbidden('FORBIDDEN', 'This request was sent to a different kitchen');
    }
    if (
      !request.sellerId &&
      (request.dropLatitude === null ||
        request.dropLongitude === null ||
        this.haversineKm(seller.latitude, seller.longitude, request.dropLatitude, request.dropLongitude) > 2)
    ) {
      throw ApiException.badRequest('OUT_OF_SERVICE_AREA', 'This request is outside your 2 KM service area');
    }

    const existing = await this.prisma.customMealBid.findUnique({
      where: { requestId_sellerId: { requestId, sellerId: seller.id } },
    });
    if (existing && !['PENDING', 'WITHDRAWN'].includes(existing.status)) {
      throw ApiException.conflict('CONFLICT', 'You have already responded to this request');
    }

    const bid = await this.prisma.customMealBid.upsert({
      where: { requestId_sellerId: { requestId, sellerId: seller.id } },
      create: {
        requestId,
        sellerId: seller.id,
        amount: new Prisma.Decimal(input.amount),
        prepTimeMinutes: input.prepTimeMinutes,
        message: input.message ?? null,
        expiresAt: request.expiresAt,
      },
      update: {
        amount: new Prisma.Decimal(input.amount),
        prepTimeMinutes: input.prepTimeMinutes,
        message: input.message ?? null,
        status: 'PENDING',
        respondedAt: null,
        expiresAt: request.expiresAt,
      },
    });

    if (request.status === 'OPEN') {
      await this.prisma.customMealRequest.updateMany({
        where: { id: requestId, status: 'OPEN' },
        data: { status: 'BIDDING' },
      });
    }

    await sendNotification(this.prisma, {
      userId: request.customerId,
      type: 'ORDER_UPDATE',
      title: 'New bid received',
      body: `${seller.kitchenName} quoted â‚¹${input.amount.toFixed(0)} for "${request.title}".`,
      data: { requestId, bidId: bid.id },
    });
    await broadcastOrderEvent(
      [`custom-meal:${requestId}`, `user:${request.customerId}`],
      'custom-meal:bid',
      { requestId, bidId: bid.id, amount: input.amount },
    );

    return {
      id: bid.id,
      requestId: bid.requestId,
      amount: toNumber(bid.amount),
      prepTimeMinutes: bid.prepTimeMinutes,
      message: bid.message,
      status: bid.status,
      expiresAt: bid.expiresAt,
      createdAt: bid.createdAt,
    };
  }

  async withdrawBid(user: GatewayUser, bidId: string) {
    const seller = await this.requireSellerProfile(user.id);
    const bid = await this.prisma.customMealBid.findFirst({ where: { id: bidId, sellerId: seller.id } });
    if (!bid) throw ApiException.notFound('NOT_FOUND', 'Bid not found');
    if (bid.status !== 'PENDING') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Only pending bids can be withdrawn');
    }
    const updated = await this.prisma.customMealBid.update({
      where: { id: bid.id },
      data: { status: 'WITHDRAWN', respondedAt: new Date() },
    });
    return { id: updated.id, status: updated.status };
  }
}

