'use client';

import { useState } from 'react';
import { BadgeCheck, Mail, Phone, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  formatINR,
  nextStepLabel,
  useAuth,
} from '@ghar-ka-khana/web-kit';

export function ProfileTab() {
  const { user, me, nextStep, refreshMe } = useAuth();
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setBusy(true);
    try {
      await refreshMe();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold text-stone-900">
            <BadgeCheck className="h-5 w-5 text-orange-600" /> Account details
          </h2>
          <Button variant="outline" size="sm" onClick={() => void refresh()} loading={busy}>
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
        </div>

        <dl className="mt-4 space-y-3 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Name</dt>
            <dd className="mt-0.5 font-medium text-stone-900">{user?.name ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Email</dt>
            <dd className="mt-0.5 flex items-center gap-2 font-medium text-stone-900">
              <Mail className="h-4 w-4 text-stone-400" /> {user?.email ?? '—'}
              {user?.emailVerified ? (
                <Badge tone="green">Verified</Badge>
              ) : (
                <Badge tone="amber">Not verified</Badge>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Mobile</dt>
            <dd className="mt-0.5 flex items-center gap-2 font-medium text-stone-900">
              <Phone className="h-4 w-4 text-stone-400" /> {user?.phone ? `+91 ${user.phone}` : '—'}
              {user?.phoneVerified ? (
                <Badge tone="green">Verified</Badge>
              ) : (
                <Badge tone="amber">Not verified</Badge>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Role</dt>
            <dd className="mt-0.5">
              <Badge tone="blue">{user?.role ?? 'CUSTOMER'}</Badge>
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-stone-500">Account status</dt>
            <dd className="mt-0.5 font-medium text-stone-900">{user?.status}</dd>
          </div>
        </dl>
      </Card>

      <div className="space-y-4">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold text-stone-900">
            <Wallet className="h-5 w-5 text-orange-600" /> Wallet
          </h2>
          <p className="mt-3 text-3xl font-bold text-stone-900">
            {formatINR(me?.wallet?.balance ?? 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            Wallet balance order payment, refunds aur cashback ke liye use hota hai.
          </p>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold text-stone-900">
            <ShieldCheck className="h-5 w-5 text-orange-600" /> Account setup
          </h2>
          {nextStep && nextStep !== 'DONE' ? (
            <Alert tone="warning" className="mt-3">
              {nextStepLabel(nextStep)}
            </Alert>
          ) : (
            <Alert tone="success" className="mt-3">
              Aapka account fully verified hai. Happy ordering!
            </Alert>
          )}
          <p className="mt-3 text-xs text-stone-500">
            Password change karna ho to forgot-password flow use karein ya mobile app se change karein.
          </p>
        </Card>
      </div>
    </div>
  );
}
