import Link from 'next/link';
import {
  BadgeCheck,
  Bike,
  FileText,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Store,
  TicketPercent,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { Logo } from '@ghar-ka-khana/web-kit';

const FEATURES = [
  {
    icon: FileText,
    title: 'Terms & Conditions manager',
    text: 'Customer, seller aur delivery partner ke liye T&C content aur version admin yahan se control karta hai.',
  },
  {
    icon: Store,
    title: 'Seller approvals',
    text: 'Kitchen KYC verify karein, approve/reject/suspend karein aur dishes moderation karein.',
  },
  {
    icon: Bike,
    title: 'Delivery partners',
    text: 'Rider KYC, license aur payout details verify karke approve ya suspend karein.',
  },
  {
    icon: Users,
    title: 'Users & operations',
    text: 'Users, orders, coupons, payouts aur platform settings sab ek dashboard me.',
  },
];

export default function AdminLandingPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-stone-900 via-stone-900 to-orange-950 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <div className="rounded-xl bg-white px-3 py-1.5">
          <Logo />
        </div>
        <Link
          href="/login"
          className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"
        >
          <ShieldCheck className="h-4 w-4" /> Admin login
        </Link>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 md:grid-cols-2 md:pt-16">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-orange-500/10 px-3 py-1 text-xs font-semibold text-orange-200">
            <LayoutDashboard className="h-3.5 w-3.5" /> Master control center
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-balance md:text-5xl">
            Ghar Ka Khana <span className="text-orange-400">Admin Dashboard</span>
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-300">
            Platform ke sabhi roles — customer, home chef (seller), delivery partner aur admin — ke liye
            Terms &amp; Conditions customize karein, naye versions publish karein, aur poora operation
            control karein.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-orange-600 px-6 text-base font-semibold text-white shadow-sm transition hover:bg-orange-700"
            >
              <ShieldCheck className="h-5 w-5" /> Login to admin panel
            </Link>
          </div>
          <p className="mt-4 text-xs text-stone-400">
            Authorized ADMIN / SUPER_ADMIN accounts only. Admin account seed script se banaya jata hai.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-white/10 bg-white/5 p-5 shadow-sm backdrop-blur"
            >
              <feature.icon className="h-6 w-6 text-orange-400" />
              <h3 className="mt-3 font-semibold text-white">{feature.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-stone-300">{feature.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-white/10 py-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 text-xs text-stone-400">
          <span className="inline-flex items-center gap-1.5">
            <BadgeCheck className="h-4 w-4 text-orange-400" /> KYC approvals
          </span>
          <span className="inline-flex items-center gap-1.5">
            <UtensilsCrossed className="h-4 w-4 text-orange-400" /> Dish moderation
          </span>
          <span className="inline-flex items-center gap-1.5">
            <TicketPercent className="h-4 w-4 text-orange-400" /> Coupons &amp; payouts
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Settings className="h-4 w-4 text-orange-400" /> Platform settings
          </span>
          <span>© {new Date().getFullYear()} Ghar Ka Khana</span>
        </div>
      </section>
    </main>
  );
}
