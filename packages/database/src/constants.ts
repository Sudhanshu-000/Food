/**
 * Business constants shared by every service that touches the database.
 */
export const DISCOVERY_RADIUS_KM = 2;
export const DISCOVERY_RADIUS_METERS = DISCOVERY_RADIUS_KM * 1000;

/** Rider dispatch search radius when assigning an order. */
export const RIDER_DISPATCH_RADIUS_METERS = 5_000;

export const DEFAULT_CURRENCY = 'INR';

/** Fallback commission when neither SellerProfile.commissionRatePercent nor
 *  PlatformSetting `commission.percent` is configured. */
export const DEFAULT_COMMISSION_PERCENT = 10;

/** Seconds a seller has to accept/decline a new order before auto-expiry. */
export const DEFAULT_SELLER_RESPONSE_TIMEOUT_SECONDS = 180;

/** Default per-order rider payout when `rider.perOrderBaseFee` is unset. */
export const DEFAULT_RIDER_BASE_FEE = 25;

/** Known PlatformSetting keys. */
export const PLATFORM_SETTING_KEYS = {
  COMMISSION_PERCENT: 'commission.percent',
  DELIVERY_FEE_SLABS: 'delivery.fee.slabs',
  COD_ENABLED: 'cod.enabled',
  COD_DISABLED_PINCODES: 'cod.disabledPincodes',
  SUPPORT_PHONE: 'support.phone',
  RIDER_BASE_FEE: 'rider.perOrderBaseFee',
  SELLER_RESPONSE_TIMEOUT_SECONDS: 'order.sellerResponseTimeoutSeconds',
} as const;
