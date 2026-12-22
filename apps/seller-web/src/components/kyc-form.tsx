'use client';

import { useState, type FormEvent } from 'react';
import { Camera, LocateFixed, Send } from 'lucide-react';
import type { LivePhoto } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  LiveCameraCapture,
  Select,
  Textarea,
  api,
  errorMessage,
  useAuth,
} from '@ghar-ka-khana/web-kit';

interface KycFields {
  kitchenName: string;
  ownerDisplayName: string;
  bio: string;
  addressLine1: string;
  addressLine2: string;
  landmark: string;
  areaName: string;
  city: string;
  state: string;
  pincode: string;
  latitude: string;
  longitude: string;
  opensAt: string;
  closesAt: string;
  prepTimeMinutes: string;
  dailyOrderLimit: string;
  govtIdType: '' | 'AADHAAR' | 'PAN' | 'DRIVING_LICENSE' | 'VOTER_ID';
  govtIdNumber: string;
  fssaiNumber: string;
}

const INITIAL_FIELDS: KycFields = {
  kitchenName: '',
  ownerDisplayName: '',
  bio: '',
  addressLine1: '',
  addressLine2: '',
  landmark: '',
  areaName: '',
  city: '',
  state: '',
  pincode: '',
  latitude: '',
  longitude: '',
  opensAt: '',
  closesAt: '',
  prepTimeMinutes: '30',
  dailyOrderLimit: '',
  govtIdType: '',
  govtIdNumber: '',
  fssaiNumber: '',
};

export function KycForm({
  submittingLabel = 'Submit kitchen for admin approval',
}: {
  submittingLabel?: string;
}) {
  const { user, refreshMe } = useAuth();
  const [form, setForm] = useState<KycFields>(() => ({
    ...INITIAL_FIELDS,
    ownerDisplayName: user?.name ?? '',
  }));
  const [kitchenPhoto, setKitchenPhoto] = useState<LivePhoto | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<LivePhoto | null>(null);
  const [govtIdPhoto, setGovtIdPhoto] = useState<LivePhoto | null>(null);
  const [fssaiPhoto, setFssaiPhoto] = useState<LivePhoto | null>(null);
  const [locating, setLocating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const set = <K extends keyof KycFields>(key: K, value: KycFields[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const detectLocation = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('Location is not supported — enter latitude/longitude manually.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        set('latitude', position.coords.latitude.toFixed(6));
        set('longitude', position.coords.longitude.toFixed(6));
      },
      () => {
        setLocating(false);
        setError('Location permission was not granted. Enter latitude/longitude manually.');
      },
      { enableHighAccuracy: true, timeout: 12000 },
    );
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!kitchenPhoto) {
      setError('A live camera photo of the kitchen is required. Take a photo using "Open live camera".');
      return;
    }
    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      setError('Enter a valid latitude (or click "Use my location").');
      return;
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setError('Enter a valid longitude (or click "Use my location").');
      return;
    }
    if (!/^\d{6}$/.test(form.pincode.trim())) {
      setError('Pincode must be 6 digits.');
      return;
    }
    if (form.fssaiNumber.trim() && !/^\d{14}$/.test(form.fssaiNumber.trim())) {
      setError('FSSAI number must be 14 digits.');
      return;
    }
    const prep = Number(form.prepTimeMinutes);
    if (!Number.isFinite(prep) || prep < 5 || prep > 240) {
      setError('Prep time must be between 5 and 240 minutes.');
      return;
    }

    const payload: Record<string, unknown> = {
      kitchenName: form.kitchenName.trim(),
      ownerDisplayName: form.ownerDisplayName.trim(),
      kitchenPhoto,
      addressLine1: form.addressLine1.trim(),
      areaName: form.areaName.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      pincode: form.pincode.trim(),
      latitude,
      longitude,
      prepTimeMinutes: Math.round(prep),
    };
    if (form.bio.trim()) payload.bio = form.bio.trim();
    if (form.addressLine2.trim()) payload.addressLine2 = form.addressLine2.trim();
    if (form.landmark.trim()) payload.landmark = form.landmark.trim();
    if (form.opensAt) payload.opensAt = form.opensAt;
    if (form.closesAt) payload.closesAt = form.closesAt;
    if (form.dailyOrderLimit.trim()) payload.dailyOrderLimit = Number(form.dailyOrderLimit);
    if (profilePhoto) payload.profilePhoto = profilePhoto;
    if (govtIdPhoto) payload.govtIdPhoto = govtIdPhoto;
    if (fssaiPhoto) payload.fssaiPhoto = fssaiPhoto;
    if (form.govtIdType && form.govtIdNumber.trim()) {
      payload.govtIdType = form.govtIdType;
      payload.govtIdNumber = form.govtIdNumber.trim();
    }
    if (form.fssaiNumber.trim()) payload.fssaiNumber = form.fssaiNumber.trim();

    setBusy(true);
    try {
      await api.post('/auth/seller/kyc', payload);
      await refreshMe();
      setSuccess('Kitchen profile submitted! Please wait for admin approval — your kitchen will go live as soon as it is approved.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2 text-orange-600">
        <Camera className="h-5 w-5" />
        <h2 className="text-lg font-bold text-stone-900">Kitchen KYC & profile</h2>
      </div>
      <p className="mb-5 text-sm text-stone-600">
        An admin will approve your profile only when the details are correct and the photos are taken with the live camera.
        Customers never see the exact kitchen address — only the area and distance.
      </p>

      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}
      {success && (
        <Alert tone="success" className="mb-4">
          {success}
        </Alert>
      )}

      <form onSubmit={onSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kitchen name" htmlFor="kitchenName">
            <Input
              id="kitchenName"
              value={form.kitchenName}
              onChange={(e) => set('kitchenName', e.target.value)}
              placeholder="Sunita's Home Kitchen"
              required
              minLength={3}
            />
          </Field>
          <Field label="Owner display name" htmlFor="ownerDisplayName">
            <Input
              id="ownerDisplayName"
              value={form.ownerDisplayName}
              onChange={(e) => set('ownerDisplayName', e.target.value)}
              placeholder="Sunita Sharma"
              required
              minLength={2}
            />
          </Field>
        </div>

        <Field label="Short bio (optional)" htmlFor="bio" hint="Tell customers what makes your food special.">
          <Textarea
            id="bio"
            value={form.bio}
            onChange={(e) => set('bio', e.target.value)}
            placeholder="Home-style North Indian food made with fresh ingredients..."
          />
        </Field>

        <div className="space-y-4 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <h3 className="text-sm font-semibold text-stone-900">Live camera photos (no gallery uploads)</h3>
          <p className="text-xs text-stone-500">
            Photos are uploaded to Cloudinary via signed upload. CLOUDINARY_* keys are required in the backend .env.
          </p>
          <LiveCameraCapture
            purpose="KITCHEN_HYGIENE"
            label="Kitchen photo (required) — cooking area / kitchen setup"
            onUploaded={setKitchenPhoto}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <LiveCameraCapture
              purpose="SELLER_PROFILE"
              label="Your profile photo (optional)"
              onUploaded={setProfilePhoto}
            />
            <LiveCameraCapture
              purpose="GOVT_ID"
              label="Govt ID photo (optional) — Aadhaar/PAN"
              onUploaded={setGovtIdPhoto}
            />
          </div>
          <LiveCameraCapture
            purpose="FSSAI_CERTIFICATE"
            label="FSSAI certificate photo (optional)"
            onUploaded={setFssaiPhoto}
          />
        </div>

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
              <option value="DRIVING_LICENSE">Driving License</option>
              <option value="VOTER_ID">Voter ID</option>
            </Select>
          </Field>
          <Field label="Government ID number (optional)" htmlFor="govtIdNumber">
            <Input
              id="govtIdNumber"
              value={form.govtIdNumber}
              onChange={(e) => set('govtIdNumber', e.target.value)}
              placeholder="XXXX XXXX 1234"
            />
          </Field>
          <Field label="FSSAI registration number (optional)" htmlFor="fssaiNumber" hint="14 digits">
            <Input
              id="fssaiNumber"
              value={form.fssaiNumber}
              onChange={(e) => set('fssaiNumber', e.target.value.replace(/\D/g, '').slice(0, 14))}
              inputMode="numeric"
              placeholder="12345678901234"
            />
          </Field>
        </div>

        <div className="space-y-4 rounded-xl border border-stone-200 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-stone-900">Kitchen address (private)</h3>
            <Button type="button" variant="outline" size="sm" onClick={detectLocation} loading={locating}>
              <LocateFixed className="h-4 w-4" /> Use my location
            </Button>
          </div>
          <Field label="Address line 1" htmlFor="addressLine1">
            <Input
              id="addressLine1"
              value={form.addressLine1}
              onChange={(e) => set('addressLine1', e.target.value)}
              placeholder="House / flat no., street"
              required
              minLength={3}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address line 2 (optional)" htmlFor="addressLine2">
              <Input
                id="addressLine2"
                value={form.addressLine2}
                onChange={(e) => set('addressLine2', e.target.value)}
              />
            </Field>
            <Field label="Landmark (optional)" htmlFor="landmark">
              <Input id="landmark" value={form.landmark} onChange={(e) => set('landmark', e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Area name" htmlFor="areaName">
              <Input
                id="areaName"
                value={form.areaName}
                onChange={(e) => set('areaName', e.target.value)}
                placeholder="Sector 15"
                required
                minLength={2}
              />
            </Field>
            <Field label="Pincode" htmlFor="pincode">
              <Input
                id="pincode"
                value={form.pincode}
                onChange={(e) => set('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                inputMode="numeric"
                placeholder="201301"
                required
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City" htmlFor="city">
              <Input
                id="city"
                value={form.city}
                onChange={(e) => set('city', e.target.value)}
                required
                minLength={2}
              />
            </Field>
            <Field label="State" htmlFor="state">
              <Input
                id="state"
                value={form.state}
                onChange={(e) => set('state', e.target.value)}
                required
                minLength={2}
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Latitude" htmlFor="kyc-latitude" hint="Auto-filled when you detect your location.">
              <Input
                id="kyc-latitude"
                value={form.latitude}
                onChange={(e) => set('latitude', e.target.value)}
                inputMode="decimal"
                placeholder="28.6139"
                required
              />
            </Field>
            <Field label="Longitude" htmlFor="kyc-longitude">
              <Input
                id="kyc-longitude"
                value={form.longitude}
                onChange={(e) => set('longitude', e.target.value)}
                inputMode="decimal"
                placeholder="77.2090"
                required
              />
            </Field>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <Field label="Opens at (optional)" htmlFor="opensAt">
            <Input
              id="opensAt"
              type="time"
              value={form.opensAt}
              onChange={(e) => set('opensAt', e.target.value)}
            />
          </Field>
          <Field label="Closes at (optional)" htmlFor="closesAt">
            <Input
              id="closesAt"
              type="time"
              value={form.closesAt}
              onChange={(e) => set('closesAt', e.target.value)}
            />
          </Field>
          <Field label="Prep time (minutes)" htmlFor="prepTimeMinutes">
            <Input
              id="prepTimeMinutes"
              type="number"
              min={5}
              max={240}
              value={form.prepTimeMinutes}
              onChange={(e) => set('prepTimeMinutes', e.target.value)}
              required
            />
          </Field>
          <Field label="Daily order limit (optional)" htmlFor="dailyOrderLimit">
            <Input
              id="dailyOrderLimit"
              type="number"
              min={1}
              max={500}
              value={form.dailyOrderLimit}
              onChange={(e) => set('dailyOrderLimit', e.target.value)}
            />
          </Field>
        </div>

        <Button type="submit" size="lg" className="w-full" loading={busy}>
          <Send className="h-4 w-4" /> {submittingLabel}
        </Button>
      </form>
    </Card>
  );
}
