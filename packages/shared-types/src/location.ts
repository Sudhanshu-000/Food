import { z } from 'zod';
import {
  indianMobileSchema,
  latitudeSchema,
  longitudeSchema,
  pincodeSchema,
  uuidSchema,
} from './common';

export const nearbySellersQuerySchema = z.object({
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  category: z.string().trim().min(1).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
export type NearbySellersQuery = z.infer<typeof nearbySellersQuerySchema>;

export const sellerDetailQuerySchema = z.object({
  latitude: z.coerce.number().finite().min(-90).max(90).optional(),
  longitude: z.coerce.number().finite().min(-180).max(180).optional(),
});
export type SellerDetailQuery = z.infer<typeof sellerDetailQuerySchema>;

export const distanceQuerySchema = z.object({
  fromLatitude: z.coerce.number().finite().min(-90).max(90),
  fromLongitude: z.coerce.number().finite().min(-180).max(180),
  toLatitude: z.coerce.number().finite().min(-90).max(90),
  toLongitude: z.coerce.number().finite().min(-180).max(180),
});
export type DistanceQuery = z.infer<typeof distanceQuerySchema>;

export interface DistanceResult {
  distanceKm: number;
  durationMinutes: number;
  /** GOOGLE_MAPS when the Distance Matrix API answered, HAVERSINE fallback otherwise. */
  source: 'GOOGLE_MAPS' | 'POSTGIS_HAVERSINE';
  /** Optional decoded route polyline is not returned; clients use Google Maps navigation URLs. */
}

export const addressInputSchema = z.object({
  label: z.enum(['HOME', 'WORK', 'OTHER']).default('HOME'),
  contactName: z.string().trim().min(2).max(80),
  contactPhone: indianMobileSchema,
  line1: z.string().trim().min(3).max(160),
  line2: z.string().trim().max(160).optional(),
  landmark: z.string().trim().max(120).optional(),
  areaName: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(60),
  pincode: pincodeSchema,
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  instructions: z.string().trim().max(300).optional(),
  isDefault: z.boolean().optional().default(false),
});
export type AddressInput = z.infer<typeof addressInputSchema>;

export const updateAddressSchema = addressInputSchema.partial();
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;

export const addressIdParamSchema = z.object({ addressId: uuidSchema });

export const riderLocationPingSchema = z.object({
  latitude: latitudeSchema,
  longitude: longitudeSchema,
  accuracyMeters: z.number().positive().max(500).optional(),
  heading: z.number().min(0).max(360).optional(),
  speedKph: z.number().min(0).max(200).optional(),
});
export type RiderLocationPing = z.infer<typeof riderLocationPingSchema>;

export const nearbyItemsQuerySchema = z.object({
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(100).max(5000).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type NearbyItemsQuery = z.infer<typeof nearbyItemsQuerySchema>;

/** Public dish card shown on the seller storefront. */
export interface PublicDishView {
  id: string;
  name: string;
  description: string | null;
  category: string;
  foodType: string;
  price: number;
  compareAtPrice: number | null;
  imageUrl: string;
  ingredients: string[];
  tags: string[];
  calories: number | null;
  spiceLevel: number | null;
  prepTimeMinutes: number;
  dailyLimit: number | null;
  availablePortions: number;
  inStock: boolean;
  ratingAverage: number;
  ratingCount: number;
}

/** Public seller storefront (still no exact address / no coordinates). */
export interface PublicSellerDetail {
  seller: {
    id: string;
    kitchenName: string;
    ownerDisplayName: string;
    bio: string | null;
    profilePhotoUrl: string | null;
    kitchenPhotoUrl: string;
    areaName: string;
    city: string;
    ratingAverage: number;
    ratingCount: number;
    totalOrders: number;
    prepTimeMinutes: number;
    kitchenStatus: 'ONLINE' | 'OFFLINE';
    isAcceptingOrders: boolean;
    opensAt: string | null;
    closesAt: string | null;
    distanceMeters: number | null;
    distanceLabel: string | null;
  };
  dishes: PublicDishView[];
}

