'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Search, UserCheck, UserX, Pencil } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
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
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'CUSTOMER',
    status: 'ACTIVE',
    emailVerified: true,
    phoneVerified: true,
  });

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
          ? `Suspend ${row.name ?? row.email}? All active sessions will be revoked.`
          : `Activate ${row.name ?? row.email} again?`,
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.patch(`/admin/users/${row.id}`, { status: nextStatus });
      setInfo(`${row.name ?? row.email} is now ${nextStatus}.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = async (row: AnyRecord) => {
    const newPassword = window.prompt(
      `New password for ${row.name ?? row.email} (min 8 characters, uppercase/lowercase/number/special):`,
    );
    if (!newPassword) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/users/${row.id}/reset-password`, { newPassword });
      setInfo(`Password reset for ${row.name ?? row.email}.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      password: '',
      role: 'CUSTOMER',
      status: 'ACTIVE',
      emailVerified: true,
      phoneVerified: true,
    });
    setFormError(null);
    setShowForm(true);
  };

  const openEditForm = (row: AnyRecord) => {
    setEditingId(String(row.id));
    setForm({
      name: String(row.name ?? ''),
      email: String(row.email ?? ''),
      phone: String(row.phone ?? '').replace(/^\+91/, ''),
      password: '',
      role: String(row.role ?? 'CUSTOMER'),
      status: String(row.status ?? 'ACTIVE'),
      emailVerified: Boolean(row.emailVerifiedAt),
      phoneVerified: Boolean(row.phoneVerifiedAt),
    });
    setFormError(null);
    setShowForm(true);
  };

  const generatePassword = () => {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const special = '!@#$%&*';
    const all = letters + digits + special;
    const bytes = new Uint32Array(16);
    window.crypto.getRandomValues(bytes);
    const chars = [
      'ABCDEFGH'[bytes[0] % 8],
      'abcdefgh'[bytes[1] % 8],
      digits[bytes[2] % digits.length],
      special[bytes[3] % special.length],
    ];
    for (let i = 4; i < bytes.length; i += 1) chars.push(all[bytes[i] % all.length]);
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const j = bytes[i] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    setForm((prev) => ({ ...prev, password: chars.join('') }));
  };

  const submitUserForm = async () => {
    setFormError(null);
    setInfo(null);
    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const phone = form.phone.replace(/\D/g, '').slice(-10);
    if (name.length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFormError('Enter a valid email address.');
      return;
    }
    if (!/^\d{10}$/.test(phone)) {
      setFormError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (!editingId && form.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }
    setFormBusy(true);
    try {
      if (editingId) {
        await api.patch(`/admin/users/${editingId}`, { name, email, phone, status: form.status });
        setInfo(`User ${email} updated.`);
      } else {
        await api.post('/admin/users', {
          name,
          email,
          phone,
          password: form.password,
          role: form.role,
          status: form.status,
          emailVerified: form.emailVerified,
          phoneVerified: form.phoneVerified,
        });
        setInfo(`User ${email} created (${form.role}).`);
      }
      setShowForm(false);
      setEditingId(null);
      if (page === 1) {
        await load();
      } else {
        setPage(1);
      }
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setFormBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Users</h2>
          <p className="mt-1 text-sm text-stone-600">Search accounts of all roles, add or edit users, suspend/activate accounts, and reset passwords.</p>
        </div>
        <Button
          variant={showForm ? 'ghost' : 'outline'}
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              setEditingId(null);
            } else {
              openCreateForm();
            }
          }}
        >
          <Plus className="h-4 w-4" /> {showForm ? 'Close form' : 'Add user'}
        </Button>
      </div>

      {showForm && (
        <Card className="space-y-4 p-4">
          <div>
            <h3 className="text-base font-semibold text-stone-900">
              {editingId ? 'Edit user details' : 'Add new user'}
            </h3>
            <p className="mt-0.5 text-xs text-stone-500">
              {editingId
                ? "Update the user's name, contact details, or account status. Role cannot be changed here."
                : 'Create an account with full details. The user can log in immediately using the email or mobile number and password.'}
            </p>
          </div>
          {formError && <Alert tone="error">{formError}</Alert>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Full name" htmlFor="admin-user-name">
              <Input
                id="admin-user-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                placeholder="e.g. Priya Sharma"
              />
            </Field>
            <Field label="Email address" htmlFor="admin-user-email">
              <Input
                id="admin-user-email"
                type="email"
                value={form.email}
                onChange={(event) => setForm((prev) => ({ ...prev, email: event.target.value }))}
                placeholder="user@example.com"
              />
            </Field>
            <Field label="Mobile number (10 digits)" htmlFor="admin-user-phone">
              <Input
                id="admin-user-phone"
                inputMode="numeric"
                value={form.phone}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, phone: event.target.value.replace(/\D/g, '').slice(0, 10) }))
                }
                placeholder="9876543210"
              />
            </Field>
            {!editingId && (
              <Field label="Role" htmlFor="admin-user-role">
                <Select
                  id="admin-user-role"
                  value={form.role}
                  onChange={(event) => setForm((prev) => ({ ...prev, role: event.target.value }))}
                >
                  <option value="CUSTOMER">Customer</option>
                  <option value="SELLER">Seller (home chef)</option>
                  <option value="DELIVERY_PARTNER">Delivery partner</option>
                  <option value="ADMIN">Admin</option>
                </Select>
              </Field>
            )}
            <Field label="Account status" htmlFor="admin-user-status">
              <Select
                id="admin-user-status"
                value={form.status}
                onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}
              >
                <option value="ACTIVE">Active</option>
                <option value="PENDING_VERIFICATION">Pending verification</option>
                <option value="PENDING_APPROVAL">Pending approval</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="REJECTED">Rejected</option>
                <option value="DELETED">Deleted</option>
              </Select>
            </Field>
            {!editingId && (
              <Field
                label="Temporary password"
                htmlFor="admin-user-password"
                hint="Min 8 characters with uppercase, lowercase, number, and special character."
              >
                <div className="flex gap-2">
                  <Input
                    id="admin-user-password"
                    value={form.password}
                    onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                    placeholder="Strong password"
                  />
                  <Button type="button" variant="outline" onClick={generatePassword}>
                    Generate
                  </Button>
                </div>
              </Field>
            )}
          </div>
          {!editingId && (
            <div className="flex flex-wrap gap-5 text-sm text-stone-700">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.emailVerified}
                  onChange={(event) => setForm((prev) => ({ ...prev, emailVerified: event.target.checked }))}
                />
                Email already verified
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.phoneVerified}
                  onChange={(event) => setForm((prev) => ({ ...prev, phoneVerified: event.target.checked }))}
                />
                Mobile already verified
              </label>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button loading={formBusy} onClick={() => void submitUserForm()}>
              {editingId ? 'Save changes' : 'Create user'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
                setFormError(null);
              }}
            >
              Cancel
            </Button>
          </div>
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
            placeholder="Search by name, email, or phone"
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
          <Spinner label="Loading users..." />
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
                        <Button size="sm" variant="ghost" onClick={() => openEditForm(row)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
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
                      No users found.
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
      const entered = window.prompt(`Enter a reason to ${decision.toLowerCase()} ${row.kitchenName}:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`Confirm ${decision.toLowerCase()} for ${row.kitchenName}?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/sellers/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${row.kitchenName}: ${decision} completed.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const setKitchenStatus = async (row: AnyRecord, kitchenStatus: 'ONLINE' | 'OFFLINE') => {
    if (!window.confirm(`Switch ${row.kitchenName} ${kitchenStatus.toLowerCase()}?`)) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.patch(`/admin/sellers/${row.id}/kitchen-status`, { kitchenStatus });
      setInfo(`${row.kitchenName} is now ${kitchenStatus}.`);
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
        <p className="mt-1 text-sm text-stone-600">Verify KYC and approve, reject, or suspend kitchens.</p>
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
            placeholder="Kitchen, owner, area, email, or phone"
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
          <Spinner label="Loading seller applications..." />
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
                      FSSAI: {row.fssaiNumber ?? 'Not provided'} · Prep: {row.prepTimeMinutes ?? 0} min · Daily limit:{' '}
                      {row.dailyOrderLimit ?? 'No limit'}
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
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === row.id}
                          onClick={() => void setKitchenStatus(row, row.kitchenStatus === 'ONLINE' ? 'OFFLINE' : 'ONLINE')}
                        >
                          {row.kitchenStatus === 'ONLINE' ? 'Switch offline' : 'Switch online'}
                        </Button>
                        <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'SUSPEND')}>
                          Suspend
                        </Button>
                      </>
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
              <p className="py-8 text-center text-sm text-stone-500">No sellers found for this filter.</p>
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
      const entered = window.prompt(`Enter a reason to ${decision.toLowerCase()} ${label}:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`Confirm ${decision.toLowerCase()} for ${label}?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/deliveries/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${label}: ${decision} completed.`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const setOnlineStatus = async (row: AnyRecord, isOnline: boolean) => {
    const label = row.user?.name ?? row.user?.phone ?? 'Delivery partner';
    if (!window.confirm(`Mark ${label} ${isOnline ? 'online' : 'offline'}?`)) return;
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.patch(`/admin/deliveries/${row.id}/online-status`, { isOnline });
      setInfo(`${label} is now ${isOnline ? 'ONLINE' : 'OFFLINE'}.`);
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
        <p className="mt-1 text-sm text-stone-600">Verify rider KYC and approve, reject, or suspend.</p>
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
            placeholder="Search by name, email, phone, or vehicle number"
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
          <Spinner label="Loading delivery applications..." />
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
                      License: {row.licenseNumber ?? 'Encrypted'} · Docs:{' '}
                      {[row.hasLicense ? 'License' : null, row.hasGovtId ? 'Govt ID' : null, row.hasPayoutDetails ? 'Payout' : null]
                        .filter(Boolean)
                        .join(', ') || 'Not provided'}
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
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          loading={busyId === row.id}
                          onClick={() => void setOnlineStatus(row, !row.isOnline)}
                        >
                          {row.isOnline ? 'Set offline' : 'Set online'}
                        </Button>
                        <Button size="sm" variant="danger" loading={busyId === row.id} onClick={() => void decide(row, 'SUSPEND')}>
                          Suspend
                        </Button>
                      </>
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
              <p className="py-8 text-center text-sm text-stone-500">No delivery partners found for this filter.</p>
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
      const entered = window.prompt(`Enter a reason to reject ${row.name}:`);
      if (!entered || entered.trim().length < 3) return;
      reason = entered.trim();
    } else if (!window.confirm(`Confirm ${decision.toLowerCase().replace(/_/g, ' ')} for ${row.name}?`)) {
      return;
    }
    setBusyId(row.id);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/admin/dishes/${row.id}/decision`, { decision, ...(reason ? { reason } : {}) });
      setInfo(`${row.name}: ${decision} completed.`);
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
        <p className="mt-1 text-sm text-stone-600">Approve seller dishes, mark them out of stock, or archive them.</p>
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
            placeholder="Search by dish name or description"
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
          <Spinner label="Loading dishes..." />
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
                No dishes found for this filter.
              </p>
            )}
          </div>
        )}
        <Pager meta={data?.meta} onPage={setPage} />
      </Card>
    </div>
  );
}
