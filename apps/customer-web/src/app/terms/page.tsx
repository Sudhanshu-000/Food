'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthGuard, Logo, TermsAcceptance, postAuthPath } from '@ghar-ka-khana/web-kit';

function CustomerTermsContent() {
  const router = useRouter();
  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <p className="text-sm text-stone-600">
            Aage badhne se pehle customer Terms &amp; Conditions accept karein.
          </p>
        </div>
        <TermsAcceptance
          audience="CUSTOMER"
          onDone={(nextStep) => {
            router.replace(postAuthPath(nextStep ?? 'COMPLETE_CUSTOMER_PROFILE'));
          }}
        />
      </div>
    </main>
  );
}

export default function CustomerTermsPage() {
  return (
    <AuthGuard role="CUSTOMER">
      <CustomerTermsContent />
    </AuthGuard>
  );
}
