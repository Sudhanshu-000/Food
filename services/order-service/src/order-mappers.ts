import { Prisma } from '@ghar-ka-khana/database';
import type {
  CustomerOrderView,
  DeliveryOrderView,
  OrderPricingBreakdown,
  SellerOrderView,
} from '@ghar-ka-khana/shared-types';
import {
  getEnv,
  servicePort,
  ServiceClient,
  toNumber,
  toNullableNumber,
} from '@ghar-ka-khana/service-kit';

export const ORDER_FULL_INCLUDE = {
  items: true,
  seller: {
    select: {
      id: true,
      userId: true,
      kitchenName: true,
      areaName: true,
      profilePhotoUrl: true,
      addressLine1: true,
      addressLine2: true,
      landmark: true,
      city: true,
      state: true,
      pincode: true,
      latitude: true,
      longitude: true,
      prepTimeMinutes: true,
    },
  },
  customer: { select: { id: true, name: true, phone: true, email: true } },
  deliveryPartner: {
    include: { user: { select: { id: true, name: true, phone: true } } },
  },
} satisfies Prisma.OrderInclude;

export type OrderFull = Prisma.OrderGetPayload<{ include: typeof ORDER_FULL_INCLUDE }>;

export function orderPricing(order: {
  itemsSubtotal: unknown;
  packagingFee: unknown;
  deliveryFee: unknown;
  platformFee: unknown;
  taxAmount: unknown;
  discountAmount: unknown;
  totalAmount: unknown;
  commissionAmount?: unknown;
  sellerEarning?: unknown;
  riderEarning?: unknown;
  couponCode?: string | null;
}, includeCommission = false): OrderPricingBreakdown {
  const breakdown: OrderPricingBreakdown = {
    itemsSubtotal: toNumber(order.itemsSubtotal),
    packagingFee: toNumber(order.packagingFee),
    deliveryFee: toNumber(order.deliveryFee),
    platformFee: toNumber(order.platformFee),
    taxAmount: toNumber(order.taxAmount),
    discountAmount: toNumber(order.discountAmount),
    totalAmount: toNumber(order.totalAmount),
    couponCode: order.couponCode ?? null,
  };
  if (includeCommission) {
    breakdown.commissionAmount = toNumber(order.commissionAmount);
    breakdown.sellerEarning = toNumber(order.sellerEarning);
    breakdown.riderEarning = toNumber(order.riderEarning);
  }
  return breakdown;
}

export function toCustomerOrderView(order: OrderFull): CustomerOrderView {
  const showOtp = ['PICKED_UP', 'OUT_FOR_DELIVERY', 'RIDER_ASSIGNED'].includes(order.status);
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    type: order.type,
    status: order.status,
    seller: {
      id: order.seller.id,
      kitchenName: order.seller.kitchenName,
      areaName: order.seller.areaName,
      profilePhotoUrl: order.seller.profilePhotoUrl,
    },
    deliveryPartner: order.deliveryPartner
      ? {
          name: order.deliveryPartner.user.name,
          phone: order.deliveryPartner.user.phone,
          ratingAverage: toNumber(order.deliveryPartner.ratingAverage),
        }
      : null,
    drop: {
      contactName: order.dropContactName,
      contactPhone: order.dropContactPhone,
      addressLine1: order.dropAddressLine1,
      addressLine2: order.dropAddressLine2,
      areaName: order.dropAreaName,
      city: order.dropCity,
      pincode: order.dropPincode,
      instructions: order.dropInstructions,
    },
    items: order.items.map((item) => ({
      id: item.id,
      name: item.nameSnapshot,
      image: item.imageSnapshot,
      foodType: item.foodType,
      unitPrice: toNumber(item.unitPrice),
      quantity: item.quantity,
      totalPrice: toNumber(item.totalPrice),
      isCustomItem: item.isCustomItem,
    })),
    pricing: orderPricing(order),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    distanceKm: toNullableNumber(order.distanceKm),
    estimatedPrepMinutes: order.estimatedPrepMinutes,
    ...(showOtp && order.deliveryOtp ? { deliveryOtp: order.deliveryOtp } : {}),
    timestamps: {
      createdAt: order.createdAt.toISOString(),
      acceptedAt: order.acceptedAt?.toISOString() ?? null,
      readyForPickupAt: order.readyForPickupAt?.toISOString() ?? null,
      pickedUpAt: order.pickedUpAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
    },
  };
}

export function toSellerOrderView(order: OrderFull): SellerOrderView {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    type: order.type,
    status: order.status,
    customer: {
      name: order.customer.name,
      // Call matrix: sellers cannot call customers directly; only rider/support.
      phone: null,
      areaName: order.dropAreaName,
      city: order.dropCity,
    },
    items: order.items.map((item) => ({
      id: item.id,
      name: item.nameSnapshot,
      quantity: item.quantity,
      unitPrice: toNumber(item.unitPrice),
      totalPrice: toNumber(item.totalPrice),
      isCustomItem: item.isCustomItem,
      notes: item.notes,
    })),
    pricing: orderPricing(order, true),
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    customerNote: order.dropInstructions,
    distanceKm: toNullableNumber(order.distanceKm),
    estimatedPrepMinutes: order.estimatedPrepMinutes,
    deliveryPartner: order.deliveryPartner
      ? { name: order.deliveryPartner.user.name, phone: order.deliveryPartner.user.phone }
      : null,
    timestamps: {
      createdAt: order.createdAt.toISOString(),
      acceptedAt: order.acceptedAt?.toISOString() ?? null,
      readyForPickupAt: order.readyForPickupAt?.toISOString() ?? null,
      pickedUpAt: order.pickedUpAt?.toISOString() ?? null,
      deliveredAt: order.deliveredAt?.toISOString() ?? null,
      cancelledAt: order.cancelledAt?.toISOString() ?? null,
    },
  };
}

export function toDeliveryOrderView(order: OrderFull): DeliveryOrderView {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    pickup: {
      contactName: order.pickupContactName,
      contactPhone: order.pickupContactPhone,
      addressLine1: order.pickupAddressLine1,
      addressLine2: order.pickupAddressLine2,
      landmark: order.pickupLandmark,
      areaName: order.pickupAreaName,
      city: order.pickupCity,
      pincode: order.pickupPincode,
      latitude: order.pickupLatitude,
      longitude: order.pickupLongitude,
      navigationUrl: `https://www.google.com/maps/dir/?api=1&destination=${order.pickupLatitude},${order.pickupLongitude}`,
    },
    drop: {
      contactName: order.dropContactName,
      contactPhone: order.dropContactPhone,
      addressLine1: order.dropAddressLine1,
      addressLine2: order.dropAddressLine2,
      landmark: order.dropLandmark,
      areaName: order.dropAreaName,
      city: order.dropCity,
      pincode: order.dropPincode,
      latitude: order.dropLatitude,
      longitude: order.dropLongitude,
      instructions: order.dropInstructions,
      navigationUrl: `https://www.google.com/maps/dir/?api=1&destination=${order.dropLatitude},${order.dropLongitude}`,
    },
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    amountToCollect: order.paymentMethod === 'COD' && order.paymentStatus !== 'CAPTURED' ? toNumber(order.totalAmount) : 0,
    paymentMethod: order.paymentMethod,
    riderEarning: toNumber(order.riderEarning),
    distanceKm: toNullableNumber(order.distanceKm),
    createdAt: order.createdAt.toISOString(),
  };
}

/** Best-effort realtime broadcast through the API gateway (Socket.IO). */
export async function broadcastOrderEvent(
  rooms: string[],
  event: string,
  data: Record<string, unknown>,
): Promise<void> {
  try {
    const gatewayUrl = getEnv('GATEWAY_URL') ?? `http://127.0.0.1:${servicePort('GATEWAY_PORT', 8080)}`;
    const client = new ServiceClient(gatewayUrl);
    await client.post('/internal/broadcast', { rooms, event, data }, { timeoutMs: 3_000 });
  } catch {
    // Realtime pushes are best-effort; clients also refetch on focus/poll.
  }
}

/** Restores reserved dish portions when an order is rejected or cancelled. */
export async function restoreOrderStock(
  tx: Prisma.TransactionClient,
  items: Array<{ dishId: string | null; quantity: number }>,
): Promise<void> {
  const totals = new Map<string, number>();
  for (const item of items) {
    if (!item.dishId) continue;
    totals.set(item.dishId, (totals.get(item.dishId) ?? 0) + item.quantity);
  }
  for (const [dishId, quantity] of totals.entries()) {
    await tx.dish.updateMany({
      where: { id: dishId },
      data: { availablePortions: { increment: quantity } },
    });
  }
}
