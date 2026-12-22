-- ─────────────────────────────────────────────────────────────────────────────
-- Ghar Ka Khana · 02 · PostGIS geo sync triggers, GIST indexes & discovery fn
-- Idempotent. Run after `prisma migrate deploy` and 01_postgis_extension.sql.
--
-- Prisma models declare the `location` columns as Unsupported(...), so Prisma
-- never writes them. These BEFORE triggers keep `geography(Point,4326)` in
-- sync from the plain latitude/longitude columns on every INSERT/UPDATE.
-- Longitude is always passed FIRST to ST_MakePoint(lng, lat).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Generic single-point trigger (latitude / longitude) ───────────────────
CREATE OR REPLACE FUNCTION gkk_sync_location_single()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."latitude" IS NOT NULL AND NEW."longitude" IS NOT NULL THEN
    NEW."location" := ST_SetSRID(
      ST_MakePoint(NEW."longitude"::double precision, NEW."latitude"::double precision),
      4326
    )::geography;
  ELSE
    NEW."location" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- ── 2. Seller kitchen location (seller_profiles.latitude / longitude) ────────
DROP TRIGGER IF EXISTS trg_seller_profiles_geo ON seller_profiles;
CREATE TRIGGER trg_seller_profiles_geo
BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON seller_profiles
FOR EACH ROW EXECUTE FUNCTION gkk_sync_location_single();

-- ── 3. Customer addresses (addresses.latitude / longitude) ───────────────────
DROP TRIGGER IF EXISTS trg_addresses_geo ON addresses;
CREATE TRIGGER trg_addresses_geo
BEFORE INSERT OR UPDATE OF "latitude", "longitude" ON addresses
FOR EACH ROW EXECUTE FUNCTION gkk_sync_location_single();

-- ── 4. Custom meal drop location ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION gkk_sync_custom_meal_drop_location()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."dropLatitude" IS NOT NULL AND NEW."dropLongitude" IS NOT NULL THEN
    NEW."dropLocation" := ST_SetSRID(
      ST_MakePoint(NEW."dropLongitude"::double precision, NEW."dropLatitude"::double precision),
      4326
    )::geography;
  ELSE
    NEW."dropLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_custom_meal_requests_geo ON custom_meal_requests;
CREATE TRIGGER trg_custom_meal_requests_geo
BEFORE INSERT OR UPDATE OF "dropLatitude", "dropLongitude" ON custom_meal_requests
FOR EACH ROW EXECUTE FUNCTION gkk_sync_custom_meal_drop_location();

-- ── 5. Rider live location (delivery_profiles.currentLatitude/Longitude) ────
CREATE OR REPLACE FUNCTION gkk_sync_rider_location()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."currentLatitude" IS NOT NULL AND NEW."currentLongitude" IS NOT NULL THEN
    NEW."currentLocation" := ST_SetSRID(
      ST_MakePoint(NEW."currentLongitude"::double precision, NEW."currentLatitude"::double precision),
      4326
    )::geography;
  ELSE
    NEW."currentLocation" := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_delivery_profiles_geo ON delivery_profiles;
CREATE TRIGGER trg_delivery_profiles_geo
BEFORE INSERT OR UPDATE OF "currentLatitude", "currentLongitude" ON delivery_profiles
FOR EACH ROW EXECUTE FUNCTION gkk_sync_rider_location();

-- ── 6. Order pickup & drop locations ─────────────────────────────────────────
CREATE OR REPLACE FUNCTION gkk_sync_order_locations()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."pickupLatitude" IS NOT NULL AND NEW."pickupLongitude" IS NOT NULL THEN
    NEW."pickupLocation" := ST_SetSRID(
      ST_MakePoint(NEW."pickupLongitude"::double precision, NEW."pickupLatitude"::double precision),
      4326
    )::geography;
  END IF;

  IF NEW."dropLatitude" IS NOT NULL AND NEW."dropLongitude" IS NOT NULL THEN
    NEW."dropLocation" := ST_SetSRID(
      ST_MakePoint(NEW."dropLongitude"::double precision, NEW."dropLatitude"::double precision),
      4326
    )::geography;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_geo ON orders;
CREATE TRIGGER trg_orders_geo
BEFORE INSERT OR UPDATE OF "pickupLatitude", "pickupLongitude", "dropLatitude", "dropLongitude" ON orders
FOR EACH ROW EXECUTE FUNCTION gkk_sync_order_locations();

-- ── 7. GIST indexes for ST_DWithin / ST_Distance acceleration ────────────────
CREATE INDEX IF NOT EXISTS idx_seller_profiles_location_gist
  ON seller_profiles USING GIST ("location");

CREATE INDEX IF NOT EXISTS idx_delivery_profiles_location_gist
  ON delivery_profiles USING GIST ("currentLocation");

CREATE INDEX IF NOT EXISTS idx_addresses_location_gist
  ON addresses USING GIST ("location");

CREATE INDEX IF NOT EXISTS idx_custom_meal_requests_drop_location_gist
  ON custom_meal_requests USING GIST ("dropLocation");

CREATE INDEX IF NOT EXISTS idx_orders_pickup_location_gist
  ON orders USING GIST ("pickupLocation");

CREATE INDEX IF NOT EXISTS idx_orders_drop_location_gist
  ON orders USING GIST ("dropLocation");

-- ── 8. Partial index for the hot discovery path ──────────────────────────────
CREATE INDEX IF NOT EXISTS idx_seller_profiles_discoverable
  ON seller_profiles ("kitchenStatus")
  WHERE "approvalStatus" = 'APPROVED' AND "kitchenStatus" = 'ONLINE' AND "location" IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_seller_profiles_discoverable_gist
  ON seller_profiles USING GIST ("location")
  WHERE "approvalStatus" = 'APPROVED' AND "kitchenStatus" = 'ONLINE' AND "location" IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_profiles_online_gist
  ON delivery_profiles USING GIST ("currentLocation")
  WHERE "approvalStatus" = 'APPROVED' AND "isOnline" = true AND "currentLocation" IS NOT NULL;

-- ── 9. Discovery helper: approved + ONLINE kitchens within radius ────────────
-- Used by location-service; the API layer performs the full projection.
CREATE OR REPLACE FUNCTION gkk_nearby_sellers(
  p_lat        double precision,
  p_lng        double precision,
  p_radius_m   double precision DEFAULT 2000
)
RETURNS TABLE (seller_id uuid, distance_m double precision)
LANGUAGE sql
STABLE
AS $$
  SELECT
    s.id AS seller_id,
    ST_Distance(
      s."location",
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography
    ) AS distance_m
  FROM seller_profiles s
  WHERE s."approvalStatus" = 'APPROVED'
    AND s."kitchenStatus" = 'ONLINE'
    AND s."isAcceptingOrders" = true
    AND s."location" IS NOT NULL
    AND ST_DWithin(
      s."location",
      ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
      p_radius_m
    )
  ORDER BY distance_m ASC;
$$;

-- ── 10. Nearest online riders for order dispatch ─────────────────────────────
CREATE OR REPLACE FUNCTION gkk_nearby_riders(
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_radius_m   double precision DEFAULT 5000
)
RETURNS TABLE (delivery_profile_id uuid, user_id uuid, distance_m double precision)
LANGUAGE sql
STABLE
AS $$
  SELECT
    d.id AS delivery_profile_id,
    d."userId" AS user_id,
    ST_Distance(
      d."currentLocation",
      ST_SetSRID(ST_MakePoint(p_pickup_lng, p_pickup_lat), 4326)::geography
    ) AS distance_m
  FROM delivery_profiles d
  WHERE d."approvalStatus" = 'APPROVED'
    AND d."isOnline" = true
    AND d."currentLocation" IS NOT NULL
    AND ST_DWithin(
      d."currentLocation",
      ST_SetSRID(ST_MakePoint(p_pickup_lng, p_pickup_lat), 4326)::geography,
      p_radius_m
    )
  ORDER BY distance_m ASC;
$$;
