import { Injectable, Logger } from '@nestjs/common';
import {
  DISCOVERY_RADIUS_METERS,
  findNearbyRiders,
  findNearbySellers,
  formatDistanceKm,
  metersToKm,
  pointSql,
  updateRiderLocation,
  distanceBetweenKm,
} from '@ghar-ka-khana/database';
import type {
  AddressInput,
  DistanceQuery,
  DistanceResult,
  NearbyItemsQuery,
  NearbySellersQuery,
  PublicDishView,
  PublicSellerDetail,
  RiderLocationPing,
  SellerDetailQuery,
  UpdateAddressInput,
} from '@ghar-ka-khana/shared-types';
import { ApiException, getEnv, getEnvNumber, PrismaService, toNumber } from '@ghar-ka-khana/service-kit';

@Injectable()
export class LocationService {
  private readonly logger = new Logger(LocationService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ── Discovery ─────────────────────────────────────────────────────────────

  nearbySellers(query: NearbySellersQuery) {
    return findNearbySellers(this.prisma, {
      latitude: query.latitude,
      longitude: query.longitude,
      radiusMeters: DISCOVERY_RADIUS_METERS,
      limit: query.limit,
      category: query.category,
    });
  }

  async sellerDetail(sellerId: string, query: SellerDetailQuery): Promise<PublicSellerDetail> {
    const seller = await this.prisma.sellerProfile.findFirst({
      where: { id: sellerId, approvalStatus: 'APPROVED' },
      select: {
        id: true,
        kitchenName: true,
        ownerDisplayName: true,
        bio: true,
        profilePhotoUrl: true,
        kitchenPhotoUrl: true,
        areaName: true,
        city: true,
        ratingAverage: true,
        ratingCount: true,
        totalOrders: true,
        prepTimeMinutes: true,
        kitchenStatus: true,
        isAcceptingOrders: true,
        opensAt: true,
        closesAt: true,
        dishes: {
          where: { status: 'APPROVED' },
          orderBy: [{ category: 'asc' }, { name: 'asc' }],
        },
      },
    });
    if (!seller) {
      throw ApiException.notFound('NOT_FOUND', 'Kitchen not found or not available');
    }

    let distanceMeters: number | null = null;
    if (query.latitude !== undefined && query.longitude !== undefined) {
      const rows = await this.prisma.$queryRaw<Array<{ meters: number }>>`
        SELECT ST_Distance(location, ${pointSql(query.longitude, query.latitude)}) AS meters
        FROM seller_profiles
        WHERE id = ${seller.id}::uuid AND location IS NOT NULL;
      `;
      const meters = rows[0]?.meters;
      distanceMeters = typeof meters === 'number' ? Math.round(meters) : null;
    }

    const dishes: PublicDishView[] = seller.dishes.map((dish) => ({
      id: dish.id,
      name: dish.name,
      description: dish.description,
      category: dish.category,
      foodType: dish.foodType,
      price: toNumber(dish.price),
      compareAtPrice: dish.compareAtPrice === null ? null : toNumber(dish.compareAtPrice),
      imageUrl: dish.imageUrl,
      ingredients: dish.ingredients,
      tags: dish.tags,
      calories: dish.calories,
      spiceLevel: dish.spiceLevel,
      prepTimeMinutes: dish.prepTimeMinutes,
      dailyLimit: dish.dailyLimit,
      availablePortions: dish.availablePortions,
      inStock: dish.availablePortions > 0,
      ratingAverage: toNumber(dish.ratingAverage),
      ratingCount: dish.ratingCount,
    }));

    return {
      seller: {
        id: seller.id,
        kitchenName: seller.kitchenName,
        ownerDisplayName: seller.ownerDisplayName,
        bio: seller.bio,
        profilePhotoUrl: seller.profilePhotoUrl,
        kitchenPhotoUrl: seller.kitchenPhotoUrl,
        areaName: seller.areaName,
        city: seller.city,
        ratingAverage: toNumber(seller.ratingAverage),
        ratingCount: seller.ratingCount,
        totalOrders: seller.totalOrders,
        prepTimeMinutes: seller.prepTimeMinutes,
        kitchenStatus: seller.kitchenStatus,
        isAcceptingOrders: seller.isAcceptingOrders,
        opensAt: seller.opensAt,
        closesAt: seller.closesAt,
        distanceMeters,
        distanceLabel: distanceMeters === null ? null : `${formatDistanceKm(distanceMeters)} away`,
      },
      dishes,
    };
  }

  async nearbyItems(query: NearbyItemsQuery) {
    const radius = Math.min(query.radiusMeters ?? DISCOVERY_RADIUS_METERS, DISCOVERY_RADIUS_METERS);
    const rows = await this.prisma.$queryRaw<
      Array<{
        dishId: string;
        name: string;
        description: string | null;
        category: string;
        foodType: string;
        price: unknown;
        compareAtPrice: unknown;
        imageUrl: string;
        ingredients: string[];
        tags: string[];
        calories: number | null;
        spiceLevel: number | null;
        prepTimeMinutes: number;
        dailyLimit: number | null;
        availablePortions: number;
        ratingAverage: unknown;
        ratingCount: number;
        sellerId: string;
        kitchenName: string;
        areaName: string;
        profilePhotoUrl: string | null;
        sellerRating: unknown;
        distanceMeters: number;
      }>
    >`
      SELECT
        d.id AS "dishId", d.name, d.description, d.category, d."foodType", d.price,
        d."compareAtPrice", d."imageUrl", d.ingredients, d.tags, d.calories, d."spiceLevel",
        d."prepTimeMinutes", d."dailyLimit", d."availablePortions", d."ratingAverage",
        d."ratingCount",
        s.id AS "sellerId", s."kitchenName", s."areaName", s."profilePhotoUrl",
        s."ratingAverage" AS "sellerRating",
        ST_Distance(s.location, ${pointSql(query.longitude, query.latitude)}) AS "distanceMeters"
      FROM dishes d
      JOIN seller_profiles s ON s.id = d."sellerId"
      WHERE d.status = 'APPROVED'
        AND d."availablePortions" > 0
        AND s."approvalStatus" = 'APPROVED'
        AND s."kitchenStatus" = 'ONLINE'
        AND s."isAcceptingOrders" = true
        AND s.location IS NOT NULL
        AND ST_DWithin(s.location, ${pointSql(query.longitude, query.latitude)}, ${radius}::double precision)
      ORDER BY "distanceMeters" ASC, d."ratingAverage" DESC
      LIMIT ${query.limit};
    `;

    return rows.map((row) => ({
      id: row.dishId,
      name: row.name,
      description: row.description,
      category: row.category,
      foodType: row.foodType,
      price: toNumber(row.price),
      compareAtPrice: row.compareAtPrice === null ? null : toNumber(row.compareAtPrice),
      imageUrl: row.imageUrl,
      ingredients: row.ingredients,
      tags: row.tags,
      calories: row.calories,
      spiceLevel: row.spiceLevel,
      prepTimeMinutes: row.prepTimeMinutes,
      dailyLimit: row.dailyLimit,
      availablePortions: row.availablePortions,
      inStock: true,
      ratingAverage: toNumber(row.ratingAverage),
      ratingCount: row.ratingCount,
      seller: {
        id: row.sellerId,
        kitchenName: row.kitchenName,
        areaName: row.areaName,
        profilePhotoUrl: row.profilePhotoUrl,
        ratingAverage: toNumber(row.sellerRating),
        distanceMeters: Math.round(Number(row.distanceMeters)),
        distanceLabel: `${formatDistanceKm(Number(row.distanceMeters))} away`,
      },
    }));
  }

  async distance(query: DistanceQuery): Promise<DistanceResult> {
    const apiKey = getEnv('GOOGLE_MAPS_API_KEY');
    if (apiKey && !apiKey.startsWith('your_')) {
      try {
        const url = new URL('https://maps.googleapis.com/maps/api/distancematrix/json');
        url.searchParams.set('origins', `${query.fromLatitude},${query.fromLongitude}`);
        url.searchParams.set('destinations', `${query.toLatitude},${query.toLongitude}`);
        url.searchParams.set('mode', 'driving');
        url.searchParams.set('key', apiKey);
        const response = await fetch(url, { signal: AbortSignal.timeout(6_000) });
        if (response.ok) {
          const payload = (await response.json()) as {
            status?: string;
            rows?: Array<{ elements?: Array<{ status?: string; distance?: { value: number }; duration?: { value: number } }> }>;
          };
          const element = payload.rows?.[0]?.elements?.[0];
          if (payload.status === 'OK' && element?.status === 'OK' && element.distance && element.duration) {
            return {
              distanceKm: metersToKm(element.distance.value),
              durationMinutes: Math.max(1, Math.round(element.duration.value / 60)),
              source: 'GOOGLE_MAPS',
            };
          }
        }
      } catch (error) {
        this.logger.warn(`Google Distance Matrix failed, falling back to DB: ${(error as Error).message}`);
      }
    }

    const km = await distanceBetweenKm(
      this.prisma,
      { latitude: query.fromLatitude, longitude: query.fromLongitude },
      { latitude: query.toLatitude, longitude: query.toLongitude },
    );
    const distanceKm = km ?? haversineKm(query.fromLatitude, query.fromLongitude, query.toLatitude, query.toLongitude);
    const averageSpeed = getEnvNumber('AVERAGE_CITY_SPEED_KMPH', 20);
    return {
      distanceKm: Math.round(distanceKm * 1000) / 1000,
      durationMinutes: Math.max(1, Math.ceil((distanceKm / Math.max(5, averageSpeed)) * 60)),
      source: 'POSTGIS_HAVERSINE',
    };
  }

  // ── Customer addresses ────────────────────────────────────────────────────

  listAddresses(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAddress(userId: string, input: AddressInput) {
    const existingCount = await this.prisma.address.count({ where: { userId } });
    const makeDefault = input.isDefault || existingCount === 0;
    const data = {
      userId,
      label: input.label,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      line1: input.line1,
      line2: input.line2 ?? null,
      landmark: input.landmark ?? null,
      areaName: input.areaName,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      latitude: input.latitude,
      longitude: input.longitude,
      instructions: input.instructions ?? null,
      isDefault: makeDefault,
    };
    if (!makeDefault) return this.prisma.address.create({ data });

    return this.prisma.$transaction(async (tx) => {
      await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      return tx.address.create({ data });
    });
  }

  async updateAddress(userId: string, addressId: string, input: UpdateAddressInput) {
    const existing = await this.prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Address not found');

    const data = {
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.contactName !== undefined ? { contactName: input.contactName } : {}),
      ...(input.contactPhone !== undefined ? { contactPhone: input.contactPhone } : {}),
      ...(input.line1 !== undefined ? { line1: input.line1 } : {}),
      ...(input.line2 !== undefined ? { line2: input.line2 } : {}),
      ...(input.landmark !== undefined ? { landmark: input.landmark } : {}),
      ...(input.areaName !== undefined ? { areaName: input.areaName } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
      ...(input.latitude !== undefined ? { latitude: input.latitude } : {}),
      ...(input.longitude !== undefined ? { longitude: input.longitude } : {}),
      ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
    };

    if (input.isDefault === true) {
      return this.prisma.$transaction(async (tx) => {
        await tx.address.updateMany({
          where: { userId, isDefault: true, NOT: { id: addressId } },
          data: { isDefault: false },
        });
        return tx.address.update({ where: { id: addressId }, data: { ...data, isDefault: true } });
      });
    }

    return this.prisma.address.update({ where: { id: addressId }, data });
  }

  async deleteAddress(userId: string, addressId: string) {
    const existing = await this.prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'Address not found');
    await this.prisma.address.delete({ where: { id: addressId } });
    if (existing.isDefault) {
      const next = await this.prisma.address.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (next) {
        await this.prisma.address.update({ where: { id: next.id }, data: { isDefault: true } });
      }
    }
    return { deleted: true, addressId };
  }

  // ── Rider live location ───────────────────────────────────────────────────

  async recordRiderPing(userId: string, ping: RiderLocationPing) {
    const profile = await this.prisma.deliveryProfile.findUnique({
      where: { userId },
      select: { id: true, approvalStatus: true },
    });
    if (!profile) throw ApiException.notFound('NOT_FOUND', 'Delivery profile not found');
    if (profile.approvalStatus !== 'APPROVED') {
      throw ApiException.forbidden('FORBIDDEN', 'Delivery profile is not approved yet');
    }
    await updateRiderLocation(this.prisma, profile.id, ping.latitude, ping.longitude);
    return {
      updated: true,
      deliveryProfileId: profile.id,
      recordedAt: new Date().toISOString(),
      accuracyMeters: ping.accuracyMeters ?? null,
    };
  }

  nearbyRiders(latitude: number, longitude: number, radiusMeters?: number, limit?: number) {
    return findNearbyRiders(this.prisma, { latitude, longitude, radiusMeters, limit });
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
