import { Prisma } from '@prisma/client';
import {
  DISCOVERY_RADIUS_METERS,
  RIDER_DISPATCH_RADIUS_METERS,
} from './constants';

/**
 * PostGIS helpers.
 *
 * All geo columns are `geography(Point, 4326)` and are kept in sync from the
 * plain latitude/longitude columns by Postgres triggers (see
 * prisma/sql/02_geo_triggers_and_indexes.sql). ST_MakePoint takes
 * (longitude, latitude) — never swap them.
 */

/** SQL fragment producing a `geography(Point,4326)` from lng/lat parameters. */
export function pointSql(lng: number, lat: number): Prisma.Sql {
  return Prisma.sql`ST_SetSRID(ST_MakePoint(${lng}::double precision, ${lat}::double precision), 4326)::geography`;
}

/** SQL fragment: `ST_DWithin(column, point, meters)` (uses the GIST index). */
export function withinMetersSql(
  column: Prisma.Sql,
  lng: number,
  lat: number,
  meters: number = DISCOVERY_RADIUS_METERS,
): Prisma.Sql {
  return Prisma.sql`ST_DWithin(${column}, ${pointSql(lng, lat)}, ${meters}::double precision)`;
}

/** SQL fragment: distance in metres between column and a point. */
export function distanceMetersSql(
  column: Prisma.Sql,
  lng: number,
  lat: number,
): Prisma.Sql {
  return Prisma.sql`ST_Distance(${column}, ${pointSql(lng, lat)})`;
}

/** Round metres to a 1-decimal kilometre string for customer display ("1.3 km"). */
export function formatDistanceKm(distanceMeters: number): string {
  const km = Math.round((distanceMeters / 1000) * 10) / 10;
  return `${km.toFixed(1)} km`;
}

export function metersToKm(distanceMeters: number): number {
  return Math.round((distanceMeters / 1000) * 1000) / 1000;
}

// ─────────────────────────────────────────────────────────────────────────────
// Discovery queries (use the GIST indexes; always run on DIRECT_URL-free pooler)
// ─────────────────────────────────────────────────────────────────────────────

export interface NearbySellerPublic {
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
  /** Straight-line distance in metres (customer sees km only). */
  distanceMeters: number;
  /** Approximate distance label, e.g. "1.3 km away". */
  distanceLabel: string;
}

interface NearbySellerRaw {
  id: string;
  kitchenName: string;
  ownerDisplayName: string;
  bio: string | null;
  profilePhotoUrl: string | null;
  areaName: string;
  city: string;
  ratingAverage: Prisma.Decimal | number;
  ratingCount: number;
  prepTimeMinutes: number;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  distanceMeters: number;
}

export interface FindNearbySellersParams {
  latitude: number;
  longitude: number;
  /** Defaults to 2 km. Never allow clients to raise this above 2 km. */
  radiusMeters?: number;
  limit?: number;
  /** Optional cuisine/category filter matched against approved dish categories. */
  category?: string;
}

/**
 * Returns APPROVED + ONLINE kitchens within the radius.
 *
 * PRIVACY CONTRACT: this projection intentionally omits addressLine1/2,
 * landmark, pincode and exact latitude/longitude. Do NOT add them here — the
 * customer app must only ever receive areaName + distance.
 */
export async function findNearbySellers(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  params: FindNearbySellersParams,
): Promise<NearbySellerPublic[]> {
  const {
    latitude,
    longitude,
    radiusMeters = DISCOVERY_RADIUS_METERS,
    limit = 50,
    category,
  } = params;

  const cappedRadius = Math.min(radiusMeters, DISCOVERY_RADIUS_METERS);
  const cappedLimit = Math.min(Math.max(limit, 1), 100);

  const categoryFilter = category
    ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM dishes d
        WHERE d."sellerId" = s.id
          AND d.status = 'APPROVED'
          AND d.category = ${category}
      )`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<NearbySellerRaw[]>`
    SELECT
      s.id,
      s."kitchenName",
      s."ownerDisplayName",
      s.bio,
      s."profilePhotoUrl",
      s."areaName",
      s.city,
      s."ratingAverage",
      s."ratingCount",
      s."prepTimeMinutes",
      s."kitchenStatus",
      ST_Distance(s."location", ${pointSql(longitude, latitude)}) AS "distanceMeters"
    FROM seller_profiles s
    WHERE s."approvalStatus" = 'APPROVED'
      AND s."kitchenStatus" = 'ONLINE'
      AND s."isAcceptingOrders" = true
      AND s."location" IS NOT NULL
      AND ST_DWithin(s."location", ${pointSql(longitude, latitude)}, ${cappedRadius}::double precision)
      ${categoryFilter}
    ORDER BY "distanceMeters" ASC
    LIMIT ${cappedLimit};
  `;

  return rows.map((row) => {
    const distanceMeters = Number(row.distanceMeters);
    return {
      id: row.id,
      kitchenName: row.kitchenName,
      ownerDisplayName: row.ownerDisplayName,
      bio: row.bio,
      profilePhotoUrl: row.profilePhotoUrl,
      areaName: row.areaName,
      city: row.city,
      ratingAverage: Number(row.ratingAverage),
      ratingCount: row.ratingCount,
      prepTimeMinutes: row.prepTimeMinutes,
      kitchenStatus: row.kitchenStatus,
      distanceMeters,
      distanceLabel: `${formatDistanceKm(distanceMeters)} away`,
    };
  });
}

export interface NearbyRiderRow {
  deliveryProfileId: string;
  userId: string;
  distanceMeters: number;
}

/**
 * Nearest online, approved riders to a pickup point (used for dispatch and for
 * letting admins see live rider supply).
 */
export async function findNearbyRiders(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  params: {
    latitude: number;
    longitude: number;
    radiusMeters?: number;
    limit?: number;
  },
): Promise<NearbyRiderRow[]> {
  const {
    latitude,
    longitude,
    radiusMeters = RIDER_DISPATCH_RADIUS_METERS,
    limit = 20,
  } = params;

  const rows = await prisma.$queryRaw<
    Array<{ deliveryProfileId: string; userId: string; distanceMeters: number }>
  >`
    SELECT
      d.id AS "deliveryProfileId",
      d."userId" AS "userId",
      ST_Distance(d."currentLocation", ${pointSql(longitude, latitude)}) AS "distanceMeters"
    FROM delivery_profiles d
    WHERE d."approvalStatus" = 'APPROVED'
      AND d."isOnline" = true
      AND d."currentLocation" IS NOT NULL
      AND ST_DWithin(d."currentLocation", ${pointSql(longitude, latitude)}, ${radiusMeters}::double precision)
    ORDER BY "distanceMeters" ASC
    LIMIT ${Math.min(Math.max(limit, 1), 100)};
  `;

  return rows.map((r) => ({
    deliveryProfileId: r.deliveryProfileId,
    userId: r.userId,
    distanceMeters: Number(r.distanceMeters),
  }));
}

/**
 * Persist a rider's live coordinate. The DB trigger updates `currentLocation`.
 */
export async function updateRiderLocation(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  deliveryProfileId: string,
  latitude: number,
  longitude: number,
): Promise<void> {
  await prisma.deliveryProfile.update({
    where: { id: deliveryProfileId },
    data: {
      currentLatitude: latitude,
      currentLongitude: longitude,
      lastLocationAt: new Date(),
    },
  });
}

/**
 * Distance in km between two lat/lng pairs as computed by PostGIS (used for
 * delivery-fee slabs and ETA). Returns null when the DB is unreachable.
 */
export async function distanceBetweenKm(
  prisma: Prisma.TransactionClient | Prisma.DefaultPrismaClient,
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
): Promise<number | null> {
  const rows = await prisma.$queryRaw<Array<{ km: number }>>`
    SELECT (
      ST_Distance(
        ${pointSql(from.longitude, from.latitude)},
        ${pointSql(to.longitude, to.latitude)}
      ) / 1000.0
    )::double precision AS km;
  `;
  const km = rows[0]?.km;
  return typeof km === 'number' ? km : null;
}
