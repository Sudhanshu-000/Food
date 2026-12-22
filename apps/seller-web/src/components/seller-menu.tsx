'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Plus, RefreshCw, Save, Trash2, UtensilsCrossed, X } from 'lucide-react';
import type { LivePhoto } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LiveCameraCapture,
  Select,
  Spinner,
  Textarea,
  api,
  errorMessage,
  formatINR,
} from '@ghar-ka-khana/web-kit';
import type { SellerDishRecord, SellerProfileLite } from './types';

const CATEGORIES = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Sweets', 'Beverages', 'Tiffin'];
const FOOD_TYPE_OPTIONS = [
  { value: 'VEG', label: 'Veg' },
  { value: 'NON_VEG', label: 'Non-veg' },
  { value: 'EGG', label: 'Egg' },
  { value: 'VEGAN', label: 'Vegan' },
];

const STATUS_TONE: Record<string, 'green' | 'amber' | 'red' | 'blue' | 'neutral'> = {
  APPROVED: 'green',
  PENDING_APPROVAL: 'amber',
  REJECTED: 'red',
  DRAFT: 'neutral',
  OUT_OF_STOCK: 'amber',
  ARCHIVED: 'neutral',
};

interface DishFormState {
  name: string;
  description: string;
  category: string;
  foodType: string;
  price: string;
  prepTimeMinutes: string;
  availablePortions: string;
  dailyLimit: string;
  spiceLevel: string;
}

const EMPTY_DISH_FORM: DishFormState = {
  name: '',
  description: '',
  category: 'Lunch',
  foodType: 'VEG',
  price: '',
  prepTimeMinutes: '30',
  availablePortions: '10',
  dailyLimit: '',
  spiceLevel: '1',
};

export function SellerMenu({ profile }: { profile: SellerProfileLite }) {
  const [dishes, setDishes] = useState<SellerDishRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<DishFormState>(EMPTY_DISH_FORM);
  const [image, setImage] = useState<LivePhoto | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [portionDrafts, setPortionDrafts] = useState<Record<string, string>>({});
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams();
        if (statusFilter) params.set('status', statusFilter);
        if (search.trim()) params.set('search', search.trim());
        const query = params.toString();
        const response = await api.get<SellerDishRecord[]>(
          `/sellers/me/dishes${query ? `?${query}` : ''}`,
        );
        setDishes(response);
        setError(null);
      } catch (err) {
        if (!silent) setError(errorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [statusFilter, search],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const setField = <K extends keyof DishFormState>(key: K, value: DishFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submitDish = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNotice(null);
    if (!image) {
      setFormError('Dish ki live camera photo zaroori hai.');
      return;
    }
    const price = Number(form.price);
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Valid price daalein.');
      return;
    }
    const prep = Number(form.prepTimeMinutes);
    if (!Number.isFinite(prep) || prep < 5 || prep > 240) {
      setFormError('Prep time 5 se 240 minutes ke beech hona chahiye.');
      return;
    }
    const portions = Number(form.availablePortions);
    if (!Number.isInteger(portions) || portions < 0 || portions > 200) {
      setFormError('Available portions 0 se 200 ke beech integer hona chahiye.');
      return;
    }
    if (form.dailyLimit.trim()) {
      const dailyLimit = Number(form.dailyLimit);
      if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 200) {
        setFormError('Daily limit 1 se 200 ke beech hona chahiye.');
        return;
      }
      if (dailyLimit < portions) {
        setFormError('Daily limit available portions se kam nahi ho sakta.');
        return;
      }
    }

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      category: form.category.trim(),
      foodType: form.foodType,
      price,
      image,
      prepTimeMinutes: Math.round(prep),
      availablePortions: portions,
      spiceLevel: Number(form.spiceLevel),
    };
    if (form.description.trim()) payload.description = form.description.trim();
    if (form.dailyLimit.trim()) payload.dailyLimit = Number(form.dailyLimit);

    setCreating(true);
    try {
      await api.post('/sellers/me/dishes', payload);
      setForm({ ...EMPTY_DISH_FORM, category: form.category, foodType: form.foodType });
      setImage(null);
      setShowForm(false);
      setNotice(
        'Dish submit ho gaya! Admin approval ke baad ye customers ko 2 KM radius mein dikhega.',
      );
      await load(true);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  const savePortions = async (dish: SellerDishRecord) => {
    const raw = portionDrafts[dish.id] ?? String(dish.availablePortions);
    const value = Number(raw);
    if (!Number.isInteger(value) || value < 0 || value > 200) {
      setError('Available portions 0 se 200 ke beech integer hona chahiye.');
      return;
    }
    setError(null);
    setNotice(null);
    setRowBusy(`${dish.id}:portions`);
    try {
      await api.patch(`/sellers/me/dishes/${dish.id}/portions`, { availablePortions: value });
      setNotice(`${dish.name}: aaj ke liye ${value} portions set ho gaye.`);
      setPortionDrafts((current) => {
        const next = { ...current };
        delete next[dish.id];
        return next;
      });
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRowBusy(null);
    }
  };

  const archiveDish = async (dish: SellerDishRecord) => {
    if (!window.confirm(`"${dish.name}" ko archive karna hai? Customers ko nahi dikhega.`)) return;
    setError(null);
    setNotice(null);
    setRowBusy(`${dish.id}:archive`);
    try {
      await api.delete(`/sellers/me/dishes/${dish.id}`);
      setNotice(`${dish.name} archive ho gaya.`);
      await load(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRowBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {profile.kitchenStatus === 'OFFLINE' && (
        <Alert tone="warning">
          Kitchen abhi OFFLINE hai. Dishes add kar sakte hain, lekin customers tabhi order karenge jab
          Kitchen tab se status ONLINE karenge.
        </Alert>
      )}
      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-stone-900">
              <UtensilsCrossed className="h-5 w-5 text-orange-600" /> Menu & dishes
            </h2>
            <p className="mt-1 text-xs text-stone-500">
              Naya dish admin approval ke baad live hota hai. Portions roz update karein.
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void load(true)} loading={refreshing}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              {showForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showForm ? 'Close form' : 'Add new dish'}
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="Filter by status" htmlFor="dish-status-filter">
            <Select
              id="dish-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_APPROVAL">Pending approval</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="OUT_OF_STOCK">Out of stock</option>
              <option value="ARCHIVED">Archived</option>
            </Select>
          </Field>
          <Field label="Search dish" htmlFor="dish-search">
            <Input
              id="dish-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Paneer, dal, roti..."
            />
          </Field>
        </div>
      </Card>

      {showForm && (
        <Card className="p-5">
          <h3 className="font-semibold text-stone-900">New dish</h3>
          <form onSubmit={submitDish} className="mt-4 space-y-4">
            {formError && <Alert tone="error">{formError}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Dish name" htmlFor="dish-name">
                <Input
                  id="dish-name"
                  value={form.name}
                  onChange={(e) => setField('name', e.target.value)}
                  placeholder="Paneer Butter Masala"
                  required
                  minLength={2}
                />
              </Field>
              <Field label="Category" htmlFor="dish-category">
                <Select
                  id="dish-category"
                  value={form.category}
                  onChange={(e) => setField('category', e.target.value)}
                >
                  {CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <Field label="Description (optional)" htmlFor="dish-description">
              <Textarea
                id="dish-description"
                value={form.description}
                onChange={(e) => setField('description', e.target.value)}
                placeholder="Fresh paneer, creamy gravy, 2 rotis ke saath..."
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-4">
              <Field label="Food type" htmlFor="dish-food-type">
                <Select
                  id="dish-food-type"
                  value={form.foodType}
                  onChange={(e) => setField('foodType', e.target.value)}
                >
                  {FOOD_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Price (₹)" htmlFor="dish-price">
                <Input
                  id="dish-price"
                  type="number"
                  min={1}
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setField('price', e.target.value)}
                  placeholder="180"
                  required
                />
              </Field>
              <Field label="Prep time (min)" htmlFor="dish-prep">
                <Input
                  id="dish-prep"
                  type="number"
                  min={5}
                  max={240}
                  value={form.prepTimeMinutes}
                  onChange={(e) => setField('prepTimeMinutes', e.target.value)}
                  required
                />
              </Field>
              <Field label="Spice level" htmlFor="dish-spice">
                <Select
                  id="dish-spice"
                  value={form.spiceLevel}
                  onChange={(e) => setField('spiceLevel', e.target.value)}
                >
                  <option value="0">Mild</option>
                  <option value="1">Medium</option>
                  <option value="2">Spicy</option>
                  <option value="3">Extra spicy</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Available portions today" htmlFor="dish-portions">
                <Input
                  id="dish-portions"
                  type="number"
                  min={0}
                  max={200}
                  value={form.availablePortions}
                  onChange={(e) => setField('availablePortions', e.target.value)}
                  required
                />
              </Field>
              <Field label="Daily limit (optional)" htmlFor="dish-daily-limit">
                <Input
                  id="dish-daily-limit"
                  type="number"
                  min={1}
                  max={200}
                  value={form.dailyLimit}
                  onChange={(e) => setField('dailyLimit', e.target.value)}
                />
              </Field>
            </div>

            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4">
              <p className="text-sm font-semibold text-stone-900">Dish photo (live camera only)</p>
              <LiveCameraCapture
                purpose="DISH_IMAGE"
                label="Take a fresh photo of the dish"
                onUploaded={setImage}
              />
              {image && (
                <p className="text-xs text-emerald-700">
                  Photo uploaded ✓ — live camera se li gayi ({new Date(image.capturedAt).toLocaleString()})
                </p>
              )}
            </div>

            <Button type="submit" className="w-full sm:w-auto" loading={creating}>
              <Plus className="h-4 w-4" /> Submit dish for approval
            </Button>
          </form>
        </Card>
      )}

      {loading ? (
        <Spinner label="Dishes load ho rahi hain…" />
      ) : dishes.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <UtensilsCrossed className="h-10 w-10 text-orange-400" />
          <p className="font-semibold text-stone-900">Koi dish nahi mili</p>
          <p className="max-w-sm text-sm text-stone-600">
            "Add new dish" se apna pehla khana add karein. Admin approval ke baad customers ko dikhega.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {dishes.map((dish) => {
            const draftPortions = portionDrafts[dish.id] ?? String(dish.availablePortions);
            const portionsDirty = draftPortions !== String(dish.availablePortions);
            return (
              <Card key={dish.id} className="overflow-hidden">
                <div className="flex gap-4 p-4">
                  {dish.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={dish.imageUrl}
                      alt={dish.name}
                      className="h-24 w-24 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl bg-stone-100">
                      <UtensilsCrossed className="h-8 w-8 text-stone-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-stone-900">{dish.name}</p>
                        <p className="text-xs text-stone-500">
                          {dish.category} · {dish.foodType.replace('_', '-')} · {dish.prepTimeMinutes} min
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-stone-900">{formatINR(dish.price)}</p>
                        <Badge tone={STATUS_TONE[dish.status] ?? 'neutral'}>
                          {dish.status.replace(/_/g, ' ')}
                        </Badge>
                      </div>
                    </div>
                    {dish.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-stone-600">{dish.description}</p>
                    )}
                    {dish.status === 'REJECTED' && dish.rejectionReason && (
                      <Alert tone="error" className="mt-2">
                        Rejection reason: {dish.rejectionReason}
                      </Alert>
                    )}
                  </div>
                </div>

                {dish.status !== 'ARCHIVED' && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-stone-100 bg-stone-50 p-3">
                    <div className="w-32">
                      <label
                        htmlFor={`portions-${dish.id}`}
                        className="mb-1 block text-xs font-medium text-stone-600"
                      >
                        Available portions
                      </label>
                      <Input
                        id={`portions-${dish.id}`}
                        type="number"
                        min={0}
                        max={200}
                        value={draftPortions}
                        onChange={(e) =>
                          setPortionDrafts((current) => ({ ...current, [dish.id]: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      variant={portionsDirty ? 'primary' : 'outline'}
                      loading={rowBusy === `${dish.id}:portions`}
                      onClick={() => void savePortions(dish)}
                    >
                      <Save className="h-4 w-4" /> Save
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-red-700"
                      loading={rowBusy === `${dish.id}:archive`}
                      onClick={() => void archiveDish(dish)}
                    >
                      <Trash2 className="h-4 w-4" /> Archive
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
