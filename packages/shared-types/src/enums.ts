/**
 * Enum mirror of packages/database/prisma/schema.prisma.
 * Kept as `as const` objects + union types so apps/services can use them at
 * runtime (Zod, UI switches) without importing the Prisma client.
 */

export const USER_ROLES = ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'PENDING_APPROVAL',
  'SUSPENDED',
  'REJECTED',
  'DELETED',
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const APPROVAL_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const KITCHEN_STATUSES = ['ONLINE', 'OFFLINE'] as const;
export type KitchenStatus = (typeof KITCHEN_STATUSES)[number];

export const FOOD_TYPES = ['VEG', 'NON_VEG', 'EGG', 'VEGAN'] as const;
export type FoodType = (typeof FOOD_TYPES)[number];

export const DISH_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'OUT_OF_STOCK',
  'ARCHIVED',
] as const;
export type DishStatus = (typeof DISH_STATUSES)[number];

export const ORDER_TYPES = ['REGULAR', 'CUSTOM_MEAL'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = [
  'PENDING_SELLER_APPROVAL',
  'SELLER_REJECTED',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_SELLER',
  'CANCELLED_BY_ADMIN',
  'REFUNDED',
  'FAILED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ['RAZORPAY', 'COD', 'WALLET'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = [
  'CREATED',
  'PENDING',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
  'CANCELLED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const TRANSACTION_TYPES = [
  'PAYMENT',
  'REFUND',
  'WALLET_TOPUP',
  'CASHBACK',
  'PAYOUT',
  'ADJUSTMENT',
] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const LEDGER_TYPES = ['CREDIT', 'DEBIT'] as const;
export type LedgerType = (typeof LEDGER_TYPES)[number];

export const LEDGER_CATEGORIES = [
  'ORDER_PAYMENT',
  'ORDER_REFUND',
  'CASHBACK',
  'SELLER_EARNING',
  'RIDER_EARNING',
  'COMMISSION',
  'PAYOUT',
  'TOPUP',
  'ADJUSTMENT',
  'CANCELLATION_FEE',
] as const;
export type LedgerCategory = (typeof LEDGER_CATEGORIES)[number];

export const DISCOUNT_TYPES = ['PERCENTAGE', 'FLAT'] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export const COUPON_SCOPES = ['PLATFORM', 'SELLER'] as const;
export type CouponScope = (typeof COUPON_SCOPES)[number];

export const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS', 'OTHER'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const CUSTOM_MEAL_STATUSES = [
  'OPEN',
  'BIDDING',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CANCELLED',
  'CONVERTED_TO_ORDER',
] as const;
export type CustomMealStatus = (typeof CUSTOM_MEAL_STATUSES)[number];

export const BID_STATUSES = ['PENDING', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'] as const;
export type BidStatus = (typeof BID_STATUSES)[number];

export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const PAYOUT_STATUSES = ['PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const PAYOUT_METHODS = ['UPI', 'BANK_TRANSFER'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export const VEHICLE_TYPES = ['BICYCLE', 'BIKE', 'SCOOTER', 'EV', 'CAR', 'ON_FOOT'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const UI_PLATFORMS = ['ANDROID', 'IOS', 'WEB'] as const;
export type UIPlatform = (typeof UI_PLATFORMS)[number];

export const NOTIFICATION_TYPES = [
  'ORDER_UPDATE',
  'PAYMENT',
  'PROMO',
  'ACCOUNT',
  'SYSTEM',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
