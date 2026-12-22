import Link from 'next/link';
import { Clock, MapPin, ShieldCheck, Soup, Sparkles, Star } from 'lucide-react';
import { Logo } from '@ghar-ka-khana/web-kit';

export default function LandingPage() {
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
            Sign up
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-10 md:grid-cols-2 md:pt-16">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3 py-1 text-xs font-semibold text-orange-700">
            <MapPin className="h-3.5 w-3.5" /> Sirf 2 KM ke andar — hyperlocal
          </span>
          <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-stone-900 text-balance md:text-5xl">
            Ghar jaisa khana, <span className="text-orange-600">paas ke home chef</span> se.
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-stone-600">
            Roz ke dabbe, rajma-chawal ya custom meal — verified home kitchens se fresh banaya
            hua khana, aapke ghar tak garam-garam. Har kitchen sirf 2 KM radius mein hai.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="inline-flex h-12 items-center gap-2 rounded-xl bg-orange-600 px-6 text-base font-semibold text-white shadow-sm transition hover:bg-orange-700"
            >
              <Soup className="h-5 w-5" /> Order food
            </Link>
            <Link
              href="/login"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 text-base font-semibold text-stone-800 transition hover:bg-stone-50"
            >
              I already have an account
            </Link>
          </div>
          <p className="mt-4 text-xs text-stone-500">
            Home chef banna hai? Seller web app par register karein — KYC verify hone ke baad
            kitchen live ho jayega.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              icon: MapPin,
              title: 'Hard 2 KM radius',
              text: 'Sirf nearby approved kitchens dikhte hain — khana fresh aur time par pahunchta hai.',
            },
            {
              icon: ShieldCheck,
              title: 'Verified home chefs',
              text: 'Har kitchen admin approval, live kitchen photo aur hygiene check ke baad live hota hai.',
            },
            {
              icon: Clock,
              title: 'Live order tracking',
              text: 'Order confirm hone se delivery tak har status update, OTP-verified handover.',
            },
            {
              icon: Sparkles,
              title: 'Custom meals',
              text: 'Apna meal request bhejein, nearby chefs bid karenge, aap best choose karein.',
            },
          ].map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
            >
              <feature.icon className="h-6 w-6 text-orange-600" />
              <h3 className="mt-3 font-semibold text-stone-900">{feature.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-stone-600">{feature.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-stone-200 bg-white py-12">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 text-center">
          <div className="flex items-center gap-1 text-orange-500">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="h-4 w-4 fill-current" />
            ))}
          </div>
          <p className="max-w-2xl text-lg font-medium text-stone-800">
            “Maa ke haath ka khana, par order karna easy.” — Ghar Ka Khana ka promise.
          </p>
          <p className="text-xs text-stone-500">
            © {new Date().getFullYear()} Ghar Ka Khana · Home-cooked with love
          </p>
        </div>
      </section>
    </main>
  );
}
