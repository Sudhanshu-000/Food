'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Clock, LocateFixed, MapPin, Star, Store, UtensilsCrossed } from 'lucide-react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Spinner,
  api,
  errorMessage,
  formatMeters,
} from '@ghar-ka-khana/web-kit';
import { SellerPanel } from './seller-panel';
import type { NearbySellerCard } from './types';

export function KitchensTab({ onOrderPlaced }: { onOrderPlaced: () => void }) {
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [sellers, setSellers] = useState<NearbySellerCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');

  const loadSellers = useCallback(async (latitude: number, longitude: number) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<NearbySellerCard[]>(
        `/location/sellers/nearby?latitude=${latitude}&longitude=${longitude}&limit=30`,
      );
      setSellers(response);
    } catch (err) {
      setError(errorMessage(err));
      setSellers([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (coords) void loadSellers(coords.latitude, coords.longitude);
  }, [coords, loadSellers]);

  const detectLocation = () => {
    setLocError(null);
    if (!navigator.geolocation) {
      setLocError('Is browser mein location support nahi hai. Neeche manually latitude/longitude daalein.');
      setManualOpen(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        setCoords({
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6)),
        });
      },
      (geoError) => {
        setLocating(false);
        const messages: Record<number, string> = {
          1: 'Location permission deny ho gayi. Browser settings se allow karein, ya manually coordinates daalein.',
          2: 'Location available nahi hai. Please try again.',
          3: 'Location request timeout ho gaya. Dobara try karein.',
        };
        setLocError(messages[geoError.code] ?? 'Location nahi mili. Manually coordinates daalein.');
        setManualOpen(true);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };

  const applyManual = (event: FormEvent) => {
    event.preventDefault();
    setLocError(null);
    const latitude = Number(manualLat);
    const longitude = Number(manualLng);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      setLocError('Latitude -90 se 90 ke beech hona chahiye.');
      return;
    }
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      setLocError('Longitude -180 se 180 ke beech hona chahiye.');
      return;
    }
    setCoords({ latitude, longitude });
  };

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-100 text-orange-700">
              <MapPin className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-semibold text-stone-900">Apni location set karein</h2>
              <p className="mt-1 text-sm text-stone-600">
                Hum sirf aapke <strong>2 KM radius</strong> ke approved home kitchens dikhate hain.
                {coords && (
                  <span className="ml-1 text-xs text-stone-500">
                    ({coords.latitude.toFixed(4)}, {coords.longitude.toFixed(4)})
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button onClick={detectLocation} loading={locating}>
              <LocateFixed className="h-4 w-4" /> {coords ? 'Update location' : 'Detect my location'}
            </Button>
            <Button variant="outline" onClick={() => setManualOpen((value) => !value)}>
              Enter manually
            </Button>
          </div>
        </div>

        {locError && (
          <Alert tone="warning" className="mt-4">
            {locError}
          </Alert>
        )}

        {manualOpen && (
          <form onSubmit={applyManual} className="mt-4 grid gap-3 rounded-xl bg-stone-50 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Latitude" htmlFor="manual-lat">
              <Input
                id="manual-lat"
                inputMode="decimal"
                placeholder="e.g. 28.6139"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                required
              />
            </Field>
            <Field label="Longitude" htmlFor="manual-lng">
              <Input
                id="manual-lng"
                inputMode="decimal"
                placeholder="e.g. 77.2090"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                required
              />
            </Field>
            <Button type="submit" variant="secondary">
              Find kitchens
            </Button>
          </form>
        )}
      </Card>

      {!coords && !loading && (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <UtensilsCrossed className="h-10 w-10 text-orange-400" />
          <p className="font-semibold text-stone-900">Location detect karke nearby kitchens dekhein</p>
          <p className="max-w-md text-sm text-stone-600">
            &ldquo;Detect my location&rdquo; par click karein aur browser ki location permission allow karein.
            Testing ke liye manually bhi coordinates daal sakte hain.
          </p>
        </Card>
      )}

      {error && <Alert tone="error">{error}</Alert>}

      {loading && <Spinner label="Nearby kitchens dhoond rahe hain…" />}

      {coords && !loading && !error && sellers.length === 0 && (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <Store className="h-10 w-10 text-stone-400" />
          <p className="font-semibold text-stone-900">2 KM radius mein abhi koi kitchen live nahi hai</p>
          <p className="max-w-md text-sm text-stone-600">
            Home chefs jab kitchen ONLINE karte hain aur admin approve karta hai, wo yahan dikhte hain.
            Thodi der baad refresh karein ya location update karein.
          </p>
        </Card>
      )}

      {coords && !loading && sellers.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-stone-700">
              {sellers.length} kitchen{sellers.length > 1 ? 's' : ''} aapke 2 KM ke andar
            </p>
            <Button variant="ghost" size="sm" onClick={() => void loadSellers(coords.latitude, coords.longitude)}>
              Refresh
            </Button>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sellers.map((seller) => (
              <Card key={seller.id} className="flex flex-col overflow-hidden">
                <div className="relative h-36 bg-gradient-to-br from-orange-100 to-amber-50">
                  {seller.profilePhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={seller.profilePhotoUrl}
                      alt={seller.kitchenName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Store className="h-10 w-10 text-orange-300" />
                    </div>
                  )}
                  <span className="absolute left-3 top-3">
                    <Badge tone="green">LIVE</Badge>
                  </span>
                  <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2 py-0.5 text-xs font-semibold text-stone-800 shadow-sm">
                    {seller.distanceLabel || formatMeters(seller.distanceMeters)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="font-semibold text-stone-900">{seller.kitchenName}</h3>
                  <p className="text-xs text-stone-500">
                    by {seller.ownerDisplayName} · {seller.areaName}, {seller.city}
                  </p>
                  {seller.bio && <p className="mt-2 line-clamp-2 text-sm text-stone-600">{seller.bio}</p>}
                  <div className="mt-3 flex items-center gap-3 text-xs text-stone-600">
                    <span className="inline-flex items-center gap-1">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {seller.ratingAverage.toFixed(1)} ({seller.ratingCount})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" /> ~{seller.prepTimeMinutes} min
                    </span>
                  </div>
                  <Button className="mt-4 w-full" onClick={() => setSelectedSellerId(seller.id)}>
                    <UtensilsCrossed className="h-4 w-4" /> View menu & order
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {selectedSellerId && coords && (
        <SellerPanel
          sellerId={selectedSellerId}
          coords={coords}
          onClose={() => setSelectedSellerId(null)}
          onOrderPlaced={() => {
            setSelectedSellerId(null);
            onOrderPlaced();
          }}
        />
      )}
    </div>
  );
}
