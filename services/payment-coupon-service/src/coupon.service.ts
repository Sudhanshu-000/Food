import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type {
  CouponValidationResult,
  CreateCouponInput,
  UpdateCouponInput,
  ValidateCouponInput,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  PrismaService,
  round2,
  toNumber,
  type Paginated,
} from '@ghar-ka-khana/service-kit';

type CouponRow = Prisma.CouponGetPayload<Record<string, never>>;

const CANCELLED_ORDER_STATUSES = [
  'FAILED',
  'SELLER_REJECTED',
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_SELLER',
  'CANCELLED_BY_ADMIN',
  'REFUNDED',
] as const;

export interface CouponQuote extends CouponValidationResult {
  couponId: string | null;
}

@Injectable()
export class CouponService {
  constructor(private readonly prisma: PrismaService) {}

  private serialize(coupon: CouponRow) {
    return {
      ...coupon,
      discountValue: toNumber(coupon.discountValue),
      maxDiscountAmount: coupon.maxDiscountAmount === null ? null : toNumber(coupon.maxDiscountAmount),
      minOrderValue: toNumber(coupon.minOrderValue),
    };
  }

  private invalid(
    code: string,
    message: string,
    discountType: CouponValidationResult['discountType'] = 'FLAT',
  ): CouponQuote {
    return { valid: false, code, discountAmount: 0, discountType, message, couponId: null };
  }

  async validate(input: ValidateCouponInput & { userId: string }): Promise<CouponQuote> {
    const code = input.code.toUpperCase();
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.isActive) {
      return this.invalid(code, 'This coupon is invalid or no longer active');
    }
    const base = this.invalid.bind(this);
    const now = new Date();
    if (coupon.validFrom.getTime() > now.getTime()) {
      return base(code, 'This coupon is not active yet', coupon.discountType);
    }
    if (coupon.validUntil.getTime() < now.getTime()) {
      return base(code, 'This coupon has expired', coupon.discountType);
    }
    if (coupon.scope === 'SELLER' && coupon.sellerId !== input.sellerId) {
      return base(code, 'This coupon is not valid for this kitchen', coupon.discountType);
    }
    const subtotal = round2(input.itemsSubtotal);
    if (subtotal < toNumber(coupon.minOrderValue)) {
      return base(
        code,
        `Minimum order value of ₹${toNumber(coupon.minOrderValue).toFixed(0)} is required`,
        coupon.discountType,
      );
    }
    if (coupon.totalUsageLimit !== null && coupon.usedCount >= coupon.totalUsageLimit) {
      return base(code, 'This coupon has reached its usage limit', coupon.discountType);
    }

    const userUsages = await this.prisma.couponUsage.count({
      where: { couponId: coupon.id, userId: input.userId },
    });
    if (userUsages >= coupon.perUserUsageLimit) {
      return base(code, 'You have already used this coupon', coupon.discountType);
    }

    if (coupon.isFirstOrderOnly) {
      const priorOrders = await this.prisma.order.count({
        where: {
          customerId: input.userId,
          status: { notIn: [...CANCELLED_ORDER_STATUSES] },
        },
      });
      if (priorOrders > 0) {
        return base(code, 'This coupon is valid only on your first order', coupon.discountType);
      }
    }

    const value = toNumber(coupon.discountValue);
    let discount = coupon.discountType === 'PERCENTAGE' ? round2((subtotal * value) / 100) : round2(value);
    let maxDiscountApplied = false;
    if (coupon.discountType === 'PERCENTAGE' && coupon.maxDiscountAmount !== null) {
      const cap = toNumber(coupon.maxDiscountAmount);
      if (discount > cap) {
        discount = cap;
        maxDiscountApplied = true;
      }
    }
    discount = round2(Math.min(discount, subtotal));
    if (discount <= 0) {
      return base(code, 'This coupon cannot be applied to your cart', coupon.discountType);
    }

    return {
      valid: true,
      code,
      couponId: coupon.id,
      discountAmount: discount,
      discountType: coupon.discountType,
      message:
        coupon.discountType === 'PERCENTAGE'
          ? `${value}% off applied${maxDiscountApplied ? ` (capped at ₹${discount.toFixed(0)})` : ''}`
          : `₹${discount.toFixed(0)} off applied`,
      breakdown: {
        itemsSubtotal: subtotal,
        discountAmount: discount,
        payableAmount: round2(Math.max(0, subtotal - discount)),
        maxDiscountApplied,
      },
    };
  }

  /** Marks a validated coupon as consumed for an order. */
  async consume(input: {
    code: string;
    userId: string;
    orderId: string;
    itemsSubtotal: number;
    sellerId: string;
  }): Promise<{ discountAmount: number; couponId: string }> {
    const quote = await this.validate({
      code: input.code,
      userId: input.userId,
      sellerId: input.sellerId,
      itemsSubtotal: input.itemsSubtotal,
    });
    if (!quote.valid || !quote.couponId) {
      throw ApiException.badRequest('COUPON_INVALID', quote.message);
    }

    try {
      await this.prisma.$transaction([
        this.prisma.couponUsage.create({
          data: {
            couponId: quote.couponId,
            userId: input.userId,
            orderId: input.orderId,
            discountAmount: new Prisma.Decimal(quote.discountAmount),
          },
        }),
        this.prisma.coupon.update({
          where: { id: quote.couponId },
          data: { usedCount: { increment: 1 } },
        }),
      ]);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw ApiException.conflict('COUPON_INVALID', 'This coupon has already been applied to an order');
      }
      throw error;
    }

    return { discountAmount: quote.discountAmount, couponId: quote.couponId };
  }

  /** Releases a consumed coupon when the order is cancelled/rejected. */
  async release(orderId: string): Promise<{ released: boolean }> {
    const usage = await this.prisma.couponUsage.findUnique({ where: { orderId } });
    if (!usage) return { released: false };
    await this.prisma.$transaction([
      this.prisma.couponUsage.delete({ where: { id: usage.id } }),
      this.prisma.coupon.updateMany({
        where: { id: usage.couponId, usedCount: { gt: 0 } },
        data: { usedCount: { decrement: 1 } },
      }),
    ]);
    return { released: true };
  }

  // ── Admin CRUD ────────────────────────────────────────────────────────────

  async list(query: { isActive?: boolean; search?: string; page: number; limit: number }): Promise<Paginated<unknown>> {
    const where: Prisma.CouponWhereInput = {};
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { code: { contains: query.search.toUpperCase(), mode: 'insensitive' } },
        { title: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const [coupons, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.coupon.count({ where }),
    ]);
    return buildPaginated(coupons.map((coupon) => this.serialize(coupon)), total, query.page, query.limit);
  }

  async create(adminId: string, input: CreateCouponInput) {
    const exists = await this.prisma.coupon.findUnique({ where: { code: input.code } });
    if (exists) throw ApiException.conflict('CONFLICT', 'A coupon with this code already exists');

    const coupon = await this.prisma.coupon.create({
      data: {
        code: input.code,
        title: input.title ?? null,
        description: input.description ?? null,
        discountType: input.discountType,
        discountValue: new Prisma.Decimal(input.discountValue),
        maxDiscountAmount: input.maxDiscountAmount !== undefined ? new Prisma.Decimal(input.maxDiscountAmount) : null,
        minOrderValue: new Prisma.Decimal(input.minOrderValue),
        isFirstOrderOnly: input.isFirstOrderOnly,
        scope: input.scope,
        sellerId: input.sellerId ?? null,
        validFrom: input.validFrom ?? new Date(),
        validUntil: input.validUntil,
        totalUsageLimit: input.totalUsageLimit ?? null,
        perUserUsageLimit: input.perUserUsageLimit,
        isActive: input.isActive,
        createdById: adminId,
      },
    });
    return this.serialize(coupon);
  }

  async update(couponId: string, input: UpdateCouponInput) {
    const existing = await this.prisma.coupon.findUnique({ where: { id: couponId } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Coupon not found');

    const data: Prisma.CouponUpdateInput = {};
    if (input.title !== undefined) data.title = input.title;
    if (input.description !== undefined) data.description = input.description;
    if (input.discountType !== undefined) data.discountType = input.discountType;
    if (input.discountValue !== undefined) data.discountValue = new Prisma.Decimal(input.discountValue);
    if (input.maxDiscountAmount !== undefined) data.maxDiscountAmount = new Prisma.Decimal(input.maxDiscountAmount);
    if (input.minOrderValue !== undefined) data.minOrderValue = new Prisma.Decimal(input.minOrderValue);
    if (input.isFirstOrderOnly !== undefined) data.isFirstOrderOnly = input.isFirstOrderOnly;
    if (input.scope !== undefined) data.scope = input.scope;
    if (input.sellerId !== undefined) data.seller = { connect: { id: input.sellerId } };
    if (input.validFrom !== undefined) data.validFrom = input.validFrom;
    if (input.validUntil !== undefined) data.validUntil = input.validUntil;
    if (input.totalUsageLimit !== undefined) data.totalUsageLimit = input.totalUsageLimit;
    if (input.perUserUsageLimit !== undefined) data.perUserUsageLimit = input.perUserUsageLimit;
    if (input.isActive !== undefined) data.isActive = input.isActive;

    const mergedType = input.discountType ?? existing.discountType;
    const mergedValue = input.discountValue ?? toNumber(existing.discountValue);
    if (mergedType === 'PERCENTAGE' && mergedValue > 100) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Percentage discount cannot exceed 100');
    }
    const mergedScope = input.scope ?? existing.scope;
    const mergedSellerId = input.sellerId ?? existing.sellerId;
    if (mergedScope === 'SELLER' && !mergedSellerId) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'sellerId is required when scope is SELLER');
    }
    if (mergedScope === 'PLATFORM' && input.sellerId) {
      data.seller = { disconnect: true };
    }

    const updated = await this.prisma.coupon.update({ where: { id: couponId }, data });
    return this.serialize(updated);
  }

  async deactivate(couponId: string) {
    const existing = await this.prisma.coupon.findUnique({ where: { id: couponId } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Coupon not found');
    const updated = await this.prisma.coupon.update({ where: { id: couponId }, data: { isActive: false } });
    return this.serialize(updated);
  }
}
