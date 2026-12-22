'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { CheckCircle2, KeyRound, Mail } from 'lucide-react';
import type { ForgotPasswordResponse } from '@ghar-ka-khana/shared-types';
import { Alert, Button, Card, Field, Input, Logo, api, errorMessage } from '@ghar-ka-khana/web-kit';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'REQUEST' | 'RESET' | 'DONE'>('REQUEST');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [dispatch, setDispatch] = useState<ForgotPasswordResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const requestOtp = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const result = await api.post<ForgotPasswordResponse>('/auth/forgot-password', {
        channel: 'EMAIL',
        identifier: email.trim(),
      });
      setDispatch(result);
      setInfo(
        'If an account exists for this email, a 6-digit reset OTP has been sent. Please check your inbox and spam folder.',
      );
      setStep('RESET');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('OTP must be exactly 6 digits.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/reset-password', {
        channel: 'EMAIL',
        identifier: email.trim(),
        otp: otp.trim(),
        newPassword,
      });
      setStep('DONE');
    } catch (err) {
      setError(errorMessage(err));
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
        <div className="mb-2 flex items-center gap-2 text-orange-600">
          {step === 'DONE' ? <CheckCircle2 className="h-5 w-5" /> : <KeyRound className="h-5 w-5" />}
          <h1 className="text-xl font-bold text-stone-900">
            {step === 'REQUEST' ? 'Forgot password' : step === 'RESET' ? 'Reset your password' : 'Password reset done'}
          </h1>
        </div>

        {step === 'REQUEST' && (
          <>
            <p className="mb-5 text-sm text-stone-600">
              Enter your registered email address — a 6-digit reset OTP will be sent to your email.
            </p>
            <form onSubmit={requestOtp} className="space-y-4">
              {error && <Alert tone="error">{error}</Alert>}
              <Field label="Email address" htmlFor="email">
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                <Mail className="h-4 w-4" /> Send reset OTP
              </Button>
            </form>
          </>
        )}

        {step === 'RESET' && (
          <>
            <p className="mb-4 text-sm text-stone-600">
              Enter the OTP sent to your email and your new password.
            </p>
            {dispatch?.devOtp && (
              <Alert tone="warning" title="Development mode OTP" className="mb-4">
                OTP: <span className="font-mono text-base font-bold tracking-widest">{dispatch.devOtp}</span>
              </Alert>
            )}
            {info && (
              <Alert tone="success" className="mb-4">
                {info}
              </Alert>
            )}
            {error && (
              <Alert tone="error" className="mb-4">
                {error}
              </Alert>
            )}
            <form onSubmit={resetPassword} className="space-y-4">
              <Field label="Email address" htmlFor="reset-email">
                <Input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>
              <Field label="6-digit OTP" htmlFor="reset-otp">
                <Input
                  id="reset-otp"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="••••••"
                  className="text-center font-mono text-xl tracking-[0.5em]"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  required
                />
              </Field>
              <Field
                label="New password"
                htmlFor="new-password"
                hint="8+ characters, including uppercase, lowercase, number, and special character."
              >
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </Field>
              <Field label="Confirm new password" htmlFor="confirm-password">
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" size="lg" className="w-full" loading={busy}>
                Reset password
              </Button>
              <button
                type="button"
                className="w-full text-center text-sm font-medium text-orange-700 hover:underline"
                onClick={() => {
                  setStep('REQUEST');
                  setOtp('');
                  setError(null);
                }}
              >
                Resend OTP
              </button>
            </form>
          </>
        )}

        {step === 'DONE' && (
          <div className="space-y-4">
            <Alert tone="success">
              Password reset successful! You can now log in with your new password.
            </Alert>
            <Link href="/login" className="block">
              <Button size="lg" className="w-full">
                Go to login
              </Button>
            </Link>
          </div>
        )}

        <p className="mt-5 text-center text-sm text-stone-600">
          <Link href="/login" className="font-medium text-orange-700 hover:underline">
            Back to login
          </Link>
        </p>
      </Card>
    </main>
  );
}
