import type { UserRole } from '@ghar-ka-khana/shared-types';

export type ServiceKey = 'auth' | 'location' | 'order' | 'payment' | 'uiConfig';

export interface RouteDefinition {
  id: string;
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  pattern: RegExp;
  service: ServiceKey;
  public?: boolean;
  roles?: UserRole[];
}

const ADMIN: UserRole[] = ['ADMIN', 'SUPER_ADMIN'];
const CUSTOMER: UserRole[] = ['CUSTOMER'];
const SELLER: UserRole[] = ['SELLER'];
const RIDER: UserRole[] = ['DELIVERY_PARTNER'];
const ALL_USERS: UserRole[] = ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN'];
const EARNERS: UserRole[] = ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER'];

/**
 * Ordered route table. First match wins, so keep specific patterns before
 * generic ones (e.g. /orders/call-contact before /orders/:orderId).
 * Every path is forwarded unchanged to the owning service.
 */
export const ROUTES: RouteDefinition[] = [
  // ── Auth (public) ──────────────────────────────────────────────────────────
  { id: 'auth:register', method: 'POST', pattern: /^\/auth\/register$/, service: 'auth', public: true },
  { id: 'auth:login', method: 'POST', pattern: /^\/auth\/login$/, service: 'auth', public: true },
  { id: 'auth:otp-send', method: 'POST', pattern: /^\/auth\/otp\/send$/, service: 'auth', public: true },
  { id: 'auth:otp-verify', method: 'POST', pattern: /^\/auth\/otp\/verify$/, service: 'auth', public: true },
  { id: 'auth:firebase-phone', method: 'POST', pattern: /^\/auth\/verify-phone\/firebase$/, service: 'auth', public: true },
  { id: 'auth:refresh', method: 'POST', pattern: /^\/auth\/refresh$/, service: 'auth', public: true },
  { id: 'auth:forgot-password', method: 'POST', pattern: /^\/auth\/forgot-password$/, service: 'auth', public: true },
  { id: 'auth:reset-password', method: 'POST', pattern: /^\/auth\/reset-password$/, service: 'auth', public: true },
  { id: 'auth:google', method: 'POST', pattern: /^\/auth\/google$/, service: 'auth', public: true },

  // ── Auth (protected) ───────────────────────────────────────────────────────
  { id: 'auth:logout', method: 'POST', pattern: /^\/auth\/logout$/, service: 'auth', roles: ALL_USERS },
  { id: 'auth:me-get', method: 'GET', pattern: /^\/auth\/me$/, service: 'auth', roles: ALL_USERS },
  { id: 'auth:me-patch', method: 'PATCH', pattern: /^\/auth\/me$/, service: 'auth', roles: ALL_USERS },
  { id: 'auth:change-password', method: 'POST', pattern: /^\/auth\/change-password$/, service: 'auth', roles: ALL_USERS },
  { id: 'auth:photo-sign', method: 'POST', pattern: /^\/auth\/photos\/sign$/, service: 'auth', roles: SELLER.concat(RIDER, CUSTOMER) },
  { id: 'auth:customer-profile', method: 'PUT', pattern: /^\/auth\/customer\/profile$/, service: 'auth', roles: CUSTOMER },
  { id: 'auth:seller-kyc', method: 'POST', pattern: /^\/auth\/seller\/kyc$/, service: 'auth', roles: SELLER },
  { id: 'auth:rider-kyc', method: 'POST', pattern: /^\/auth\/rider\/kyc$/, service: 'auth', roles: RIDER },

  // ── Terms & Conditions (acceptance happens right after OTP verification) ──
  { id: 'legal:terms-get', method: 'GET', pattern: /^\/legal\/terms\/[^/]+$/, service: 'auth', roles: ALL_USERS },
  { id: 'legal:terms-accept', method: 'POST', pattern: /^\/legal\/terms\/accept$/, service: 'auth', roles: ALL_USERS },

  // ── Admin: legal documents (T&C per audience), users, sellers, riders ──────
  { id: 'admin:legal-documents', method: 'GET', pattern: /^\/admin\/legal-documents$/, service: 'auth', roles: ADMIN },
  { id: 'admin:legal-documents-publish', method: 'POST', pattern: /^\/admin\/legal-documents$/, service: 'auth', roles: ADMIN },
  { id: 'admin:legal-documents-audiences', method: 'GET', pattern: /^\/admin\/legal-documents\/audiences$/, service: 'auth', roles: ADMIN },
  { id: 'admin:legal-document-activate', method: 'POST', pattern: /^\/admin\/legal-documents\/[^/]+\/activate$/, service: 'auth', roles: ADMIN },
  { id: 'admin:users', method: 'GET', pattern: /^\/admin\/users$/, service: 'auth', roles: ADMIN },
  { id: 'admin:user-create', method: 'POST', pattern: /^\/admin\/users$/, service: 'auth', roles: ADMIN },
  { id: 'admin:user-patch', method: 'PATCH', pattern: /^\/admin\/users\/[^/]+$/, service: 'auth', roles: ADMIN },
  { id: 'admin:user-reset', method: 'POST', pattern: /^\/admin\/users\/[^/]+\/reset-password$/, service: 'auth', roles: ADMIN },
  { id: 'admin:sellers', method: 'GET', pattern: /^\/admin\/sellers$/, service: 'auth', roles: ADMIN },
  { id: 'admin:seller-decision', method: 'POST', pattern: /^\/admin\/sellers\/[^/]+\/decision$/, service: 'auth', roles: ADMIN },
  { id: 'admin:seller-kitchen-status', method: 'PATCH', pattern: /^\/admin\/sellers\/[^/]+\/kitchen-status$/, service: 'auth', roles: ADMIN },
  { id: 'admin:deliveries', method: 'GET', pattern: /^\/admin\/deliveries$/, service: 'auth', roles: ADMIN },
  { id: 'admin:delivery-decision', method: 'POST', pattern: /^\/admin\/deliveries\/[^/]+\/decision$/, service: 'auth', roles: ADMIN },
  { id: 'admin:delivery-online-status', method: 'PATCH', pattern: /^\/admin\/deliveries\/[^/]+\/online-status$/, service: 'auth', roles: ADMIN },

  // ── Location discovery (public) ────────────────────────────────────────────
  { id: 'location:nearby-sellers', method: 'GET', pattern: /^\/location\/sellers\/nearby$/, service: 'location', public: true },
  { id: 'location:seller-detail', method: 'GET', pattern: /^\/location\/sellers\/[^/]+$/, service: 'location', public: true },
  { id: 'location:distance', method: 'GET', pattern: /^\/location\/distance$/, service: 'location', public: true },
  { id: 'location:nearby-items', method: 'GET', pattern: /^\/location\/nearby-items$/, service: 'location', public: true },

  // ── Location (protected) ───────────────────────────────────────────────────
  { id: 'location:addresses-get', method: 'GET', pattern: /^\/location\/addresses$/, service: 'location', roles: CUSTOMER },
  { id: 'location:addresses-post', method: 'POST', pattern: /^\/location\/addresses$/, service: 'location', roles: CUSTOMER },
  { id: 'location:address-patch', method: 'PATCH', pattern: /^\/location\/addresses\/[^/]+$/, service: 'location', roles: CUSTOMER },
  { id: 'location:address-delete', method: 'DELETE', pattern: /^\/location\/addresses\/[^/]+$/, service: 'location', roles: CUSTOMER },
  { id: 'location:rider-ping', method: 'POST', pattern: /^\/location\/rider\/ping$/, service: 'location', roles: RIDER },

  // ── Seller console → order-service ─────────────────────────────────────────
  { id: 'seller:dishes', method: 'GET', pattern: /^\/sellers\/me\/dishes$/, service: 'order', roles: SELLER },
  { id: 'seller:dishes-create', method: 'POST', pattern: /^\/sellers\/me\/dishes$/, service: 'order', roles: SELLER },
  { id: 'seller:dish-patch', method: 'PATCH', pattern: /^\/sellers\/me\/dishes\/[^/]+$/, service: 'order', roles: SELLER },
  { id: 'seller:dish-portions', method: 'PATCH', pattern: /^\/sellers\/me\/dishes\/[^/]+\/portions$/, service: 'order', roles: SELLER },
  { id: 'seller:dish-delete', method: 'DELETE', pattern: /^\/sellers\/me\/dishes\/[^/]+$/, service: 'order', roles: SELLER },
  { id: 'seller:kitchen-status', method: 'PATCH', pattern: /^\/sellers\/me\/kitchen-status$/, service: 'order', roles: SELLER },
  { id: 'seller:orders', method: 'GET', pattern: /^\/sellers\/me\/orders$/, service: 'order', roles: SELLER },
  { id: 'seller:order-decision', method: 'POST', pattern: /^\/sellers\/me\/orders\/[^/]+\/decision$/, service: 'order', roles: SELLER },
  { id: 'seller:order-status', method: 'POST', pattern: /^\/sellers\/me\/orders\/[^/]+\/status$/, service: 'order', roles: SELLER },
  { id: 'seller:order-assign-rider', method: 'POST', pattern: /^\/sellers\/me\/orders\/[^/]+\/assign-rider$/, service: 'order', roles: SELLER },
  { id: 'seller:custom-meals', method: 'GET', pattern: /^\/sellers\/me\/custom-meals$/, service: 'order', roles: SELLER },
  { id: 'seller:bids', method: 'GET', pattern: /^\/sellers\/me\/bids$/, service: 'order', roles: SELLER },
  { id: 'seller:place-bid', method: 'POST', pattern: /^\/sellers\/me\/custom-meals\/[^/]+\/bids$/, service: 'order', roles: SELLER },
  { id: 'seller:withdraw-bid', method: 'PATCH', pattern: /^\/sellers\/me\/bids\/[^/]+\/withdraw$/, service: 'order', roles: SELLER },

  // ── Orders → order-service ─────────────────────────────────────────────────
  { id: 'orders:quote', method: 'POST', pattern: /^\/orders\/quote$/, service: 'order', roles: CUSTOMER },
  { id: 'orders:create', method: 'POST', pattern: /^\/orders$/, service: 'order', roles: CUSTOMER },
  { id: 'orders:list', method: 'GET', pattern: /^\/orders$/, service: 'order', roles: CUSTOMER },
  { id: 'orders:call-contact', method: 'GET', pattern: /^\/orders\/call-contact$/, service: 'order', roles: ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER'] },
  { id: 'orders:cancel', method: 'POST', pattern: /^\/orders\/[^/]+\/cancel$/, service: 'order', roles: CUSTOMER },
  { id: 'orders:rate', method: 'POST', pattern: /^\/orders\/[^/]+\/rate$/, service: 'order', roles: CUSTOMER },
  { id: 'orders:get', method: 'GET', pattern: /^\/orders\/[^/]+$/, service: 'order', roles: CUSTOMER },

  // ── Custom meals (customer) → order-service ────────────────────────────────
  { id: 'custom-meals:create', method: 'POST', pattern: /^\/custom-meals$/, service: 'order', roles: CUSTOMER },
  { id: 'custom-meals:list', method: 'GET', pattern: /^\/custom-meals$/, service: 'order', roles: CUSTOMER },
  { id: 'custom-meals:accept-bid', method: 'POST', pattern: /^\/custom-meals\/[^/]+\/accept-bid$/, service: 'order', roles: CUSTOMER },
  { id: 'custom-meals:reject-bid', method: 'POST', pattern: /^\/custom-meals\/[^/]+\/bids\/[^/]+\/reject$/, service: 'order', roles: CUSTOMER },
  { id: 'custom-meals:cancel', method: 'POST', pattern: /^\/custom-meals\/[^/]+\/cancel$/, service: 'order', roles: CUSTOMER },
  { id: 'custom-meals:get', method: 'GET', pattern: /^\/custom-meals\/[^/]+$/, service: 'order', roles: CUSTOMER },

  // ── Delivery partner app → order-service ───────────────────────────────────
  { id: 'delivery:status', method: 'PATCH', pattern: /^\/delivery\/status$/, service: 'order', roles: RIDER },
  { id: 'delivery:summary', method: 'GET', pattern: /^\/delivery\/summary$/, service: 'order', roles: RIDER },
  { id: 'delivery:available', method: 'GET', pattern: /^\/delivery\/orders\/available$/, service: 'order', roles: RIDER },
  { id: 'delivery:active', method: 'GET', pattern: /^\/delivery\/orders\/active$/, service: 'order', roles: RIDER },
  { id: 'delivery:history', method: 'GET', pattern: /^\/delivery\/orders\/history$/, service: 'order', roles: RIDER },
  { id: 'delivery:accept', method: 'POST', pattern: /^\/delivery\/orders\/[^/]+\/accept$/, service: 'order', roles: RIDER },
  { id: 'delivery:status-update', method: 'POST', pattern: /^\/delivery\/orders\/[^/]+\/status$/, service: 'order', roles: RIDER },
  { id: 'delivery:get', method: 'GET', pattern: /^\/delivery\/orders\/[^/]+$/, service: 'order', roles: RIDER },

  // ── Payments, wallet, coupons, payouts → payment-coupon-service ────────────
  { id: 'payments:webhook', method: 'POST', pattern: /^\/payments\/webhook\/razorpay$/, service: 'payment', public: true },
  { id: 'payments:options', method: 'GET', pattern: /^\/payments\/options$/, service: 'payment', roles: CUSTOMER },
  { id: 'payments:create-order', method: 'POST', pattern: /^\/payments\/create-order$/, service: 'payment', roles: CUSTOMER },
  { id: 'payments:verify', method: 'POST', pattern: /^\/payments\/verify$/, service: 'payment', roles: CUSTOMER },
  { id: 'payments:wallet', method: 'GET', pattern: /^\/payments\/wallet$/, service: 'payment', roles: EARNERS },
  { id: 'payments:wallet-ledger', method: 'GET', pattern: /^\/payments\/wallet\/ledger$/, service: 'payment', roles: EARNERS },
  { id: 'payments:topup-order', method: 'POST', pattern: /^\/payments\/wallet\/topup-order$/, service: 'payment', roles: EARNERS },
  { id: 'payments:topup-verify', method: 'POST', pattern: /^\/payments\/wallet\/topup-verify$/, service: 'payment', roles: EARNERS },
  { id: 'payments:payout-request', method: 'POST', pattern: /^\/payments\/payouts$/, service: 'payment', roles: ['SELLER', 'DELIVERY_PARTNER'] },
  { id: 'payments:payouts-me', method: 'GET', pattern: /^\/payments\/payouts\/me$/, service: 'payment', roles: ['SELLER', 'DELIVERY_PARTNER'] },
  { id: 'coupons:validate', method: 'POST', pattern: /^\/coupons\/validate$/, service: 'payment', roles: CUSTOMER },

  // ── Admin: coupons, payouts, settings → payment-coupon-service ─────────────
  { id: 'admin:coupons', method: 'GET', pattern: /^\/admin\/coupons$/, service: 'payment', roles: ADMIN },
  { id: 'admin:coupons-create', method: 'POST', pattern: /^\/admin\/coupons$/, service: 'payment', roles: ADMIN },
  { id: 'admin:coupon-patch', method: 'PATCH', pattern: /^\/admin\/coupons\/[^/]+$/, service: 'payment', roles: ADMIN },
  { id: 'admin:coupon-delete', method: 'DELETE', pattern: /^\/admin\/coupons\/[^/]+$/, service: 'payment', roles: ADMIN },
  { id: 'admin:payouts', method: 'GET', pattern: /^\/admin\/payouts$/, service: 'payment', roles: ADMIN },
  { id: 'admin:payout-decision', method: 'POST', pattern: /^\/admin\/payouts\/[^/]+\/decision$/, service: 'payment', roles: ADMIN },
  { id: 'admin:settings', method: 'GET', pattern: /^\/admin\/settings$/, service: 'payment', roles: ADMIN },
  { id: 'admin:setting-put', method: 'PUT', pattern: /^\/admin\/settings\/[^/]+$/, service: 'payment', roles: ADMIN },

  // ── Admin: orders, dishes, analytics, riders → order-service ───────────────
  { id: 'admin:orders', method: 'GET', pattern: /^\/admin\/orders$/, service: 'order', roles: ADMIN },
  { id: 'admin:order-get', method: 'GET', pattern: /^\/admin\/orders\/[^/]+$/, service: 'order', roles: ADMIN },
  { id: 'admin:order-status', method: 'POST', pattern: /^\/admin\/orders\/[^/]+\/status$/, service: 'order', roles: ADMIN },
  { id: 'admin:order-assign-rider', method: 'POST', pattern: /^\/admin\/orders\/[^/]+\/assign-rider$/, service: 'order', roles: ADMIN },
  { id: 'admin:dishes', method: 'GET', pattern: /^\/admin\/dishes$/, service: 'order', roles: ADMIN },
  { id: 'admin:dish-decision', method: 'POST', pattern: /^\/admin\/dishes\/[^/]+\/decision$/, service: 'order', roles: ADMIN },
  { id: 'admin:analytics', method: 'GET', pattern: /^\/admin\/analytics\/overview$/, service: 'order', roles: ADMIN },
  { id: 'admin:riders-nearby', method: 'GET', pattern: /^\/admin\/riders\/nearby$/, service: 'order', roles: ADMIN },

  // ── UI configuration (SDUI) ────────────────────────────────────────────────
  { id: 'ui-config:public', method: 'GET', pattern: /^\/ui-config$/, service: 'uiConfig', public: true },
  { id: 'admin:ui-configs', method: 'GET', pattern: /^\/admin\/ui-configs$/, service: 'uiConfig', roles: ADMIN },
  { id: 'admin:ui-configs-publish', method: 'POST', pattern: /^\/admin\/ui-configs$/, service: 'uiConfig', roles: ADMIN },
  { id: 'admin:ui-config-activate', method: 'POST', pattern: /^\/admin\/ui-configs\/[^/]+\/activate$/, service: 'uiConfig', roles: ADMIN },
];

export function matchRoute(method: string, path: string): RouteDefinition | null {
  const upper = method.toUpperCase();
  return ROUTES.find((route) => route.method === upper && route.pattern.test(path)) ?? null;
}
