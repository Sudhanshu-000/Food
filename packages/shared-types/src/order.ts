import { z } from 'zod';
import {
  indianMobileSchema,
  isoDateTimeSchema,
  latitudeSchema,
  longitudeSchema,
  moneySchema,
  uuidSchema,
} from './common';
import {
  DISCOUNT_TYPES,
  MEAL_TYPES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  type OrderStatus,
  type UserRole,
} from './enums';

// â”€â”€ Regular orders â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export const orderItemInputSchema = z.object({
  dishId: uuidSchema,
  quantity: z.number().int().min(1).max(20),
  notes: z.string().trim().max(200).optional(),
});
export type OrderItemInput = z.infer<typeof orderItemInputSchema>;

export const createOrderSchema = z
  .object({
    sellerId: uuidSchema,
    addressId: uuidSchema,
    items: z.array(orderItemInputSchema).min(1).max(30),
    couponCode: z.string().trim().toUpperCase().min(3).max(30).optional(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    /** Optional scheduled slot. Must be in the future and within 48 hours. */
    scheduledFor: isoDateTimeSchema.optional(),
    customerNote: z.string().trim().max(300).optional(),
    /** Client-generated UUID to make order creation idempotent on retries. */
    idempotencyKey: z.string().uuid().optional(),
  })
  .strict();
export type CreateOrderInput = z.infer<typeof createOrderSchema>;

export const sellerOrderDecisionSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT']),
  reason: z.string().trim().max(300).optional(),
  estimatedPrepMinutes: z.number().int().min(5).max(240).optional(),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(300).optional(),
  /** Required when the rider marks the order DELIVERED. */
  deliveryOtp: z.string().regex(/^\d{4,6}$/).optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const assignRiderSchema = z.object({
  deliveryProfileId: uuidSchema,
});
export type AssignRiderInput = z.infer<typeof assignRiderSchema>;

export const internalPaymentStatusSchema = z.object({
  paymentStatus: z.enum([
    'CREATED',
    'PENDING',
    'AUTHORIZED',
    'CAPTURED',
    'FAILED',
    'REFUNDED',
    'PARTIALLY_REFUNDED',
    'CANCELLED',
  ]),
  razorpayPaymentId: z.string().optional(),
});

export const rateOrderSchema = z.object({
  sellerRating: z.number().int().min(1).max(5),
  deliveryRating: z.number().int().min(1).max(5).optional(),
  dishRating: z.number().int().min(1).max(5).optional(),
  dishId: uuidSchema.optional(),
  comment: z.string().trim().max(1000).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});
export type RateOrderInput = z.infer<typeof rateOrderSchema>;

export const orderListQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// â”€â”€ Custom meal requests & bidding â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export const createCustomMealRequestSchema = z
  .object({
    /** Null/omitted => broadcast to nearby approved kitchens. */
    sellerId: uuidSchema.optional(),
    addressId: uuidSchema,
    title: z.string().trim().min(3).max(100),
    description: z.string().trim().min(10).max(1000),
    mealType: z.enum(MEAL_TYPES).default('LUNCH'),
    servings: z.number().int().min(1).max(20).default(1),
    dietaryNotes: z.string().trim().max(300).optional(),
    budgetMin: moneySchema.optional(),
    budgetMax: moneySchema.optional(),
    requiredBy: isoDateTimeSchema,
    /** Minutes before requiredBy that bids stop being accepted. */
    biddingWindowMinutes: z.number().int().min(15).max(720).default(60),
  })
  .refine(
    (v) => v.budgetMin === undefined || v.budgetMax === undefined || v.budgetMin <= v.budgetMax,
    { message: 'budgetMin must be less than or equal to budgetMax', path: ['budgetMin'] },
  );
export type CreateCustomMealRequestInput = z.infer<typeof createCustomMealRequestSchema>;

export const acceptBidSchema = z.object({
  bidId: uuidSchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
});
export type AcceptBidInput = z.infer<typeof acceptBidSchema>;

export const customMealListQuerySchema = z.object({
  status: z.enum(['OPEN', 'BIDDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CANCELLED', 'CONVERTED_TO_ORDER']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// â”€â”€ Order state machine â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Allowed status transitions. Used by order-service to validate every mutation
 * and mirrored in clients to hide impossible actions.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING_SELLER_APPROVAL: ['CONFIRMED', 'SELLER_REJECTED', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_ADMIN', 'FAILED'],
  SELLER_REJECTED: ['REFUNDED'],
  CONFIRMED: ['PREPARING', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN'],
  PREPARING: ['READY_FOR_PICKUP', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN', 'CANCELLED_BY_CUSTOMER'],
  READY_FOR_PICKUP: ['RIDER_ASSIGNED', 'CANCELLED_BY_ADMIN'],
  RIDER_ASSIGNED: ['PICKED_UP', 'READY_FOR_PICKUP', 'CANCELLED_BY_ADMIN'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED_BY_ADMIN'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED_BY_ADMIN'],
  DELIVERED: [],
  CANCELLED_BY_CUSTOMER: ['REFUNDED'],
  CANCELLED_BY_SELLER: ['REFUNDED'],
  CANCELLED_BY_ADMIN: ['REFUNDED'],
  REFUNDED: [],
  FAILED: [],
};

/** Roles allowed to request each transition (gateway + order-service enforce). */
export const ORDER_TRANSITION_ACTORS: Partial<Record<OrderStatus, UserRole[]>> = {
  CONFIRMED: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  SELLER_REJECTED: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  PREPARING: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  READY_FOR_PICKUP: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  RIDER_ASSIGNED: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  PICKED_UP: ['DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN'],
  OUT_FOR_DELIVERY: ['DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN'],
  DELIVERED: ['DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN'],
  CANCELLED_BY_CUSTOMER: ['CUSTOMER', 'ADMIN', 'SUPER_ADMIN'],
  CANCELLED_BY_SELLER: ['SELLER', 'ADMIN', 'SUPER_ADMIN'],
  CANCELLED_BY_ADMIN: ['ADMIN', 'SUPER_ADMIN'],
  REFUNDED: ['ADMIN', 'SUPER_ADMIN'],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

/** Statuses in which an order is still active (not terminal). */
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'PENDING_SELLER_APPROVAL',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
];

export const TERMINAL_ORDER_STATUSES: OrderStatus[] = [
  'DELIVERED',
  'SELLER_REJECTED',
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_SELLER',
  'CANCELLED_BY_ADMIN',
  'REFUNDED',
  'FAILED',
];

// â”€â”€ DTOs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/** Quote / pricing preview returned before checkout. */
export interface OrderPricingBreakdown {
  itemsSubtotal: number;
  packagingFee: number;
  deliveryFee: number;
  platformFee: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  couponCode?: string | null;
  /** Commission is never shown to customers; included only for admin/seller DTOs. */
  commissionAmount?: number;
  sellerEarning?: number;
  riderEarning?: number;
}

/** What a customer sees of an order (no seller exact address, no pickup coords). */
export interface CustomerOrderView {
  id: string;
  orderNumber: string;
  type: 'REGULAR' | 'CUSTOM_MEAL';
  status: OrderStatus;
  seller: {
    id: string;
    kitchenName: string;
    areaName: string;
    profilePhotoUrl: string | null;
  };
  deliveryPartner: {
    name: string | null;
    phone: string | null;
    ratingAverage: number;
  } | null;
  drop: {
    contactName: string;
    contactPhone: string;
    addressLine1: string;
    addressLine2: string | null;
    areaName: string;
    city: string;
    pincode: string;
    instructions: string | null;
  };
  items: Array<{
    id: string;
    name: string;
    image: string | null;
    foodType: string;
    unitPrice: number;
    quantity: number;
    totalPrice: number;
    isCustomItem: boolean;
  }>;
  pricing: OrderPricingBreakdown;
  paymentMethod: string;
  paymentStatus: string;
  distanceKm: number | null;
  estimatedPrepMinutes: number | null;
  deliveryOtp?: string | null;
  timestamps: {
    createdAt: string;
    acceptedAt: string | null;
    readyForPickupAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    cancelledAt: string | null;
  };
}

/** What the assigned delivery partner sees: BOTH exact addresses + nav coords. */
export interface DeliveryOrderView {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  pickup: {
    contactName: string;
    contactPhone: string;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    areaName: string;
    city: string;
    pincode: string;
    latitude: number;
    longitude: number;
    navigationUrl: string;
  };
  drop: {
    contactName: string;
    contactPhone: string;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    areaName: string;
    city: string;
    pincode: string;
    latitude: number;
    longitude: number;
    instructions: string | null;
    navigationUrl: string;
  };
  itemCount: number;
  amountToCollect: number;
  paymentMethod: string;
  riderEarning: number;
  distanceKm: number | null;
  createdAt: string;
}

export const adminOrderListQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z
    .enum(['CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED', 'CANCELLED'])
    .optional(),
  search: z.string().trim().min(1).max(100).optional(),
  from: isoDateTimeSchema.optional(),
  to: isoDateTimeSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminOrderListQuery = z.infer<typeof adminOrderListQuerySchema>;

export interface CustomMealBidView {
  id: string;
  requestId: string;
  seller: {
    id: string;
    kitchenName: string;
    areaName: string;
    profilePhotoUrl: string | null;
    ratingAverage: number;
    ratingCount: number;
  };
  amount: number;
  prepTimeMinutes: number;
  message: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
}

export interface CustomMealRequestView {
  id: string;
  customerId: string;
  sellerId: string | null;
  addressId: string | null;
  title: string;
  description: string;
  mealType: string;
  servings: number;
  dietaryNotes: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  requiredBy: string;
  expiresAt: string;
  status: string;
  dropAreaName: string | null;
  dropCity: string | null;
  dropPincode: string | null;
  bidCount?: number;
  bids?: CustomMealBidView[];
  orderId?: string | null;
  createdAt: string;
}

/** Seller-facing order projection: includes earnings, hides customer exact address. */
export interface SellerOrderView {
  id: string;
  orderNumber: string;
  type: 'REGULAR' | 'CUSTOM_MEAL';
  status: OrderStatus;
  customer: { name: string | null; phone: string | null; areaName: string; city: string };
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    isCustomItem: boolean;
    notes: string | null;
  }>;
  pricing: OrderPricingBreakdown;
  paymentMethod: string;
  paymentStatus: string;
  customerNote?: string | null;
  distanceKm: number | null;
  estimatedPrepMinutes: number | null;
  deliveryPartner: { name: string | null; phone: string | null } | null;
  timestamps: {
    createdAt: string;
    acceptedAt: string | null;
    readyForPickupAt: string | null;
    pickedUpAt: string | null;
    deliveredAt: string | null;
    cancelledAt: string | null;
  };
}

export const orderIdParamSchema = z.object({ orderId: uuidSchema });
export const customMealIdParamSchema = z.object({ requestId: uuidSchema });
export const bidIdParamSchema = z.object({ bidId: uuidSchema });

export const deliveryLocationPingSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  accuracyMeters: z.number().positive().max(500).optional(),
  heading: z.number().min(0).max(360).optional(),
  speedKph: z.number().min(0).max(200).optional(),
});
export type DeliveryLocationPing = z.infer<typeof deliveryLocationPingSchema>;

