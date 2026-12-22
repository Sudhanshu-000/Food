'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Truck } from 'lucide-react';
import { AuthGuard, Logo, TermsAcceptance, postAuthPath } from '@ghar-ka-khana/web-kit';

function DeliveryTermsContent() {
  const router = useRouter();
  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <div className="flex items-center gap-2 text-sm font-semibold text-orange-700">
            <Truck className="h-4 w-4" /> Delivery partner onboarding
          </div>
          <p className="text-sm text-stone-600">
            Accept the delivery partner Terms &amp; Conditions before starting rider KYC.
          </p>
        </div>
        <TermsAcceptance
          audience="DELIVERY_PARTNER"
          onDone={(nextStep) => {
            router.replace(postAuthPath(nextStep ?? 'COMPLETE_DELIVERY_PROFILE'));
          }}
        />
      </div>
    </main>
  );
}

export default function DeliveryTermsPage() {
  return (
    <AuthGuard role="DELIVERY_PARTNER">
      <DeliveryTermsContent />
    </AuthGuard>
  );
}
