'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { LogOut, MapPin, ReceiptText, UserRound } from 'lucide-react';
import {
  Alert,
  AuthGuard,
  Badge,
  Button,
  Card,
  Logo,
  cn,
  nextStepLabel,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import { CustomerOnboarding } from '@/components/customer-onboarding';
import { KitchensTab } from '@/components/kitchens-tab';
import { OrdersTab } from '@/components/orders-tab';
import { ProfileTab } from '@/components/profile-tab';

type Tab = 'kitchens' | 'orders' | 'profile';

const TABS: Array<{ id: Tab; label: string; icon: typeof MapPin }> = [
  { id: 'kitchens', label: 'Nearby kitchens', icon: MapPin },
  { id: 'orders', label: 'My orders', icon: ReceiptText },
  { id: 'profile', label: 'Profile', icon: UserRound },
];

function DashboardShell() {
  const router = useRouter();
  const { user, nextStep, logout } = useAuth();
  const [tab, setTab] = useState<Tab>('kitchens');
  const [orderRefreshKey, setOrderRefreshKey] = useState(0);

  useEffect(() => {
    if (nextStep === 'ACCEPT_TERMS') router.replace('/terms');
  }, [nextStep, router]);

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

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
                {user?.name ?? 'Customer'}
              </p>
              <p className="text-xs text-stone-500">{user?.email ?? user?.phone}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleLogout}>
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
              Aage badhne ke liye customer Terms &amp; Conditions accept karna zaroori hai.
            </p>
            <Link href="/terms" className="mt-4 inline-block">
              <Button>Open Terms &amp; Conditions</Button>
            </Link>
          </Card>
        ) : nextStep === 'COMPLETE_CUSTOMER_PROFILE' ? (
          <CustomerOnboarding />
        ) : (
          <>
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-stone-900">
              Namaste, {user?.name?.split(' ')[0] ?? 'ji'} 👋
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Aapke 2 KM radius ke home kitchens — fresh, hygienic aur ghar jaisa khana.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {user?.phoneVerified ? (
              <Badge tone="green">Mobile verified</Badge>
            ) : (
              <Badge tone="amber">Mobile pending</Badge>
            )}
            {user?.emailVerified ? (
              <Badge tone="green">Email verified</Badge>
            ) : (
              <Badge tone="amber">Email pending</Badge>
            )}
          </div>
        </div>

        {nextStep && nextStep !== 'DONE' && (
          <Alert tone="warning" title="Account setup pending" className="mb-5">
            {nextStepLabel(nextStep)}.{' '}
            {nextStep === 'VERIFY_MOBILE' || nextStep === 'VERIFY_EMAIL' ? (
              <Link href={`/verify?step=${nextStep}`} className="font-semibold underline">
                Verify now
              </Link>
            ) : (
              'Mobile app / seller dashboard se profile complete karein.'
            )}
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

        {tab === 'kitchens' && (
          <KitchensTab
            onOrderPlaced={() => {
              setOrderRefreshKey((value) => value + 1);
              setTab('orders');
            }}
          />
        )}
        {tab === 'orders' && <OrdersTab refreshKey={orderRefreshKey} />}
        {tab === 'profile' && <ProfileTab />}
          </>
        )}
      </main>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AuthGuard role="CUSTOMER">
      <DashboardShell />
    </AuthGuard>
  );
}
