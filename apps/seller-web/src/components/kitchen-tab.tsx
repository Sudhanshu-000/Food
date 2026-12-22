'use client';

import { useState } from 'react';
import {
  BadgeIndianRupee,
  Clock,
  MapPin,
  Power,
  ShieldCheck,
  Star,
  Store,
  Wallet,
} from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  api,
  errorMessage,
  formatINR,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import type { SellerProfileLite } from './types';

export function KitchenTab({ profile }: { profile: SellerProfileLite }) {
  const { me, refreshMe } = useAuth();
  const [status, setStatus] = useState(profile.kitchenStatus);
  const [updating, setUpdating] = useState<'ONLINE' | 'OFFLINE' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const setKitchenStatus = async (next: 'ONLINE' | 'OFFLINE') => {
    setError(null);
    setNotice(null);
    setUpdating(next);
    try {
      const response = await api.patch<{ kitchenStatus: 'ONLINE' | 'OFFLINE' }>(
        '/sellers/me/kitchen-status',
        { kitchenStatus: next },
      );
      setStatus(response.kitchenStatus);
      setNotice(
        next === 'ONLINE'
          ? 'Kitchen ONLINE hai — 2 KM radius ke customers ko aapke approved dishes dikh rahe hain.'
          : 'Kitchen OFFLINE hai — customers ko nahi dikhega. Wapas ONLINE karna ho to button dabayein.',
      );
      await refreshMe();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUpdating(null);
    }
  };

  return (
    <div className="space-y-5">
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone={status === 'ONLINE' ? 'success' : 'warning'}>{notice}</Alert>}

      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                status === 'ONLINE' ? 'bg-emerald-100 text-emerald-700' : 'bg-stone-100 text-stone-600'
              }`}
            >
              <Power className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-stone-900">Kitchen status</h2>
              <p className="mt-1 text-sm text-stone-600">
                {status === 'ONLINE'
                  ? 'LIVE — customers aapki kitchen dekh sakte hain (approved dishes ke saath).'
                  : 'OFFLINE — naye orders nahi milenge jab tak ONLINE nahi karte.'}
              </p>
              <div className="mt-2">
                <Badge tone={status === 'ONLINE' ? 'green' : 'amber'}>{status}</Badge>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button
              variant={status === 'ONLINE' ? 'outline' : 'primary'}
              loading={updating === 'ONLINE'}
              disabled={status === 'ONLINE'}
              onClick={() => void setKitchenStatus('ONLINE')}
            >
              <Power className="h-4 w-4" /> Go ONLINE
            </Button>
            <Button
              variant={status === 'OFFLINE' ? 'outline' : 'danger'}
              loading={updating === 'OFFLINE'}
              disabled={status === 'OFFLINE'}
              onClick={() => void setKitchenStatus('OFFLINE')}
            >
              Go OFFLINE
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <h2 className="flex items-center gap-2 font-semibold text-stone-900">
            <Store className="h-5 w-5 text-orange-600" /> Kitchen profile
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-stone-500">Kitchen name</dt>
              <dd className="font-medium text-stone-900">{profile.kitchenName}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-stone-500">Owner</dt>
              <dd className="font-medium text-stone-900">{profile.ownerDisplayName}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-stone-500">Private address (never shown to customers)</dt>
              <dd className="mt-0.5 flex items-start gap-1.5 font-medium text-stone-900">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <span>
                  {profile.addressLine1}
                  {profile.addressLine2 ? `, ${profile.addressLine2}` : ''}, {profile.areaName},{' '}
                  {profile.city}, {profile.state} — {profile.pincode}
                </span>
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Prep time</dt>
                <dd className="flex items-center gap-1 font-medium text-stone-900">
                  <Clock className="h-4 w-4 text-stone-400" /> {profile.prepTimeMinutes} min
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Hours</dt>
                <dd className="font-medium text-stone-900">
                  {profile.opensAt && profile.closesAt ? `${profile.opensAt} – ${profile.closesAt}` : 'Not set'}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Rating</dt>
                <dd className="flex items-center gap-1 font-medium text-stone-900">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                  {Number(profile.ratingAverage || 0).toFixed(1)} ({profile.ratingCount})
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Total orders</dt>
                <dd className="font-medium text-stone-900">{profile.totalOrders}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Commission</dt>
                <dd className="font-medium text-stone-900">
                  {profile.commissionRatePercent !== null && profile.commissionRatePercent !== undefined
                    ? `${Number(profile.commissionRatePercent)}%`
                    : 'Platform default'}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-stone-500">Daily order limit</dt>
                <dd className="font-medium text-stone-900">{profile.dailyOrderLimit ?? 'No limit'}</dd>
              </div>
            </div>
          </dl>
          {profile.kitchenPhotoUrl && (
            <div className="mt-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={profile.kitchenPhotoUrl}
                alt="Kitchen"
                className="h-40 w-full rounded-xl object-cover"
              />
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-semibold text-stone-900">
              <Wallet className="h-5 w-5 text-orange-600" /> Wallet balance
            </h2>
            <p className="mt-3 text-3xl font-bold text-stone-900">
              {formatINR(me?.wallet?.balance ?? 0)}
            </p>
            <p className="mt-1 text-xs text-stone-500">
              Order delivered hone ke baad seller earning wallet mein credit hoti hai. Payout requests
              mobile app / admin support se process hoti hain.
            </p>
          </Card>

          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-semibold text-stone-900">
              <ShieldCheck className="h-5 w-5 text-orange-600" /> Trust & safety
            </h2>
            <ul className="mt-3 space-y-2 text-sm text-stone-600">
              <li className="flex items-start gap-2">
                <BadgeIndianRupee className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                Har order ka payment, commission aur settlement backend ledger mein record hota hai.
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                Customer ko aapka exact address kabhi nahi dikhta — sirf area aur distance.
              </li>
              <li className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                Naye dishes admin approval ke baad hi customers ko dikhte hain.
              </li>
            </ul>
            <Alert tone="info" className="mt-4">
              Kitchen photo, hygiene aur ID verify admin approval ke waqt check ki jaati hai.
            </Alert>
          </Card>
        </div>
      </div>
    </div>
  );
}
