import { Injectable, Logger } from '@nestjs/common';
import { DISCOVERY_RADIUS_METERS, Prisma } from '@ghar-ka-khana/database';
import {
  CALL_PERMISSIONS,
  canTransition,
  type CallContact,
  type CreateOrderInput,
  type CustomerOrderView,
  type OrderStatus,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  calculateOrderPricing,
  generateOrderNumber,
  loadCodPolicy,
  loadPricingConfig,
  PrismaService,
  RedisService,
  round2,
  sendNotification,
  toNumber,
  type GatewayUser,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import {
  broadcastOrderEvent,
  ORDER_FULL_INCLUDE,
  restoreOrderStock,
  toCustomerOrderView,
  type OrderFull,
} from './order-mappers';
import { PaymentClient } from './payment.client';

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly payments: PaymentClient,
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

  /** Loads seller + address and enforces the hard 2 KM radius. */
  private async resolveSellerAndAddress(userId: string, sellerId: string, addressId: string) {
    const [seller, address] = await Promise.all([
      this.prisma.sellerProfile.findUnique({
        where: { id: sellerId },
        include: { user: { select: { id: true, name: true, phone: true } } },
      }),
      this.prisma.address.findFirst({ where: { id: addressId, userId } }),
    ]);
    if (!seller || seller.approvalStatus !== 'APPROVED') {
      throw ApiException.notFound('NOT_FOUND', 'Kitchen not found or not available');
    }
    if (!address) throw ApiException.notFound('NOT_FOUND', 'Delivery address not found');
    const distanceKm = this.haversineKm(seller.latitude, seller.longitude, address.latitude, address.longitude);
    if (distanceKm * 1000 > DISCOVERY_RADIUS_METERS + 1) {
      throw ApiException.badRequest(
        'OUT_OF_SERVICE_AREA',
        `This kitchen is ${distanceKm.toFixed(2)} KM away. We only deliver within 2 KM.`,
        { distanceKm: round2(distanceKm), maxKm: 2 },
      );
    }
    return { seller, address, distanceKm: round2(distanceKm) };
  }

  private async priceItems(
    sellerId: string,
    items: Array<{ dishId: string; quantity: number; notes?: string }>,
  ) {
    const uniqueIds = [...new Set(items.map((item) => item.dishId))];
    const dishes = await this.prisma.dish.findMany({
      where: { id: { in: uniqueIds }, sellerId, status: 'APPROVED' },
    });
    const dishMap = new Map(dishes.map((dish) => [dish.id, dish]));
    if (dishes.length !== uniqueIds.length) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'One or more dishes are not available right now');
    }
    const requested = new Map<string, number>();
    for (const item of items) {
      requested.set(item.dishId, (requested.get(item.dishId) ?? 0) + item.quantity);
    }
    let itemsSubtotal = 0;
    const lines = items.map((item) => {
      const dish = dishMap.get(item.dishId)!;
      const unitPrice = toNumber(dish.price);
      const totalPrice = round2(unitPrice * item.quantity);
      itemsSubtotal += totalPrice;
      return {
        dishId: dish.id,
        nameSnapshot: dish.name,
        imageSnapshot: dish.imageUrl,
        foodType: dish.foodType,
        unitPrice,
        quantity: item.quantity,
        totalPrice,
        isCustomItem: false,
        notes: item.notes ?? null,
      };
    });
    for (const [dishId, quantity] of requested.entries()) {
      const dish = dishMap.get(dishId)!;
      if (dish.availablePortions < quantity) {
        throw ApiException.badRequest(
          'PORTION_LIMIT_EXCEEDED',
          `${dish.name} has only ${dish.availablePortions} portion(s) left today`,
          { dishId, availablePortions: dish.availablePortions, requested: quantity },
        );
      }
    }
    return { lines, itemsSubtotal: round2(itemsSubtotal), requested };
  }

  private async assertPayable(
    paymentMethod: 'COD' | 'WALLET' | 'RAZORPAY',
    pincode: string,
  ): Promise<void> {
    if (paymentMethod !== 'COD') return;
    const policy = await loadCodPolicy(this.prisma as unknown as Parameters<typeof loadCodPolicy>[0]);
    if (!policy.codEnabled) {
      throw ApiException.badRequest('COD_NOT_AVAILABLE', 'Cash on delivery is currently disabled. Please pay online.');
    }
    if (policy.disabledPincodes.includes(pincode)) {
      throw ApiException.badRequest('COD_NOT_AVAILABLE', 'Cash on delivery is not available for your pincode.');
    }
  }

  async quote(
    user: GatewayUser,
    input: {
      sellerId: string;
      addressId: string;
      items: Array<{ dishId: string; quantity: number; notes?: string }>;
      couponCode?: string;
    },
  ) {
    const { seller, distanceKm, address } = await this.resolveSellerAndAddress(
      user.id,
      input.sellerId,
      input.addressId,
    );
    const { lines, itemsSubtotal } = await this.priceItems(input.sellerId, input.items);
    const config = await loadPricingConfig(this.prisma as unknown as Parameters<typeof loadPricingConfig>[0]);
    let discountAmount = 0;
    let couponMessage: string | null = null;
    let couponCode: string | null = null;
    if (input.couponCode) {
      const quote = await this.payments.validateCoupon({
        code: input.couponCode,
        userId: user.id,
        sellerId: input.sellerId,
        itemsSubtotal,
      });
      if (quote.valid) {
        discountAmount = quote.discountAmount;
        couponMessage = quote.message;
        couponCode = quote.code;
      } else {
        couponMessage = quote.message;
      }
    }
    const commissionPercent =
      seller.commissionRatePercent === null ? config.commissionPercent : toNumber(seller.commissionRatePercent);
    const pricing = calculateOrderPricing({
      itemsSubtotal,
      distanceKm,
      discountAmount,
      commissionPercent,
      config,
    });
    const codPolicy = await loadCodPolicy(this.prisma as unknown as Parameters<typeof loadCodPolicy>[0]);
    return {
      seller: { id: seller.id, kitchenName: seller.kitchenName, areaName: seller.areaName },
      dropPincode: address.pincode,
      distanceKm,
      itemsSubtotal,
      discountAmount,
      couponCode,
      couponMessage,
      pricing: {
        itemsSubtotal: pricing.itemsSubtotal,
        packagingFee: pricing.packagingFee,
        deliveryFee: pricing.deliveryFee,
        platformFee: pricing.platformFee,
        taxAmount: pricing.taxAmount,
        discountAmount: pricing.discountAmount,
        totalAmount: pricing.totalAmount,
        couponCode,
      },
      lines,
      codAllowed: codPolicy.codEnabled && !codPolicy.disabledPincodes.includes(address.pincode),
    };
  }

  async createOrder(user: GatewayUser, input: CreateOrderInput): Promise<CustomerOrderView> {
    const idemKey = input.idempotencyKey ? `order:idem:${user.id}:${input.idempotencyKey}` : null;
    if (idemKey) {
      const cached = await this.redis.getJson<{ orderId: string }>(idemKey);
      if (cached?.orderId) {
        const existing = await this.prisma.order.findUnique({
          where: { id: cached.orderId },
          include: ORDER_FULL_INCLUDE,
        });
        if (existing && existing.customerId === user.id) {
          return toCustomerOrderView(existing as OrderFull);
        }
      }
    }

    if (input.scheduledFor) {
      const scheduled = new Date(input.scheduledFor);
      const diffMs = scheduled.getTime() - Date.now();
      if (diffMs < 15 * 60 * 1000) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Scheduled time must be at least 15 minutes from now');
      }
      if (diffMs > 48 * 60 * 60 * 1000) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Scheduled time must be within 48 hours');
      }
    }

    const { seller, address, distanceKm } = await this.resolveSellerAndAddress(
      user.id,
      input.sellerId,
      input.addressId,
    );
    if (seller.kitchenStatus !== 'ONLINE' || !seller.isAcceptingOrders) {
      throw ApiException.badRequest('SELLER_OFFLINE', 'This kitchen is currently not accepting orders');
    }
    await this.assertPayable(input.paymentMethod, address.pincode);

    const { lines, itemsSubtotal, requested } = await this.priceItems(input.sellerId, input.items);
    const config = await loadPricingConfig(this.prisma as unknown as Parameters<typeof loadPricingConfig>[0]);

    let discountAmount = 0;
    let couponId: string | null = null;
    let couponCode: string | null = null;
    if (input.couponCode) {
      const validation = await this.payments.validateCoupon({
        code: input.couponCode,
        userId: user.id,
        sellerId: input.sellerId,
        itemsSubtotal,
      });
      if (!validation.valid) {
        throw ApiException.badRequest('COUPON_INVALID', validation.message || 'Coupon is not valid');
      }
      discountAmount = validation.discountAmount;
      couponId = validation.couponId;
      couponCode = validation.code;
    }

    const commissionPercent =
      seller.commissionRatePercent === null ? config.commissionPercent : toNumber(seller.commissionRatePercent);
    const pricing = calculateOrderPricing({
      itemsSubtotal,
      distanceKm,
      discountAmount,
      commissionPercent,
      config,
    });

    const scheduledNote = input.scheduledFor ? `[Scheduled: ${input.scheduledFor}] ` : '';
    const customerNote = `${scheduledNote}${input.customerNote ?? ''}`.trim() || null;
    const now = new Date();

    let order: OrderFull;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        for (const [dishId, quantity] of requested.entries()) {
          const decremented = await tx.dish.updateMany({
            where: { id: dishId, sellerId: seller.id, status: 'APPROVED', availablePortions: { gte: quantity } },
            data: { availablePortions: { decrement: quantity } },
          });
          if (decremented.count === 0) {
            throw ApiException.badRequest(
              'PORTION_LIMIT_EXCEEDED',
              'A dish just ran out of portions. Please review your cart.',
            );
          }
        }
        return tx.order.create({
          data: {
            orderNumber: generateOrderNumber(),
            type: 'REGULAR',
            status: 'PENDING_SELLER_APPROVAL',
            customerId: user.id,
            sellerId: seller.id,
            addressId: address.id,
            pickupContactName: seller.ownerDisplayName,
            pickupContactPhone: seller.user.phone ?? '',
            pickupAddressLine1: seller.addressLine1,
            pickupAddressLine2: seller.addressLine2,
            pickupLandmark: seller.landmark,
            pickupAreaName: seller.areaName,
            pickupCity: seller.city,
            pickupState: seller.state,
            pickupPincode: seller.pincode,
            pickupLatitude: seller.latitude,
            pickupLongitude: seller.longitude,
            dropContactName: address.contactName,
            dropContactPhone: address.contactPhone,
            dropAddressLine1: address.line1,
            dropAddressLine2: address.line2,
            dropLandmark: address.landmark,
            dropAreaName: address.areaName,
            dropCity: address.city,
            dropState: address.state,
            dropPincode: address.pincode,
            dropLatitude: address.latitude,
            dropLongitude: address.longitude,
            dropInstructions: customerNote ?? address.instructions,
            distanceKm: new Prisma.Decimal(distanceKm),
            estimatedPrepMinutes: null,
            itemsSubtotal: new Prisma.Decimal(pricing.itemsSubtotal),
            packagingFee: new Prisma.Decimal(pricing.packagingFee),
            deliveryFee: new Prisma.Decimal(pricing.deliveryFee),
            platformFee: new Prisma.Decimal(pricing.platformFee),
            taxAmount: new Prisma.Decimal(pricing.taxAmount),
            discountAmount: new Prisma.Decimal(pricing.discountAmount),
            totalAmount: new Prisma.Decimal(pricing.totalAmount),
            couponId,
            couponCode,
            commissionRatePercent: new Prisma.Decimal(pricing.commissionRatePercent),
            commissionAmount: new Prisma.Decimal(pricing.commissionAmount),
            sellerEarning: new Prisma.Decimal(pricing.sellerEarning),
            riderEarning: new Prisma.Decimal(pricing.riderEarning),
            paymentMethod: input.paymentMethod,
            paymentStatus: 'PENDING',
            sellerResponseDeadline: new Date(now.getTime() + config.sellerResponseTimeoutSeconds * 1000),
            deliveryOtp: String(Math.floor(1000 + Math.random() * 9000)),
            items: {
              create: lines.map((line) => ({
                dishId: line.dishId,
                nameSnapshot: line.nameSnapshot,
                imageSnapshot: line.imageSnapshot,
                foodType: line.foodType,
                unitPrice: new Prisma.Decimal(line.unitPrice),
                quantity: line.quantity,
                totalPrice: new Prisma.Decimal(line.totalPrice),
                isCustomItem: false,
                notes: line.notes,
              })),
            },
          },
          include: ORDER_FULL_INCLUDE,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiException.conflict('CONFLICT', 'Duplicate order detected. Please retry.');
      }
      throw error;
    }

    // Post-creation side effects with compensation on failure.
    const compensate = async (reason: string): Promise<never> => {
      await this.prisma.$transaction(async (tx) => {
        await restoreOrderStock(tx, order.items);
        await tx.orderItem.deleteMany({ where: { orderId: order.id } });
        await tx.order.delete({ where: { id: order.id } });
      });
      if (couponCode) await this.payments.releaseCoupon(order.id);
      throw ApiException.badRequest('PAYMENT_FAILED', reason);
    };

    if (couponCode) {
      try {
        await this.payments.consumeCoupon({
          code: couponCode,
          userId: user.id,
          sellerId: seller.id,
          itemsSubtotal,
          orderId: order.id,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Coupon could not be applied';
        await compensate(`Coupon could not be applied: ${message}`);
      }
    }

    let finalOrder = order;
    if (input.paymentMethod === 'WALLET') {
      try {
        await this.payments.debitWallet({
          userId: user.id,
          amount: pricing.totalAmount,
          orderId: order.id,
          idempotencyKey: `pay:wallet:${order.id}`,
          description: `Payment for order ${order.orderNumber}`,
        });
      } catch (error) {
        const raw = error as { response?: { message?: string } | string; message?: string };
        const message =
          (typeof raw?.response === 'object' && raw.response?.message) ||
          raw?.message ||
          'Wallet payment failed';
        await compensate(message);
      }
      finalOrder = await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'CAPTURED' },
        include: ORDER_FULL_INCLUDE,
      });
    }

    if (idemKey) {
      await this.redis.setJson(idemKey, { orderId: finalOrder.id }, IDEMPOTENCY_TTL_SECONDS);
    }

    await sendNotification(this.prisma, {
      userId: seller.userId,
      type: 'ORDER_UPDATE',
      title: 'New order received',
      body: `Order ${finalOrder.orderNumber} Â· â‚¹${pricing.totalAmount.toFixed(2)}. Accept within ${Math.round(config.sellerResponseTimeoutSeconds / 60)} min.`,
      data: { orderId: finalOrder.id },
    });
    await broadcastOrderEvent(
      [`seller:${seller.userId}`, `order:${finalOrder.id}`],
      'order:created',
      { orderId: finalOrder.id, status: finalOrder.status },
    );

    return toCustomerOrderView(finalOrder as OrderFull);
  }

  async listOrders(
    user: GatewayUser,
    query: { status?: OrderStatus; page: number; limit: number },
  ): Promise<Paginated<CustomerOrderView>> {
    const where: Prisma.OrderWhereInput = { customerId: user.id };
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
    return buildPaginated(orders.map((order) => toCustomerOrderView(order as OrderFull)), total, query.page, query.limit);
  }

  async getOrder(user: GatewayUser, orderId: string): Promise<CustomerOrderView> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: user.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    return toCustomerOrderView(order as OrderFull);
  }

  async cancelOrder(user: GatewayUser, orderId: string, reason: string): Promise<CustomerOrderView> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: user.id },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    const cancellable: OrderStatus[] = ['PENDING_SELLER_APPROVAL', 'CONFIRMED', 'PREPARING'];
    if (!cancellable.includes(order.status) || !canTransition(order.status, 'CANCELLED_BY_CUSTOMER')) {
      throw ApiException.badRequest(
        'INVALID_ORDER_TRANSITION',
        'This order can no longer be cancelled. Please contact support.',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: order.status },
        data: {
          status: 'CANCELLED_BY_CUSTOMER',
          cancelledAt: new Date(),
          cancelledByRole: 'CUSTOMER',
          cancellationReason: reason,
        },
      });
      if (claimed.count === 0) throw ApiException.conflict('INVALID_ORDER_TRANSITION', 'Order status changed');
      await restoreOrderStock(tx, order.items);
      return tx.order.findUniqueOrThrow({ where: { id: order.id }, include: ORDER_FULL_INCLUDE });
    });

    await this.payments.releaseCoupon(order.id);
    let result = updated as OrderFull;

    if (order.paymentMethod === 'COD') {
      await sendNotification(this.prisma, {
        userId: order.seller.userId,
        type: 'ORDER_UPDATE',
        title: 'Order cancelled by customer',
        body: `Order ${order.orderNumber} was cancelled by the customer.`,
        data: { orderId: order.id },
      });
    } else if (order.paymentStatus === 'CAPTURED') {
      try {
        const refund = await this.payments.refundOrder({ orderId: order.id, reason });
        if (refund.refunded && canTransition('CANCELLED_BY_CUSTOMER', 'REFUNDED')) {
          result = (await this.prisma.order.update({
            where: { id: order.id },
            data: { status: 'REFUNDED', paymentStatus: 'REFUNDED' },
            include: ORDER_FULL_INCLUDE,
          })) as OrderFull;
        }
        await sendNotification(this.prisma, {
          userId: order.customerId,
          type: 'PAYMENT',
          title: 'Refund initiated',
          body: `â‚¹${refund.amount.toFixed(2)} will be refunded to your ${refund.method === 'WALLET' ? 'wallet' : 'payment method'}.`,
          data: { orderId: order.id },
        });
      } catch (error) {
        this.logger.error(`Refund failed for cancelled order ${order.id}: ${(error as Error).message}`);
      }
    } else {
      result = (await this.prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'CANCELLED' },
        include: ORDER_FULL_INCLUDE,
      })) as OrderFull;
    }

    await broadcastOrderEvent(
      [`order:${order.id}`, `user:${order.customerId}`, `seller:${order.seller.userId}`],
      'order:updated',
      { orderId: order.id, status: result.status },
    );
    return toCustomerOrderView(result);
  }

  async rateOrder(
    user: GatewayUser,
    orderId: string,
    input: {
      sellerRating: number;
      deliveryRating?: number;
      dishRating?: number;
      dishId?: string;
      comment?: string;
      tags?: string[];
    },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, customerId: user.id },
      include: { items: true, ratingReview: true, seller: { select: { userId: true } } },
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');
    if (order.status !== 'DELIVERED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'You can rate an order only after delivery');
    }
    if (order.ratingReview) {
      throw ApiException.conflict('CONFLICT', 'You have already rated this order');
    }
    if (input.dishId && !order.items.some((item) => item.dishId === input.dishId)) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Dish does not belong to this order');
    }
    if (input.dishRating && !input.dishId) {
      const firstDish = order.items.find((item) => item.dishId !== null);
      if (firstDish?.dishId) input.dishId = firstDish.dishId;
    }

    const rating = await this.prisma.ratingReview.create({
      data: {
        orderId: order.id,
        customerId: user.id,
        sellerId: order.sellerId,
        deliveryPartnerId: order.deliveryPartnerId,
        dishId: input.dishId ?? null,
        sellerRating: input.sellerRating,
        deliveryRating: input.deliveryRating ?? null,
        dishRating: input.dishRating ?? null,
        comment: input.comment ?? null,
        tags: input.tags ?? [],
      },
    });

    const recalcSeller = async () => {
      const agg = await this.prisma.ratingReview.aggregate({
        where: { sellerId: order.sellerId, isHiddenByAdmin: false },
        _avg: { sellerRating: true },
        _count: { _all: true },
      });
      await this.prisma.sellerProfile.update({
        where: { id: order.sellerId },
        data: {
          ratingAverage: new Prisma.Decimal(round2(agg._avg.sellerRating ?? 0)),
          ratingCount: agg._count._all,
        },
      });
    };
    const recalcRider = async () => {
      if (!order.deliveryPartnerId || !input.deliveryRating) return;
      const agg = await this.prisma.ratingReview.aggregate({
        where: { deliveryPartnerId: order.deliveryPartnerId, deliveryRating: { not: null }, isHiddenByAdmin: false },
        _avg: { deliveryRating: true },
        _count: { _all: true },
      });
      await this.prisma.deliveryProfile.update({
        where: { id: order.deliveryPartnerId },
        data: {
          ratingAverage: new Prisma.Decimal(round2(agg._avg.deliveryRating ?? 0)),
          ratingCount: agg._count._all,
        },
      });
    };
    const recalcDish = async () => {
      if (!input.dishId || !input.dishRating) return;
      const agg = await this.prisma.ratingReview.aggregate({
        where: { dishId: input.dishId, dishRating: { not: null }, isHiddenByAdmin: false },
        _avg: { dishRating: true },
        _count: { _all: true },
      });
      await this.prisma.dish.update({
        where: { id: input.dishId },
        data: {
          ratingAverage: new Prisma.Decimal(round2(agg._avg.dishRating ?? 0)),
          ratingCount: agg._count._all,
        },
      });
    };
    await Promise.all([recalcSeller(), recalcRider(), recalcDish()]);

    await sendNotification(this.prisma, {
      userId: order.seller.userId,
      type: 'SYSTEM',
      title: 'New rating received',
      body: `Order ${order.orderNumber} received ${input.sellerRating}â˜….`,
      data: { orderId: order.id },
    });

    return {
      id: rating.id,
      orderId: rating.orderId,
      sellerRating: rating.sellerRating,
      deliveryRating: rating.deliveryRating,
      dishRating: rating.dishRating,
      comment: rating.comment,
      tags: rating.tags,
      createdAt: rating.createdAt,
    };
  }

  /** Role-based click-to-call resolution enforcing CALL_PERMISSIONS. */
  async callContact(
    user: GatewayUser,
    query: { orderId: string; targetRole: CallContact['role'] },
  ): Promise<CallContact> {
    const order = await this.prisma.order.findUnique({
      where: { id: query.orderId },
      include: ORDER_FULL_INCLUDE,
    });
    if (!order) throw ApiException.notFound('NOT_FOUND', 'Order not found');

    // Caller must be a participant of this order (admin support handled separately).
    const isParticipant =
      (user.role === 'CUSTOMER' && order.customerId === user.id) ||
      (user.role === 'SELLER' && order.seller.userId === user.id) ||
      (user.role === 'DELIVERY_PARTNER' && order.deliveryPartner?.userId === user.id);
    if (!isParticipant) {
      throw ApiException.forbidden('FORBIDDEN', 'You are not a participant of this order');
    }

    if (query.targetRole === 'ADMIN_SUPPORT') {
      const config = await loadPricingConfig(this.prisma as unknown as Parameters<typeof loadPricingConfig>[0]);
      const phone = config.supportPhone || process.env.SUPPORT_PHONE || '';
      if (!phone) throw ApiException.notFound('NOT_FOUND', 'Support phone is not configured');
      return {
        role: 'ADMIN_SUPPORT',
        name: 'Ghar Ka Khana Support',
        phone: phone.startsWith('+') ? phone : `+91${phone}`,
        isMasked: false,
        label: 'Support',
      };
    }

    const allowed = CALL_PERMISSIONS[user.role] ?? [];
    if (!allowed.includes(query.targetRole)) {
      throw ApiException.forbidden(
        'CALL_NOT_ALLOWED',
        `A ${user.role.toLowerCase().replace(/_/g, ' ')} cannot call a ${query.targetRole.toLowerCase().replace(/_/g, ' ')} directly`,
      );
    }

    if (query.targetRole === 'CUSTOMER') {
      return {
        role: 'CUSTOMER',
        name: order.customer.name,
        phone: order.dropContactPhone || order.customer.phone || '',
        isMasked: false,
        label: 'Customer',
      };
    }
    if (query.targetRole === 'SELLER') {
      return {
        role: 'SELLER',
        name: order.seller.kitchenName,
        phone: order.pickupContactPhone,
        isMasked: false,
        label: 'Kitchen',
      };
    }
    if (query.targetRole === 'DELIVERY_PARTNER') {
      if (!order.deliveryPartner) {
        throw ApiException.notFound('NOT_FOUND', 'No delivery partner is assigned yet');
      }
      return {
        role: 'DELIVERY_PARTNER',
        name: order.deliveryPartner.user.name,
        phone: order.deliveryPartner.user.phone ?? '',
        isMasked: false,
        label: 'Rider',
      };
    }
    throw ApiException.badRequest('VALIDATION_ERROR', 'Unsupported call target');
  }
}

