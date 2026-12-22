'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthGuard, Logo, TermsAcceptance, postAuthPath } from '@ghar-ka-khana/web-kit';

function SellerTermsContent() {
  const router = useRouter();
  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <p className="text-sm text-stone-600">
            Kitchen KYC shuru karne se pehle home chef Terms &amp; Conditions accept karein.
          </p>
        </div>
        <TermsAcceptance
          audience="SELLER"
          onDone={(nextStep) => {
            router.replace(postAuthPath(nextStep ?? 'COMPLETE_SELLER_PROFILE'));
          }}
        />
      </div>
    </main>
  );
}

export default function SellerTermsPage() {
  return (
    <AuthGuard role="SELLER">
      <SellerTermsContent />
    </AuthGuard>
  );
}
