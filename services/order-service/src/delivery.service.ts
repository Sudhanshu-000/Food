import { Injectable, Logger } from '@nestjs/common';
import { Prisma, RIDER_DISPATCH_RADIUS_METERS } from '@ghar-ka-khana/database';
import {
  canTransition,
  type DeliveryOrderView,
  type OrderStatus,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  PrismaService,
  RedisService,
  sendNotification,
  toNumber,
  type GatewayUser,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import {
  broadcastOrderEvent,
  ORDER_FULL_INCLUDE,
  toDeliveryOrderView,
  type OrderFull,
} from './order-mappers';
import { PaymentClient } from './payment.client';

const ASSIGNABLE_STATUSES: OrderStatus[] = ['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'];
const ACTIVE_RIDER_STATUSES: OrderStatus[] = ['RIDER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'];

export interface AvailableDeliveryOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  pickupAreaName: string;
  pickupCity: string;
  dropAreaName: string;
  dropCity: string;
  distanceKm: number | null;
  riderEarning: number;
  amountToCollect: number;
  itemCount: number;
  createdAt: string;
}

@Injectable()
export class DeliveryService {
  private readonly logger = new Logger(DeliveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentClient,
    private readonly redis: RedisService,
  ) {}

  private haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  private async requireRider(userId: string) {
    const rider = await this.prisma.deliveryProfile.findUnique({ where: { userId } });
    if (!rider) throw ApiException.notFound('NOT_FOUND', 'Complete your delivery partner profile first');
    if (rider.approvalStatus !== 'APPROVED') {
      throw ApiException.forbidden('ACCOUNT_PENDING_APPROVAL', 'Your delivery partner profile is awaiting approval');
    }
    return rider;
  }

  async toggleStatus(user: GatewayUser, input: { isOnline: boolean }) {
    const rider = await this.requireRider(user.id);
    const updated = await this.prisma.deliveryProfile.update({
      where: { id: rider.id },
      data: { isOnline: input.isOnline, lastLocationAt: new Date() },
      select: { id: true, isOnline: true, approvalStatus: true },
    });
    return { deliveryProfileId: updated.id, isOnline: updated.isOnline, approvalStatus: updated.approvalStatus };
  }

  async listAvailable(
    user: GatewayUser,
    page: number,
    limit: number,
  ): Promise<Paginated<AvailableDeliveryOrder>> {
    const rider = await this.requireRider(user.id);
    if (rider.currentLatitude === null || rider.currentLongitude === null) {
      return buildPaginated<AvailableDeliveryOrder>([], 0, page, limit);
    }
    const riderLatitude = rider.currentLatitude;
    const riderLongitude = rider.currentLongitude;
    const candidates = await this.prisma.order.findMany({
      where: { deliveryPartnerId: null, status: { in: ASSIGNABLE_STATUSES } },
      include: {
        items: { select: { quantity: true } },
        seller: { select: { latitude: true, longitude: true } },
      },
      orderBy: [{ readyForPickupAt: 'asc' }, { createdAt: 'asc' }],
      take: 300,
    });
    const nearby = candidates.filter(
      (order) =>
        order.seller.latitude !== null &&
        order.seller.longitude !== null &&
        this.haversineKm(riderLatitude, riderLongitude, order.seller.latitude, order.seller.longitude) *
          1000 <=
          RIDER_DISPATCH_RADIUS_METERS,
    );
    const total = nearby.length;
    const slice = nearby.slice((page - 1) * limit, page * limit);
    const items: AvailableDeliveryOrder[] = slice.map((order) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      pickupAreaName: order.pickupAreaName,
      pickupCity: order.pickupCity,
      dropAreaName: order.dropAreaName,
      dropCity: order.dropCity,
      distanceKm: order.distanceKm === null ? null : toNumber(order.distanceKm),
      riderEarning: toNumber(order.riderEarning),
      amountToCollect:
        order.paymentMethod === 'COD' && order.paymentStatus !== 'CAPTURED' ? toNumber(order.totalAmount) : 0,
      itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
      createdAt: order.createdAt.toISOString(),
    }));
    return buildPaginated(items, total, page, limit);
  }

  async acceptOrder(user: GatewayUser, orderId: string): Promise<DeliveryOrderView> {
    const rider = await this.requireRider(user.id);
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (!ASSIGNABLE_STATUSES.includes(order.status)) {
      throw ApiException.badRequest('INVALID_ORDER_TRANSITION', 'This order is not available for pickup');
    }
    const claimed = await this.prisma.order.updateMany({
      where: { id: orderId, deliveryPartnerId: null, status: { in: ASSIGNABLE_STATUSES } },
      data: { deliveryPartnerId: rider.id, status: 'RIDER_ASSIGNED', riderAssignedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw ApiException.conflict('ALREADY_TAKEN', 'This order was already accepted by another rider');
    }
    const updated = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: ORDER_FULL_INCLUDE,
    });

    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: 'Delivery partner assigned',
      body: `Order ${order.orderNumber} has been picked up by a delivery partner.`,
      data: { orderId: order.id },
    });
    await sendNotification(this.prisma, {
      userId: updated.seller.userId,
      type: 'ORDER_UPDATE',
      title: 'Rider on the way',
      body: `A delivery partner accepted order ${order.orderNumber}.`,
      data: { orderId: order.id },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `seller:${updated.seller.userId}`, 'riders:available'],
      'order:updated',
      { orderId: order.id, status: 'RIDER_ASSIGNED' },
    );
    return toDeliveryOrderView(updated as OrderFull);
  }

  async listActive(
    user: GatewayUser,
    page: number,
    limit: number,
  ): Promise<Paginated<DeliveryOrderView>> {
    const rider = await this.requireRider(user.id);
    const where: Prisma.OrderWhereInput = {
      deliveryPartnerId: rider.id,
      status: { in: ACTIVE_RIDER_STATUSES },
    };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: ORDER_FULL_INCLUDE,
        orderBy: { riderAssignedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return buildPaginated(orders.map((order) => toDeliveryOrderView(order as OrderFull)), total, page, limit);
  }

  async listHistory(
    user: GatewayUser,
    page: number,
    limit: number,
  ): Promise<Paginated<DeliveryOrderView>> {
    const rider = await this.requireRider(user.id);
    const where: Prisma.OrderWhereInput = {
      deliveryPartnerId: rider.id,
      status: { in: ['DELIVERED', 'CANCELLED_BY_ADMIN', 'REFUNDED'] },
    };
    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: ORDER_FULL_INCLUDE,
        orderBy: { deliveredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return buildPaginated(orders.map((order) => toDeliveryOrderView(order as OrderFull)), total, page, limit);
  }

  async getOrder(user: GatewayUser, orderId: string): Promise<DeliveryOrderView> {
    const rider = await this.requireRider(user.id);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, deliveryPartnerId: rider.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    return toDeliveryOrderView(order as OrderFull);
  }

  async updateStatus(
    user: GatewayUser,
    orderId: string,
    input: { status: OrderStatus; note?: string; deliveryOtp?: string },
  ): Promise<DeliveryOrderView> {
    const rider = await this.requireRider(user.id);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, deliveryPartnerId: rider.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');

    const allowed: OrderStatus[] = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'READY_FOR_PICKUP'];
    if (!allowed.includes(input.status)) {
      throw ApiException.forbidden(
        'FORBIDDEN',
        'Delivery partners can only mark picked up, out for delivery, delivered or release the order',
      );
    }
    if (!canTransition(order.status, input.status)) {
      throw ApiException.badRequest(
        'INVALID_ORDER_TRANSITION',
        `Cannot move order from ${order.status} to ${input.status}`,
      );
    }

    const now = new Date();

    if (input.status === 'READY_FOR_PICKUP') {
      // Rider releases the order back to the seller's pool.
      const released = await this.prisma.order.updateMany({
        where: { id: order.id, deliveryPartnerId: rider.id, status: 'RIDER_ASSIGNED' },
        data: { deliveryPartnerId: null, riderAssignedAt: null, status: 'READY_FOR_PICKUP' },
      });
      if (released.count === 0) throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order status changed');
      const updated = await this.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_FULL_INCLUDE,
      });
      await sendNotification(this.prisma, {
        userId: updated.seller.userId,
        type: 'ORDER_UPDATE',
        title: 'Rider released the order',
        body: `Order ${order.orderNumber} is back in the pool. Please assign another rider.`,
        data: { orderId: order.id },
      });
      await broadcastOrderEvent(
        [`seller:${updated.seller.userId}`, 'riders:available', `order:${order.id}`],
        'order:updated',
        { orderId: order.id, status: 'READY_FOR_PICKUP' },
      );
      return toDeliveryOrderView(updated as OrderFull);
    }

    if (input.status === 'DELIVERED') {
      if (!input.deliveryOtp || !order.deliveryOtp || input.deliveryOtp !== order.deliveryOtp) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Incorrect delivery OTP. Ask the customer for the 4-digit OTP.');
      }
      const updated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, status: order.status, deliveryPartnerId: rider.id },
          data: {
            status: 'DELIVERED',
            deliveredAt: now,
            deliveryOtpVerifiedAt: now,
            ...(order.paymentMethod === 'COD' ? { paymentStatus: 'CAPTURED' } : {}),
          },
        });
        if (claimed.count === 0) throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order status changed');
        for (const item of order.items) {
          if (item.dishId) {
            await tx.dish.update({
              where: { id: item.dishId },
              data: { totalOrdered: { increment: item.quantity } },
            });
          }
        }
        await tx.deliveryProfile.update({
          where: { id: rider.id },
          data: { totalDeliveries: { increment: 1 }, lastLocationAt: now },
        });
        return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
      });

      try {
        await this.payments.settleOrder(order.id);
        await this.redis.set(`settled:${order.id}`, '1', 30 * 24 * 60 * 60);
      } catch (error) {
        // Sweeper retries settlements for delivered, unsettled orders.
        this.logger.error(`Settlement failed for order ${order.id}: ${(error as Error).message}`);
      }

      await sendNotification(this.prisma, {
        userId: order.customerId,
        type: 'ORDER_UPDATE',
        title: 'Order delivered ðŸŽ‰',
        body: `Enjoy your meal from ${updated.seller.kitchenName}! Tap to rate your experience.`,
        data: { orderId: order.id },
      });
      await sendNotification(this.prisma, {
        userId: updated.seller.userId,
        type: 'ORDER_UPDATE',
        title: 'Order delivered',
        body: `Order ${order.orderNumber} was delivered successfully.`,
        data: { orderId: order.id },
      });
      await broadcastOrderEvent(
        [`order:${order.id}`, `user:${order.customerId}`, `seller:${updated.seller.userId}`],
        'order:updated',
        { orderId: order.id, status: 'DELIVERED' },
      );
      return toDeliveryOrderView(updated as OrderFull);
    }

    const timestampField =
      input.status === 'PICKED_UP' ? { pickedUpAt: now } : input.status === 'OUT_FOR_DELIVERY' ? { outForDeliveryAt: now } : {};
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { status: input.status, ...timestampField },
      include: ORDER_FULL_INCLUDE,
    });
    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: input.status === 'PICKED_UP' ? 'Rider picked up your order' : 'Order is out for delivery',
      body:
        input.status === 'PICKED_UP'
          ? `Your food from ${updated.seller.kitchenName} is on the way to you.`
          : `Your order ${order.orderNumber} is arriving soon. Share the OTP at delivery.`,
      data: { orderId: order.id, status: input.status },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `seller:${updated.seller.userId}`],
      'order:updated',
      { orderId: order.id, status: input.status },
    );
    return toDeliveryOrderView(updated as OrderFull);
  }

  async summary(user: GatewayUser) {
    const rider = await this.requireRider(user.id);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const [activeCount, todayDelivered, totals, todayOrders] = await this.prisma.$transaction([
      this.prisma.order.count({ where: { deliveryPartnerId: rider.id, status: { in: ACTIVE_RIDER_STATUSES } } }),
      this.prisma.order.count({
        where: { deliveryPartnerId: rider.id, status: 'DELIVERED', deliveredAt: { gte: startOfDay } },
      }),
      this.prisma.order.aggregate({
        where: { deliveryPartnerId: rider.id, status: 'DELIVERED' },
        _sum: { riderEarning: true },
        _count: { _all: true },
      }),
      this.prisma.order.aggregate({
        where: { deliveryPartnerId: rider.id, status: 'DELIVERED', deliveredAt: { gte: startOfDay } },
        _sum: { riderEarning: true },
      }),
    ]);
    return {
      deliveryProfileId: rider.id,
      isOnline: rider.isOnline,
      ratingAverage: toNumber(rider.ratingAverage),
      ratingCount: rider.ratingCount,
      activeOrders: activeCount,
      todayDelivered,
      todayEarnings: toNumber(todayOrders._sum.riderEarning),
      totalDelivered: totals._count._all,
      totalEarnings: toNumber(totals._sum.riderEarning),
    };
  }
}

