import Link from 'next/link';
import { BadgeIndianRupee, Camera, CheckCircle2, ChefHat, Clock, MapPin } from 'lucide-react';
import { Logo } from '@ghar-ka-khana/web-kit';

export default function SellerLandingPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50 via-stone-50 to-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-lg px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
          >
            Login
          </Link>
          <Link
            href="/register"
            className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-orange-700"
          >
            Register kitchen
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 md:grid-cols-2 md:pt-16">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3 py-1 text-xs font-semibold text-orange-700">
            <ChefHat className="h-3.5 w-3.5" /> Home chef partner program
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-stone-900 text-balance md:text-5xl">
            Your home-cooked food, <span className="text-orange-600">delivered to people in your area</span>.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
            Sell fresh home-cooked meals every day to customers within your 2 KM radius. We handle orders, payment,
            delivery, and customer support — you just cook.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-orange-600 px-6 text-base font-semibold text-white shadow-sm transition hover:bg-orange-700"
            >
              <ChefHat className="h-5 w-5" /> Start selling
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 text-base font-semibold text-stone-800 transition hover:bg-stone-50"
            >
              Partner login
            </Link>
          </div>
          <p className="mt-4 text-xs text-stone-500">
            Are you a customer? Place orders from the Customer web app or mobile app.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: MapPin,
              title: 'Only 2 KM, zero confusion',
              text: 'You only see customers in your area — delivery is fast and the food stays hot.',
            },
            {
              icon: Camera,
              title: 'Live camera verification',
              text: 'Kitchen, dish, and ID photos only from the live camera — strong trust and hygiene.',
            },
            {
              icon: BadgeIndianRupee,
              title: 'Transparent earnings',
              text: 'Commission, payout, and settlement for every order are clearly visible in the dashboard.',
            },
            {
              icon: Clock,
              title: 'On your schedule',
              text: 'Toggle your kitchen ONLINE/OFFLINE, with full control over accepting or rejecting orders.',
            },
          ].map((feature) => (
            <div key={feature.title} className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
              <feature.icon className="h-6 w-6 text-orange-600" />
              <h3 className="mt-3 font-semibold text-stone-900">{feature.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-stone-600">{feature.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-stone-200 bg-white py-10">
        <div className="mx-auto max-w-4xl px-4">
          <h2 className="text-center text-xl font-bold text-stone-900">How to get started?</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-4">
            {[
              'Create a seller account and verify your email and mobile with OTP.',
              'Submit your kitchen profile (KYC) with live camera photos.',
              'After admin approval, add dishes and set your kitchen ONLINE.',
              'Accept orders, cook the food, and hand it over to the rider.',
            ].map((step, index) => (
              <div key={step} className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
                <div className="mb-2 flex items-center gap-2 font-semibold text-orange-700">
                  <CheckCircle2 className="h-4 w-4" /> Step {index + 1}
                </div>
                {step}
              </div>
            ))}
          </div>
          <p className="mt-8 text-center text-xs text-stone-500">
            © {new Date().getFullYear()} Ghar Ka Khana · Partner dashboard
          </p>
        </div>
      </section>
    </main>
  );
}
