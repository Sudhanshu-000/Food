import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DISCOVERY_RADIUS_METERS, Prisma } from '@ghar-ka-khana/database';
import {
  type AcceptBidInput,
  type CreateCustomMealRequestInput,
  type CustomMealBidView,
  type CustomMealRequestView,
  type CustomerOrderView,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  calculateOrderPricing,
  generateOrderNumber,
  loadCodPolicy,
  loadPricingConfig,
  PrismaService,
  round2,
  sendNotification,
  toNumber,
  type GatewayUser,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import {
  broadcastOrderEvent,
  ORDER_FULL_INCLUDE,
  toCustomerOrderView,
  type OrderFull,
} from './order-mappers';
import { PaymentClient } from './payment.client';

@Injectable()
export class CustomMealsService {
  constructor(
    private readonly prisma: PrismaService,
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

  private async serialize(
    request: Prisma.CustomMealRequestGetPayload<{
      include: {
        address: { select: { areaName: true; city: true; pincode: true } };
        order: { select: { id: true } };
        bids: { include: { seller: true } };
        _count: { select: { bids: true } };
      };
    }>,
  ): Promise<CustomMealRequestView> {
    const bids: CustomMealBidView[] = request.bids
      .filter((bid) => bid.status !== 'WITHDRAWN')
      .map((bid) => ({
        id: bid.id,
        requestId: bid.requestId,
        seller: {
          id: bid.seller.id,
          kitchenName: bid.seller.kitchenName,
          areaName: bid.seller.areaName,
          profilePhotoUrl: bid.seller.profilePhotoUrl,
          ratingAverage: toNumber(bid.seller.ratingAverage),
          ratingCount: bid.seller.ratingCount,
        },
        amount: toNumber(bid.amount),
        prepTimeMinutes: bid.prepTimeMinutes,
        message: bid.message,
        status: bid.status,
        expiresAt: bid.expiresAt.toISOString(),
        createdAt: bid.createdAt.toISOString(),
      }));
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
      bids,
      orderId: request.order?.id ?? null,
      createdAt: request.createdAt.toISOString(),
    };
  }

  private readonly includeTree = {
    address: { select: { areaName: true, city: true, pincode: true } },
    order: { select: { id: true } },
    bids: { include: { seller: true } },
    _count: { select: { bids: true } },
  } satisfies Prisma.CustomMealRequestInclude;

  async createRequest(user: GatewayUser, input: CreateCustomMealRequestInput): Promise<CustomMealRequestView> {
    const address = await this.prisma.address.findFirst({ where: { id: input.addressId, userId: user.id } });
    if (!address) throw ApiException.notFound('NOT_FOUND', 'Delivery address not found');
    const requiredBy = new Date(input.requiredBy);
    const expiresAt = new Date(requiredBy.getTime() - input.biddingWindowMinutes * 60 * 1000);
    if (requiredBy.getTime() < Date.now() + 30 * 60 * 1000) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Required by time must be at least 30 minutes from now');
    }
    if (expiresAt.getTime() < Date.now() + 5 * 60 * 1000) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Bidding window must leave at least 5 minutes for bids');
    }

    let sellerUserId: string | null = null;
    if (input.sellerId) {
      const seller = await this.prisma.sellerProfile.findUnique({
        where: { id: input.sellerId },
        include: { user: { select: { id: true } } },
      });
      if (!seller || seller.approvalStatus !== 'APPROVED') {
        throw ApiException.notFound('NOT_FOUND', 'Kitchen not found or not available');
      }
      const distanceKm = this.haversineKm(seller.latitude, seller.longitude, address.latitude, address.longitude);
      if (distanceKm * 1000 > DISCOVERY_RADIUS_METERS + 1) {
        throw ApiException.badRequest('OUT_OF_SERVICE_AREA', 'This kitchen is outside the 2 KM delivery radius');
      }
      sellerUserId = seller.userId;
    }

    const request = await this.prisma.customMealRequest.create({
      data: {
        customerId: user.id,
        sellerId: input.sellerId ?? null,
        addressId: address.id,
        title: input.title,
        description: input.description,
        mealType: input.mealType,
        servings: input.servings,
        dietaryNotes: input.dietaryNotes ?? null,
        budgetMin: input.budgetMin !== undefined ? new Prisma.Decimal(input.budgetMin) : null,
        budgetMax: input.budgetMax !== undefined ? new Prisma.Decimal(input.budgetMax) : null,
        requiredBy,
        expiresAt,
        status: 'OPEN',
        dropLatitude: address.latitude,
        dropLongitude: address.longitude,
      },
      include: this.includeTree,
    });

    if (sellerUserId) {
      await sendNotification(this.prisma, {
        userId: sellerUserId,
        type: 'ORDER_UPDATE',
        title: 'Custom meal request',
        body: `${input.title} Â· required by ${requiredBy.toLocaleString('en-IN')}`,
        data: { requestId: request.id },
      });
      await broadcastOrderEvent([`seller:${sellerUserId}`, `user:${user.id}`], 'custom-meal:created', {
        requestId: request.id,
      });
    } else {
      await broadcastOrderEvent([`custom-meals`, `user:${user.id}`], 'custom-meal:created', {
        requestId: request.id,
      });
    }
    return this.serialize(request);
  }

  async listMine(
    user: GatewayUser,
    query: { status?: string; page: number; limit: number },
  ): Promise<Paginated<CustomMealRequestView>> {
    const where: Prisma.CustomMealRequestWhereInput = { customerId: user.id };
    if (query.status) where.status = query.status as Prisma.EnumCustomMealStatusFilter['equals'];
    const [requests, total] = await this.prisma.$transaction([
      this.prisma.customMealRequest.findMany({
        where,
        include: this.includeTree,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.customMealRequest.count({ where }),
    ]);
    const items = await Promise.all(requests.map((request) => this.serialize(request)));
    return buildPaginated(items, total, query.page, query.limit);
  }

  async getOne(user: GatewayUser, requestId: string): Promise<CustomMealRequestView> {
    const request = await this.prisma.customMealRequest.findFirst({
      where: { id: requestId, customerId: user.id },
      include: this.includeTree,
    });
    if (!request) throw ApiException.notFound('NOT_FOUND', 'Custom meal request not found');
    return this.serialize(request);
  }

  async rejectBid(user: GatewayUser, requestId: string, bidId: string) {
    const request = await this.prisma.customMealRequest.findFirst({
      where: { id: requestId, customerId: user.id },
    });
    if (!request) throw ApiException.notFound('NOT_FOUND', 'Custom meal request not found');
    if (!['OPEN', 'BIDDING'].includes(request.status)) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This request is no longer accepting bids');
    }
    const bid = await this.prisma.customMealBid.findFirst({ where: { id: bidId, requestId } });
    if (!bid) throw ApiException.notFound('NOT_FOUND', 'Bid not found');
    if (bid.status !== 'PENDING') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Only pending bids can be rejected');
    }
    const updated = await this.prisma.customMealBid.update({
      where: { id: bid.id },
      data: { status: 'REJECTED', respondedAt: new Date() },
    });
    return { id: updated.id, status: updated.status };
  }

  async cancelRequest(user: GatewayUser, requestId: string) {
    const request = await this.prisma.customMealRequest.findFirst({
      where: { id: requestId, customerId: user.id },
    });
    if (!request) throw ApiException.notFound('NOT_FOUND', 'Custom meal request not found');
    if (!['OPEN', 'BIDDING'].includes(request.status)) {
      throw ApiException.badRequest(
        'VALIDATION_ERROR',
        request.status === 'CONVERTED_TO_ORDER'
          ? 'This request is already an order. Cancel the order instead.'
          : 'This request can no longer be cancelled',
      );
    }
    const [, updated] = await this.prisma.$transaction([
      this.prisma.customMealBid.updateMany({
        where: { requestId, status: 'PENDING' },
        data: { status: 'REJECTED', respondedAt: new Date() },
      }),
      this.prisma.customMealRequest.update({
        where: { id: requestId },
        data: { status: 'CANCELLED' },
      }),
    ]);
    await broadcastOrderEvent([`custom-meal:${requestId}`, `user:${user.id}`], 'custom-meal:updated', {
      requestId,
      status: 'CANCELLED',
    });
    return { id: updated.id, status: updated.status };
  }

  async acceptBid(
    user: GatewayUser,
    requestId: string,
    input: AcceptBidInput,
  ): Promise<CustomerOrderView> {
    const request = await this.prisma.customMealRequest.findFirst({
      where: { id: requestId, customerId: user.id },
      include: { address: true },
    });
    if (!request) throw ApiException.notFound('NOT_FOUND', 'Custom meal request not found');
    if (!['OPEN', 'BIDDING'].includes(request.status) || request.expiresAt.getTime() < Date.now()) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This request is no longer open for bidding');
    }
    if (!request.addressId || !request.address) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'A delivery address is required to accept a bid');
    }
    const bid = await this.prisma.customMealBid.findFirst({
      where: { id: input.bidId, requestId },
      include: { seller: { include: { user: { select: { id: true, phone: true } } } } },
    });
    if (!bid) throw ApiException.notFound('NOT_FOUND', 'Bid not found');
    if (bid.status !== 'PENDING' || bid.expiresAt.getTime() < Date.now()) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This bid is no longer valid');
    }
    const { seller } = bid;
    if (seller.approvalStatus !== 'APPROVED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'This kitchen is not available right now');
    }
    const address = request.address;
    const distanceKm = round2(this.haversineKm(seller.latitude, seller.longitude, address.latitude, address.longitude));
    if (distanceKm * 1000 > DISCOVERY_RADIUS_METERS + 1) {
      throw ApiException.badRequest('OUT_OF_SERVICE_AREA', 'This kitchen is outside the 2 KM delivery radius');
    }

    if (input.paymentMethod === 'COD') {
      const policy = await loadCodPolicy(this.prisma as unknown as Parameters<typeof loadCodPolicy>[0]);
      if (!policy.codEnabled || policy.disabledPincodes.includes(address.pincode)) {
        throw ApiException.badRequest('COD_NOT_AVAILABLE', 'Cash on delivery is not available for this address');
      }
    }

    const config = await loadPricingConfig(this.prisma as unknown as Parameters<typeof loadPricingConfig>[0]);
    const itemsSubtotal = toNumber(bid.amount);
    const commissionPercent =
      seller.commissionRatePercent === null ? config.commissionPercent : toNumber(seller.commissionRatePercent);
    const pricing = calculateOrderPricing({
      itemsSubtotal,
      distanceKm,
      discountAmount: 0,
      commissionPercent,
      config,
    });

    const orderId = randomUUID();
    if (input.paymentMethod === 'WALLET') {
      await this.payments.debitWallet({
        userId: user.id,
        amount: pricing.totalAmount,
        orderId,
        idempotencyKey: `pay:wallet:${orderId}`,
        description: `Payment for custom meal "${request.title}"`,
      });
    }

    const now = new Date();
    let order: OrderFull;
    try {
      order = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.customMealRequest.updateMany({
          where: { id: requestId, status: { in: ['OPEN', 'BIDDING'] } },
          data: { status: 'CONVERTED_TO_ORDER' },
        });
        if (claimed.count === 0) {
          throw ApiException.conflict('CONFLICT', 'This request was already accepted or expired');
        }
        const bidClaimed = await tx.customMealBid.updateMany({
          where: { id: bid.id, status: 'PENDING' },
          data: { status: 'ACCEPTED', respondedAt: now },
        });
        if (bidClaimed.count === 0) {
          throw ApiException.conflict('CONFLICT', 'This bid is no longer valid');
        }
        await tx.customMealBid.updateMany({
          where: { requestId, id: { not: bid.id }, status: 'PENDING' },
          data: { status: 'REJECTED', respondedAt: now },
        });
        return tx.order.create({
          data: {
            id: orderId,
            orderNumber: generateOrderNumber('CM'),
            type: 'CUSTOM_MEAL',
            status: 'CONFIRMED',
            customerId: user.id,
            sellerId: seller.id,
            addressId: address.id,
            customMealRequestId: requestId,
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
            dropInstructions: address.instructions,
            distanceKm: new Prisma.Decimal(distanceKm),
            estimatedPrepMinutes: bid.prepTimeMinutes,
            itemsSubtotal: new Prisma.Decimal(pricing.itemsSubtotal),
            packagingFee: new Prisma.Decimal(pricing.packagingFee),
            deliveryFee: new Prisma.Decimal(pricing.deliveryFee),
            platformFee: new Prisma.Decimal(pricing.platformFee),
            taxAmount: new Prisma.Decimal(pricing.taxAmount),
            discountAmount: new Prisma.Decimal(0),
            totalAmount: new Prisma.Decimal(pricing.totalAmount),
            commissionRatePercent: new Prisma.Decimal(pricing.commissionRatePercent),
            commissionAmount: new Prisma.Decimal(pricing.commissionAmount),
            sellerEarning: new Prisma.Decimal(pricing.sellerEarning),
            riderEarning: new Prisma.Decimal(pricing.riderEarning),
            paymentMethod: input.paymentMethod,
            paymentStatus: input.paymentMethod === 'WALLET' ? 'CAPTURED' : 'PENDING',
            acceptedAt: now,
            deliveryOtp: String(Math.floor(1000 + Math.random() * 9000)),
            items: {
              create: [
                {
                  nameSnapshot: request.title,
                  imageSnapshot: null,
                  foodType: 'VEG',
                  unitPrice: new Prisma.Decimal(itemsSubtotal),
                  quantity: 1,
                  totalPrice: new Prisma.Decimal(itemsSubtotal),
                  isCustomItem: true,
                  customDescription: `${request.description}${request.dietaryNotes ? `\nNotes: ${request.dietaryNotes}` : ''} Â· ${request.servings} serving(s)`,
                },
              ],
            },
          },
          include: ORDER_FULL_INCLUDE,
        });
      });
    } catch (error) {
      if (input.paymentMethod === 'WALLET') {
        try {
          await this.payments.creditWallet({
            userId: user.id,
            amount: pricing.totalAmount,
            orderId,
            category: 'ORDER_REFUND',
            idempotencyKey: `refund:custom-accept:${orderId}`,
            description: 'Wallet refund â€” custom meal bid could not be accepted',
          });
        } catch {
          // Ledger idempotency + support can reconcile; error still surfaces to user.
        }
      }
      throw error;
    }

    await sendNotification(this.prisma, {
      userId: seller.userId,
      type: 'ORDER_UPDATE',
      title: 'Bid accepted ðŸŽ‰',
      body: `Your bid for "${request.title}" was accepted. Start preparing after confirming details.`,
      data: { orderId: order.id, requestId },
    });
    await sendNotification(this.prisma, {
      userId: user.id,
      type: 'ORDER_UPDATE',
      title: 'Order confirmed',
      body: `${seller.kitchenName} will prepare "${request.title}" for â‚¹${itemsSubtotal.toFixed(2)}.`,
      data: { orderId: order.id },
    });
    await broadcastOrderEvent(
      [`order:${order.id}`, `seller:${seller.userId}`, `user:${user.id}`, `custom-meal:${requestId}`],
      'order:created',
      { orderId: order.id, status: order.status },
    );

    return toCustomerOrderView(order as OrderFull);
  }
}

