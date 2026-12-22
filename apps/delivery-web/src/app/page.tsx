import Link from 'next/link';
import { BadgeIndianRupee, Camera, CheckCircle2, Clock, MapPin, Navigation, Truck } from 'lucide-react';
import { Logo } from '@ghar-ka-khana/web-kit';

export default function DeliveryLandingPage() {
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
            Join as rider
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 md:grid-cols-2 md:pt-16">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3 py-1 text-xs font-semibold text-orange-700">
            <Truck className="h-3.5 w-3.5" /> Delivery partner program
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-stone-900 text-balance md:text-5xl">
            Deliver hot home-cooked meals <span className="text-orange-600">within a 2 KM radius</span>.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
            Accept nearby orders when you are online, follow Google Maps navigation for pickup and drop,
            and collect the customer OTP at handover. Get paid per delivery.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-orange-600 px-6 text-base font-semibold text-white shadow-sm transition hover:bg-orange-700"
            >
              <Truck className="h-5 w-5" /> Start delivering
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 text-base font-semibold text-stone-800 transition hover:bg-stone-50"
            >
              Rider login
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
              title: 'Nearby pickups only',
              text: 'See orders within the dispatch radius around your current location.',
            },
            {
              icon: Camera,
              title: 'Live camera KYC',
              text: 'Profile, license, and government ID photos are captured live — no gallery uploads.',
            },
            {
              icon: BadgeIndianRupee,
              title: 'Clear per-delivery earnings',
              text: 'Your delivery earnings and COD amount to collect are shown on every order card.',
            },
            {
              icon: Clock,
              title: 'Go online on your schedule',
              text: 'Toggle online or offline anytime and accept only the orders you want.',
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
              'Create a delivery partner account and verify your email and mobile with OTP.',
              'Submit rider KYC with live camera photos of your profile, license, and ID.',
              'After admin approval, go ONLINE from the dashboard so nearby orders appear.',
              'Accept an order, pick it up, navigate with Google Maps, and verify the delivery OTP.',
            ].map((step, index) => (
              <div key={step} className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-sm text-stone-700">
                <div className="mb-2 flex items-center gap-2 font-semibold text-orange-700">
                  <CheckCircle2 className="h-4 w-4" /> Step {index + 1}
                </div>
                {step}
              </div>
            ))}
          </div>
          <p className="mt-8 flex items-center justify-center gap-1 text-center text-xs text-stone-500">
            <Navigation className="h-3.5 w-3.5" /> © {new Date().getFullYear()} Ghar Ka Khana · Delivery partner dashboard
          </p>
        </div>
      </section>
    </main>
  );
}
