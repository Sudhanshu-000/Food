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
            Apne ghar ka khana, <span className="text-orange-600">apne area ke logon tak</span>.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
            Aapke 2 KM radius ke customers ko roz fresh home-cooked meals bechein. Hum orders, payment,
            delivery aur customer support sambhalte hain — aap sirf khana banayein.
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
            Customer hain? Customer web app ya mobile app se order karein.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: MapPin,
              title: 'Sirf 2 KM, zero confusion',
              text: 'Aapke area ke hi customers dikhte hain — delivery fast aur food garam rehta hai.',
            },
            {
              icon: Camera,
              title: 'Live camera verification',
              text: 'Kitchen, dish aur ID photos sirf live camera se — trust aur hygiene dono strong.',
            },
            {
              icon: BadgeIndianRupee,
              title: 'Transparent earnings',
              text: 'Har order ki commission, payout aur settlement dashboard mein saaf dikhti hai.',
            },
            {
              icon: Clock,
              title: 'Aapke time par',
              text: 'Kitchen ONLINE/OFFLINE toggle karein, order accept/reject ka poora control aapke paas.',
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
          <h2 className="text-center text-xl font-bold text-stone-900">Kaise shuru karein?</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-4">
            {[
              'Seller account banayein aur email + mobile OTP verify karein.',
              'Kitchen profile (KYC) submit karein — live camera photos ke saath.',
              'Admin approval ke baad dishes add karein aur kitchen ONLINE karein.',
              'Orders accept karein, khana banayein aur rider ko handover karein.',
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
