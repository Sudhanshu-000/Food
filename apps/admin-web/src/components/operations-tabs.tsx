'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search, Save } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Select,
  Spinner,
  Textarea,
  api,
  errorMessage,
  formatDateTime,
  formatINR,
  orderStatusLabel,
  orderStatusTone,
} from '@ghar-ka-khana/web-kit';
import type { AnyRecord, Paginated } from './types';

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'neutral';

function approvalTone(status: string): Tone {
  if (status === 'PAID' || status === 'APPROVED' || status === 'ACTIVE') return 'green';
  if (status === 'PENDING' || status === 'PROCESSING') return 'amber';
  if (status === 'REJECTED' || status === 'FAILED') return 'red';
  return 'neutral';
}

function Pager({
  meta,
  onPage,
}: {
  meta: Paginated<AnyRecord>['meta'] | undefined;
  onPage: (page: number) => void;
}) {
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between border-t border-stone-200 pt-3 text-sm text-stone-600">
      <span>
        Page {meta.page} of {meta.totalPages} · {meta.total} total
      </span>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!meta.hasPreviousPage} onClick={() => onPage(meta.page - 1)}>
          Previous
        </Button>
        <Button size="sm" variant="outline" disabled={!meta.hasNextPage} onClick={() => onPage(meta.page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

// ── Orders ──────────────────────────────────────────────────────────────────

const ORDER_STATUSES = [
  'PENDING_SELLER_APPROVAL',
  'SELLER_REJECTED',
  'CONFIRMED',
  'PREPARING',
  'READY_FOR_PICKUP',
  'RIDER_ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED_BY_CUSTOMER',
  'CANCELLED_BY_SELLER',
  'CANCELLED_BY_ADMIN',
  'REFUNDED',
  'FAILED',
];

const TERMINAL = ['DELIVERED', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_ADMIN', 'SELLER_REJECTED', 'REFUNDED', 'FAILED'];

const NEXT_ORDER_STATUSES: Record<string, string[]> = {
  PENDING_SELLER_APPROVAL: ['CONFIRMED', 'SELLER_REJECTED', 'CANCELLED_BY_CUSTOMER', 'FAILED'],
  CONFIRMED: ['PREPARING', 'CANCELLED_BY_CUSTOMER', 'CANCELLED_BY_SELLER'],
  PREPARING: ['READY_FOR_PICKUP', 'CANCELLED_BY_SELLER', 'CANCELLED_BY_CUSTOMER'],
  READY_FOR_PICKUP: ['RIDER_ASSIGNED'],
  RIDER_ASSIGNED: ['PICKED_UP', 'READY_FOR_PICKUP'],
  PICKED_UP: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  SELLER_REJECTED: ['REFUNDED'],
  CANCELLED_BY_CUSTOMER: ['REFUNDED'],
  CANCELLED_BY_SELLER: ['REFUNDED'],
  CANCELLED_BY_ADMIN: ['REFUNDED'],
};

export function OrdersTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [riders, setRiders] = useState<AnyRecord[]>([]);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (status) params.set('status', status);
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());
      setData(await api.get<Paginated<AnyRecord>>(`/admin/orders?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, status, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const result = await api.get<Paginated<AnyRecord>>('/admin/deliveries?approvalStatus=APPROVED&limit=100');
        if (active) setRiders(result.items ?? []);
      } catch {
        if (active) setRiders([]);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const assignRider = async (row: AnyRecord, deliveryProfileId: string) => {
    const rider = riders.find((item) => item.id === deliveryProfileId);
    const label = rider?.user?.name ?? rider?.user?.phone ?? 'selected rider';
    if (!window.confirm(`Assign ${label} to order ${row.orderNumber}?`)) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/orders/${row.id}/assign-rider`, { deliveryProfileId });
      setInfo(`Order ${row.orderNumber} assigned to ${label}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const updateStatus = async (row: AnyRecord, nextStatus: string, note?: string) => {
    if (!window.confirm(`Mark order ${row.orderNumber} as ${orderStatusLabel(nextStatus)}?`)) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/orders/${row.id}/status`, { status: nextStatus, ...(note ? { note } : {}) });
      setInfo(`Order ${row.orderNumber} is now ${orderStatusLabel(nextStatus)}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const cancelOrder = async (row: AnyRecord) => {
    const note = window.prompt(`Enter a reason for cancelling order ${row.orderNumber}:`);
    if (!note || note.trim().length < 3) return;
    await updateStatus(row, 'CANCELLED_BY_ADMIN', note.trim());
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-stone-900">Orders</h2>
        <p className="mt-1 text-sm text-stone-600">
          View all orders, update status on behalf of support, or cancel/refund.
        </p>
      </div>

      <Card className="space-y-4 p-4">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setAppliedSearch(search);
          }}
        >
          <Select
            className="w-56"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((item) => (
              <option key={item} value={item}>
                {orderStatusLabel(item)}
              </option>
            ))}
          </Select>
          <Input
            className="w-56 flex-1"
            placeholder="Order number, customer, phone, or kitchen"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button type="submit" variant="outline">
            <Search className="h-4 w-4" /> Search
          </Button>
          <Button type="button" variant="ghost" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </form>

        {error && <Alert tone="error">{error}</Alert>}
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Loading orders..." />
        ) : (
          <div className="space-y-3">
            {(data?.items ?? []).map((row) => {
              const pricing = row.pricing ?? {};
              const items: AnyRecord[] = row.items ?? [];
              const terminal = TERMINAL.includes(row.status);
              return (
                <div key={String(row.id)} className="rounded-xl border border-stone-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-stone-900">{row.orderNumber}</h3>
                        <Badge tone={orderStatusTone(row.status)}>{orderStatusLabel(row.status)}</Badge>
                        <Badge tone="neutral">{String(row.type ?? '').replace(/_/g, ' ')}</Badge>
                        <Badge tone={row.paymentStatus === 'CAPTURED' ? 'green' : 'amber'}>
                          {row.paymentMethod} · {row.paymentStatus}
                        </Badge>
                      </div>
                      <p className="text-xs text-stone-500">
                        {formatDateTime(row.createdAt)} · Customer: {row.customer?.name} ({row.customer?.phone})
                      </p>
                      <p className="text-xs text-stone-500">
                        Kitchen: {row.seller?.kitchenName} · {row.seller?.areaName} · Rider:{' '}
                        {row.deliveryPartner ? `${row.deliveryPartner.name} (${row.deliveryPartner.phone})` : 'not assigned'}
                      </p>
                      <p className="text-xs text-stone-500">
                        {items.map((item) => `${item.quantity}× ${item.name}`).join(', ') || 'No items'}
                      </p>
                      {row.cancellationReason && (
                        <p className="text-xs text-red-600">Cancellation: {row.cancellationReason}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-stone-900">{formatINR(pricing.totalAmount ?? 0)}</p>
                      <p className="text-xs text-stone-500">
                        Subtotal {formatINR(pricing.itemsSubtotal ?? 0)} · Delivery {formatINR(pricing.deliveryFee ?? 0)} ·
                        Discount {formatINR(pricing.discountAmount ?? 0)}
                      </p>
                      <p className="text-xs text-stone-500">
                        Commission {formatINR(pricing.commissionAmount ?? 0)} ({pricing.commissionRatePercent ?? 0}%)
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                    {['CONFIRMED', 'PREPARING', 'READY_FOR_PICKUP', 'RIDER_ASSIGNED'].includes(row.status) && (
                      <Select
                        className="w-56"
                        value=""
                        disabled={busyId === row.id || riders.length === 0}
                        onChange={(event) => {
                          const selected = event.target.value;
                          if (selected) void assignRider(row, selected);
                        }}
                      >
                        <option value="">{riders.length === 0 ? 'No approved riders' : 'Assign rider...'}</option>
                        {riders.map((rider) => (
                          <option key={String(rider.id)} value={String(rider.id)}>
                            {rider.user?.name ?? rider.user?.phone ?? 'Rider'} ({rider.isOnline ? 'online' : 'offline'})
                          </option>
                        ))}
                      </Select>
                    )}
                    {!terminal && (NEXT_ORDER_STATUSES[row.status] ?? []).filter((next) => next !== 'REFUNDED').length > 0 && (
                      <Select
                        className="w-52"
                        value=""
                        disabled={busyId === row.id}
                        onChange={(event) => {
                          const selected = event.target.value;
                          if (!selected) return;
                          if (selected.startsWith('CANCELLED')) {
                            const reason = window.prompt(`Enter a reason for marking order ${row.orderNumber} as ${orderStatusLabel(selected)}:`);
                            if (!reason || reason.trim().length < 3) return;
                            void updateStatus(row, selected, reason.trim());
                            return;
                          }
                          if (selected === 'SELLER_REJECTED') {
                            const reason = window.prompt(`Enter a reason for rejecting order ${row.orderNumber}:`);
                            if (!reason || reason.trim().length < 3) return;
                            void updateStatus(row, selected, reason.trim());
                            return;
                          }
                          void updateStatus(row, selected);
                        }}
                      >
                        <option value="">Move order to...</option>
                        {(NEXT_ORDER_STATUSES[row.status] ?? [])
                          .filter((next) => next !== 'REFUNDED' && next !== 'CANCELLED_BY_ADMIN')
                          .map((next) => (
                            <option key={next} value={next}>
                              {orderStatusLabel(next)}
                            </option>
                          ))}
                      </Select>
                    )}
                    {!terminal && (
                      <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void cancelOrder(row)}>
                        Cancel order
                      </Button>
                    )}
                    {['READY_FOR_PICKUP', 'RIDER_ASSIGNED', 'PICKED_UP', 'OUT_FOR_DELIVERY'].includes(row.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === row.id}
                        onClick={() => void updateStatus(row, 'DELIVERED')}
                      >
                        Mark delivered
                      </Button>
                    )}
                    {row.status === 'DELIVERED' && row.paymentStatus === 'CAPTURED' && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === row.id}
                        onClick={() => {
                          const note = window.prompt('Enter refund reason:');
                          if (note && note.trim().length >= 3) void updateStatus(row, 'REFUNDED', note.trim());
                        }}
                      >
                        Refund order
                      </Button>
                    )}
                    {row.status === 'PENDING_SELLER_APPROVAL' && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === row.id}
                        onClick={() => void updateStatus(row, 'CONFIRMED')}
                      >
                        Confirm on behalf of kitchen
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {(data?.items ?? []).length === 0 && (
              <p className="py-8 text-center text-sm text-stone-500">No orders found for this filter.</p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Coupons ─────────────────────────────────────────────────────────────────

function defaultValidUntil(): string {
  const date = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60 * 1000).toISOString().slice(0, 16);
}

export function CouponsTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountType, setDiscountType] = useState<'FLAT' | 'PERCENTAGE'>('PERCENTAGE');
  const [discountValue, setDiscountValue] = useState('10');
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('');
  const [minOrderValue, setMinOrderValue] = useState('0');
  const [perUserUsageLimit, setPerUserUsageLimit] = useState('1');
  const [totalUsageLimit, setTotalUsageLimit] = useState('');
  const [validUntil, setValidUntil] = useState(defaultValidUntil());
  const [isFirstOrderOnly, setIsFirstOrderOnly] = useState(false);
  const [isActive, setIsActive] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());
      setData(await api.get<Paginated<AnyRecord>>(`/admin/coupons?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const createCoupon = async () => {
    setError(null);
    setInfo(null);
    if (!code.trim()) {
      setError('Coupon code is required.');
      return;
    }
    const value = Number(discountValue);
    if (!Number.isFinite(value) || value <= 0) {
      setError('Discount value must be greater than 0.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/admin/coupons', {
        code: code.trim().toUpperCase(),
        title: title.trim() || undefined,
        description: description.trim() || undefined,
        discountType,
        discountValue: value,
        maxDiscountAmount: discountType === 'PERCENTAGE' && maxDiscountAmount.trim() ? Number(maxDiscountAmount) : undefined,
        minOrderValue: Number(minOrderValue) || 0,
        isFirstOrderOnly,
        scope: 'PLATFORM',
        validUntil: new Date(validUntil).toISOString(),
        totalUsageLimit: totalUsageLimit.trim() ? Number(totalUsageLimit) : undefined,
        perUserUsageLimit: Number(perUserUsageLimit) || 1,
        isActive,
      });
      setInfo(`Coupon ${code.trim().toUpperCase()} created.`);
      setCode('');
      setTitle('');
      setDescription('');
      setMaxDiscountAmount('');
      setTotalUsageLimit('');
      setShowForm(false);
      setPage(1);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleCoupon = async (row: AnyRecord) => {
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.patch(`/admin/coupons/${row.id}`, { isActive: !row.isActive });
      setInfo(`${row.code} ${row.isActive ? 'deactivated' : 'activated'}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const deactivateCoupon = async (row: AnyRecord) => {
    if (!window.confirm(`Confirm delete/deactivate for ${row.code}?`)) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.delete(`/admin/coupons/${row.id}`);
      setInfo(`${row.code} deactivated.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Coupons</h2>
          <p className="mt-1 text-sm text-stone-600">Create, activate/deactivate, and manage discount coupons.</p>
        </div>
        <Button variant="outline" onClick={() => setShowForm((value) => !value)}>
          <Plus className="h-4 w-4" /> {showForm ? 'Close form' : 'New coupon'}
        </Button>
      </div>

      {showForm && (
        <Card className="space-y-4 p-4">
          <h3 className="font-semibold text-stone-900">Create platform coupon</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Code" htmlFor="coupon-code">
              <Input
                id="coupon-code"
                value={code}
                onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="WELCOME10"
              />
            </Field>
            <Field label="Title (optional)" htmlFor="coupon-title">
              <Input id="coupon-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="10% off first order" />
            </Field>
            <Field label="Discount type" htmlFor="coupon-type">
              <Select
                id="coupon-type"
                value={discountType}
                onChange={(event) => setDiscountType(event.target.value as 'FLAT' | 'PERCENTAGE')}
              >
                <option value="PERCENTAGE">Percentage</option>
                <option value="FLAT">Flat ₹</option>
              </Select>
            </Field>
            <Field label={discountType === 'PERCENTAGE' ? 'Discount %' : 'Discount ₹'} htmlFor="coupon-value">
              <Input id="coupon-value" type="number" value={discountValue} onChange={(event) => setDiscountValue(event.target.value)} />
            </Field>
            {discountType === 'PERCENTAGE' && (
              <Field label="Max discount ₹ (optional)" htmlFor="coupon-max">
                <Input id="coupon-max" type="number" value={maxDiscountAmount} onChange={(event) => setMaxDiscountAmount(event.target.value)} />
              </Field>
            )}
            <Field label="Min order value ₹" htmlFor="coupon-min">
              <Input id="coupon-min" type="number" value={minOrderValue} onChange={(event) => setMinOrderValue(event.target.value)} />
            </Field>
            <Field label="Valid until" htmlFor="coupon-until">
              <Input id="coupon-until" type="datetime-local" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
            </Field>
            <Field label="Per user limit" htmlFor="coupon-per-user">
              <Input id="coupon-per-user" type="number" value={perUserUsageLimit} onChange={(event) => setPerUserUsageLimit(event.target.value)} />
            </Field>
            <Field label="Total usage limit (optional)" htmlFor="coupon-total">
              <Input id="coupon-total" type="number" value={totalUsageLimit} onChange={(event) => setTotalUsageLimit(event.target.value)} />
            </Field>
            <Field label="Description (optional)" htmlFor="coupon-desc" className="sm:col-span-2 lg:col-span-3">
              <Textarea id="coupon-desc" rows={2} value={description} onChange={(event) => setDescription(event.target.value)} />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm text-stone-700">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={isFirstOrderOnly} onChange={(event) => setIsFirstOrderOnly(event.target.checked)} />
              First order only
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
              Active
            </label>
          </div>
          <Button loading={busy} onClick={() => void createCoupon()}>
            Create coupon
          </Button>
        </Card>
      )}

      <Card className="space-y-4 p-4">
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setAppliedSearch(search);
          }}
        >
          <Input
            className="w-56 flex-1"
            placeholder="Search by code or title"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button type="submit" variant="outline">
            <Search className="h-4 w-4" /> Search
          </Button>
          <Button type="button" variant="ghost" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </form>

        {error && <Alert tone="error">{error}</Alert>}
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Loading coupons..." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {(data?.items ?? []).map((row) => (
              <div key={String(row.id)} className="rounded-xl border border-stone-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-base font-bold text-stone-900">{row.code}</p>
                    <p className="text-xs text-stone-500">{row.title ?? '—'}</p>
                  </div>
                  <Badge tone={row.isActive ? 'green' : 'neutral'}>{row.isActive ? 'ACTIVE' : 'INACTIVE'}</Badge>
                </div>
                <p className="mt-2 text-sm text-stone-700">
                  {row.discountType === 'PERCENTAGE'
                    ? `${row.discountValue}% off${row.maxDiscountAmount ? ` up to ₹${row.maxDiscountAmount}` : ''}`
                    : `₹${row.discountValue} off`}{' '}
                  · Min order ₹{row.minOrderValue}
                </p>
                <p className="mt-1 text-xs text-stone-500">
                  Used {row.usedCount ?? 0}
                  {row.totalUsageLimit ? ` / ${row.totalUsageLimit}` : ''} · per user {row.perUserUsageLimit} · valid till{' '}
                  {formatDateTime(row.validUntil)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" loading={busyId === row.id} onClick={() => void toggleCoupon(row)}>
                    {row.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  {row.isActive && (
                    <Button size="sm" variant="ghost" loading={busyId === row.id} onClick={() => void deactivateCoupon(row)}>
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="col-span-full py-8 text-center text-sm text-stone-500">No coupons found.</p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Payouts ─────────────────────────────────────────────────────────────────

export function PayoutsTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (status) params.set('status', status);
      setData(await api.get<Paginated<AnyRecord>>(`/admin/payouts?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: AnyRecord, decision: 'APPROVE' | 'REJECT' | 'MARK_PAID') => {
    let remarks: string | undefined;
    let utrNumber: string | undefined;
    if (decision === 'APPROVE') {
      if (!window.confirm(`Approve ${row.requestNumber}?`)) return;
    } else if (decision === 'REJECT') {
      const entered = window.prompt('Enter rejection remarks:');
      if (!entered || entered.trim().length < 3) return;
      remarks = entered.trim();
    } else {
      const utr = window.prompt('Enter the UTR / payment reference number:');
      if (!utr || utr.trim().length < 4) return;
      utrNumber = utr.trim();
      const note = window.prompt('Remarks (optional):') ?? undefined;
      remarks = note?.trim() || undefined;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/payouts/${row.id}/decision`, {
        decision,
        ...(remarks ? { remarks } : {}),
        ...(utrNumber ? { utrNumber } : {}),
      });
      setInfo(`${row.requestNumber}: ${decision} completed.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-stone-900">Payout requests</h2>
        <p className="mt-1 text-sm text-stone-600">Approve, mark as paid, or reject seller/rider payouts.</p>
      </div>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-48"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PROCESSING">Processing</option>
            <option value="PAID">Paid</option>
            <option value="REJECTED">Rejected</option>
            <option value="FAILED">Failed</option>
          </Select>
          <Button type="button" variant="ghost" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </Button>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Loading payouts..." />
        ) : (
          <div className="space-y-3">
            {(data?.items ?? []).map((row) => (
              <div key={String(row.id)} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-stone-200 p-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-stone-900">{row.requestNumber}</h3>
                    <Badge tone={approvalTone(row.status)}>{row.status}</Badge>
                    <Badge tone="blue">{row.role}</Badge>
                  </div>
                  <p className="text-sm text-stone-700">
                    {row.user?.name ?? 'User'} · {row.user?.phone} · {row.user?.email}
                  </p>
                  <p className="text-xs text-stone-500">
                    Method: {row.method} · UPI: {row.hasUpiDetails ? 'available' : 'no'} · Bank:{' '}
                    {row.hasBankDetails ? 'available' : 'no'} · Requested {formatDateTime(row.createdAt)}
                  </p>
                  {row.remarks && <p className="text-xs text-stone-500">Remarks: {row.remarks}</p>}
                  {row.failureReason && <p className="text-xs text-red-600">Failure: {row.failureReason}</p>}
                </div>
                <div className="text-right">
                  <p className="text-lg font-bold text-stone-900">{formatINR(row.amount ?? 0)}</p>
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {row.status === 'PENDING' && (
                      <>
                        <Button size="sm" loading={busyId === row.id} onClick={() => void decide(row, 'APPROVE')}>
                          Approve
                        </Button>
                        <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'REJECT')}>
                          Reject
                        </Button>
                      </>
                    )}
                    {(row.status === 'APPROVED' || row.status === 'PROCESSING') && (
                      <>
                        <Button size="sm" loading={busyId === row.id} onClick={() => void decide(row, 'MARK_PAID')}>
                          Mark paid
                        </Button>
                        <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'REJECT')}>
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="py-8 text-center text-sm text-stone-500">No payout requests found for this filter.</p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Platform settings ───────────────────────────────────────────────────────

const SETTING_META: { key: string; label: string; hint: string; fallback: string; multiline?: boolean }[] = [
  {
    key: 'commission.percent',
    label: 'Commission percent',
    hint: 'Platform commission % per delivered order (0–100).',
    fallback: '10',
  },
  {
    key: 'delivery.fee.slabs',
    label: 'Delivery fee slabs',
    hint: 'JSON array of { upToKm, fee }, e.g. [{"upToKm":1,"fee":20},{"upToKm":2,"fee":35}]',
    fallback: '[{"upToKm":1,"fee":20},{"upToKm":2,"fee":35}]',
    multiline: true,
  },
  {
    key: 'cod.enabled',
    label: 'COD enabled',
    hint: 'true / false — Turn Cash on Delivery on/off globally.',
    fallback: 'true',
  },
  {
    key: 'cod.disabledPincodes',
    label: 'COD disabled pincodes',
    hint: 'JSON array of 6-digit pincodes, e.g. ["110001","400001"]',
    fallback: '[]',
    multiline: true,
  },
  {
    key: 'support.phone',
    label: 'Support phone',
    hint: '10-digit mobile number shown in app for support calls.',
    fallback: '9999999999',
  },
  {
    key: 'rider.perOrderBaseFee',
    label: 'Rider base fee (₹)',
    hint: 'Per-order rider payout base fee in rupees.',
    fallback: '25',
  },
  {
    key: 'order.sellerResponseTimeoutSeconds',
    label: 'Seller response timeout (seconds)',
    hint: 'Time given to the kitchen to accept/reject an order (30–3600).',
    fallback: '180',
  },
];

export function SettingsTab() {
  const [settings, setSettings] = useState<AnyRecord[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [effective, setEffective] = useState<AnyRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await api.get<AnyRecord>('/admin/settings');
      const rows: AnyRecord[] = payload.settings ?? [];
      setSettings(rows);
      setEffective(payload.effectivePricing ?? payload.effectiveCod ? payload : null);
      const next: Record<string, string> = {};
      for (const meta of SETTING_META) {
        const row = rows.find((item) => item.key === meta.key);
        if (!row) {
          next[meta.key] = meta.fallback;
        } else if (typeof row.value === 'string') {
          next[meta.key] = row.value;
        } else {
          next[meta.key] = JSON.stringify(row.value);
        }
      }
      setValues(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (key: string) => {
    setError(null);
    setInfo(null);
    const raw = (values[key] ?? '').trim();
    let value: unknown = raw;
    if (key !== 'support.phone') {
      try {
        value = JSON.parse(raw);
      } catch {
        setError(`${key}: enter a valid JSON value (10 for numbers, true/false for booleans, [] for arrays).`);
        return;
      }
    }
    setBusyKey(key);
    try {
      await api.put(`/admin/settings/${encodeURIComponent(key)}`, { value });
      setInfo(`${key} updated.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-stone-900">Platform settings</h2>
        <p className="mt-1 text-sm text-stone-600">
          Control commission, delivery fees, COD toggle, support number, and seller response timeout here.
        </p>
      </div>

      {effective && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-stone-900">Effective values</h3>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-stone-50 p-3 text-xs text-stone-700">
            {JSON.stringify(effective, null, 2)}
          </pre>
        </Card>
      )}

      {error && <Alert tone="error">{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      {loading ? (
        <Spinner label="Loading settings..." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {SETTING_META.map((meta) => (
            <Card key={meta.key} className="space-y-3 p-4">
              <div>
                <p className="font-semibold text-stone-900">{meta.label}</p>
                <p className="font-mono text-xs text-stone-500">{meta.key}</p>
                <p className="mt-1 text-xs text-stone-500">{meta.hint}</p>
              </div>
              {meta.multiline ? (
                <Textarea
                  rows={3}
                  value={values[meta.key] ?? ''}
                  onChange={(event) => setValues((prev) => ({ ...prev, [meta.key]: event.target.value }))}
                  className="font-mono text-xs"
                />
              ) : (
                <Input
                  value={values[meta.key] ?? ''}
                  onChange={(event) => setValues((prev) => ({ ...prev, [meta.key]: event.target.value }))}
                />
              )}
              <Button size="sm" loading={busyKey === meta.key} onClick={() => void save(meta.key)}>
                <Save className="h-3.5 w-3.5" /> Save
              </Button>
            </Card>
          ))}
        </div>
      )}

      {settings.length > 0 && (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-stone-900">Stored setting rows</h3>
          <ul className="mt-2 space-y-1 text-xs text-stone-600">
            {settings.map((row) => (
              <li key={String(row.key)}>
                <span className="font-mono">{row.key}</span> · updated {formatDateTime(row.updatedAt)}
                {row.updatedBy?.name ? ` by ${row.updatedBy.name}` : ''}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
