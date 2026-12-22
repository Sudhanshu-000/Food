'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BadgeIndianRupee,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Star,
  Store,
  X,
} from 'lucide-react';
import type {
  CustomerOrderView,
  PublicDishView,
  PublicSellerDetail,
  RazorpayCheckoutSession,
} from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Badge,
  Button,
  Field,
  Input,
  Select,
  Spinner,
  api,
  errorMessage,
  formatINR,
  openRazorpayCheckout,
  useAuth,
} from '@ghar-ka-khana/web-kit';
import type { AddressRecord } from './types';

const PAYMENT_METHODS = [
  { id: 'COD', label: 'Cash on Delivery', hint: 'Delivery par cash dein' },
  { id: 'WALLET', label: 'Wallet', hint: 'Ghar Ka Khana wallet balance' },
  { id: 'RAZORPAY', label: 'UPI / Card / Netbanking', hint: 'Razorpay secure checkout' },
] as const;

type PaymentMethod = (typeof PAYMENT_METHODS)[number]['id'];

interface AddressFormState {
  label: 'HOME' | 'WORK' | 'OTHER';
  contactName: string;
  contactPhone: string;
  line1: string;
  line2: string;
  landmark: string;
  areaName: string;
  city: string;
  state: string;
  pincode: string;
  latitude: string;
  longitude: string;
  instructions: string;
}

function emptyAddressForm(
  name: string,
  phone: string,
  coords: { latitude: number; longitude: number },
): AddressFormState {
  return {
    label: 'HOME',
    contactName: name,
    contactPhone: phone,
    line1: '',
    line2: '',
    landmark: '',
    areaName: '',
    city: '',
    state: '',
    pincode: '',
    latitude: String(coords.latitude),
    longitude: String(coords.longitude),
    instructions: '',
  };
}

export function SellerPanel({
  sellerId,
  coords,
  onClose,
  onOrderPlaced,
}: {
  sellerId: string;
  coords: { latitude: number; longitude: number };
  onClose: () => void;
  onOrderPlaced: () => void;
}) {
  const { user, me } = useAuth();
  const [detail, setDetail] = useState<PublicSellerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cart, setCart] = useState<Record<string, number>>({});
  const [addresses, setAddresses] = useState<AddressRecord[]>([]);
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressForm, setAddressForm] = useState<AddressFormState>(() =>
    emptyAddressForm(user?.name ?? '', user?.phone ?? '', coords),
  );
  const [savingAddress, setSavingAddress] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [placing, setPlacing] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<PublicSellerDetail>(
        `/location/sellers/${sellerId}?latitude=${coords.latitude}&longitude=${coords.longitude}`,
      );
      setDetail(response);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [sellerId, coords.latitude, coords.longitude]);

  const loadAddresses = useCallback(async () => {
    setAddressesLoading(true);
    try {
      const response = await api.get<AddressRecord[]>('/location/addresses');
      setAddresses(response);
      if (response.length > 0) {
        setSelectedAddressId((current) => {
          if (current && response.some((address) => address.id === current)) return current;
          const preferred = response.find((address) => address.isDefault) ?? response[0];
          return preferred.id;
        });
      } else {
        setShowAddressForm(true);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setAddressesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDetail();
    void loadAddresses();
  }, [loadDetail, loadAddresses]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const cartItems = useMemo(() => {
    if (!detail) return [];
    return detail.dishes
      .filter((dish) => (cart[dish.id] ?? 0) > 0)
      .map((dish) => ({ dish, quantity: cart[dish.id] ?? 0 }));
  }, [detail, cart]);

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.dish.price * item.quantity, 0),
    [cartItems],
  );

  const addDish = (dish: PublicDishView) => {
    if (!dish.inStock) return;
    setCart((current) => {
      const nextQty = Math.min(current[dish.id] ?? 0, dish.availablePortions - 1) + 1;
      return { ...current, [dish.id]: Math.min(nextQty, dish.availablePortions) };
    });
  };

  const removeDish = (dish: PublicDishView) => {
    setCart((current) => {
      const nextQty = Math.max((current[dish.id] ?? 0) - 1, 0);
      const next = { ...current };
      if (nextQty === 0) delete next[dish.id];
      else next[dish.id] = nextQty;
      return next;
    });
  };

  const setAddressField = <K extends keyof AddressFormState>(key: K, value: AddressFormState[K]) => {
    setAddressForm((current) => ({ ...current, [key]: value }));
  };

  const saveAddress = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const latitude = Number(addressForm.latitude);
    const longitude = Number(addressForm.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setError('Address ke liye valid latitude/longitude chahiye.');
      return;
    }
    setSavingAddress(true);
    try {
      const created = await api.post<AddressRecord>('/location/addresses', {
        label: addressForm.label,
        contactName: addressForm.contactName.trim(),
        contactPhone: addressForm.contactPhone.trim(),
        line1: addressForm.line1.trim(),
        ...(addressForm.line2.trim() ? { line2: addressForm.line2.trim() } : {}),
        ...(addressForm.landmark.trim() ? { landmark: addressForm.landmark.trim() } : {}),
        areaName: addressForm.areaName.trim(),
        city: addressForm.city.trim(),
        state: addressForm.state.trim(),
        pincode: addressForm.pincode.trim(),
        latitude,
        longitude,
        ...(addressForm.instructions.trim() ? { instructions: addressForm.instructions.trim() } : {}),
        isDefault: addresses.length === 0,
      });
      setAddresses((current) => [created, ...current]);
      setSelectedAddressId(created.id);
      setShowAddressForm(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSavingAddress(false);
    }
  };

  const placeOrder = async () => {
    if (!detail) return;
    setError(null);
    if (cartItems.length === 0) {
      setError('Pehle kam se kam ek dish select karein.');
      return;
    }
    if (!selectedAddressId) {
      setError('Delivery address select karein ya naya add karein.');
      return;
    }
    setPlacing(true);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : undefined;
      const order = await api.post<CustomerOrderView>('/orders', {
        sellerId: detail.seller.id,
        addressId: selectedAddressId,
        items: cartItems.map((item) => ({ dishId: item.dish.id, quantity: item.quantity })),
        paymentMethod,
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });

      if (paymentMethod === 'RAZORPAY') {
        const session = await api.post<RazorpayCheckoutSession>('/payments/create-order', {
          orderId: order.id,
        });
        try {
          const razorpayResponse = await openRazorpayCheckout(
            session,
            `${detail.seller.kitchenName} · Order #${order.orderNumber}`,
          );
          await api.post('/payments/verify', {
            orderId: order.id,
            razorpayOrderId: razorpayResponse.razorpay_order_id,
            razorpayPaymentId: razorpayResponse.razorpay_payment_id,
            razorpaySignature: razorpayResponse.razorpay_signature,
          });
        } catch (paymentError) {
          setError(
            `Order #${order.orderNumber} create ho gaya, lekin online payment complete nahi hua: ${errorMessage(paymentError)} Aap "My orders" tab se dobara payment kar sakte hain.`,
          );
          setPlacing(false);
          return;
        }
      }

      setCart({});
      onOrderPlaced();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-3 sm:p-6" role="dialog" aria-modal="true">
      <div className="mx-auto w-full max-w-3xl rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <Button variant="ghost" size="sm" onClick={onClose} aria-label="Back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            {detail ? (
              <div>
                <h2 className="text-lg font-bold text-stone-900">{detail.seller.kitchenName}</h2>
                <p className="text-xs text-stone-500">
                  {detail.seller.ownerDisplayName} · {detail.seller.areaName}, {detail.seller.city}
                  {detail.seller.distanceLabel ? ` · ${detail.seller.distanceLabel}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-600">
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    {detail.seller.ratingAverage.toFixed(1)} ({detail.seller.ratingCount})
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> ~{detail.seller.prepTimeMinutes} min prep
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" /> Exact address privacy ke liye hidden
                  </span>
                </div>
              </div>
            ) : (
              <p className="font-semibold text-stone-900">Kitchen menu</p>
            )}
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto p-4 sm:p-5">
          {error && <Alert tone="error">{error}</Alert>}
          {loading && <Spinner label="Menu load ho raha hai…" />}

          {detail && !loading && (
            <>
              <div className="space-y-3">
                {detail.dishes.length === 0 && (
                  <Alert tone="info">Is kitchen mein abhi koi approved dish nahi hai.</Alert>
                )}
                {detail.dishes.map((dish) => {
                  const quantity = cart[dish.id] ?? 0;
                  return (
                    <div
                      key={dish.id}
                      className="flex gap-3 rounded-xl border border-stone-200 p-3 sm:gap-4"
                    >
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-stone-100 sm:h-24 sm:w-24">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={dish.imageUrl} alt={dish.name} className="h-full w-full object-cover" />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-stone-900">{dish.name}</h3>
                            <span
                              className={`rounded border px-1 text-[10px] font-bold ${
                                dish.foodType === 'VEG'
                                  ? 'border-emerald-600 text-emerald-700'
                                  : 'border-red-600 text-red-700'
                              }`}
                            >
                              {dish.foodType === 'VEG' ? 'VEG' : 'NON-VEG'}
                            </span>
                            {!dish.inStock && <Badge tone="red">Out of stock</Badge>}
                          </div>
                          {dish.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-stone-600">{dish.description}</p>
                          )}
                          <p className="mt-1 text-xs text-stone-500">
                            {dish.category}
                            {dish.prepTimeMinutes ? ` · ${dish.prepTimeMinutes} min` : ''} ·{' '}
                            {dish.availablePortions} portions left
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-stone-900">{formatINR(dish.price)}</p>
                          {quantity > 0 ? (
                            <div className="flex items-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => removeDish(dish)}
                                aria-label={`Remove ${dish.name}`}
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </Button>
                              <span className="w-5 text-center text-sm font-semibold">{quantity}</span>
                              <Button size="sm" onClick={() => addDish(dish)} aria-label={`Add ${dish.name}`}>
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <Button variant="outline" size="sm" onClick={() => addDish(dish)} disabled={!dish.inStock}>
                              <Plus className="h-3.5 w-3.5" /> Add
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-4 rounded-xl border border-orange-200 bg-orange-50/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                    <ShoppingBag className="h-4 w-4 text-orange-600" /> Your order
                  </h3>
                  {cartItems.length > 0 && (
                    <span className="text-sm font-semibold text-stone-900">{formatINR(subtotal)}</span>
                  )}
                </div>

                {cartItems.length === 0 ? (
                  <p className="text-sm text-stone-600">Cart khali hai — upar se dish add karein.</p>
                ) : (
                  <div className="space-y-1 text-sm">
                    {cartItems.map(({ dish, quantity }) => (
                      <div key={dish.id} className="flex justify-between text-stone-700">
                        <span>
                          {quantity} × {dish.name}
                        </span>
                        <span>{formatINR(dish.price * quantity)}</span>
                      </div>
                    ))}
                    <p className="pt-1 text-xs text-stone-500">
                      Delivery fee, packaging, platform fee, GST aur coupon discount order place karte waqt
                      backend calculate karega.
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-stone-800">Delivery address</p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setShowAddressForm((value) => !value);
                        setError(null);
                      }}
                    >
                      {showAddressForm ? 'Cancel' : 'Add new address'}
                    </Button>
                  </div>

                  {addressesLoading ? (
                    <p className="text-xs text-stone-500">Addresses load ho rahe hain…</p>
                  ) : addresses.length > 0 ? (
                    <Select
                      value={selectedAddressId}
                      onChange={(e) => setSelectedAddressId(e.target.value)}
                    >
                      {addresses.map((address) => (
                        <option key={address.id} value={address.id}>
                          {address.label} — {address.line1}, {address.areaName}, {address.city} ({address.pincode})
                        </option>
                      ))}
                    </Select>
                  ) : (
                    !showAddressForm && (
                      <Alert tone="warning">Koi address saved nahi hai. Naya address add karein.</Alert>
                    )
                  )}

                  {showAddressForm && (
                    <form onSubmit={saveAddress} className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
                      <div className="grid gap-3 sm:grid-cols-3">
                        <Field label="Label">
                          <Select
                            value={addressForm.label}
                            onChange={(e) =>
                              setAddressField('label', e.target.value as AddressFormState['label'])
                            }
                          >
                            <option value="HOME">HOME</option>
                            <option value="WORK">WORK</option>
                            <option value="OTHER">OTHER</option>
                          </Select>
                        </Field>
                        <Field label="Contact name">
                          <Input
                            value={addressForm.contactName}
                            onChange={(e) => setAddressField('contactName', e.target.value)}
                            required
                            minLength={2}
                          />
                        </Field>
                        <Field label="Contact phone">
                          <Input
                            value={addressForm.contactPhone}
                            onChange={(e) =>
                              setAddressField('contactPhone', e.target.value.replace(/\D/g, '').slice(0, 10))
                            }
                            inputMode="numeric"
                            required
                          />
                        </Field>
                      </div>
                      <Field label="Flat / House no. & street">
                        <Input
                          value={addressForm.line1}
                          onChange={(e) => setAddressField('line1', e.target.value)}
                          placeholder="H.No 12, Street 4"
                          required
                          minLength={3}
                        />
                      </Field>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Line 2 (optional)">
                          <Input
                            value={addressForm.line2}
                            onChange={(e) => setAddressField('line2', e.target.value)}
                          />
                        </Field>
                        <Field label="Landmark (optional)">
                          <Input
                            value={addressForm.landmark}
                            onChange={(e) => setAddressField('landmark', e.target.value)}
                          />
                        </Field>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Area name">
                          <Input
                            value={addressForm.areaName}
                            onChange={(e) => setAddressField('areaName', e.target.value)}
                            placeholder="Sector 15"
                            required
                            minLength={2}
                          />
                        </Field>
                        <Field label="Pincode">
                          <Input
                            value={addressForm.pincode}
                            onChange={(e) =>
                              setAddressField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))
                            }
                            inputMode="numeric"
                            required
                          />
                        </Field>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="City">
                          <Input
                            value={addressForm.city}
                            onChange={(e) => setAddressField('city', e.target.value)}
                            required
                            minLength={2}
                          />
                        </Field>
                        <Field label="State">
                          <Input
                            value={addressForm.state}
                            onChange={(e) => setAddressField('state', e.target.value)}
                            required
                            minLength={2}
                          />
                        </Field>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="Latitude" hint="Detected location se auto-filled.">
                          <Input
                            value={addressForm.latitude}
                            onChange={(e) => setAddressField('latitude', e.target.value)}
                            inputMode="decimal"
                            required
                          />
                        </Field>
                        <Field label="Longitude">
                          <Input
                            value={addressForm.longitude}
                            onChange={(e) => setAddressField('longitude', e.target.value)}
                            inputMode="decimal"
                            required
                          />
                        </Field>
                      </div>
                      <Field label="Delivery instructions (optional)">
                        <Input
                          value={addressForm.instructions}
                          onChange={(e) => setAddressField('instructions', e.target.value)}
                          placeholder="Gate par bell bajayein"
                        />
                      </Field>
                      <Button type="submit" variant="secondary" loading={savingAddress}>
                        Save address
                      </Button>
                    </form>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-stone-800">Payment method</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {PAYMENT_METHODS.map((method) => (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setPaymentMethod(method.id)}
                        className={`rounded-xl border p-3 text-left transition ${
                          paymentMethod === method.id
                            ? 'border-orange-500 bg-white ring-2 ring-orange-100'
                            : 'border-stone-200 bg-white hover:border-stone-300'
                        }`}
                      >
                        <p className="text-sm font-semibold text-stone-900">{method.label}</p>
                        <p className="mt-0.5 text-xs text-stone-500">{method.hint}</p>
                        {method.id === 'WALLET' && (
                          <p className="mt-1 text-xs font-medium text-orange-700">
                            Balance: {formatINR(me?.wallet?.balance ?? 0)}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                  {paymentMethod === 'RAZORPAY' && (
                    <p className="text-xs text-stone-500">
                      Order place hone ke baad Razorpay checkout khulega. Test keys aur webhook ke liye
                      backend .env mein RAZORPAY_* keys configure honi chahiye.
                    </p>
                  )}
                </div>

                <Button
                  size="lg"
                  className="w-full"
                  loading={placing}
                  disabled={cartItems.length === 0 || !selectedAddressId}
                  onClick={() => void placeOrder()}
                >
                  <BadgeIndianRupee className="h-5 w-5" /> Place order · {formatINR(subtotal)} (before fees)
                </Button>
                <p className="flex items-center gap-1 text-center text-xs text-stone-500">
                  <Store className="h-3.5 w-3.5" /> Kitchen ko aapka exact address nahi dikhta — sirf area aur
                  distance.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
