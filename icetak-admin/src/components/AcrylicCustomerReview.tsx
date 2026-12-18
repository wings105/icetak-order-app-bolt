import { useEffect, useState } from 'react';

export type ReviewCard = {
  stage: string;
  production_stage?: string;
  approved?: boolean;
  review_required?: boolean;
  sent?: boolean;
  pending_sync?: boolean;
};
const env = import.meta.env;
const base = env.VITE_SUPABASE_URL || env.SUPABASE_URL || '';
const endpoint = base + '/functions/v1/acrylic-customer-review';
export const reviewLogin = '/?admin=v2&view=acrylic-production';

export function useAcrylicReviewCards(refresh: number, auto = false) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (auto) {
      const timer = setInterval(() => {
        if (!document.hidden) setTick((t) => t + 1);
      }, 60000);
      return () => clearInterval(timer);
    }
  }, [auto]);
  const [cards, setCards] = useState<Record<string, ReviewCard>>({});
  useEffect(() => {
    if (!base) return;
    const controller = new AbortController();
    void fetch(endpoint, { signal: controller.signal, credentials: 'omit', cache: 'no-store' })
      .then(async (response) => {
        if (response.ok && !controller.signal.aborted) {
          const data = await response.json();
          if (!controller.signal.aborted && data.ok) setCards(data.cards);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [refresh, tick]);
  return cards;
}

export function ApprovedBadge({ card }: { card?: ReviewCard }) {
  return card?.approved ? <span className="acp-approved">✓ Approved</span> : null;
}

export async function reviewRequest(input: Record<string, unknown>) {
  const { supabase } = await import('../lib/supabase');
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw Error('LOGIN_REQUIRED');
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + session.access_token, 'content-type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(100000),
    credentials: 'omit',
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw Error(data?.error || 'Sambungan review terganggu.');
  return data;
}

export default function AcrylicCustomerReview({
  card,
  taskId,
  image,
  sourceAttachment,
  canUseImage = true,
  defaultOpen = false,
  compact = false,
  channel,
  onLock,
  onChanged,
}: {
  card?: ReviewCard;
  taskId: string;
  image?: string;
  sourceAttachment?: string;
  canUseImage?: boolean;
  defaultOpen?: boolean;
  compact?: boolean;
  channel?: string;
  onLock?: (busy: boolean) => void;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen),
    [busy, setBusy] = useState(false),
    [moved, setMoved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setMoved(false), [card?.stage]);
  if (!card || card.approved || card.stage === 'cake topper - printing' || !image) return null;
  const inReview = moved || card.stage === 'review';
  const resend =
    !moved &&
    card.stage === 'review' &&
    card.production_stage?.toLowerCase() === 'request editing' &&
    Boolean(sourceAttachment);
  async function submit() {
    if (busy || (inReview && !resend)) return;
    if (!canUseImage) return;
    if (
      compact &&
      !window.confirm(
        'Masukkan design terkini ke Review? Auto Review akan urus penghantaran melalui ' +
          (channel === 'whatsapp' ? 'WhatsApp' : 'ShopeeChat') +
          '.',
      )
    )
      return;
    onLock?.(true);
    setBusy(true);
    setError('');
    try {
      await reviewRequest({
        ...(channel ? { channel } : {}),
        action: resend ? 'resend_review' : 'move_to_review',
        task_id: taskId,
        source_attachment_id: sourceAttachment,
      });
      setMoved(true);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Status Review belum disahkan.');
    } finally {
      setBusy(false);
      onLock?.(false);
    }
  }
  if (compact)
    return inReview && !resend ? (
      <span className="ac-tag violet">Dalam Review</span>
    ) : (
      <>
        {error && (
          <span role="alert" className="ac-inline-error">
            {error}
          </span>
        )}
        <button
          type="button"
          className="ac-review-btn"
          disabled={busy || !canUseImage}
          onClick={() => void submit()}
        >
          {busy ? 'Memindahkan…' : resend ? 'Hantar semula ke Review' : 'Masukkan ke Review'}
        </button>
      </>
    );
  return (
    <details className="acp-customer-review" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{inReview ? 'Status Review' : 'Semakan customer'}</summary>
      {open && (
        <div className="acp-customer-review-body">
          {error === 'LOGIN_REQUIRED' ? (
            <a href={reviewLogin}>Log masuk admin untuk pindah task ke Review</a>
          ) : (
            error && <p role="alert">{error}</p>
          )}
          {inReview && !resend ? (
            <p role="status">Task dalam Review. Auto Review ikut saluran dalam Notice ClickUp.</p>
          ) : (
            <>
              <div>
                <button
                  className="acp-ai-submit"
                  type="button"
                  disabled={busy || !canUseImage}
                  onClick={() => void submit()}
                >
                  {busy ? 'Memindahkan…' : resend ? 'Hantar semula ke Review' : 'Masukkan ke Review'}
                </button>
              </div>
              <small>Auto Review akan semak gambar dan saluran dalam Notice ClickUp.</small>
            </>
          )}
        </div>
      )}
    </details>
  );
}
