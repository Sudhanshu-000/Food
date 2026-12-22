'use client';

import type { RazorpayCheckoutSession } from '@ghar-ka-khana/shared-types';

export interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on?: (event: string, handler: (payload: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

export async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-gkk-razorpay]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.gkkRazorpay = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * Opens the Razorpay Checkout modal for a payment session created by the
 * payment-coupon-service. Resolves with the signature payload to POST to
 * `/payments/verify`.
 */
export async function openRazorpayCheckout(
  session: RazorpayCheckoutSession,
  description = 'Order payment',
): Promise<RazorpayHandlerResponse> {
  const loaded = await loadRazorpayScript();
  if (!loaded || !window.Razorpay) {
    throw new Error('Razorpay checkout load nahi hua. Internet connection check karein.');
  }
  const RazorpayCtor = window.Razorpay;
  return new Promise<RazorpayHandlerResponse>((resolve, reject) => {
    const instance = new RazorpayCtor({
      key: session.razorpayKeyId,
      amount: session.amountInPaise,
      currency: session.currency,
      name: 'Ghar Ka Khana',
      description,
      order_id: session.razorpayOrderId,
      prefill: session.prefill,
      theme: { color: '#ea580c' },
      handler: (response: RazorpayHandlerResponse) => resolve(response),
      modal: {
        ondismiss: () => reject(new Error('Payment cancelled. Aap dobara try kar sakte hain.')),
      },
    });
    instance.on?.('payment.failed', (payload) => {
      reject(new Error(payload?.error?.description ?? 'Payment failed. Please try again.'));
    });
    instance.open();
  });
}
