'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Utensils } from 'lucide-react';
import type { CustomerOrderView, Paginated } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Spinner,
  api,
  errorMessage,
  formatDateTime,
  formatINR,
  orderStatusLabel,
  orderStatusTone,
} from '@ghar-ka-khana/web-kit';

const CANCELLABLE = ['PENDING_SELLER_APPROVAL', 'CONFIRMED'];

export function OrdersTab({ refreshKey }: { refreshKey: number }) {
  const [orders, setOrders] = useState<CustomerOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await api.get<Paginated<CustomerOrderView>>('/orders?page=1&limit=30');
      setOrders(response.items);
      setError(null);
    } catch (err) {
      if (!silent) setError(errorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    const timer = setInterval(() => {
      void load(true);
    }, 20000);
    return () => clearInterval(timer);
  }, [load]);

  const cancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/orders/${orderId}/cancel`, { reason: 'Cancelled by customer from web' });
      setNotice('Order cancel ho gaya.');
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-stone-600">
          Live status har 20 seconds mein refresh hota hai. Cancel options sirf kitchen accept karne se pehle.
        </p>
        <Button variant="outline" size="sm" onClick={() => void load(true)} loading={refreshing}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      {loading ? (
        <Spinner label="Orders load ho rahe hain…" />
      ) : orders.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <Utensils className="h-10 w-10 text-orange-400" />
          <p className="font-semibold text-stone-900">Abhi koi order nahi hai</p>
          <p className="max-w-sm text-sm text-stone-600">
            Nearby kitchens tab se apna favourite ghar jaisa khana order karein.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id} className="overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-stone-900">{order.seller.kitchenName}</p>
                    <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                    {order.type === 'CUSTOM_MEAL' && <Badge tone="blue">Custom meal</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    #{order.orderNumber} · {formatDateTime(order.timestamps.createdAt)} ·{' '}
                    {order.seller.areaName}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold text-stone-900">{formatINR(order.pricing.totalAmount)}</p>
                  <p className="text-xs text-stone-500">
                    {order.paymentMethod} · {order.paymentStatus}
                  </p>
                </div>
              </div>

              <div className="space-y-2 p-4">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-sm">
                    <span className="text-stone-700">
                      {item.quantity} × {item.name}
                    </span>
                    <span className="text-stone-600">{formatINR(item.totalPrice)}</span>
                  </div>
                ))}

                <div className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  <div className="flex justify-between">
                    <span>Items</span>
                    <span>{formatINR(order.pricing.itemsSubtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery + packaging + platform fee</span>
                    <span>
                      {formatINR(
                        order.pricing.deliveryFee + order.pricing.packagingFee + order.pricing.platformFee,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>GST</span>
                    <span>{formatINR(order.pricing.taxAmount)}</span>
                  </div>
                  {order.pricing.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Discount {order.pricing.couponCode ? `(${order.pricing.couponCode})` : ''}</span>
                      <span>-{formatINR(order.pricing.discountAmount)}</span>
                    </div>
                  )}
                </div>

                {order.deliveryOtp && (
                  <Alert tone="info" className="mt-3">
                    Delivery OTP: <span className="font-mono text-base font-bold tracking-widest">{order.deliveryOtp}</span>{' '}
                    — rider ko deliver karte waqt batayein.
                  </Alert>
                )}

                {order.deliveryPartner && (
                  <p className="text-xs text-stone-600">
                    Delivery partner: <strong>{order.deliveryPartner.name ?? 'Assigned'}</strong>
                    {order.deliveryPartner.phone ? ` · ${order.deliveryPartner.phone}` : ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <p className="text-xs text-stone-500">
                    Drop: {order.drop.addressLine1}, {order.drop.areaName}, {order.drop.city} —{' '}
                    {order.drop.pincode}
                  </p>
                  {CANCELLABLE.includes(order.status) && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={cancellingId === order.id}
                      onClick={() => void cancelOrder(order.id)}
                    >
                      Cancel order
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
