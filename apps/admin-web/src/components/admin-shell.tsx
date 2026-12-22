'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BadgeIndianRupee,
  Bike,
  ClipboardList,
  FileText,
  LogOut,
  Settings,
  ShieldCheck,
  Store,
  Ticket,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Logo,
  postAuthPath,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import { OverviewTab } from './overview-tab';
import { TermsTab } from './terms-tab';
import { UsersTab, SellersTab, DeliveriesTab, DishesTab } from './directory-tabs';
import { OrdersTab, CouponsTab, PayoutsTab, SettingsTab } from './operations-tabs';

type TabId =
  | 'overview'
  | 'terms'
  | 'users'
  | 'sellers'
  | 'deliveries'
  | 'dishes'
  | 'orders'
  | 'coupons'
  | 'payouts'
  | 'settings';

const TABS: { id: TabId; label: string; icon: typeof ClipboardList }[] = [
  { id: 'overview', label: 'Overview', icon: ClipboardList },
  { id: 'terms', label: 'Terms & Conditions', icon: FileText },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'sellers', label: 'Sellers / Kitchens', icon: Store },
  { id: 'deliveries', label: 'Delivery partners', icon: Bike },
  { id: 'dishes', label: 'Dishes', icon: UtensilsCrossed },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'coupons', label: 'Coupons', icon: Ticket },
  { id: 'payouts', label: 'Payouts', icon: BadgeIndianRupee },
  { id: 'settings', label: 'Platform settings', icon: Settings },
];

export function AdminShell() {
  const router = useRouter();
  const { user, nextStep, logout } = useAuth();
  const [tab, setTab] = useState<TabId>('overview');

  useEffect(() => {
    if (nextStep === 'VERIFY_MOBILE' || nextStep === 'VERIFY_EMAIL') {
      router.replace(postAuthPath(nextStep, user?.email ?? undefined));
    } else if (nextStep === 'ACCEPT_TERMS') {
      router.replace('/terms');
    }
  }, [nextStep, router, user?.email]);

  if (nextStep === 'VERIFY_MOBILE' || nextStep === 'VERIFY_EMAIL') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
        <Card className="max-w-md p-8 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-orange-600" />
          <h1 className="mt-4 text-lg font-bold text-stone-900">Verification pending</h1>
          <p className="mt-2 text-sm text-stone-600">
            Please verify your {nextStep === 'VERIFY_MOBILE' ? 'mobile number' : 'email'} before using the admin dashboard.
          </p>
          <Link href={postAuthPath(nextStep, user?.email ?? undefined)} className="mt-5 inline-block">
            <Button>Verify now</Button>
          </Link>
        </Card>
      </main>
    );
  }

  if (nextStep === 'ACCEPT_TERMS') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-stone-50 p-4">
        <Card className="max-w-md p-8 text-center">
          <FileText className="mx-auto h-10 w-10 text-orange-600" />
          <h1 className="mt-4 text-lg font-bold text-stone-900">Admin Terms &amp; Conditions</h1>
          <p className="mt-2 text-sm text-stone-600">
            You must accept the Admin Terms &amp; Conditions before the dashboard opens.
          </p>
          <Link href="/terms" className="mt-5 inline-block">
            <Button>Accept Terms &amp; Conditions</Button>
          </Link>
        </Card>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/">
              <Logo />
            </Link>
            <Badge tone="amber">Admin</Badge>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-stone-900">{user?.name ?? 'Admin'}</p>
              <p className="text-xs text-stone-500">{user?.email ?? user?.phone ?? ''}</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await logout();
                router.replace('/login');
              }}
            >
              <LogOut className="h-4 w-4" /> Logout
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-5">
        <nav className="mb-5 flex gap-1.5 overflow-x-auto rounded-2xl border border-stone-200 bg-white p-1.5 shadow-sm">
          {TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <main className="pb-10">
          {tab === 'overview' && <OverviewTab />}
          {tab === 'terms' && <TermsTab />}
          {tab === 'users' && <UsersTab />}
          {tab === 'sellers' && <SellersTab />}
          {tab === 'deliveries' && <DeliveriesTab />}
          {tab === 'dishes' && <DishesTab />}
          {tab === 'orders' && <OrdersTab />}
          {tab === 'coupons' && <CouponsTab />}
          {tab === 'payouts' && <PayoutsTab />}
          {tab === 'settings' && <SettingsTab />}
        </main>
      </div>
    </div>
  );
}
