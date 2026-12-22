import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import {
  canTransition,
  type AdminDishListQuery,
  type AdminOrderListQuery,
  type OrderStatus,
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
  toDeliveryOrderView,
  type OrderFull,
} from './order-mappers';
import { PaymentClient } from './payment.client';

const PRE_DELIVERY_STATUSES: OrderStatus[] = [
  'PENDING_SELLER_APPROVAL',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];

@Injectable()
export class AdminOrdersService {
  private readonly logger = new Logger(AdminOrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentClient,
  ) {}

  private toAdminOrderView(order: OrderFull) {
    return {
      id: order.id,
      orderNumber: order.orderNumber,
      type: order.type,
      status: order.status,
      customer: {
        id: order.customer.id,
        name: order.customer.name,
        phone: order.customer.phone,
        email: order.customer.email,
      },
      seller: {
        id: order.seller.id,
        userId: order.seller.userId,
        kitchenName: order.seller.kitchenName,
        areaName: order.seller.areaName,
      },
      deliveryPartner: order.deliveryPartner
        ? {
            id: order.deliveryPartner.id,
            userId: order.deliveryPartner.userId,
            name: order.deliveryPartner.user.name,
            phone: order.deliveryPartner.user.phone,
          }
        : null,
      pickup: {
        contactName: order.pickupContactName,
        contactPhone: order.pickupContactPhone,
        addressLine1: order.pickupAddressLine1,
        addressLine2: order.pickupAddressLine2,
        landmark: order.pickupLandmark,
        areaName: order.pickupAreaName,
        city: order.pickupCity,
        state: order.pickupState,
        pincode: order.pickupPincode,
        latitude: order.pickupLatitude,
        longitude: order.pickupLongitude,
      },
      drop: {
        contactName: order.dropContactName,
        contactPhone: order.dropContactPhone,
        addressLine1: order.dropAddressLine1,
        addressLine2: order.dropAddressLine2,
        landmark: order.dropLandmark,
        areaName: order.dropAreaName,
        city: order.dropCity,
        state: order.dropState,
        pincode: order.dropPincode,
        latitude: order.dropLatitude,
        longitude: order.dropLongitude,
        instructions: order.dropInstructions,
      },
      items: order.items.map((item) => ({
        id: item.id,
        dishId: item.dishId,
        name: item.nameSnapshot,
        image: item.imageSnapshot,
        foodType: item.foodType,
        unitPrice: toNumber(item.unitPrice),
        quantity: item.quantity,
        totalPrice: toNumber(item.totalPrice),
        isCustomItem: item.isCustomItem,
        notes: item.notes,
      })),
      pricing: {
        itemsSubtotal: toNumber(order.itemsSubtotal),
        packagingFee: toNumber(order.packagingFee),
        deliveryFee: toNumber(order.deliveryFee),
        platformFee: toNumber(order.platformFee),
        taxAmount: toNumber(order.taxAmount),
        discountAmount: toNumber(order.discountAmount),
        totalAmount: toNumber(order.totalAmount),
        couponCode: order.couponCode,
        commissionRatePercent: toNumber(order.commissionRatePercent),
        commissionAmount: toNumber(order.commissionAmount),
        sellerEarning: toNumber(order.sellerEarning),
        riderEarning: toNumber(order.riderEarning),
      },
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      distanceKm: order.distanceKm === null ? null : toNumber(order.distanceKm),
      cancellationReason: order.cancellationReason,
      cancelledByRole: order.cancelledByRole,
      timestamps: {
        createdAt: order.createdAt.toISOString(),
        acceptedAt: order.acceptedAt?.toISOString() ?? null,
        rejectedAt: order.rejectedAt?.toISOString() ?? null,
        preparingAt: order.preparingAt?.toISOString() ?? null,
        readyForPickupAt: order.readyForPickupAt?.toISOString() ?? null,
        riderAssignedAt: order.riderAssignedAt?.toISOString() ?? null,
        pickedUpAt: order.pickedUpAt?.toISOString() ?? null,
        outForDeliveryAt: order.outForDeliveryAt?.toISOString() ?? null,
        deliveredAt: order.deliveredAt?.toISOString() ?? null,
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
      },
    };
  }

  async listOrders(query: AdminOrderListQuery): Promise<Paginated<ReturnType<AdminOrdersService['toAdminOrderView']>>> {
    const where: Prisma.OrderWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { orderNumber: { contains: query.search, mode: 'insensitive' } },
        { dropContactName: { contains: query.search, mode: 'insensitive' } },
        { dropContactPhone: { contains: query.search } },
        { customer: { name: { contains: query.search, mode: 'insensitive' } } },
        { customer: { phone: { contains: query.search } } },
        { seller: { kitchenName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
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
    return buildPaginated(
      orders.map((order) => this.toAdminOrderView(order as OrderFull)),
      total,
      query.page,
      query.limit,
    );
  }

  async getOrder(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        ...ORDER_FULL_INCLUDE,
        paymentTransactions: { orderBy: { createdAt: 'desc' } },
        ratingReview: true,
      },
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    return {
      ...this.toAdminOrderView(order as unknown as OrderFull),
      transactions: order.paymentTransactions.map((tx) => ({
        id: tx.id,
        type: tx.type,
        method: tx.method,
        status: tx.status,
        amount: toNumber(tx.amount),
        razorpayOrderId: tx.razorpayOrderId,
        razorpayPaymentId: tx.razorpayPaymentId,
        refundAmount: toNumber(tx.refundAmount),
        createdAt: tx.createdAt,
      })),
      rating: order.ratingReview
        ? {
            sellerRating: order.ratingReview.sellerRating,
            deliveryRating: order.ratingReview.deliveryRating,
            dishRating: order.ratingReview.dishRating,
            comment: order.ratingReview.comment,
            tags: order.ratingReview.tags,
            createdAt: order.ratingReview.createdAt,
          }
        : null,
    };
  }

  async updateStatus(admin: GatewayUser, orderId: string, input: { status: OrderStatus; note?: string }) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: ORDER_FULL_INCLUDE });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (order.status === input.status) {
      return this.toAdminOrderView(order as OrderFull);
    }
    if (!canTransition(order.status, input.status)) {
      throw ApiException.badRequest(
        'INVALID_ORDER_TRANSITION',
        `Cannot move order from ${order.status} to ${input.status}`,
      );
    }
    const now = new Date();

    if (input.status === 'CANCELLED_BY_ADMIN' || input.status === 'CANCELLED_BY_SELLER') {
      const updated = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.order.updateMany({
          where: { id: order.id, status: order.status },
          data: {
            status: input.status,
            cancelledAt: now,
            cancelledByRole: input.status === 'CANCELLED_BY_ADMIN' ? 'ADMIN' : 'SELLER',
            cancellationReason: input.note ?? 'Cancelled by admin',
          },
        });
        if (claimed.count === 0) throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order status changed');
        if (PRE_DELIVERY_STATUSES.includes(order.status)) {
          await restoreOrderStock(tx, order.items);
        }
        return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
      });
      await this.payments.releaseCoupon(order.id);
      await this.refundAfterCancel(updated as OrderFull, input.note ?? 'Cancelled by admin');
      return this.getOrder(updated.id);
    }

    if (input.status === 'REFUNDED') {
      await this.refundAfterCancel(order as OrderFull, input.note ?? 'Refunded by admin');
      return this.getOrder(order.id);
    }

    if (input.status === 'DELIVERED') {
      const updated = await this.prisma.order.update({
        where: { id: order.id },
        data: {
          status: 'DELIVERED',
          deliveredAt: now,
          ...(order.paymentMethod === 'COD' ? { paymentStatus: 'CAPTURED' } : {}),
        },
        include: ORDER_FULL_INCLUDE,
      });
      try {
        await this.payments.settleOrder(order.id);
      } catch (error) {
        this.logger.error(`Settlement failed for admin-delivered order ${order.id}: ${(error as Error).message}`);
      }
      await broadcastOrderEvent([`order:${order.id}`, `user:${order.customerId}`], 'order:updated', {
        orderId: order.id,
        status: 'DELIVERED',
      });
      return this.toAdminOrderView(updated as OrderFull);
    }

    const timestampMap: Partial<Record<OrderStatus, Prisma.OrderUpdateInput>> = {
      CONFIRMED: { acceptedAt: now },
      PREPARING: { preparingAt: now },
      READY_FOR_PICKUP: { readyForPickupAt: now },
      PICKED_UP: { pickedUpAt: now },
      OUT_FOR_DELIVERY: { outForDeliveryAt: now },
    };
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { status: input.status, ...(timestampMap[input.status] ?? {}) },
      include: ORDER_FULL_INCLUDE,
    });
    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: 'Order updated',
      body: `Order ${order.orderNumber} is now ${input.status.toLowerCase().replace(/_/g, ' ')}.`,
      data: { orderId: order.id, status: input.status },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `seller:${order.seller.userId}`],
      'order:updated',
      { orderId: order.id, status: input.status },
    );
    return this.toAdminOrderView(updated as OrderFull);
  }

  private async refundAfterCancel(order: OrderFull, reason: string): Promise<void> {
    const shouldRefund =
      order.paymentMethod !== 'COD' &&
      ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(order.paymentStatus);
    if (shouldRefund) {
      try {
        const refund = await this.payments.refundOrder({ orderId: order.id, reason });
        if (refund.refunded && canTransition(order.status, 'REFUNDED')) {
          await this.prisma.order.update({
            where: { id: order.id },
            data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
          });
        }
      } catch (error) {
        this.logger.error(`Admin refund failed for order ${order.id}: ${(error as Error).message}`);
      }
    } else if (order.paymentMethod !== 'COD' && order.paymentStatus === 'PENDING') {
      await this.prisma.order.update({ where: { id: order.id }, data: { paymentStatus: 'CANCELLED' } });
    }
    await sendNotification(this.prisma, {
      userId: order.customerId,
      type: 'ORDER_UPDATE',
      title: 'Order cancelled by support',
      body: `Order ${order.orderNumber} was cancelled. ${shouldRefund ? 'Refund is being processed.' : ''}`.trim(),
      data: { orderId: order.id },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `seller:${order.seller.userId}`],
      'order:updated',
      { orderId: order.id, status: order.status },
    );
  }

  async assignRider(orderId: string, deliveryProfileId: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: ORDER_FULL_INCLUDE });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (!['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED'].includes(order.status)) {
      throw ApiException.badRequest('INVALID_ORDER_TRANSITION', `Cannot assign a rider to a ${order.status} order`);
    }
    const rider = await this.prisma.deliveryProfile.findUnique({
      where: { id: deliveryProfileId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!rider || rider.approvalStatus !== 'APPROVED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Selected delivery partner is not approved');
    }
    const updated = await this.prisma.order.update({
      where: { id: order.id },
      data: { deliveryPartnerId: rider.id, status: 'RIDER_ASSIGNED', riderAssignedAt: new Date() },
      include: ORDER_FULL_INCLUDE,
    });
    await sendNotification(this.prisma, {
      userId: rider.userId,
      type: 'ORDER_UPDATE',
      title: 'New delivery assigned',
      body: `Order ${order.orderNumber} has been assigned to you by support.`,
      data: { orderId: order.id },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `user:${rider.userId}`],
      'order:updated',
      { orderId: order.id, status: 'RIDER_ASSIGNED' },
    );
    return this.toAdminOrderView(updated as OrderFull);
  }

  async listDishes(query: AdminDishListQuery) {
    const where: Prisma.DishWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.sellerId) where.sellerId = query.sellerId;
    if (query.category) where.category = { equals: query.category, mode: 'insensitive' };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [dishes, total] = await this.prisma.$transaction([
      this.prisma.dish.findMany({
        where,
        include: { seller: { select: { id: true, kitchenName: true, areaName: true, city: true, userId: true } } },
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.dish.count({ where }),
    ]);
    const items = dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      description: dish.description,
      category: dish.category,
      foodType: dish.foodType,
      price: toNumber(dish.price),
      compareAtPrice: dish.compareAtPrice === null ? null : toNumber(dish.compareAtPrice),
      imageUrl: dish.imageUrl,
      imageCapturedAt: dish.imageCapturedAt,
      ingredients: dish.ingredients,
      tags: dish.tags,
      calories: dish.calories,
      spiceLevel: dish.spiceLevel,
      prepTimeMinutes: dish.prepTimeMinutes,
      dailyLimit: dish.dailyLimit,
      availablePortions: dish.availablePortions,
      status: dish.status,
      rejectionReason: dish.rejectionReason,
      approvedAt: dish.approvedAt,
      seller: {
        id: dish.seller.id,
        kitchenName: dish.seller.kitchenName,
        areaName: dish.seller.areaName,
        city: dish.seller.city,
      },
      createdAt: dish.createdAt,
      updatedAt: dish.updatedAt,
    }));
    return buildPaginated(items, total, query.page, query.limit);
  }

  async decideDish(
    admin: GatewayUser,
    dishId: string,
    input: { decision: 'APPROVE' | 'REJECT' | 'OUT_OF_STOCK' | 'ARCHIVE'; reason?: string },
  ) {
    const dish = await this.prisma.dish.findUnique({
      where: { id: dishId },
      include: { seller: { select: { userId: true, kitchenName: true } } },
    });
    if (!dish) throw ApiException.notFound('NOT_FOUND', 'Dish not found');
    if (input.decision === 'REJECT' && !input.reason) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'A rejection reason is required');
    }
    const now = new Date();
    const data: Prisma.DishUpdateInput =
      input.decision === 'APPROVE'
        ? {
            status: 'APPROVED',
            rejectionReason: null,
            approvedAt: now,
            approvedBy: { connect: { id: admin.id } },
          }
        : input.decision === 'REJECT'
          ? { status: 'REJECTED', rejectionReason: input.reason, approvedAt: null, approvedBy: { disconnect: true } }
          : input.decision === 'OUT_OF_STOCK'
            ? { status: 'OUT_OF_STOCK' }
            : { status: 'ARCHIVED' };
    const updated = await this.prisma.dish.update({ where: { id: dish.id }, data });
    await sendNotification(this.prisma, {
      userId: dish.seller.userId,
      type: 'SYSTEM',
      title:
        input.decision === 'APPROVE'
          ? 'Dish approved'
          : input.decision === 'REJECT'
            ? 'Dish needs changes'
            : input.decision === 'OUT_OF_STOCK'
              ? 'Dish marked out of stock'
              : 'Dish archived',
      body:
        input.decision === 'REJECT'
          ? `${dish.name}: ${input.reason}`
          : `${dish.name} â€” ${input.decision.toLowerCase().replace(/_/g, ' ')} by admin.`,
      data: { dishId: dish.id },
    });
    return { id: updated.id, status: updated.status, rejectionReason: updated.rejectionReason, approvedAt: updated.approvedAt };
  }

  async analyticsOverview() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const weekAgo = new Date(startOfDay.getTime() - 6 * 24 * 60 * 60 * 1000);

    const [
      totalOrders,
      todayOrders,
      activeOrders,
      deliveredAgg,
      todayDeliveredAgg,
      cancelledCount,
      pendingDishes,
      openRequests,
      customers,
      sellers,
      pendingSellers,
      riders,
      pendingRiders,
      recentOrders,
      weeklyDelivered,
    ] = await Promise.all([
      this.prisma.order.count(),
      this.prisma.order.count({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.order.count({
        where: {
          status: {
            in: ['PENDING_SELLER_APPROVAL', 'CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'],
          },
        },
      }),
      this.prisma.order.aggregate({
        where: { status: 'DELIVERED' },
        _sum: { totalAmount: true, commissionAmount: true },
        _count: { _all: true },
      }),
      this.prisma.order.aggregate({
        where: { status: 'DELIVERED', deliveredAt: { gte: startOfDay } },
        _sum: { totalAmount: true, commissionAmount: true },
        _count: { _all: true },
      }),
      this.prisma.order.count({
        where: { status: { in: ['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN', 'SELLER_REJECTED'] } },
      }),
      this.prisma.dish.count({ where: { status: 'PENDING_APPROVAL' } }),
      this.prisma.customMealRequest.count({ where: { status: { in: ['OPEN', 'BIDDING'] }, expiresAt: { gt: new Date() } } }),
      this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
      this.prisma.sellerProfile.count(),
      this.prisma.sellerProfile.count({ where: { approvalStatus: 'PENDING' } }),
      this.prisma.deliveryProfile.count(),
      this.prisma.deliveryProfile.count({ where: { approvalStatus: 'PENDING' } }),
      this.prisma.order.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, orderNumber: true, status: true, totalAmount: true, createdAt: true },
      }),
      this.prisma.order.findMany({
        where: { status: 'DELIVERED', deliveredAt: { gte: weekAgo } },
        select: { deliveredAt: true, totalAmount: true, commissionAmount: true },
      }),
    ]);

    const buckets = new Map<string, { date: string; orders: number; revenue: number; commission: number }>();
    for (let offset = 0; offset < 7; offset += 1) {
      const date = new Date(startOfDay.getTime() + offset * 24 * 60 * 60 * 1000);
      const key = date.toISOString().slice(0, 10);
      buckets.set(key, { date: key, orders: 0, revenue: 0, commission: 0 });
    }
    for (const row of weeklyDelivered) {
      if (!row.deliveredAt) continue;
      const key = row.deliveredAt.toISOString().slice(0, 10);
      const bucket = buckets.get(key);
      if (!bucket) continue;
      bucket.orders += 1;
      bucket.revenue += toNumber(row.totalAmount);
      bucket.commission += toNumber(row.commissionAmount);
    }

    const totalDelivered = deliveredAgg._count._all;
    return {
      orders: {
        total: totalOrders,
        today: todayOrders,
        active: activeOrders,
        delivered: totalDelivered,
        cancelled: cancelledCount,
        cancellationRatePercent: totalOrders === 0 ? 0 : Math.round((cancelledCount / totalOrders) * 1000) / 10,
      },
      revenue: {
        total: toNumber(deliveredAgg._sum.totalAmount),
        today: toNumber(todayDeliveredAgg._sum.totalAmount),
        commissionTotal: toNumber(deliveredAgg._sum.commissionAmount),
        commissionToday: toNumber(todayDeliveredAgg._sum.commissionAmount),
        averageOrderValue: totalDelivered === 0 ? 0 : Math.round((toNumber(deliveredAgg._sum.totalAmount) / totalDelivered) * 100) / 100,
      },
      approvals: {
        pendingDishes,
        pendingSellers,
        pendingRiders,
        openCustomMealRequests: openRequests,
      },
      users: {
        customers,
        sellers,
        riders,
      },
      recentOrders: recentOrders.map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalAmount: toNumber(order.totalAmount),
        createdAt: order.createdAt,
      })),
      weekly: [...buckets.values()],
    };
  }

  async nearbyRiders(latitude: number, longitude: number, radiusMeters: number, limit: number) {
    const riders = await this.prisma.deliveryProfile.findMany({
      where: { approvalStatus: 'APPROVED' },
      include: { user: { select: { id: true, name: true, phone: true } } },
      take: 500,
    });
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const distanceKm = (lat1: number, lng1: number, lat2: number, lng2: number) => {
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
    };
    return riders
      .flatMap((rider) => {
        if (rider.currentLatitude === null || rider.currentLongitude === null) return [];
        return [
          {
            deliveryProfileId: rider.id,
            userId: rider.userId,
            name: rider.user.name,
            phone: rider.user.phone,
            isOnline: rider.isOnline,
            ratingAverage: toNumber(rider.ratingAverage),
            totalDeliveries: rider.totalDeliveries,
            distanceMeters: Math.round(
              distanceKm(latitude, longitude, rider.currentLatitude, rider.currentLongitude) * 1000,
            ),
          },
        ];
      })
      .filter((rider) => rider.distanceMeters <= radiusMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, limit);
  }

  /** Internal helper used for gateway socket subscriptions. */
  serializeForDelivery(order: OrderFull) {
    return toDeliveryOrderView(order);
  }
}

