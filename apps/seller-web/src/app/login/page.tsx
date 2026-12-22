'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowRight, ChefHat, KeyRound } from 'lucide-react';
import { ApiError, Alert, Button, Card, Field, Input, Logo, errorMessage, useAuth } from '@ghar-ka-khana/web-kit';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifyStep, setVerifyStep] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setVerifyStep(null);
    setBusy(true);
    try {
      const session = await login({ identifier: identifier.trim(), password });
      if (session.nextStep === 'VERIFY_MOBILE' || session.nextStep === 'VERIFY_EMAIL') {
        router.replace(`/verify?step=${session.nextStep}&identifier=${encodeURIComponent(identifier.trim())}`);
        return;
      }
      router.replace('/dashboard');
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) {
        const details = err.details as { nextStep?: string } | undefined;
        if (err.code === 'PHONE_NOT_VERIFIED') setVerifyStep(details?.nextStep ?? 'VERIFY_MOBILE');
        if (err.code === 'EMAIL_NOT_VERIFIED') setVerifyStep(details?.nextStep ?? 'VERIFY_EMAIL');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-10">
      <Link href="/" className="mb-6">
        <Logo />
      </Link>
      <Card className="w-full max-w-md p-7">
        <div className="mb-5 flex items-center gap-2 text-orange-600">
          <ChefHat className="h-5 w-5" />
          <h1 className="text-xl font-bold text-stone-900">Home chef (seller) login</h1>
        </div>
        <p className="mb-6 text-sm text-stone-600">
          Apna email ya 10-digit mobile number aur password daaliye.
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {verifyStep && (
            <Alert tone="warning" title="Verification pending">
              Pehle apna {verifyStep === 'VERIFY_MOBILE' ? 'mobile number' : 'email'} verify karein.{' '}
              <Link
                href={`/verify?step=${verifyStep}&identifier=${encodeURIComponent(identifier.trim())}`}
                className="font-semibold underline"
              >
                Verify now
              </Link>
            </Alert>
          )}

          <Field label="Email or mobile number" htmlFor="identifier">
            <Input
              id="identifier"
              name="identifier"
              autoComplete="username"
              placeholder="you@example.com or 9876543210"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
            />
          </Field>

          <Field label="Password" htmlFor="password">
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>

          <div className="flex items-center justify-between text-sm">
            <Link href="/forgot-password" className="font-medium text-orange-700 hover:underline">
              Forgot password?
            </Link>
            <Link href="/register" className="font-medium text-stone-600 hover:underline">
              New here? Sign up
            </Link>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            <KeyRound className="h-4 w-4" /> Login <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </Card>
      <p className="mt-5 text-center text-xs text-stone-500">
        Home chef banna chahte hain? Naya seller account banayein — KYC admin approval ke baad kitchen live hoga.
      </p>
    </main>
  );
}
