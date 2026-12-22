'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  History,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { TERMS_AUDIENCE_LABELS, type TermsAudience } from '@ghar-ka-khana/shared-types';
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  Spinner,
  Textarea,
  api,
  errorMessage,
  formatDateTime,
} from '@ghar-ka-khana/web-kit';
import { AUDIENCES, type LegalDocumentRecord } from './types';

export function TermsTab() {
  const [docs, setDocs] = useState<LegalDocumentRecord[]>([]);
  const [audience, setAudience] = useState<TermsAudience>('CUSTOMER');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(
    async (nextAudience?: TermsAudience) => {
      setLoading(true);
      setError(null);
      try {
        const rows = await api.get<LegalDocumentRecord[]>('/admin/legal-documents');
        setDocs(rows);
        const target = nextAudience ?? audience;
        const active = rows.find((row) => row.audience === target && row.isActive);
        if (active) {
          setTitle(active.title);
          setSummary(active.summary ?? '');
          setContent(active.content);
        }
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [audience],
  );

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectAudience = (next: TermsAudience) => {
    setAudience(next);
    setInfo(null);
    setError(null);
    const active = docs.find((row) => row.audience === next && row.isActive);
    setTitle(active?.title ?? '');
    setSummary(active?.summary ?? '');
    setContent(active?.content ?? '');
  };

  const activeDoc = docs.find((row) => row.audience === audience && row.isActive) ?? null;
  const history = docs.filter((row) => row.audience === audience);
  const dirty =
    !activeDoc ||
    title.trim() !== activeDoc.title ||
    summary.trim() !== (activeDoc.summary ?? '') ||
    content.trim() !== activeDoc.content.trim();

  const publish = async () => {
    setError(null);
    setInfo(null);
    if (title.trim().length < 3) {
      setError('Title kam se kam 3 characters ka hona chahiye.');
      return;
    }
    if (content.trim().length < 20) {
      setError('Terms content kam se kam 20 characters ka hona chahiye.');
      return;
    }
    const label = TERMS_AUDIENCE_LABELS[audience];
    if (
      !window.confirm(
        `Publish new version for ${label}? Is audience ke sabhi users ko naya version dobara accept karna hoga.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const created = await api.post<LegalDocumentRecord>('/admin/legal-documents', {
        audience,
        title: title.trim(),
        summary: summary.trim() || undefined,
        content: content.trim(),
      });
      setInfo(`${label} ke liye version v${created.version} publish ho gaya. Users ko dobara accept karna hoga.`);
      await load(audience);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const activate = async (doc: LegalDocumentRecord) => {
    setError(null);
    setInfo(null);
    const label = TERMS_AUDIENCE_LABELS[doc.audience];
    if (!window.confirm(`Activate version v${doc.version} for ${label}?`)) return;
    setActivatingId(doc.id);
    try {
      await api.post(`/admin/legal-documents/${doc.id}/activate`, {});
      setInfo(`Version v${doc.version} ${label} ke liye active kar diya gaya.`);
      await load(audience);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActivatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-stone-900">
          <FileText className="h-5 w-5 text-orange-600" /> Terms &amp; Conditions manager
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Har role (customer / seller / delivery partner / admin) ke liye T&amp;C content yahan se
          customize karein. Naya version publish hone par us role ke sabhi verified users ko OTP ke baad
          naya T&amp;C accept karna hoga, uske baad hi profile step ya dashboard khulega.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {AUDIENCES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => selectAudience(item)}
            className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
              audience === item
                ? 'border-orange-600 bg-orange-600 text-white'
                : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {TERMS_AUDIENCE_LABELS[item]}
          </button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}

      {loading && docs.length === 0 ? (
        <Card className="flex items-center justify-center gap-3 p-10 text-stone-600">
          <Spinner /> <span className="text-sm">Legal documents load ho rahe hain...</span>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-3">
              <div>
                <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                  <ShieldCheck className="h-4 w-4 text-orange-600" />
                  {TERMS_AUDIENCE_LABELS[audience]}
                </h3>
                {activeDoc ? (
                  <p className="mt-0.5 text-xs text-stone-500">
                    Active version v{activeDoc.version} · effective {formatDateTime(activeDoc.effectiveAt)} ·{' '}
                    {activeDoc.acceptanceCount ?? 0} acceptances
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-amber-700">Koi active document nahi mila.</p>
                )}
              </div>
              {activeDoc && <Badge tone="green">LIVE v{activeDoc.version}</Badge>}
            </div>

            <div className="space-y-4">
              <Field label="Document title" htmlFor="legal-title">
                <Input
                  id="legal-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Customer Terms & Conditions"
                />
              </Field>

              <Field label="Short summary (optional, shown above content)" htmlFor="legal-summary">
                <Input
                  id="legal-summary"
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  placeholder="Order, payment, delivery, refund aur privacy rules."
                />
              </Field>

              <Field
                label="Full T&C content (markdown/plain text supported)"
                htmlFor="legal-content"
              >
                <Textarea
                  id="legal-content"
                  rows={20}
                  value={content}
                  onChange={(event) => setContent(event.target.value)}
                  className="font-mono text-xs leading-5"
                />
              </Field>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-stone-500">
                  Editing active v{activeDoc?.version ?? '-'} · Publish karne par naya version create hoga.
                </p>
                <Button onClick={() => void publish()} loading={busy} disabled={!dirty}>
                  <Send className="h-4 w-4" /> Publish new version
                </Button>
              </div>
            </div>
          </Card>

          <div className="space-y-5">
            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                <History className="h-4 w-4 text-orange-600" /> Version history
              </h3>
              <p className="mt-1 text-xs text-stone-500">
                Purana version dobara activate karke rollback kar sakte hain.
              </p>
              <div className="mt-4 space-y-3">
                {history.length === 0 && (
                  <p className="text-sm text-stone-500">Abhi koi version nahi hai.</p>
                )}
                {history.map((doc) => (
                  <div
                    key={doc.id}
                    className={`rounded-xl border p-3 text-sm ${
                      doc.isActive ? 'border-green-300 bg-green-50' : 'border-stone-200 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900">
                        v{doc.version} · {doc.title}
                      </span>
                      {doc.isActive ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Active
                        </span>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          loading={activatingId === doc.id}
                          onClick={() => void activate(doc)}
                        >
                          Activate
                        </Button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      Published {formatDateTime(doc.publishedAt)}
                      {doc.publishedBy?.name ? ` by ${doc.publishedBy.name}` : ''} ·{' '}
                      {doc.acceptanceCount ?? 0} acceptances
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="flex items-center gap-2 font-semibold text-stone-900">
                <Save className="h-4 w-4 text-orange-600" /> Kaise kaam karta hai?
              </h3>
              <ul className="mt-3 space-y-2 text-sm leading-relaxed text-stone-600">
                <li>1. User mobile + email OTP verify karta hai.</li>
                <li>2. Server check karta hai ki us role ka active T&amp;C version accept hua hai ya nahi.</li>
                <li>3. Nahi to app user ko Terms page par bhejta hai.</li>
                <li>4. Accept karne ke baad hi customer profile / seller KYC step khulta hai.</li>
                <li>5. Aap naya version publish karte hain to sabhi users ko dobara accept karna hoga.</li>
              </ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
