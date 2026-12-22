import { z } from 'zod';
import {
  coordinatesSchema,
  emailSchema,
  indianMobileSchema,
  isoDateTimeSchema,
  moneySchema,
  pincodeSchema,
  uuidSchema,
} from './common';
import { DISH_STATUSES, FOOD_TYPES, KITCHEN_STATUSES, MEAL_TYPES, VEHICLE_TYPES } from './enums';

/**
 * A live camera capture descriptor. The mobile/web client MUST capture the image
 * with the device camera (no gallery / file picker) and upload it to Cloudinary
 * using the signed upload payload issued for `purpose`. `capturedAt` is checked
 * by the service against a short freshness window.
 */
export const LIVE_PHOTO_PURPOSES = [
  'SELLER_PROFILE',
  'KITCHEN_HYGIENE',
  'GOVT_ID',
  'FSSAI_CERTIFICATE',
  'DISH_IMAGE',
  'CUSTOMER_PROFILE',
  'RIDER_PROFILE',
  'RIDER_LICENSE',
  'RIDER_GOVT_ID',
] as const;
export type LivePhotoPurpose = (typeof LIVE_PHOTO_PURPOSES)[number];

export const livePhotoSchema = z.object({
  url: z.string().url(),
  /** Cloudinary public_id — required so stale/orphan uploads can be purged. */
  publicId: z.string().min(1),
  source: z.literal('LIVE_CAMERA'),
  capturedAt: isoDateTimeSchema,
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type LivePhoto = z.infer<typeof livePhotoSchema>;

export const requestPhotoUploadSignatureSchema = z.object({
  purpose: z.enum(LIVE_PHOTO_PURPOSES),
});
export type RequestPhotoUploadSignatureInput = z.infer<typeof requestPhotoUploadSignatureSchema>;

export interface PhotoUploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  /** Signed upload context that MUST be sent back to Cloudinary with the file. */
  context: string;
  uploadPreset?: string;
  signature: string;
  /** Seconds the signature is valid for. */
  expiresIn: number;
}

const timeHHmmSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:mm format');

/** Seller onboarding / profile completion (after email + mobile verification). */
export const upsertSellerProfileSchema = z.object({
  kitchenName: z.string().trim().min(3).max(80),
  ownerDisplayName: z.string().trim().min(2).max(80),
  bio: z.string().trim().max(600).optional(),
  kitchenPhoto: livePhotoSchema,
  profilePhoto: livePhotoSchema.optional(),
  govtIdType: z.enum(['AADHAAR', 'PAN', 'DRIVING_LICENSE', 'VOTER_ID']).optional(),
  govtIdNumber: z.string().trim().min(6).max(20).optional(),
  govtIdPhoto: livePhotoSchema.optional(),
  fssaiNumber: z
    .string()
    .trim()
    .regex(/^\d{14}$/, 'FSSAI registration number must be 14 digits')
    .optional(),
  fssaiPhoto: livePhotoSchema.optional(),
  addressLine1: z.string().trim().min(3).max(160),
  addressLine2: z.string().trim().max(160).optional(),
  landmark: z.string().trim().max(120).optional(),
  areaName: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: pincodeSchema,
  ...coordinatesSchema.shape,
  opensAt: timeHHmmSchema.optional(),
  closesAt: timeHHmmSchema.optional(),
  prepTimeMinutes: z.number().int().min(5).max(240).optional().default(30),
  dailyOrderLimit: z.number().int().min(1).max(500).optional(),
});
export type UpsertSellerProfileInput = z.infer<typeof upsertSellerProfileSchema>;

export const toggleKitchenStatusSchema = z.object({
  kitchenStatus: z.enum(KITCHEN_STATUSES),
});
export type ToggleKitchenStatusInput = z.infer<typeof toggleKitchenStatusSchema>;

export const createDishSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  category: z.string().trim().min(2).max(50),
  foodType: z.enum(FOOD_TYPES).default('VEG'),
  price: moneySchema.refine((v) => v > 0, 'Price must be greater than 0'),
  compareAtPrice: moneySchema.optional(),
  image: livePhotoSchema,
  ingredients: z.array(z.string().trim().min(1).max(60)).max(30).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional().default([]),
  calories: z.number().int().min(0).max(5000).optional(),
  spiceLevel: z.number().int().min(0).max(3).optional(),
  prepTimeMinutes: z.number().int().min(5).max(240).default(30),
  dailyLimit: z.number().int().min(1).max(200).optional(),
  availablePortions: z.number().int().min(0).max(200).default(0),
});
export type CreateDishInput = z.infer<typeof createDishSchema>;

export const updateDishSchema = createDishSchema.partial().extend({
  isActive: z.boolean().optional(),
});
export type UpdateDishInput = z.infer<typeof updateDishSchema>;

export const updatePortionsSchema = z.object({
  availablePortions: z.number().int().min(0).max(200),
});
export type UpdatePortionsInput = z.infer<typeof updatePortionsSchema>;

export const sellerDishQuerySchema = z.object({
  status: z.enum(DISH_STATUSES).optional(),
  category: z.string().trim().min(1).max(50).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

/** Seller submits a price + ETA quote for a customer's custom meal request. */
export const createCustomMealBidSchema = z.object({
  amount: moneySchema.refine((v) => v > 0, 'Bid amount must be greater than 0'),
  prepTimeMinutes: z.number().int().min(5).max(240),
  message: z.string().trim().max(300).optional(),
});
export type CreateCustomMealBidInput = z.infer<typeof createCustomMealBidSchema>;

export const respondToBidSchema = z.object({
  action: z.enum(['ACCEPT', 'REJECT', 'WITHDRAW']),
});

export const customMealRequestSellerListQuery = z.object({
  mealType: z.enum(MEAL_TYPES).optional(),
  status: z.enum(['OPEN', 'BIDDING']).optional(),
});

export const adminSellerDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'SUSPEND', 'REINSTATE']),
  reason: z.string().trim().min(3).max(500).optional(),
});
export type AdminSellerDecisionInput = z.infer<typeof adminSellerDecisionSchema>;

export const adminDishDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'OUT_OF_STOCK', 'ARCHIVE']),
  reason: z.string().trim().min(3).max(500).optional(),
});

export const sellerIdParamSchema = z.object({ sellerId: uuidSchema });
export const dishIdParamSchema = z.object({ dishId: uuidSchema });

/** Delivery partner onboarding / KYC (after email + mobile verification). */
export const upsertDeliveryProfileSchema = z.object({
  profilePhoto: livePhotoSchema,
  vehicleType: z.enum(VEHICLE_TYPES).default('BIKE'),
  vehicleNumber: z.string().trim().min(4).max(20).optional(),
  licenseNumber: z.string().trim().min(5).max(30),
  licensePhoto: livePhotoSchema,
  govtIdType: z.enum(['AADHAAR', 'PAN', 'DRIVING_LICENSE', 'VOTER_ID']).optional(),
  govtIdNumber: z.string().trim().min(6).max(20).optional(),
  govtIdPhoto: livePhotoSchema.optional(),
  /** Payout details — encrypted at rest by auth-service. */
  upiId: z
    .string()
    .trim()
    .regex(/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/, 'Enter a valid UPI ID')
    .optional(),
  bankAccountNumber: z.string().trim().regex(/^\d{9,18}$/).optional(),
  bankIfsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid IFSC code')
    .optional(),
});
export type UpsertDeliveryProfileInput = z.infer<typeof upsertDeliveryProfileSchema>;

export const toggleRiderStatusSchema = z.object({ isOnline: z.boolean() });
export type ToggleRiderStatusInput = z.infer<typeof toggleRiderStatusSchema>;

export const adminDishListQuerySchema = z.object({
  status: z.enum(DISH_STATUSES).optional(),
  sellerId: uuidSchema.optional(),
  category: z.string().trim().min(1).max(50).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AdminDishListQuery = z.infer<typeof adminDishListQuerySchema>;

/** Public seller card returned to customers (no exact address / no coordinates). */
export interface PublicSellerCard {
  id: string;
  kitchenName: string;
  ownerDisplayName: string;
  bio: string | null;
  profilePhotoUrl: string | null;
  areaName: string;
  city: string;
  ratingAverage: number;
  ratingCount: number;
  prepTimeMinutes: number;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  distanceMeters: number;
  distanceLabel: string;
}
