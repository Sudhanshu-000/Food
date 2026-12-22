'use client';

import { useCallback, useEffect, useState } from 'react';
import type { LegalTermsResponse, TermsAudience } from '@ghar-ka-khana/shared-types';
import { api, errorMessage } from './api';
import { useAuth, type NextStep } from './auth';
import { Alert, Button, Card, Spinner } from './ui';
import { formatDateTime } from './format';

interface TermsAcceptanceProps {
  audience: TermsAudience;
  /** Called after acceptance (or "Continue" if already accepted) with the fresh nextStep. */
  onDone: (nextStep: NextStep | null) => void;
}

/**
 * Shared Terms & Conditions reader + acceptance widget used by customer-web,
 * seller-web and admin-web. Content and version come from the admin-managed
 * legal document for the given audience.
 */
export function TermsAcceptance({ audience, onDone }: TermsAcceptanceProps) {
  const { refreshMe, nextStep } = useAuth();
  const [doc, setDoc] = useState<LegalTermsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<LegalTermsResponse>(`/legal/terms/${audience}`);
      setDoc(result);
      setChecked(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    void load();
  }, [load]);

  const accept = async () => {
    if (!doc) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/legal/terms/accept', { audience, version: doc.version });
      const me = await refreshMe();
      onDone(me?.nextStep ?? null);
    } catch (err) {
      setError(errorMessage(err));
      // A newer version may have been published while reading — reload it.
      void load();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !doc) {
    return (
      <Card className="p-10">
        <div className="flex flex-col items-center gap-3 text-stone-600">
          <Spinner />
          <p className="text-sm">Terms &amp; Conditions load ho rahe hain...</p>
        </div>
      </Card>
    );
  }

  if (!doc) {
    return (
      <Card className="space-y-4 p-7">
        <Alert tone="error">{error ?? 'Terms & Conditions load nahi ho paye.'}</Alert>
        <Button variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </Card>
    );
  }

  const alreadyAccepted = doc.accepted && !doc.needsAcceptance;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-stone-200 bg-stone-50 px-6 py-5">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-bold text-stone-900">{doc.title}</h1>
          <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">
            v{doc.version}
          </span>
        </div>
        {doc.summary && <p className="mt-1 text-sm text-stone-600">{doc.summary}</p>}
        <p className="mt-2 text-xs text-stone-500">
          Effective: {formatDateTime(doc.effectiveAt)} · Last updated: {formatDateTime(doc.updatedAt)}
        </p>
      </div>

      <div className="max-h-[55vh] overflow-y-auto whitespace-pre-wrap px-6 py-5 font-sans text-sm leading-6 text-stone-700">
        {doc.content}
      </div>

      <div className="space-y-4 border-t border-stone-200 bg-stone-50 px-6 py-5">
        {error && <Alert tone="error">{error}</Alert>}
        {alreadyAccepted ? (
          <Alert tone="success">
            Aapne {doc.title} (v{doc.version}) accept kar liya hai
            {doc.acceptedAt ? ` — ${formatDateTime(doc.acceptedAt)}` : ''}.
          </Alert>
        ) : (
          <label className="flex cursor-pointer items-start gap-3 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
            />
            <span>
              Maine <strong>{doc.title}</strong> (version {doc.version}) poora padh liya hai aur main in
              Terms &amp; Conditions se agree karta/karti hoon.
            </span>
          </label>
        )}

        <Button
          size="lg"
          className="w-full"
          disabled={!alreadyAccepted && !checked}
          loading={busy}
          onClick={() => {
            if (alreadyAccepted) onDone(nextStep);
            else void accept();
          }}
        >
          {alreadyAccepted ? 'Continue' : 'Accept & continue'}
        </Button>
      </div>
    </Card>
  );
}
