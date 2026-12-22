'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { UserRound } from 'lucide-react';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  Select,
  api,
  errorMessage,
  useAuth,
} from '@ghar-ka-khana/web-kit';

const DIETARY_OPTIONS = [
  { value: 'VEG', label: 'Vegetarian (Veg)' },
  { value: 'NON_VEG', label: 'Non-vegetarian' },
  { value: 'JAIN', label: 'Jain' },
  { value: 'VEGAN', label: 'Vegan' },
] as const;

const GENDER_OPTIONS = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
  { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' },
] as const;

const LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी (Hindi)' },
  { value: 'hinglish', label: 'Hinglish' },
] as const;

export function CustomerOnboarding() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [dietaryPreference, setDietaryPreference] = useState<string>('VEG');
  const [gender, setGender] = useState<string>('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<string>('en');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Apna poora naam daaliye (kam se kam 2 characters).');
      return;
    }
    setBusy(true);
    try {
      await api.put('/auth/customer/profile', {
        name: name.trim(),
        dietaryPreference,
        ...(gender ? { gender } : {}),
        ...(dateOfBirth ? { dateOfBirth } : {}),
        preferredLanguage,
      });
      await refreshMe();
      router.replace('/dashboard');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-5">
        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-800">
          <UserRound className="h-3.5 w-3.5" /> Step 2 of 2 · Profile
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-stone-900">
          Apni customer profile complete karein
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Terms accept ho gaye! Ab apni basic details save karein, uske baad aap nearby kitchens browse kar
          sakte hain.
        </p>
      </div>

      <Card className="p-6">
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}

          <Field label="Full name" htmlFor="customer-name">
            <Input
              id="customer-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Aapka naam"
              required
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Food preference" htmlFor="customer-diet">
              <Select
                id="customer-diet"
                value={dietaryPreference}
                onChange={(event) => setDietaryPreference(event.target.value)}
              >
                {DIETARY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Gender (optional)" htmlFor="customer-gender">
              <Select
                id="customer-gender"
                value={gender}
                onChange={(event) => setGender(event.target.value)}
              >
                <option value="">Select gender</option>
                {GENDER_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Date of birth (optional)" htmlFor="customer-dob">
              <Input
                id="customer-dob"
                type="date"
                value={dateOfBirth}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(event) => setDateOfBirth(event.target.value)}
              />
            </Field>

            <Field label="Preferred language" htmlFor="customer-language">
              <Select
                id="customer-language"
                value={preferredLanguage}
                onChange={(event) => setPreferredLanguage(event.target.value)}
              >
                {LANGUAGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Button type="submit" size="lg" className="w-full" loading={busy}>
            Save profile &amp; continue
          </Button>
        </form>
      </Card>
    </div>
  );
}
