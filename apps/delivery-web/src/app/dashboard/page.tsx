'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeIndianRupee,
  CheckCircle2,
  Clock,
  LocateFixed,
  LogOut,
  Navigation,
  Power,
  ShieldCheck,
  Star,
  Truck,
  Wallet,
} from 'lucide-react';
import {
  Alert,
  AuthGuard,
  Badge,
  Button,
  Card,
  FullPageLoader,
  Logo,
  Spinner,
  api,
  errorMessage,
  formatINR,
  nextStepLabel,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import { RiderKycForm } from '@/components/kyc-form';
import { RiderOrders } from '@/components/rider-orders';
import type { DeliveryProfileLite, DeliverySummary } from '@/components/types';

type Tab = 'orders' | 'profile';

export default function DeliveryDashboardPage() {
  return (
    <AuthGuard role="DELIVERY_PARTNER">
      <RiderDashboardShell />
    </AuthGuard>
  );
}

function RiderDashboardShell() {
  const { user, me, nextStep, loading, logout, refreshMe } = useAuth();
  const profile = (me?.profiles.delivery as unknown as DeliveryProfileLite | null) ?? null;
  const [tab, setTab] = useState<Tab>('orders');

  if (loading || !user) return <FullPageLoader label="Loading delivery dashboard..." />;

  if (me?.terms && !me.terms.accepted) {
    return (
      <BlockingCard
        title="Accept the delivery partner Terms & Conditions"
        description="You must accept the delivery partner Terms & Conditions before starting rider KYC."
      >
        <Link href="/terms">
          <Button size="lg">Review and accept Terms & Conditions</Button>
        </Link>
      </BlockingCard>
    );
  }

  if (user.status === 'SUSPENDED' || profile?.approvalStatus === 'SUSPENDED') {
    return (
      <BlockingCard
        title="Account suspended"
        description={
          profile?.suspensionReason ||
          'Your delivery partner account has been suspended by an admin. Contact support to resolve this.'
        }
      />
    );
  }

  const rejected = profile?.approvalStatus === 'REJECTED' || nextStep === 'COMPLETE_DELIVERY_PROFILE';

  if (!profile || rejected) {
    return (
      <DashboardFrame onLogout={() => void logout()}>
        <Card className="p-5 sm:p-6">
          <h1 className="text-xl font-bold text-stone-900">
            {rejected ? 'Resubmit your rider KYC' : 'Complete your rider KYC'}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {nextStepLabel(rejected ? 'COMPLETE_DELIVERY_PROFILE' : nextStep ?? 'COMPLETE_DELIVERY_PROFILE')}
          </p>
          {profile?.rejectionReason && (
            <Alert tone="error" className="mt-3">
              Rejection reason: {profile.rejectionReason}
            </Alert>
          )}
        </Card>
        <RiderKycForm />
      </DashboardFrame>
    );
  }

  if (profile.approvalStatus !== 'APPROVED') {
    return (
      <DashboardFrame onLogout={() => void logout()}>
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-6 w-6 text-amber-600" />
            <div>
              <h1 className="text-xl font-bold text-stone-900">Rider profile under review</h1>
              <p className="mt-1 text-sm text-stone-600">
                Your KYC has been submitted. An admin will approve or reject it soon. You can go online and accept
                orders only after approval.
              </p>
              <div className="mt-3">
                <Badge tone="amber">{profile.approvalStatus}</Badge>
              </div>
            </div>
          </div>
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wide text-stone-500">Vehicle</dt>
              <dd className="font-medium text-stone-900">
                {profile.vehicleType} {profile.vehicleNumber ? `· ${profile.vehicleNumber}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-stone-500">Payout details</dt>
              <dd className="font-medium text-stone-900">
                {profile.hasPayoutDetails ? 'Saved' : 'Not added yet'}
              </dd>
            </div>
          </dl>
        </Card>
      </DashboardFrame>
    );
  }

  return (
    <AuthenticatedRiderDashboard
      profile={profile}
      tab={tab}
      setTab={setTab}
      onLogout={() => void logout()}
      refreshMe={refreshMe}
    />
  );
}

function AuthenticatedRiderDashboard({
  profile,
  tab,
  setTab,
  onLogout,
  refreshMe,
}: {
  profile: DeliveryProfileLite;
  tab: Tab;
  setTab: (tab: Tab) => void;
  onLogout: () => void;
  refreshMe: () => Promise<unknown>;
}) {
  const { me, user } = useAuth();
  const [isOnline, setIsOnline] = useState(profile.isOnline);
  const [summary, setSummary] = useState<DeliverySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [locationState, setLocationState] = useState<
    { status: 'idle' | 'ok' | 'error'; message: string }
  >({ status: 'idle', message: 'Location not shared yet' });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      const response = await api.get<DeliverySummary>('/delivery/summary');
      setSummary(response);
      setIsOnline(response.isOnline);
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const pingLocation = useCallback(async () => {
    if (!navigator.geolocation) {
      setLocationState({ status: 'error', message: 'Geolocation is not supported in this browser.' });
      return;
    }
    setLocationState({ status: 'idle', message: 'Getting your current location...' });
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          await api.post('/location/rider/ping', {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyMeters: Math.min(500, Math.max(1, position.coords.accuracy || 10)),
          });
          setLocationState({
            status: 'ok',
            message: `Location shared (${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)})`,
          });
        } catch (err) {
          setLocationState({ status: 'error', message: errorMessage(err) });
        }
      },
      () => {
        setLocationState({
          status: 'error',
          message: 'Location permission denied. Allow location access to receive nearby orders.',
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
    );
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    void pingLocation();
    const timer = setInterval(() => void pingLocation(), 25000);
    return () => clearInterval(timer);
  }, [isOnline, pingLocation]);

  const toggleOnline = async (next: boolean) => {
    setToggling(true);
    setError(null);
    setNotice(null);
    try {
      const response = await api.patch<{ isOnline: boolean }>('/delivery/status', { isOnline: next });
      setIsOnline(response.isOnline);
      setNotice(
        next
          ? 'You are ONLINE. Nearby orders will appear in the Available tab.'
          : 'You are OFFLINE. You will not receive new delivery requests.',
      );
      if (next) void pingLocation();
      await loadSummary();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setToggling(false);
    }
  };

  const tabs = useMemo(
    () => [
      { id: 'orders' as Tab, label: 'Deliveries', icon: Truck },
      { id: 'profile' as Tab, label: 'Profile & earnings', icon: Wallet },
    ],
    [],
  );

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <Badge tone={isOnline ? 'green' : 'amber'}>{isOnline ? 'ONLINE' : 'OFFLINE'}</Badge>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant={isOnline ? 'outline' : 'primary'}
              size="sm"
              loading={toggling && !isOnline}
              disabled={isOnline || toggling}
              onClick={() => void toggleOnline(true)}
            >
              <Power className="h-4 w-4" /> Go ONLINE
            </Button>
            <Button
              variant={isOnline ? 'danger' : 'outline'}
              size="sm"
              loading={toggling && isOnline}
              disabled={!isOnline || toggling}
              onClick={() => void toggleOnline(false)}
            >
              Go OFFLINE
            </Button>
            <Button variant="ghost" size="sm" onClick={onLogout}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 py-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-stone-900">
              {profile.vehicleType} rider{user?.name ? ` · ${user.name}` : ''}
            </h1>
            <p className="text-sm text-stone-600">
              Share location while online so nearby orders within the dispatch radius can be offered to you.
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
              locationState.status === 'ok'
                ? 'bg-emerald-50 text-emerald-700'
                : locationState.status === 'error'
                  ? 'bg-red-50 text-red-700'
                  : 'bg-stone-100 text-stone-600'
            }`}
          >
            <LocateFixed className="h-3.5 w-3.5" /> {locationState.message}
          </div>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}

        {summaryLoading ? (
          <Spinner label="Loading your summary..." />
        ) : summary ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={BadgeIndianRupee}
              label="Today's earnings"
              value={formatINR(summary.todayEarnings)}
              hint={`${summary.todayDelivered} delivered today`}
            />
            <StatCard
              icon={Clock}
              label="Active deliveries"
              value={String(summary.activeOrders)}
              hint="Currently assigned to you"
            />
            <StatCard
              icon={Wallet}
              label="Total earnings"
              value={formatINR(summary.totalEarnings)}
              hint={`${summary.totalDelivered} lifetime deliveries`}
            />
            <StatCard
              icon={Star}
              label="Rating"
              value={Number(summary.ratingAverage || 0).toFixed(1)}
              hint={`${summary.ratingCount} customer ratings`}
            />
          </div>
        ) : null}

        <div className="flex gap-1 rounded-xl border border-stone-200 bg-white p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                tab === item.id ? 'bg-orange-600 text-white' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              <item.icon className="h-4 w-4" /> {item.label}
            </button>
          ))}
        </div>

        {tab === 'orders' ? (
          <RiderOrders isOnline={isOnline} onChanged={loadSummary} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="p-5">
              <h2 className="flex items-center gap-2 font-semibold text-stone-900">
                <Truck className="h-5 w-5 text-orange-600" /> Rider profile
              </h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Vehicle</dt>
                  <dd className="font-medium text-stone-900">
                    {profile.vehicleType} {profile.vehicleNumber ? `· ${profile.vehicleNumber}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Approval status</dt>
                  <dd className="mt-1">
                    <Badge tone="green">{profile.approvalStatus}</Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Payout details</dt>
                  <dd className="font-medium text-stone-900">
                    {profile.hasPayoutDetails ? 'Saved (encrypted)' : 'Not added yet'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Wallet balance</dt>
                  <dd className="font-medium text-stone-900">{formatINR(me?.wallet?.balance ?? 0)}</dd>
                </div>
              </dl>
              {profile.profilePhotoUrl && (
                <div className="mt-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.profilePhotoUrl}
                    alt="Rider profile"
                    className="h-40 w-full rounded-xl object-cover"
                  />
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="flex items-center gap-2 font-semibold text-stone-900">
                <ShieldCheck className="h-5 w-5 text-orange-600" /> Safety and delivery rules
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-stone-600">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  Always collect the 4-digit OTP from the customer before marking an order delivered.
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  For COD orders, collect the exact cash amount shown on the order card.
                </li>
                <li className="flex items-start gap-2">
                  <Navigation className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                  Use the Google Maps button for pickup and drop navigation.
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                  Never share customer addresses or phone numbers with anyone else.
                </li>
              </ul>
              <Button variant="outline" className="mt-4" onClick={() => void refreshMe()}>
                Refresh account
              </Button>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
        <Icon className="h-4 w-4 text-orange-600" /> {label}
      </div>
      <p className="mt-2 text-2xl font-bold text-stone-900">{value}</p>
      <p className="mt-1 text-xs text-stone-500">{hint}</p>
    </Card>
  );
}

function BlockingCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-stone-50 px-4 py-10">
      <Card className="w-full max-w-lg p-7 text-center">
        <h1 className="text-xl font-bold text-stone-900">{title}</h1>
        <p className="mt-2 text-sm text-stone-600">{description}</p>
        {children && <div className="mt-5 flex justify-center">{children}</div>}
      </Card>
    </main>
  );
}

function DashboardFrame({
  children,
  onLogout,
}: {
  children: React.ReactNode;
  onLogout: () => void;
}) {
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Logo />
          <Button variant="ghost" size="sm" onClick={onLogout}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6">{children}</main>
    </div>
  );
}
