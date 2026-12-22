'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BadgeCheck,
  ChefHat,
  Clock,
  ListOrdered,
  LogOut,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Alert,
  AuthGuard,
  Badge,
  Button,
  Card,
  Logo,
  Spinner,
  cn,
  nextStepLabel,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import { KycForm } from '@/components/kyc-form';
import { KitchenTab } from '@/components/kitchen-tab';
import { SellerMenu } from '@/components/seller-menu';
import { SellerOrders } from '@/components/seller-orders';
import type { SellerProfileLite } from '@/components/types';

type Tab = 'orders' | 'menu' | 'kitchen';

const TABS: Array<{ id: Tab; label: string; icon: typeof ListOrdered }> = [
  { id: 'orders', label: 'Orders', icon: ListOrdered },
  { id: 'menu', label: 'Menu & dishes', icon: UtensilsCrossed },
  { id: 'kitchen', label: 'Kitchen', icon: ChefHat },
];

function SellerDashboardShell() {
  const router = useRouter();
  const { user, me, nextStep, refreshMe, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('orders');
  const [refreshing, setRefreshing] = useState(false);

  const profile = (me?.profiles.seller as unknown as SellerProfileLite | null) ?? null;

  useEffect(() => {
    if (nextStep === 'ACCEPT_TERMS') router.replace('/terms');
  }, [nextStep, router]);

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  const verificationStep =
    nextStep === 'VERIFY_MOBILE' || nextStep === 'VERIFY_EMAIL'
      ? nextStep
      : !user?.phoneVerified
        ? 'VERIFY_MOBILE'
        : !user?.emailVerified
          ? 'VERIFY_EMAIL'
          : null;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshMe();
    } finally {
      setRefreshing(false);
    }
  };

  const approved = profile?.approvalStatus === 'APPROVED';
  const pendingApproval = profile?.approvalStatus === 'PENDING';
  const rejected = profile?.approvalStatus === 'REJECTED';
  const suspended = profile?.approvalStatus === 'SUSPENDED';

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold leading-tight text-stone-900">
                {profile?.kitchenName ?? user?.name ?? 'Home Chef'}
              </p>
              <p className="text-xs text-stone-500">{user?.email ?? user?.phone}</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-4 w-4" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {nextStep === 'ACCEPT_TERMS' ? (
          <Card className="mx-auto max-w-2xl p-6">
            <h1 className="text-xl font-bold text-stone-900">Terms &amp; Conditions accept karein</h1>
            <p className="mt-1 text-sm text-stone-600">
              Kitchen KYC shuru karne se pehle home chef Terms &amp; Conditions accept karna zaroori hai.
            </p>
            <Link href="/terms" className="mt-4 inline-block">
              <Button>Open Terms &amp; Conditions</Button>
            </Link>
          </Card>
        ) : verificationStep ? (
          <Card className="p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-stone-900">{nextStepLabel(verificationStep)}</h1>
                <p className="mt-1 text-sm text-stone-600">
                  Kitchen profile submit karne se pehle email aur mobile dono verify karna zaroori hai.
                </p>
                <Link href={`/verify?step=${verificationStep}`} className="mt-4 inline-block">
                  <Button>Verify now</Button>
                </Link>
              </div>
            </div>
          </Card>
        ) : suspended ? (
          <Card className="p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-stone-900">Kitchen suspended</h1>
                <p className="mt-1 text-sm text-stone-600">
                  Aapka kitchen admin dwara suspend kar diya gaya hai. Details ke liye support se contact
                  karein.
                </p>
              </div>
            </div>
          </Card>
        ) : !profile || rejected ? (
          <div className="space-y-5">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                {rejected ? 'KYC resubmit karein' : 'Apna kitchen profile complete karein'}
              </h1>
              <p className="mt-1 text-sm text-stone-600">
                {nextStepLabel(rejected ? 'COMPLETE_SELLER_PROFILE' : nextStep ?? 'COMPLETE_SELLER_PROFILE')}
              </p>
            </div>
            {rejected && (
              <Alert tone="error" title="Admin ne profile reject ki">
                {(profile as SellerProfileLite | null)?.rejectionReason ||
                  'Details verify karke sahi jaankari aur fresh live photos ke saath dobara submit karein.'}
              </Alert>
            )}
            <KycForm submittingLabel={rejected ? 'Resubmit kitchen for approval' : 'Submit kitchen for admin approval'} />
          </div>
        ) : pendingApproval ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                  Admin approval pending hai
                </h1>
                <p className="mt-1 text-sm text-stone-600">
                  {profile.kitchenName} · {profile.areaName}, {profile.city}
                </p>
              </div>
              <Button variant="outline" onClick={() => void refresh()} loading={refreshing}>
                <RefreshCw className="h-4 w-4" /> Check status
              </Button>
            </div>
            <Alert tone="warning" title="Kitchen abhi live nahi hai">
              Admin aapka KYC verify karega. Approve hone ke baad aap Kitchen tab se status ONLINE karke
              customers ko dikhna shuru karenge. Aapko email/notification bhi milega.
            </Alert>
            <Card className="p-5">
              <h2 className="flex items-center gap-2 font-semibold text-stone-900">
                <BadgeCheck className="h-5 w-5 text-orange-600" /> Submitted profile
              </h2>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Kitchen</dt>
                  <dd className="font-medium text-stone-900">{profile.kitchenName}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Owner</dt>
                  <dd className="font-medium text-stone-900">{profile.ownerDisplayName}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Area</dt>
                  <dd className="font-medium text-stone-900">
                    {profile.areaName}, {profile.city}, {profile.state} — {profile.pincode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Prep time</dt>
                  <dd className="font-medium text-stone-900">{profile.prepTimeMinutes} min</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Govt ID</dt>
                  <dd className="font-medium text-stone-900">{profile.hasGovtId ? 'Submitted' : 'Not provided'}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Approval status</dt>
                  <dd>
                    <Badge tone="amber">PENDING</Badge>
                  </dd>
                </div>
              </dl>
              {profile.kitchenPhotoUrl && (
                <div className="mt-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.kitchenPhotoUrl}
                    alt="Kitchen"
                    className="h-40 w-full rounded-xl object-cover sm:w-64"
                  />
                </div>
              )}
            </Card>
          </div>
        ) : approved ? (
          <>
            <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-stone-900">
                  {profile.kitchenName}
                </h1>
                <p className="mt-1 text-sm text-stone-600">
                  {profile.areaName}, {profile.city} · {profile.prepTimeMinutes} min prep ·{' '}
                  {profile.ratingAverage ? Number(profile.ratingAverage).toFixed(1) : '0.0'}★ ({profile.ratingCount})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="green">Approved</Badge>
                <Badge tone={profile.kitchenStatus === 'ONLINE' ? 'green' : 'amber'}>
                  {profile.kitchenStatus === 'ONLINE' ? 'ONLINE' : 'OFFLINE'}
                </Badge>
              </div>
            </div>

            {nextStep && nextStep !== 'DONE' && (
              <Alert tone="info" className="mb-5">
                {nextStepLabel(nextStep)}
              </Alert>
            )}

            <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-stone-200 bg-white p-1 shadow-sm">
              {TABS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={cn(
                      'inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition',
                      active
                        ? 'bg-orange-600 text-white shadow-sm'
                        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900',
                    )}
                  >
                    <Icon className="h-4 w-4" /> {item.label}
                  </button>
                );
              })}
            </div>

            {tab === 'orders' && <SellerOrders />}
            {tab === 'menu' && <SellerMenu profile={profile} />}
            {tab === 'kitchen' && <KitchenTab profile={profile} />}
          </>
        ) : (
          <Card className="flex flex-col items-center gap-3 p-10 text-center">
            <Clock className="h-8 w-8 text-orange-400" />
            <p className="font-semibold text-stone-900">Profile status load ho raha hai</p>
            <Button variant="outline" onClick={() => void refresh()} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </Card>
        )}
      </main>
    </div>
  );
}

export default function SellerDashboardPage() {
  return (
    <AuthGuard role="SELLER">
      <SellerDashboardShell />
    </AuthGuard>
  );
}
