'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { ArrowRight, Truck } from 'lucide-react';
import { Alert, Button, Card, Field, Input, Logo, errorMessage, useAuth } from '@ghar-ka-khana/web-kit';

const PASSWORD_RULES = [
  { label: '8+ characters', test: (v: string) => v.length >= 8 },
  { label: 'Uppercase letter', test: (v: string) => /[A-Z]/.test(v) },
  { label: 'Lowercase letter', test: (v: string) => /[a-z]/.test(v) },
  { label: 'Number', test: (v: string) => /[0-9]/.test(v) },
  { label: 'Special character', test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

export default function DeliveryRegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit Indian mobile number (starting 6-9).');
      return;
    }
    if (!PASSWORD_RULES.every((rule) => rule.test(password))) {
      setError('Password does not meet all the requirements below.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }
    setBusy(true);
    try {
      const response = await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role: 'DELIVERY_PARTNER',
      });
      try {
        sessionStorage.setItem(
          'gkk_verify_pending',
          JSON.stringify({
            email: email.trim().toLowerCase(),
            phone: phone.trim(),
            verification: response.verification,
            nextStep: response.nextStep,
          }),
        );
      } catch {
        // sessionStorage may be unavailable (private mode)
      }
      if (response.nextStep === 'VERIFY_MOBILE' || response.nextStep === 'VERIFY_EMAIL') {
        router.replace(`/verify?step=${response.nextStep}`);
      } else {
        router.replace('/dashboard');
      }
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
          <Truck className="h-5 w-5" />
          <h1 className="text-xl font-bold text-stone-900">Become a delivery partner</h1>
        </div>
        <p className="mb-6 text-sm text-stone-600">
          Create a delivery partner account — verify your email and mobile with OTP, then submit rider KYC.
          After admin approval, you can go ONLINE and accept nearby delivery orders.
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}

          <Field label="Your full name" htmlFor="name">
            <Input
              id="name"
              autoComplete="name"
              placeholder="Sunita Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
            />
          </Field>

          <Field label="Email address" htmlFor="email" hint="The email OTP will be sent to this address.">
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

          <Field label="Mobile number" htmlFor="phone" hint="10-digit Indian mobile number, without +91.">
            <Input
              id="phone"
              inputMode="numeric"
              autoComplete="tel"
              placeholder="9876543210"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              required
            />
          </Field>

          <Field label="Password" htmlFor="password">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <ul className="grid grid-cols-2 gap-1 text-xs">
            {PASSWORD_RULES.map((rule) => (
              <li
                key={rule.label}
                className={rule.test(password) ? 'font-medium text-emerald-700' : 'text-stone-500'}
              >
                {rule.test(password) ? '✓' : '•'} {rule.label}
              </li>
            ))}
          </ul>

          <Field label="Confirm password" htmlFor="confirmPassword">
            <Input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Create rider account <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-5 text-center text-sm text-stone-600">
          Already registered?{' '}
          <Link href="/login" className="font-semibold text-orange-700 hover:underline">
            Login
          </Link>
        </p>
      </Card>
    </main>
  );
}
