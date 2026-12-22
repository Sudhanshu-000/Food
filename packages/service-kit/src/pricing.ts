import { DEFAULT_COMMISSION_PERCENT, DEFAULT_RIDER_BASE_FEE, PLATFORM_SETTING_KEYS } from '@ghar-ka-khana/database';
import { getEnv, getEnvBool, getEnvNumber } from './config';

export interface DeliveryFeeSlab {
  upToKm: number;
  fee: number;
}

/** Pricing knobs loaded from PlatformSetting + env defaults (payment-coupon-service). */
export interface PricingConfig {
  commissionPercent: number;
  deliveryFeeSlabs: DeliveryFeeSlab[];
  packagingFee: number;
  platformFee: number;
  gstPercent: number;
  riderBaseFee: number;
  riderPerKmFee: number;
  freeDeliveryAbove: number;
  sellerResponseTimeoutSeconds: number;
  supportPhone: string;
}

export function defaultPricingConfig(): PricingConfig {
  const deliveryFee = getEnvNumber('DEFAULT_DELIVERY_FEE', 25);
  const supportPhone = getEnv('SUPPORT_PHONE') ?? '';
  return {
    commissionPercent: getEnvNumber('DEFAULT_COMMISSION_PERCENT', DEFAULT_COMMISSION_PERCENT),
    deliveryFeeSlabs: [{ upToKm: 2, fee: deliveryFee }],
    packagingFee: getEnvNumber('DEFAULT_PACKAGING_FEE', 10),
    platformFee: getEnvNumber('DEFAULT_PLATFORM_FEE', 5),
    gstPercent: getEnvNumber('GST_PERCENT', 5),
    riderBaseFee: getEnvNumber('RIDER_PER_ORDER_BASE_FEE', DEFAULT_RIDER_BASE_FEE),
    riderPerKmFee: getEnvNumber('RIDER_PER_KM_FEE', 8),
    freeDeliveryAbove: getEnvNumber('FREE_DELIVERY_ABOVE', 299),
    sellerResponseTimeoutSeconds: getEnvNumber('SELLER_RESPONSE_TIMEOUT_SECONDS', 180),
    supportPhone: /^\d{10}$/.test(supportPhone) ? supportPhone : '',
  };
}

export interface PlatformSettingReader {
  platformSetting: {
    findMany(args: { where: { key: { in: string[] } } }): Promise<Array<{ key: string; value: unknown }>>;
  };
}

/**
 * Loads runtime pricing knobs from PlatformSetting rows, falling back to env
 * defaults when a key is missing or malformed. Shared by order-service (order
 * pricing) and payment-coupon-service (settlements / admin config view).
 */
export async function loadPricingConfig(prisma: PlatformSettingReader): Promise<PricingConfig> {
  const config = defaultPricingConfig();
  let rows: Array<{ key: string; value: unknown }> = [];
  try {
    rows = await prisma.platformSetting.findMany({
      where: {
        key: {
          in: [
            PLATFORM_SETTING_KEYS.COMMISSION_PERCENT,
            PLATFORM_SETTING_KEYS.DELIVERY_FEE_SLABS,
            PLATFORM_SETTING_KEYS.RIDER_BASE_FEE,
            PLATFORM_SETTING_KEYS.SELLER_RESPONSE_TIMEOUT_SECONDS,
            PLATFORM_SETTING_KEYS.SUPPORT_PHONE,
          ],
        },
      },
    });
  } catch {
    return config;
  }

  for (const row of rows) {
    const value = row.value;
    switch (row.key) {
      case PLATFORM_SETTING_KEYS.COMMISSION_PERCENT: {
        const num = Number(value);
        if (Number.isFinite(num) && num >= 0 && num <= 100) config.commissionPercent = num;
        break;
      }
      case PLATFORM_SETTING_KEYS.RIDER_BASE_FEE: {
        const num = Number(value);
        if (Number.isFinite(num) && num >= 0) config.riderBaseFee = num;
        break;
      }
      case PLATFORM_SETTING_KEYS.SELLER_RESPONSE_TIMEOUT_SECONDS: {
        const num = Number(value);
        if (Number.isFinite(num) && num >= 30 && num <= 3600) config.sellerResponseTimeoutSeconds = Math.round(num);
        break;
      }
      case PLATFORM_SETTING_KEYS.SUPPORT_PHONE: {
        const num = Number(value);
        if (Number.isFinite(num) && num > 0) config.supportPhone = String(Math.round(num));
        break;
      }
      case PLATFORM_SETTING_KEYS.DELIVERY_FEE_SLABS: {
        if (Array.isArray(value)) {
          const slabs = value
            .map((entry) => {
              if (!entry || typeof entry !== 'object') return null;
              const raw = entry as { upToKm?: unknown; fee?: unknown };
              const upToKm = Number(raw.upToKm);
              const fee = Number(raw.fee);
              if (!Number.isFinite(upToKm) || !Number.isFinite(fee) || upToKm <= 0 || fee < 0) return null;
              return { upToKm, fee };
            })
            .filter((slab): slab is DeliveryFeeSlab => slab !== null);
          if (slabs.length > 0) config.deliveryFeeSlabs = slabs;
        }
        break;
      }
      default:
        break;
    }
  }
  return config;
}

/** COD availability: global toggle + pincode blacklist from PlatformSetting. */
export async function loadCodPolicy(prisma: PlatformSettingReader): Promise<{
  codEnabled: boolean;
  disabledPincodes: string[];
}> {
  let codEnabled = getEnvBool('COD_ENABLED', true);
  let disabledPincodes: string[] = [];
  try {
    const rows = await prisma.platformSetting.findMany({
      where: { key: { in: [PLATFORM_SETTING_KEYS.COD_ENABLED, PLATFORM_SETTING_KEYS.COD_DISABLED_PINCODES] } },
    });
    for (const row of rows) {
      if (row.key === PLATFORM_SETTING_KEYS.COD_ENABLED) {
        if (typeof row.value === 'boolean') codEnabled = row.value;
        else if (typeof row.value === 'string') codEnabled = ['true', '1', 'yes'].includes(row.value.toLowerCase());
      }
      if (row.key === PLATFORM_SETTING_KEYS.COD_DISABLED_PINCODES && Array.isArray(row.value)) {
        disabledPincodes = row.value.map((v) => String(v)).filter((v) => /^\d{6}$/.test(v));
      }
    }
  } catch {
    return { codEnabled, disabledPincodes };
  }
  return { codEnabled, disabledPincodes };
}

export interface OrderPricingInput {
  itemsSubtotal: number;
  distanceKm: number;
  discountAmount?: number;
  /** Seller-specific override; falls back to config.commissionPercent. */
  commissionPercent?: number;
  config: PricingConfig;
}

export interface OrderPricingBreakdown {
  itemsSubtotal: number;
  packagingFee: number;
  deliveryFee: number;
  platformFee: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
  commissionRatePercent: number;
  commissionAmount: number;
  sellerEarning: number;
  riderEarning: number;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function resolveDeliveryFee(distanceKm: number, config: PricingConfig): number {
  const slabs = [...config.deliveryFeeSlabs].sort((a, b) => a.upToKm - b.upToKm);
  if (slabs.length === 0) return getEnvNumber('DEFAULT_DELIVERY_FEE', 25);
  const match = slabs.find((slab) => distanceKm <= slab.upToKm);
  if (match) return round2(Math.max(0, match.fee));
  return round2(Math.max(0, slabs[slabs.length - 1].fee));
}

/**
 * Single source of truth for order pricing. Deterministic and side-effect free.
 *  - Delivery fee: first slab whose upToKm >= distance; free above FREE_DELIVERY_ABOVE.
 *  - GST: applied on (itemsSubtotal - discount).
 *  - Commission: on itemsSubtotal only (never on delivery fee / taxes).
 *  - Rider earning: base fee + per-km fee on the actual kitchen→drop distance.
 */
export function calculateOrderPricing(input: OrderPricingInput): OrderPricingBreakdown {
  const { config } = input;
  const itemsSubtotal = round2(Math.max(0, input.itemsSubtotal));
  const distanceKm = Math.max(0, input.distanceKm);

  const packagingFee = itemsSubtotal > 0 ? round2(Math.max(0, config.packagingFee)) : 0;
  const platformFee = round2(Math.max(0, config.platformFee));
  const freeDelivery = config.freeDeliveryAbove > 0 && itemsSubtotal >= config.freeDeliveryAbove;
  const deliveryFee = freeDelivery ? 0 : resolveDeliveryFee(distanceKm, config);

  const discountAmount = round2(Math.min(Math.max(0, input.discountAmount ?? 0), itemsSubtotal));
  const taxableBase = Math.max(0, itemsSubtotal - discountAmount);
  const taxAmount = round2((taxableBase * Math.max(0, config.gstPercent)) / 100);
  const totalAmount = round2(
    Math.max(0, itemsSubtotal - discountAmount + packagingFee + deliveryFee + platformFee + taxAmount),
  );

  const commissionRatePercent = round2(
    Math.max(0, input.commissionPercent ?? config.commissionPercent),
  );
  const commissionAmount = round2((itemsSubtotal * commissionRatePercent) / 100);
  const sellerEarning = round2(Math.max(0, itemsSubtotal - commissionAmount));
  const riderEarning = round2(
    Math.max(0, config.riderBaseFee) + Math.max(0, config.riderPerKmFee) * distanceKm,
  );

  return {
    itemsSubtotal,
    packagingFee,
    deliveryFee,
    platformFee,
    taxAmount,
    discountAmount,
    totalAmount,
    commissionRatePercent,
    commissionAmount,
    sellerEarning,
    riderEarning,
  };
}
