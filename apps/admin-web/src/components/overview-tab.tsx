'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  BadgeIndianRupee,
  Bike,
  ClipboardList,
  RefreshCw,
  Store,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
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
import type { AnyRecord } from './types';

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof ClipboardList;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-stone-900">{value}</p>
          {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
        </div>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </Card>
  );
}

export function OverviewTab() {
  const [data, setData] = useState<AnyRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.get<AnyRecord>('/admin/analytics/overview'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !data) {
    return (
      <Card className="flex items-center justify-center gap-3 p-10 text-stone-600">
        <Spinner /> <span className="text-sm">Analytics load ho rahe hain...</span>
      </Card>
    );
  }

  if (!data) {
    return (
      <Card className="space-y-3 p-6">
        <Alert tone="error">{error ?? 'Analytics load nahi ho paye.'}</Alert>
        <Button variant="outline" onClick={() => void load()}>
          Retry
        </Button>
      </Card>
    );
  }

  const orders = data.orders ?? {};
  const revenue = data.revenue ?? {};
  const approvals = data.approvals ?? {};
  const users = data.users ?? {};
  const recentOrders: AnyRecord[] = data.recentOrders ?? [];
  const weekly: AnyRecord[] = data.weekly ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Platform overview</h2>
          <p className="mt-1 text-sm text-stone-600">
            Orders, revenue, approvals aur users ka live snapshot.
          </p>
        </div>
        <Button variant="outline" onClick={() => void load()} loading={loading}>
          <RefreshCw className="h-4 w-4" /> Refresh
        </Button>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total orders"
          value={orders.total ?? 0}
          hint={`Today: ${orders.today ?? 0} · Active: ${orders.active ?? 0}`}
          icon={ClipboardList}
        />
        <StatCard
          label="Delivered orders"
          value={orders.delivered ?? 0}
          hint={`Cancelled: ${orders.cancelled ?? 0} (${orders.cancellationRatePercent ?? 0}%)`}
          icon={Store}
        />
        <StatCard
          label="Total revenue"
          value={formatINR(revenue.total ?? 0)}
          hint={`Today: ${formatINR(revenue.today ?? 0)}`}
          icon={BadgeIndianRupee}
        />
        <StatCard
          label="Commission earned"
          value={formatINR(revenue.commissionTotal ?? 0)}
          hint={`AOV: ${formatINR(revenue.averageOrderValue ?? 0)}`}
          icon={UtensilsCrossed}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pending seller KYC"
          value={approvals.pendingSellers ?? 0}
          hint={`Total kitchens: ${users.sellers ?? 0}`}
          icon={Store}
        />
        <StatCard
          label="Pending rider KYC"
          value={approvals.pendingRiders ?? 0}
          hint={`Total riders: ${users.riders ?? 0}`}
          icon={Bike}
        />
        <StatCard
          label="Pending dishes"
          value={approvals.pendingDishes ?? 0}
          hint="Admin approval required"
          icon={UtensilsCrossed}
        />
        <StatCard
          label="Customers"
          value={users.customers ?? 0}
          hint={`Open custom meal requests: ${approvals.openCustomMealRequests ?? 0}`}
          icon={Users}
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Card className="p-5">
          <h3 className="font-semibold text-stone-900">Recent orders</h3>
          <div className="mt-4 space-y-3">
            {recentOrders.length === 0 && <p className="text-sm text-stone-500">Abhi koi order nahi hai.</p>}
            {recentOrders.map((order) => (
              <div
                key={String(order.id)}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 px-3 py-2.5"
              >
                <div>
                  <p className="font-medium text-stone-900">{order.orderNumber}</p>
                  <p className="text-xs text-stone-500">{formatDateTime(order.createdAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold text-stone-900">
                    {formatINR(order.totalAmount)}
                  </span>
                  <Badge tone={orderStatusTone(order.status)}>{orderStatusLabel(order.status)}</Badge>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="font-semibold text-stone-900">Last 7 days</h3>
          <div className="mt-4 space-y-3">
            {weekly.map((day) => {
              const maxRevenue = Math.max(1, ...weekly.map((item) => Number(item.revenue) || 0));
              const width = Math.max(4, Math.round(((Number(day.revenue) || 0) / maxRevenue) * 100));
              return (
                <div key={String(day.date)}>
                  <div className="flex items-center justify-between text-xs text-stone-600">
                    <span>{day.date}</span>
                    <span>
                      {day.orders} orders · {formatINR(day.revenue ?? 0)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone-100">
                    <div className="h-full rounded-full bg-orange-500" style={{ width: `${width}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}
