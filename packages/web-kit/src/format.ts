export function formatINR(amount: number | string | null | undefined): string {
  const value = typeof amount === 'string' ? Number(amount) : (amount ?? 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatMeters(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return '';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  PENDING_SELLER_APPROVAL: 'Waiting for kitchen',
  SELLER_REJECTED: 'Rejected by kitchen',
  CONFIRMED: 'Confirmed',
  PREPARING: 'Being prepared',
  READY_FOR_PICKUP: 'Ready for pickup',
  RIDER_ASSIGNED: 'Rider assigned',
  PICKED_UP: 'Picked up',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED_BY_CUSTOMER: 'Cancelled by you',
  CANCELLED_BY_SELLER: 'Cancelled by kitchen',
  CANCELLED_BY_ADMIN: 'Cancelled by support',
  REFUNDED: 'Refunded',
  FAILED: 'Failed',
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status.replace(/_/g, ' ').toLowerCase();
}

export function orderStatusTone(status: string): 'green' | 'amber' | 'red' | 'blue' | 'neutral' {
  if (status === 'DELIVERED') return 'green';
  if (['CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN', 'SELLER_REJECTED', 'FAILED'].includes(status)) {
    return 'red';
  }
  if (['PENDING_SELLER_APPROVAL', 'REFUNDED'].includes(status)) return 'amber';
  if (['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(status)) {
    return 'blue';
  }
  return 'neutral';
}

export function nextStepLabel(step: string | null | undefined): string {
  switch (step) {
    case 'VERIFY_MOBILE':
      return 'Verify your mobile number';
    case 'VERIFY_EMAIL':
      return 'Verify your email address';
    case 'ACCEPT_TERMS':
      return 'Accept Terms & Conditions';
    case 'COMPLETE_CUSTOMER_PROFILE':
      return 'Complete your customer profile';
    case 'COMPLETE_SELLER_PROFILE':
      return 'Complete your kitchen profile (KYC)';
    case 'COMPLETE_DELIVERY_PROFILE':
      return 'Complete your delivery partner profile (KYC)';
    case 'WAIT_FOR_ADMIN_APPROVAL':
      return 'Waiting for admin approval';
    case 'DONE':
      return 'All set';
    default:
      return 'Account setup';
  }
}

/** Where to send a user right after login / OTP verification. */
export function postAuthPath(
  step: string | null | undefined,
  identifier?: string,
): string {
  if (step === 'VERIFY_MOBILE' || step === 'VERIFY_EMAIL') {
    const query = identifier ? `&identifier=${encodeURIComponent(identifier)}` : '';
    return `/verify?step=${step}${query}`;
  }
  if (step === 'ACCEPT_TERMS') return '/terms';
  return '/dashboard';
}
