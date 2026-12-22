'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { MailCheck, ShieldCheck, Smartphone } from 'lucide-react';
import type { OtpDispatchResult } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Button,
  Card,
  Field,
  FullPageLoader,
  Input,
  Logo,
  errorMessage,
  postAuthPath,
  useAuth,
} from '@ghar-ka-khana/web-kit';

type VerifyStep = 'VERIFY_MOBILE' | 'VERIFY_EMAIL';

interface PendingRegistration {
  email?: string;
  phone?: string;
  verification?: { email?: OtpDispatchResult; mobile?: OtpDispatchResult };
  nextStep?: string;
}

function VerifyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, nextStep: sessionStep, verifyOtp, sendOtp, refreshMe } = useAuth();

  const queryStep = searchParams.get('step');
  const queryIdentifier = searchParams.get('identifier') ?? '';

  const [step, setStep] = useState<VerifyStep>(
    queryStep === 'VERIFY_EMAIL' ? 'VERIFY_EMAIL' : 'VERIFY_MOBILE',
  );
  const [pending, setPending] = useState<PendingRegistration | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [dispatch, setDispatch] = useState<OtpDispatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const channel = step === 'VERIFY_MOBILE' ? 'MOBILE' : 'EMAIL';

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('gkk_verify_pending');
      if (raw) {
        const parsed = JSON.parse(raw) as PendingRegistration;
        setPending(parsed);
        if (!queryStep) {
          if (parsed.nextStep === 'VERIFY_MOBILE' || parsed.nextStep === 'VERIFY_EMAIL') {
            setStep(parsed.nextStep);
          }
        }
      }
    } catch {
      // ignore malformed storage
    }
  }, [queryStep]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Resolve the identifier for the current step (pending registration > account > query).
  useEffect(() => {
    const fromPending = channel === 'MOBILE' ? pending?.phone : pending?.email;
    const fromUser = channel === 'MOBILE' ? user?.phone : user?.email;
    const fromQuery =
      channel === 'MOBILE'
        ? /^\d{10}$/.test(queryIdentifier)
          ? queryIdentifier
          : ''
        : queryIdentifier.includes('@')
          ? queryIdentifier
          : '';
    setIdentifier(fromPending || fromUser || fromQuery || '');
    const stored = channel === 'MOBILE' ? pending?.verification?.mobile : pending?.verification?.email;
    setDispatch(stored ?? null);
  }, [channel, pending, user, queryIdentifier]);

  // Once verification is done, follow the server nextStep (terms → profile → dashboard).
  useEffect(() => {
    if (sessionStep && sessionStep !== 'VERIFY_MOBILE' && sessionStep !== 'VERIFY_EMAIL') {
      if (user) router.replace(postAuthPath(sessionStep));
    }
  }, [sessionStep, user, router]);

  const devOtp = useMemo(() => dispatch?.devOtp ?? null, [dispatch]);
  const requiresFirebase = channel === 'MOBILE' && dispatch?.requiresFirebase === true;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setInfo(null);
    if (!identifier.trim()) {
      setError('Please enter the identifier (email/mobile) first.');
      return;
    }
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('OTP must be exactly 6 digits.');
      return;
    }
    setBusy(true);
    try {
      const result = await verifyOtp({
        channel,
        identifier: identifier.trim(),
        otp: otp.trim(),
        purpose: 'REGISTRATION',
      });
      if (result.nextStep === 'VERIFY_MOBILE' || result.nextStep === 'VERIFY_EMAIL') {
        setStep(result.nextStep);
        setOtp('');
        setInfo(
          result.nextStep === 'VERIFY_EMAIL'
            ? 'Mobile verified! Now enter the 6-digit OTP sent to your email.'
            : 'Email verified! Now verify your mobile number.',
        );
        // Update stored pending so the next step knows the new identifier/step.
        try {
          const raw = sessionStorage.getItem('gkk_verify_pending');
          const parsed = raw ? (JSON.parse(raw) as PendingRegistration) : {};
          parsed.nextStep = result.nextStep;
          sessionStorage.setItem('gkk_verify_pending', JSON.stringify(parsed));
          setPending(parsed);
        } catch {
          // ignore
        }
        await refreshMe();
        return;
      }
      try {
        sessionStorage.removeItem('gkk_verify_pending');
      } catch {
        // ignore
      }
      router.replace(postAuthPath(result.nextStep));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onResend = useCallback(async () => {
    if (resending || cooldown > 0) return;
    setError(null);
    setInfo(null);
    if (!identifier.trim()) {
      setError('Identifier missing — please enter your email/mobile first.');
      return;
    }
    setResending(true);
    try {
      const result = await sendOtp({
        channel,
        identifier: identifier.trim(),
        purpose: 'REGISTRATION',
      });
      setDispatch(result);
      setCooldown(result.resendAfterSeconds ?? 30);
      setInfo(
        result.requiresFirebase
          ? result.message ?? 'Firebase Phone Auth is required for this number.'
          : `A new OTP has been sent to your ${channel === 'EMAIL' ? 'email' : 'mobile'}.`,
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setResending(false);
    }
  }, [channel, cooldown, identifier, resending, sendOtp]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-orange-50 to-stone-50 px-4 py-10">
      <Link href="/" className="mb-6">
        <Logo />
      </Link>
      <Card className="w-full max-w-md p-7">
        <div className="mb-2 flex items-center gap-2 text-orange-600">
          {channel === 'MOBILE' ? <Smartphone className="h-5 w-5" /> : <MailCheck className="h-5 w-5" />}
          <h1 className="text-xl font-bold text-stone-900">
            {channel === 'MOBILE' ? 'Verify mobile number' : 'Verify email address'}
          </h1>
        </div>
        <p className="mb-5 text-sm text-stone-600">
          {channel === 'MOBILE'
            ? 'Enter the 6-digit OTP sent to your mobile number.'
            : 'Enter the 6-digit OTP sent to your email (also check your spam folder).'}
        </p>

        <div className="mb-4 flex gap-2 text-xs font-semibold">
          <span
            className={`rounded-full px-3 py-1 ${
              channel === 'MOBILE' ? 'bg-orange-600 text-white' : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {channel === 'MOBILE' ? '1. Mobile' : '✓ Mobile'}
          </span>
          <span
            className={`rounded-full px-3 py-1 ${
              channel === 'EMAIL' ? 'bg-orange-600 text-white' : 'bg-stone-100 text-stone-600'
            }`}
          >
            2. Email
          </span>
        </div>

        {devOtp && (
          <Alert tone="warning" title="Development mode OTP" className="mb-4">
            The provider is not configured, so the OTP is shown on screen:{' '}
            <span className="font-mono text-base font-bold tracking-widest">{devOtp}</span>
          </Alert>
        )}
        {requiresFirebase && (
          <Alert tone="info" title="Firebase Phone Auth required" className="mb-4">
            Mobile verification requires Firebase Phone Auth. For local testing, set the backend
            <code className="mx-1 rounded bg-black/5 px-1">FIREBASE_CLIENT_SIDE_PHONE_AUTH=false</code>
            to false or configure an SMS webhook.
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

        <form onSubmit={onSubmit} className="space-y-4">
          <Field
            label={channel === 'MOBILE' ? 'Mobile number' : 'Email address'}
            htmlFor="identifier"
            hint="Wrong? Edit the identifier above and resend the OTP."
          >
            <Input
              id="identifier"
              value={identifier}
              onChange={(e) => {
                const next = channel === 'MOBILE' ? e.target.value.replace(/\D/g, '').slice(0, 10) : e.target.value;
                setIdentifier(next);
              }}
              placeholder={channel === 'MOBILE' ? '9876543210' : 'you@example.com'}
              inputMode={channel === 'MOBILE' ? 'numeric' : 'email'}
              required
            />
          </Field>

          <Field label="6-digit OTP" htmlFor="otp">
            <Input
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="••••••"
              className="text-center font-mono text-xl tracking-[0.5em]"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            <ShieldCheck className="h-4 w-4" /> Verify {channel === 'MOBILE' ? 'mobile' : 'email'}
          </Button>
        </form>

        <div className="mt-4 flex items-center justify-between text-sm">
          <button
            type="button"
            onClick={onResend}
            disabled={resending || cooldown > 0}
            className="font-medium text-orange-700 hover:underline disabled:cursor-not-allowed disabled:text-stone-400"
          >
            {resending ? 'Sending…' : cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
          </button>
          <Link href="/login" className="font-medium text-stone-600 hover:underline">
            Back to login
          </Link>
        </div>
      </Card>
    </main>
  );
}

export default function VerifyPage() {
  return (
    <Suspense fallback={<FullPageLoader label="Loading verification…" />}>
      <VerifyContent />
    </Suspense>
  );
}
