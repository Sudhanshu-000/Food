'use client';

import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search, UserCheck, UserX } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Select,
  Spinner,
  api,
  errorMessage,
  formatINR,
} from '@ghar-ka-khana/web-kit';
import type { AnyRecord, Paginated } from './types';

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'neutral';

function approvalTone(status: string): Tone {
  if (status === 'APPROVED') return 'green';
  if (status === 'PENDING') return 'amber';
  if (status === 'REJECTED' || status === 'SUSPENDED') return 'red';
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
        <Button
          size="sm"
          variant="outline"
          disabled={!meta.hasPreviousPage}
          onClick={() => onPage(meta.page - 1)}
        >
          Previous
        </Button>
        <Button size="sm" variant="outline" disabled={!meta.hasNextPage} onClick={() => onPage(meta.page + 1)}>
          Next
        </Button>
      </div>
    </div>
  );
}

function ListError({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) return null;
  return (
    <Alert tone="error">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{error}</span>
        <Button size="sm" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    </Alert>
  );
}

// ── Users ───────────────────────────────────────────────────────────────────

export function UsersTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [role, setRole] = useState('');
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
      if (role) params.set('role', role);
      if (status) params.set('status', status);
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());
      setData(await api.get<Paginated<AnyRecord>>(`/admin/users?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, role, status, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (row: AnyRecord, nextStatus: 'ACTIVE' | 'SUSPENDED') => {
    if (
      !window.confirm(
        nextStatus === 'SUSPENDED'
          ? `${row.name ?? row.email} ko suspend karna hai? Sabhi sessions revoke ho jayenge.`
          : `${row.name ?? row.email} ko dobara activate karna hai?`,
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.patch(`/admin/users/${row.id}`, { status: nextStatus });
      setInfo(`${row.name ?? row.email} ab ${nextStatus} hai.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = async (row: AnyRecord) => {
    const newPassword = window.prompt(
      `${row.name ?? row.email} ke liye naya password (min 8 chars, upper/lower/number/special):`,
    );
    if (!newPassword) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/users/${row.id}/reset-password`, { newPassword });
      setInfo(`${row.name ?? row.email} ka password reset ho gaya.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-stone-900">Users</h2>
        <p className="mt-1 text-sm text-stone-600">Sabhi roles ke accounts search, suspend/activate aur password reset karein.</p>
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
            className="w-40"
            value={role}
            onChange={(event) => {
              setRole(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            <option value="CUSTOMER">Customer</option>
            <option value="SELLER">Seller</option>
            <option value="DELIVERY_PARTNER">Delivery partner</option>
            <option value="ADMIN">Admin</option>
            <option value="SUPER_ADMIN">Super admin</option>
          </Select>
          <Select
            className="w-40"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING_VERIFICATION">Pending verification</option>
            <option value="PENDING_APPROVAL">Pending approval</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="REJECTED">Rejected</option>
            <option value="DELETED">Deleted</option>
          </Select>
          <Input
            className="w-56 flex-1"
            placeholder="Name, email ya phone search karein"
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

        <ListError error={error} onRetry={() => void load()} />
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Users load ho rahe hain..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Verification</th>
                  <th className="py-2 pr-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(data?.items ?? []).map((row) => (
                  <tr key={String(row.id)}>
                    <td className="py-3 pr-3">
                      <p className="font-medium text-stone-900">{row.name ?? '—'}</p>
                      <p className="text-xs text-stone-500">
                        {row.email} · {row.phone}
                      </p>
                    </td>
                    <td className="py-3 pr-3">
                      <Badge tone="blue">{String(row.role).replace('_', ' ')}</Badge>
                    </td>
                    <td className="py-3 pr-3">
                      <Badge tone={row.status === 'ACTIVE' ? 'green' : row.status === 'SUSPENDED' ? 'red' : 'amber'}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="py-3 pr-3 text-xs text-stone-600">
                      <p>Mobile: {row.phoneVerifiedAt ? '✅ verified' : '— not verified'}</p>
                      <p>Email: {row.emailVerifiedAt ? '✅ verified' : '— not verified'}</p>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex flex-wrap gap-2">
                        {row.status === 'ACTIVE' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === row.id}
                            onClick={() => void changeStatus(row, 'SUSPENDED')}
                          >
                            <UserX className="h-3.5 w-3.5" /> Suspend
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyId === row.id}
                            onClick={() => void changeStatus(row, 'ACTIVE')}
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Activate
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" loading={busyId === row.id} onClick={() => void resetPassword(row)}>
                          Reset password
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-stone-500">
                      Koi user nahi mila.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Sellers ─────────────────────────────────────────────────────────────────

export function SellersTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [approvalStatus, setApprovalStatus] = useState('PENDING');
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
      if (approvalStatus) params.set('approvalStatus', approvalStatus);
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());
      setData(await api.get<Paginated<AnyRecord>>(`/admin/sellers?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, approvalStatus, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: AnyRecord, decision: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE') => {
    let reason: string | undefined;
    if (decision === 'REJECT' || decision === 'SUSPEND') {
      const entered = window.prompt(`${row.kitchenName} ko ${decision.toLowerCase()} karne ka reason likhein:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`${row.kitchenName} ke liye ${decision.toLowerCase()} confirm karein?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/sellers/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${row.kitchenName}: ${decision} ho gaya.`);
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
        <h2 className="text-xl font-bold text-stone-900">Sellers / Kitchens</h2>
        <p className="mt-1 text-sm text-stone-600">KYC verify karke kitchen approve, reject ya suspend karein.</p>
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
            className="w-48"
            value={approvalStatus}
            onChange={(event) => {
              setApprovalStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All approvals</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Input
            className="w-56 flex-1"
            placeholder="Kitchen, owner, area, email ya phone"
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

        <ListError error={error} onRetry={() => void load()} />
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Seller applications load ho rahe hain..." />
        ) : (
          <div className="space-y-3">
            {(data?.items ?? []).map((row) => (
              <div key={String(row.id)} className="rounded-xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-stone-900">{row.kitchenName}</h3>
                      <Badge tone={approvalTone(row.approvalStatus)}>{row.approvalStatus}</Badge>
                      <Badge tone={row.kitchenStatus === 'ONLINE' ? 'green' : 'neutral'}>{row.kitchenStatus}</Badge>
                    </div>
                    <p className="text-sm text-stone-600">
                      {row.ownerDisplayName} · {row.areaName}, {row.city} · {row.pincode}
                    </p>
                    <p className="text-xs text-stone-500">
                      {row.user?.name} · {row.user?.email} · {row.user?.phone}
                    </p>
                    <p className="text-xs text-stone-500">
                      FSSAI: {row.fssaiNumber ?? '—'} · Prep: {row.prepTimeMinutes ?? '—'} min · Daily limit:{' '}
                      {row.dailyOrderLimit ?? '—'}
                    </p>
                    {row.rejectionReason && (
                      <p className="text-xs text-red-600">Rejection reason: {row.rejectionReason}</p>
                    )}
                    {row.suspensionReason && (
                      <p className="text-xs text-red-600">Suspension reason: {row.suspensionReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {row.approvalStatus !== 'APPROVED' && row.approvalStatus !== 'SUSPENDED' && (
                      <Button size="sm" loading={busyId === row.id} onClick={() => void decide(row, 'APPROVE')}>
                        Approve
                      </Button>
                    )}
                    {row.approvalStatus === 'PENDING' && (
                      <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'REJECT')}>
                        Reject
                      </Button>
                    )}
                    {row.approvalStatus === 'APPROVED' && (
                      <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'SUSPEND')}>
                        Suspend
                      </Button>
                    )}
                    {row.approvalStatus === 'SUSPENDED' && (
                      <Button size="sm" variant="outline" loading={busyId === row.id} onClick={() => void decide(row, 'REINSTATE')}>
                        Reinstate
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="py-8 text-center text-sm text-stone-500">Is filter mein koi seller nahi mila.</p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Delivery partners ───────────────────────────────────────────────────────

export function DeliveriesTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [approvalStatus, setApprovalStatus] = useState('PENDING');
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
      if (approvalStatus) params.set('approvalStatus', approvalStatus);
      if (appliedSearch.trim()) params.set('search', appliedSearch.trim());
      setData(await api.get<Paginated<AnyRecord>>(`/admin/deliveries?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, approvalStatus, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: AnyRecord, decision: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE') => {
    let reason: string | undefined;
    const label = row.user?.name ?? row.user?.phone ?? 'Delivery partner';
    if (decision === 'REJECT' || decision === 'SUSPEND') {
      const entered = window.prompt(`${label} ko ${decision.toLowerCase()} karne ka reason likhein:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`${label} ke liye ${decision.toLowerCase()} confirm karein?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/deliveries/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${label}: ${decision} ho gaya.`);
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
        <h2 className="text-xl font-bold text-stone-900">Delivery partners</h2>
        <p className="mt-1 text-sm text-stone-600">Rider KYC verify karke approve, reject ya suspend karein.</p>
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
            className="w-48"
            value={approvalStatus}
            onChange={(event) => {
              setApprovalStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All approvals</option>
            <option value="PENDING">Pending</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="SUSPENDED">Suspended</option>
          </Select>
          <Input
            className="w-56 flex-1"
            placeholder="Name, email, phone ya vehicle number"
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

        <ListError error={error} onRetry={() => void load()} />
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Delivery applications load ho rahe hain..." />
        ) : (
          <div className="space-y-3">
            {(data?.items ?? []).map((row) => (
              <div key={String(row.id)} className="rounded-xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-stone-900">{row.user?.name ?? 'Rider'}</h3>
                      <Badge tone={approvalTone(row.approvalStatus)}>{row.approvalStatus}</Badge>
                      <Badge tone={row.isOnline ? 'green' : 'neutral'}>{row.isOnline ? 'ONLINE' : 'OFFLINE'}</Badge>
                    </div>
                    <p className="text-sm text-stone-600">
                      {row.user?.email} · {row.user?.phone}
                    </p>
                    <p className="text-xs text-stone-500">
                      Vehicle: {row.vehicleType ?? '—'} {row.vehicleNumber ? `(${row.vehicleNumber})` : ''} · Rating:{' '}
                      {Number(row.ratingAverage ?? 0).toFixed(1)} · Deliveries: {row.totalDeliveries ?? 0}
                    </p>
                    <p className="text-xs text-stone-500">
                      License: {row.licenseNumber ?? '—'} · Docs:{' '}
                      {[row.hasLicense ? 'License' : null, row.hasGovtId ? 'Govt ID' : null, row.hasPayoutDetails ? 'Payout' : null]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </p>
                    {row.rejectionReason && (
                      <p className="text-xs text-red-600">Rejection reason: {row.rejectionReason}</p>
                    )}
                    {row.suspensionReason && (
                      <p className="text-xs text-red-600">Suspension reason: {row.suspensionReason}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {row.approvalStatus !== 'APPROVED' && row.approvalStatus !== 'SUSPENDED' && (
                      <Button size="sm" loading={busyId === row.id} onClick={() => void decide(row, 'APPROVE')}>
                        Approve
                      </Button>
                    )}
                    {row.approvalStatus === 'PENDING' && (
                      <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'REJECT')}>
                        Reject
                      </Button>
                    )}
                    {row.approvalStatus === 'APPROVED' && (
                      <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'SUSPEND')}>
                        Suspend
                      </Button>
                    )}
                    {row.approvalStatus === 'SUSPENDED' && (
                      <Button size="sm" variant="outline" loading={busyId === row.id} onClick={() => void decide(row, 'REINSTATE')}>
                        Reinstate
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="py-8 text-center text-sm text-stone-500">Is filter mein koi delivery partner nahi mila.</p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}

// ── Dishes ──────────────────────────────────────────────────────────────────

export function DishesTab() {
  const [data, setData] = useState<Paginated<AnyRecord> | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('PENDING_APPROVAL');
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
      setData(await api.get<Paginated<AnyRecord>>(`/admin/dishes?${params.toString()}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, status, appliedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (row: AnyRecord, decision: 'APPROVE' | 'REJECT' | 'OUT_OF_STOCK' | 'ARCHIVE') => {
    let reason: string | undefined;
    if (decision === 'REJECT') {
      const entered = window.prompt(`${row.name} reject karne ka reason likhein:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`${row.name}: ${decision.toLowerCase().replace(/_/g, ' ')} confirm karein?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/dishes/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${row.name}: ${decision} ho gaya.`);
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
        <h2 className="text-xl font-bold text-stone-900">Dishes</h2>
        <p className="mt-1 text-sm text-stone-600">Seller dishes approve karein, out-of-stock mark karein ya archive karein.</p>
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
            className="w-48"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            <option value="PENDING_APPROVAL">Pending approval</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="OUT_OF_STOCK">Out of stock</option>
            <option value="ARCHIVED">Archived</option>
          </Select>
          <Input
            className="w-56 flex-1"
            placeholder="Dish name ya description search karein"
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

        <ListError error={error} onRetry={() => void load()} />
        {info && <Alert tone="success">{info}</Alert>}

        {loading && !data ? (
          <Spinner label="Dishes load ho rahe hain..." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {(data?.items ?? []).map((row) => (
              <div key={String(row.id)} className="flex gap-3 rounded-xl border border-stone-200 p-3">
                {row.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={row.imageUrl}
                    alt={row.name}
                    className="h-20 w-20 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-xs text-stone-400">
                    No photo
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-stone-900">{row.name}</h3>
                    <Badge
                      tone={
                        row.status === 'APPROVED'
                          ? 'green'
                          : row.status === 'PENDING_APPROVAL'
                            ? 'amber'
                            : row.status === 'OUT_OF_STOCK'
                              ? 'blue'
                              : 'red'
                      }
                    >
                      {String(row.status).replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="text-xs text-stone-500">
                    {row.seller?.kitchenName} · {row.seller?.areaName} · {row.foodType} · {row.category}
                  </p>
                  <p className="text-sm font-semibold text-stone-900">{formatINR(row.price)}</p>
                  {row.description && <p className="line-clamp-2 text-xs text-stone-500">{row.description}</p>}
                  {row.rejectionReason && (
                    <p className="text-xs text-red-600">Rejection reason: {row.rejectionReason}</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(row.status === 'PENDING_APPROVAL' ||
                      row.status === 'REJECTED' ||
                      row.status === 'OUT_OF_STOCK' ||
                      row.status === 'ARCHIVED') && (
                      <Button size="sm" loading={busyId === row.id} onClick={() => void decide(row, 'APPROVE')}>
                        Approve
                      </Button>
                    )}
                    {(row.status === 'PENDING_APPROVAL' || row.status === 'APPROVED') && (
                      <Button
                        size="sm"
                        variant="danger"
                        loading={busyId === row.id}
                        onClick={() => void decide(row, 'REJECT')}
                      >
                        Reject
                      </Button>
                    )}
                    {row.status === 'APPROVED' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === row.id}
                          onClick={() => void decide(row, 'OUT_OF_STOCK')}
                        >
                          Out of stock
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busyId === row.id}
                          onClick={() => void decide(row, 'ARCHIVE')}
                        >
                          Archive
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
            {(data?.items ?? []).length === 0 && (
              <p className="col-span-full py-8 text-center text-sm text-stone-500">
                Is filter mein koi dish nahi mili.
              </p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}
