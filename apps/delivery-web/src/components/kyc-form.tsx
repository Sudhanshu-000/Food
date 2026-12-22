'use client';

import { useState, type FormEvent } from 'react';
import { Send, Truck } from 'lucide-react';
import type { LivePhoto } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  LiveCameraCapture,
  Select,
  api,
  errorMessage,
  useAuth,
} from '@ghar-ka-khana/web-kit';

interface KycFields {
  vehicleType: 'BICYCLE' | 'BIKE' | 'SCOOTER' | 'EV' | 'CAR' | 'ON_FOOT';
  vehicleNumber: string;
  licenseNumber: string;
  govtIdType: '' | 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' | 'VOTER_ID';
  govtIdNumber: string;
  upiId: string;
  bankAccountNumber: string;
  bankIfsc: string;
}

const INITIAL_FIELDS: KycFields = {
  vehicleType: 'BIKE',
  vehicleNumber: '',
  licenseNumber: '',
  govtIdType: '',
  govtIdNumber: '',
  upiId: '',
  bankAccountNumber: '',
  bankIfsc: '',
};

export function RiderKycForm() {
  const { refreshMe } = useAuth();
  const [form, setForm] = useState<KycFields>(INITIAL_FIELDS);
  const [profilePhoto, setProfilePhoto] = useState<LivePhoto | null>(null);
  const [licensePhoto, setLicensePhoto] = useState<LivePhoto | null>(null);
  const [govtIdPhoto, setGovtIdPhoto] = useState<LivePhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const set = <K extends keyof KycFields>(key: K, value: KycFields[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!profilePhoto) {
      setError('A live camera photo of your face is required. Use "Open live camera".');
      return;
    }
    if (!licensePhoto) {
      setError('A live camera photo of your driving license is required.');
      return;
    }
    if (form.licenseNumber.trim().length < 5) {
      setError('License number must be at least 5 characters.');
      return;
    }
    if (form.govtIdType && form.govtIdNumber.trim() && form.govtIdNumber.trim().length < 6) {
      setError('Government ID number must be at least 6 characters.');
      return;
    }
    if (form.upiId.trim() && !/^[\w.\-]{2,256}@[a-zA-Z]{2,64}$/.test(form.upiId.trim())) {
      setError('Enter a valid UPI ID (for example name@bank).');
      return;
    }
    if (form.bankAccountNumber.trim() && !/^\d{9,18}$/.test(form.bankAccountNumber.trim())) {
      setError('Bank account number must be 9 to 18 digits.');
      return;
    }
    if (form.bankIfsc.trim() && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(form.bankIfsc.trim())) {
      setError('Enter a valid 11-character IFSC code.');
      return;
    }

    setBusy(true);
    try {
      await api.post('/auth/rider/kyc', {
        profilePhoto,
        licensePhoto,
        vehicleType: form.vehicleType,
        licenseNumber: form.licenseNumber.trim(),
        ...(form.vehicleNumber.trim() ? { vehicleNumber: form.vehicleNumber.trim() } : {}),
        ...(form.govtIdType && form.govtIdNumber.trim()
          ? { govtIdType: form.govtIdType, govtIdNumber: form.govtIdNumber.trim() }
          : {}),
        ...(govtIdPhoto ? { govtIdPhoto } : {}),
        ...(form.upiId.trim() ? { upiId: form.upiId.trim() } : {}),
        ...(form.bankAccountNumber.trim()
          ? { bankAccountNumber: form.bankAccountNumber.trim() }
          : {}),
        ...(form.bankIfsc.trim() ? { bankIfsc: form.bankIfsc.trim().toUpperCase() } : {}),
      });
      setSuccess('Rider KYC submitted. An admin will review your profile shortly.');
      await refreshMe();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-1 flex items-center gap-2 text-orange-700">
        <Truck className="h-5 w-5" />
        <h2 className="text-lg font-bold text-stone-900">Rider KYC and payout details</h2>
      </div>
      <p className="mb-5 text-sm text-stone-600">
        Live camera photos are required for your profile and driving license. Gallery uploads are disabled.
      </p>

      <form onSubmit={onSubmit} className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        <LiveCameraCapture
          purpose="RIDER_PROFILE"
          label="Your profile photo (required)"
          onUploaded={setProfilePhoto}
        />
        <LiveCameraCapture
          purpose="RIDER_LICENSE"
          label="Driving license photo (required)"
          onUploaded={setLicensePhoto}
        />
        <LiveCameraCapture
          purpose="RIDER_GOVT_ID"
          label="Government ID photo (optional) - Aadhaar / PAN"
          onUploaded={setGovtIdPhoto}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vehicle type" htmlFor="vehicleType">
            <Select
              id="vehicleType"
              value={form.vehicleType}
              onChange={(e) => set('vehicleType', e.target.value as KycFields['vehicleType'])}
            >
              <option value="BIKE">Bike</option>
              <option value="SCOOTER">Scooter</option>
              <option value="BICYCLE">Bicycle</option>
              <option value="EV">Electric vehicle</option>
              <option value="CAR">Car</option>
              <option value="ON_FOOT">On foot</option>
            </Select>
          </Field>
          <Field label="Vehicle number (optional)" htmlFor="vehicleNumber">
            <Input
              id="vehicleNumber"
              placeholder="MH12AB1234"
              value={form.vehicleNumber}
              onChange={(e) => set('vehicleNumber', e.target.value.toUpperCase())}
            />
          </Field>
        </div>

        <Field label="Driving license number (required)" htmlFor="licenseNumber">
          <Input
            id="licenseNumber"
            placeholder="DL number"
            value={form.licenseNumber}
            onChange={(e) => set('licenseNumber', e.target.value.toUpperCase())}
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Government ID type (optional)" htmlFor="govtIdType">
            <Select
              id="govtIdType"
              value={form.govtIdType}
              onChange={(e) => set('govtIdType', e.target.value as KycFields['govtIdType'])}
            >
              <option value="">Select ID type</option>
              <option value="AADHAAR">Aadhaar</option>
              <option value="PAN">PAN</option>
              <option value="DRIVING_LICENSE">Driving license</option>
              <option value="VOTER_ID">Voter ID</option>
            </Select>
          </Field>
          <Field label="Government ID number (optional)" htmlFor="govtIdNumber">
            <Input
              id="govtIdNumber"
              value={form.govtIdNumber}
              onChange={(e) => set('govtIdNumber', e.target.value.toUpperCase())}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
          <h3 className="font-semibold text-stone-900">Payout details (optional)</h3>
          <p className="mb-3 mt-1 text-xs text-stone-500">
            Add a UPI ID or bank account so the admin can send your delivery earnings. Details are encrypted at rest.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="UPI ID" htmlFor="upiId">
              <Input
                id="upiId"
                placeholder="name@bank"
                value={form.upiId}
                onChange={(e) => set('upiId', e.target.value)}
              />
            </Field>
            <Field label="Bank account number" htmlFor="bankAccountNumber">
              <Input
                id="bankAccountNumber"
                inputMode="numeric"
                value={form.bankAccountNumber}
                onChange={(e) => set('bankAccountNumber', e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Field label="Bank IFSC code" htmlFor="bankIfsc">
              <Input
                id="bankIfsc"
                placeholder="HDFC0001234"
                value={form.bankIfsc}
                onChange={(e) => set('bankIfsc', e.target.value.toUpperCase())}
              />
            </Field>
          </div>
        </div>

        <Button type="submit" size="lg" loading={busy}>
          <Send className="h-4 w-4" /> Submit rider KYC for approval
        </Button>
      </form>
    </Card>
  );
}
