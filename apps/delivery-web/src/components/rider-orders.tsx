'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  RefreshCw,
  Timer,
  Truck,
  Wallet,
} from 'lucide-react';
import type { DeliveryOrderView, Paginated } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Spinner,
  api,
  errorMessage,
  formatDateTime,
  formatINR,
  orderStatusLabel,
  orderStatusTone,
} from '@ghar-ka-khana/web-kit';
import type { AvailableDeliveryOrder } from './types';

type OrderTab = 'available' | 'active' | 'history';

export function RiderOrders({
  isOnline,
  onChanged,
}: {
  isOnline: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const [tab, setTab] = useState<OrderTab>('available');
  const [available, setAvailable] = useState<AvailableDeliveryOrder[]>([]);
  const [active, setActive] = useState<DeliveryOrderView[]>([]);
  const [history, setHistory] = useState<DeliveryOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [otpByOrder, setOtpByOrder] = useState<Record<string, string>>({});

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const [availableRes, activeRes, historyRes] = await Promise.all([
          api.get<Paginated<AvailableDeliveryOrder>>('/delivery/orders/available?page=1&limit=30'),
          api.get<Paginated<DeliveryOrderView>>('/delivery/orders/active?page=1&limit=30'),
          api.get<Paginated<DeliveryOrderView>>('/delivery/orders/history?page=1&limit=20'),
        ]);
        setAvailable(availableRes.items);
        setActive(activeRes.items);
        setHistory(historyRes.items);
        setError(null);
      } catch (err) {
        if (!silent) setError(errorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => void load(true), 20000);
    return () => clearInterval(timer);
  }, [load]);

  const accept = async (orderId: string) => {
    setActionKey(`${orderId}:accept`);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/delivery/orders/${orderId}/accept`);
      setNotice('Order accepted. Go to the kitchen and pick up the food.');
      setTab('active');
      await load(true);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionKey(null);
    }
  };

  const updateStatus = async (orderId: string, status: string, deliveryOtp?: string) => {
    setActionKey(`${orderId}:${status}`);
    setError(null);
    setNotice(null);
    try {
      await api.post(`/delivery/orders/${orderId}/status`, {
        status,
        ...(deliveryOtp ? { deliveryOtp } : {}),
      });
      const messages: Record<string, string> = {
        PICKED_UP: 'Marked picked up. Navigate to the customer now.',
        OUT_FOR_DELIVERY: 'Marked out for delivery.',
        DELIVERED: 'Delivery completed. Payment and earnings recorded.',
        READY_FOR_PICKUP: 'Order released back to the kitchen queue.',
      };
      setNotice(messages[status] ?? 'Order updated.');
      if (status === 'DELIVERED' || status === 'READY_FOR_PICKUP') {
        setOtpByOrder((current) => {
          const next = { ...current };
          delete next[orderId];
          return next;
        });
      }
      await load(true);
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActionKey(null);
    }
  };

  const tabs: Array<{ id: OrderTab; label: string; count: number }> = [
    { id: 'available', label: 'Available', count: available.length },
    { id: 'active', label: 'Active', count: active.length },
    { id: 'history', label: 'History', count: history.length },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-xl border border-stone-200 bg-white p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === item.id ? 'bg-orange-600 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              {item.label} ({item.count})
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => void load(true)} loading={refreshing}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {!isOnline && tab === 'available' && (
        <Alert tone="warning">
          You are OFFLINE. Go ONLINE from the header and allow location access so nearby orders can appear.
        </Alert>
      )}

      {loading ? (
        <Spinner label="Loading delivery orders..." />
      ) : tab === 'available' ? (
        available.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <Timer className="h-10 w-10 text-orange-400" />
            <p className="font-semibold text-stone-900">No nearby orders right now</p>
            <p className="max-w-md text-sm text-stone-600">
              Available orders appear here only when you are ONLINE and your location has been shared. Keep the
              dashboard open; it refreshes every 20 seconds.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {available.map((order) => (
              <Card key={order.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-stone-900">#{order.orderNumber}</p>
                      <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                      <Badge tone="neutral">{order.itemCount} items</Badge>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">{formatDateTime(order.createdAt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-emerald-700">{formatINR(order.riderEarning)}</p>
                    <p className="text-xs text-stone-500">Your earning</p>
                  </div>
                </div>

                <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
                  <div className="rounded-lg bg-stone-50 p-3">
                    <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                      <MapPin className="h-3.5 w-3.5" /> Pickup area
                    </p>
                    <p className="mt-1 font-medium text-stone-900">
                      {order.pickupAreaName}, {order.pickupCity}
                    </p>
                  </div>
                  <div className="rounded-lg bg-stone-50 p-3">
                    <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
                      <Navigation className="h-3.5 w-3.5" /> Drop area
                    </p>
                    <p className="mt-1 font-medium text-stone-900">
                      {order.dropAreaName}, {order.dropCity}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
                  <span>
                    Distance: {order.distanceKm === null ? 'Not available' : `${order.distanceKm.toFixed(1)} km`}
                  </span>
                  <span className="font-semibold text-amber-700">
                    Collect on delivery: {formatINR(order.amountToCollect)}
                  </span>
                </div>

                <div className="mt-4">
                  <Button
                    size="sm"
                    loading={actionKey === `${order.id}:accept`}
                    disabled={actionKey !== null}
                    onClick={() => void accept(order.id)}
                  >
                    <Check className="h-4 w-4" /> Accept delivery
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : tab === 'active' ? (
        active.length === 0 ? (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <Truck className="h-10 w-10 text-orange-400" />
            <p className="font-semibold text-stone-900">No active deliveries</p>
            <p className="max-w-md text-sm text-stone-600">
              Accept an order from the Available tab to start a delivery.
            </p>
          </Card>
        ) : (
          <div className="space-y-4">
            {active.map((order) => {
              const busy = actionKey?.startsWith(`${order.id}:`) ?? false;
              const otp = otpByOrder[order.id] ?? '';
              return (
                <Card key={order.id} className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-100 p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-stone-900">#{order.orderNumber}</p>
                        <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-stone-500">
                        {order.itemCount} items · {order.paymentMethod} · {formatDateTime(order.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-emerald-700">{formatINR(order.riderEarning)}</p>
                      <p className="text-xs text-stone-500">Your earning</p>
                    </div>
                  </div>

                  <div className="grid gap-3 p-4 sm:grid-cols-2">
                    <AddressBlock
                      title="Pickup (kitchen)"
                      name={order.pickup.contactName}
                      phone={order.pickup.contactPhone}
                      address={order.pickup}
                      navigationUrl={order.pickup.navigationUrl}
                    />
                    <AddressBlock
                      title="Drop (customer)"
                      name={order.drop.contactName}
                      phone={order.drop.contactPhone}
                      address={order.drop}
                      navigationUrl={order.drop.navigationUrl}
                      instructions={order.drop.instructions}
                    />
                  </div>

                  {order.amountToCollect > 0 && (
                    <div className="mx-4 mb-3 flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
                      <span className="flex items-center gap-1 font-medium text-amber-800">
                        <Wallet className="h-4 w-4" /> Cash to collect (COD)
                      </span>
                      <span className="font-bold text-amber-900">{formatINR(order.amountToCollect)}</span>
                    </div>
                  )}

                  <div className="space-y-3 border-t border-stone-100 p-4">
                    {order.status === 'RIDER_ASSIGNED' && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          loading={actionKey === `${order.id}:PICKED_UP`}
                          disabled={busy}
                          onClick={() => void updateStatus(order.id, 'PICKED_UP')}
                        >
                          <PackageCheck className="h-4 w-4" /> Mark picked up
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-red-700"
                          loading={actionKey === `${order.id}:READY_FOR_PICKUP`}
                          disabled={busy}
                          onClick={() => {
                            if (confirm(`Release order ${order.orderNumber} back to the kitchen queue?`)) {
                              void updateStatus(order.id, 'READY_FOR_PICKUP');
                            }
                          }}
                        >
                          Release order
                        </Button>
                      </div>
                    )}

                    {order.status === 'PICKED_UP' && (
                      <Button
                        size="sm"
                        loading={actionKey === `${order.id}:OUT_FOR_DELIVERY`}
                        disabled={busy}
                        onClick={() => void updateStatus(order.id, 'OUT_FOR_DELIVERY')}
                      >
                        <Navigation className="h-4 w-4" /> Start out for delivery
                      </Button>
                    )}

                    {order.status === 'OUT_FOR_DELIVERY' && (
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label
                            htmlFor={`otp-${order.id}`}
                            className="mb-1 block text-xs font-semibold text-stone-600"
                          >
                            Customer delivery OTP (4 digits)
                          </label>
                          <Input
                            id={`otp-${order.id}`}
                            inputMode="numeric"
                            maxLength={4}
                            placeholder="1234"
                            className="w-32"
                            value={otp}
                            onChange={(e) =>
                              setOtpByOrder((current) => ({
                                ...current,
                                [order.id]: e.target.value.replace(/\D/g, '').slice(0, 4),
                              }))
                            }
                          />
                        </div>
                        <Button
                          size="sm"
                          loading={actionKey === `${order.id}:DELIVERED`}
                          disabled={busy || otp.length !== 4}
                          onClick={() => void updateStatus(order.id, 'DELIVERED', otp)}
                        >
                          <Check className="h-4 w-4" /> Confirm delivery with OTP
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : history.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <PackageCheck className="h-10 w-10 text-orange-400" />
          <p className="font-semibold text-stone-900">No delivery history yet</p>
          <p className="max-w-md text-sm text-stone-600">Completed deliveries will appear here.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {history.map((order) => (
            <Card key={order.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-stone-900">#{order.orderNumber}</p>
                  <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                </div>
                <p className="mt-1 text-xs text-stone-500">
                  {order.drop.areaName}, {order.drop.city} · {formatDateTime(order.createdAt)}
                </p>
              </div>
              <div className="text-right">
                <p className="font-bold text-emerald-700">{formatINR(order.riderEarning)}</p>
                <p className="text-xs text-stone-500">Earned</p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function AddressBlock({
  title,
  name,
  phone,
  address,
  navigationUrl,
  instructions,
}: {
  title: string;
  name: string;
  phone: string;
  address: {
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    areaName: string;
    city: string;
    pincode: string;
  };
  navigationUrl: string;
  instructions?: string | null;
}) {
  return (
    <div className="rounded-xl border border-stone-200 p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{title}</p>
      <p className="mt-1 font-semibold text-stone-900">{name}</p>
      <p className="mt-1 text-sm text-stone-600">
        {address.addressLine1}
        {address.addressLine2 ? `, ${address.addressLine2}` : ''}
        {address.landmark ? `, ${address.landmark}` : ''}, {address.areaName}, {address.city} - {address.pincode}
      </p>
      {instructions && <p className="mt-1 text-xs text-amber-700">Instructions: {instructions}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href={`tel:${phone}`}
          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          <Phone className="h-3.5 w-3.5" /> Call {phone}
        </a>
        <a
          href={navigationUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-orange-700"
        >
          <Navigation className="h-3.5 w-3.5" /> Open in Google Maps
        </a>
      </div>
    </div>
  );
}
