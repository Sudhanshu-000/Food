'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AuthGuard, Logo, TermsAcceptance, postAuthPath } from '@ghar-ka-khana/web-kit';

function AdminTermsContent() {
  const router = useRouter();
  return (
    <main className="min-h-screen bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <Link href="/dashboard">
            <Logo />
          </Link>
          <p className="text-sm text-stone-600">
            Admin dashboard use karne se pehle Admin Terms of Use accept karein.
          </p>
        </div>
        <TermsAcceptance
          audience="ADMIN"
          onDone={(nextStep) => {
            router.replace(postAuthPath(nextStep ?? 'DONE'));
          }}
        />
      </div>
    </main>
  );
}

export default function AdminTermsPage() {
  return (
    <AuthGuard roles={['ADMIN', 'SUPER_ADMIN']}>
      <AdminTermsContent />
    </AuthGuard>
  );
}
