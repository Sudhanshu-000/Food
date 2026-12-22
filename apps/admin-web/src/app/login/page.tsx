'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import {
  ApiError,
  Alert,
  Button,
  Card,
  Field,
  Input,
  Logo,
  errorMessage,
  postAuthPath,
  useAuth,
} from '@ghar-ka-khana/web-kit';

export default function AdminLoginPage() {
  const router = useRouter();
  const { login, logout } = useAuth();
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
      if (session.user.role !== 'ADMIN' && session.user.role !== 'SUPER_ADMIN') {
        await logout().catch(() => undefined);
        setError('This account is not an admin account. The admin dashboard is only for ADMIN/SUPER_ADMIN users.');
        return;
      }
      router.replace(postAuthPath(session.nextStep, identifier.trim()));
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
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-stone-900 via-stone-900 to-orange-950 px-4 py-10">
      <Link href="/" className="mb-6 rounded-xl bg-white px-3 py-1.5">
        <Logo />
      </Link>
      <Card className="w-full max-w-md border-stone-200 p-7">
        <div className="mb-2 flex items-center gap-2 text-orange-600">
          <ShieldCheck className="h-5 w-5" />
          <h1 className="text-xl font-bold text-stone-900">Admin login</h1>
        </div>
        <p className="mb-6 text-sm text-stone-600">
          Enter the authorized ADMIN / SUPER_ADMIN email or mobile and password.
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {verifyStep && (
            <Alert tone="warning" title="Verification pending">
              Please verify your {verifyStep === 'VERIFY_MOBILE' ? 'mobile number' : 'email'} first.{' '}
              <Link
                href={`/verify?step=${verifyStep}&identifier=${encodeURIComponent(identifier.trim())}`}
                className="font-semibold underline"
              >
                Verify now
              </Link>
            </Alert>
          )}

          <Field label="Admin email or mobile" htmlFor="identifier">
            <Input
              id="identifier"
              name="identifier"
              autoComplete="username"
              placeholder="admin@gharkakhana.local"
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
          </div>

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            <KeyRound className="h-4 w-4" /> Login <ArrowRight className="h-4 w-4" />
          </Button>
        </form>
      </Card>
      <p className="mt-5 text-center text-xs text-stone-400">
        Authorized access only. Customer and seller have separate web apps.
      </p>
    </main>
  );
}
