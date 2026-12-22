'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Phone, RefreshCw, Timer, X } from 'lucide-react';
import type { Paginated, SellerOrderView } from '@ghar-ka-khana/shared-types';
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

export function SellerOrders() {
  const [orders, setOrders] = useState<SellerOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionKey, setActionKey] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await api.get<Paginated<SellerOrderView>>('/sellers/me/orders?page=1&limit=40');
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
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => void load(true), 20000);
    return () => clearInterval(timer);
  }, [load]);

  const decide = async (orderId: string, action: 'ACCEPT' | 'REJECT') => {
    setActionKey(`${orderId}:${action}`);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/sellers/me/orders/${orderId}/decision`, {
        action,
        ...(action === 'ACCEPT'
          ? { estimatedPrepMinutes: 30 }
          : { reason: 'Kitchen is currently unavailable' }),
      });
      setNotice(action === 'ACCEPT' ? 'Order accept ho gaya — khana banana shuru karein.' : 'Order reject kar diya gaya.');
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionKey(null);
    }
  };

  const updateStatus = async (orderId: string, status: string, note?: string) => {
    setActionKey(`${orderId}:${status}`);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/sellers/me/orders/${orderId}/status`, {
        status,
        ...(note ? { note } : {}),
      });
      const labels: Record<string, string> = {
        PREPARING: 'Order preparing mein hai.',
        READY_FOR_PICKUP: 'Order ready for pickup — rider ka wait karein.',
        CANCELLED_BY_SELLER: 'Order cancel kar diya gaya.',
      };
      setNotice(labels[status] ?? 'Order status update ho gaya.');
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600">
          Naye orders har 20 seconds mein auto-refresh hote hain. Pending order jaldi accept/reject karein.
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
          <Timer className="h-10 w-10 text-orange-400" />
          <p className="font-semibold text-stone-900">Abhi koi order nahi aaya</p>
          <p className="max-w-sm text-sm text-stone-600">
            Jab customer order karega, yahan turant dikhega. Kitchen ONLINE rakhna na bhoolein.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const busy = actionKey?.startsWith(`${order.id}:`) ?? false;
            return (
              <Card key={order.id} className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-stone-900">#{order.orderNumber}</p>
                      <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                      {order.type === 'CUSTOM_MEAL' && <Badge tone="blue">Custom meal</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      {formatDateTime(order.timestamps.createdAt)} · {order.customer.name ?? 'Customer'} ·{' '}
                      {order.customer.areaName}, {order.customer.city}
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
                    <div key={item.id} className="flex items-start justify-between gap-2 text-sm">
                      <div>
                        <span className="text-stone-800">
                          {item.quantity} × {item.name}
                        </span>
                        {item.notes && (
                          <p className="text-xs text-amber-700">Note: {item.notes}</p>
                        )}
                      </div>
                      <span className="text-stone-600">{formatINR(item.totalPrice)}</span>
                    </div>
                  ))}

                  {order.customerNote && (
                    <Alert tone="warning" className="mt-2">
                      Customer note: {order.customerNote}
                    </Alert>
                  )}

                  <div className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                    <div className="flex justify-between">
                      <span>Items subtotal</span>
                      <span>{formatINR(order.pricing.itemsSubtotal)}</span>
                    </div>
                    {order.pricing.sellerEarning !== undefined && (
                      <div className="flex justify-between font-medium text-emerald-700">
                        <span>Your earning</span>
                        <span>{formatINR(order.pricing.sellerEarning)}</span>
                      </div>
                    )}
                    {order.pricing.commissionAmount !== undefined && (
                      <div className="flex justify-between">
                        <span>Platform commission</span>
                        <span>-{formatINR(order.pricing.commissionAmount)}</span>
                      </div>
                    )}
                  </div>

                  {order.deliveryPartner && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-xs text-stone-700">
                      <span>
                        Delivery partner: <strong>{order.deliveryPartner.name ?? 'Assigned'}</strong>
                      </span>
                      {order.deliveryPartner.phone && (
                        <a
                          href={`tel:${order.deliveryPartner.phone}`}
                          className="inline-flex items-center gap-1 font-semibold text-orange-700 hover:underline"
                        >
                          <Phone className="h-3.5 w-3.5" /> {order.deliveryPartner.phone}
                        </a>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    {order.status === 'PENDING_SELLER_APPROVAL' && (
                      <>
                        <Button
                          size="sm"
                          loading={actionKey === `${order.id}:ACCEPT`}
                          disabled={busy}
                          onClick={() => void decide(order.id, 'ACCEPT')}
                        >
                          <Check className="h-4 w-4" /> Accept order
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          loading={actionKey === `${order.id}:REJECT`}
                          disabled={busy}
                          onClick={() => void decide(order.id, 'REJECT')}
                        >
                          <X className="h-4 w-4" /> Reject
                        </Button>
                      </>
                    )}
                    {order.status === 'CONFIRMED' && (
                      <Button
                        size="sm"
                        loading={actionKey === `${order.id}:PREPARING`}
                        disabled={busy}
                        onClick={() => void updateStatus(order.id, 'PREPARING')}
                      >
                        Start preparing
                      </Button>
                    )}
                    {order.status === 'PREPARING' && (
                      <Button
                        size="sm"
                        loading={actionKey === `${order.id}:READY_FOR_PICKUP`}
                        disabled={busy}
                        onClick={() => void updateStatus(order.id, 'READY_FOR_PICKUP')}
                      >
                        Mark ready for pickup
                      </Button>
                    )}
                    {order.status === 'READY_FOR_PICKUP' && (
                      <p className="text-xs font-medium text-blue-700">
                        Pack kar dein — rider pickup ke liye aa raha hai.
                      </p>
                    )}
                    {['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP'].includes(order.status) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-700"
                        loading={actionKey === `${order.id}:CANCELLED_BY_SELLER`}
                        disabled={busy}
                        onClick={() =>
                          void updateStatus(
                            order.id,
                            'CANCELLED_BY_SELLER',
                            'Kitchen cannot fulfil this order right now',
                          )
                        }
                      >
                        Cancel order
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
