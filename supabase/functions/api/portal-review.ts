import { reviewField, REVIEW_FIELD } from '../task-clickup/panel.ts';

type Db = (path: string, init?: RequestInit) => Promise<any>;
type Rpc = (name: string, args: unknown) => Promise<any>;
type Job = { review_id: string; task_id: string; lease_until: string; attempts: number };
type Context = {
  task_id: string;
  order_no: string;
  decision: 'approved' | 'edit_requested';
  comment: string | null;
  decided_at: string;
  preview_key: string;
  is_current: boolean;
};

const normalize = (value: unknown) => String(value ?? '').trim().toLowerCase();
const attention = new Set(['portal_review_mapping_changed', 'portal_review_preview_changed',
  'portal_review_stage_unavailable', 'portal_review_task_not_in_review', 'portal_review_comment_history_ambiguous']);

async function setting(db: Db, name: string) {
  const rows = await db('private_runtime_settings?setting_key=eq.' + name + '&select=setting_value&limit=1');
  return String(rows?.[0]?.setting_value || '');
}

export async function authorizePortalReview(request: Request, db: Db) {
  const supplied = request.headers.get('x-order-brief-token') || '';
  if (!supplied || supplied.length > 512) return false;
  const expected = await setting(db, 'order_brief_worker_token');
  if (!expected) return false;
  const hash = (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [a, b] = (await Promise.all([hash(supplied), hash(expected)])).map(bytes => new Uint8Array(bytes));
  return a.reduce((difference, value, index) => difference | (value ^ b[index]), 0) === 0;
}

function clickup(token: string) {
  return async (path: string, body?: object) => {
    const response = await fetch('https://api.clickup.com/api/v2/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: token, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error('clickup_' + response.status);
    return response.json();
  };
}

async function reviewComment(click: ReturnType<typeof clickup>, path: string, job: Job, decision: Context, filename: string) {
  const marker = '[iCetak portal review ' + job.review_id + ']';
  const cutoff = Date.parse(decision.decided_at);
  let cursor = '';
  // Stop when the history reaches the decision timestamp. A previous attempt
  // can only have added this comment after the decision was recorded.
  for (let page = 0; page < 5; page++) {
    const result = await click(path + '/comment' + cursor);
    if (!Array.isArray(result?.comments)) throw Error('portal_review_comment_unconfirmed');
    const found = result.comments.find((c: any) => String(c.comment_text || '').includes(marker));
    if (found?.id) return String(found.id);
    const last = result.comments.at(-1);
    const date = Number(last?.date);
    if (!last || result.comments.length < 25 || date < cutoff) {
      const when = new Intl.DateTimeFormat('ms-MY', { timeZone: 'Asia/Kuala_Lumpur', dateStyle: 'short', timeStyle: 'medium' })
        .format(cutoff);
      const action = decision.decision === 'approved'
        ? 'Pelanggan luluskan preview ini melalui portal iCetak.'
        : 'Pelanggan minta ubah preview ini melalui portal iCetak.';
      const wording = decision.comment?.trim();
      const lines = [marker, action, 'Pesanan ' + decision.order_no, 'Fail ' + filename, when + ' MYT'];
      if (wording) lines.push('', 'Arahan pelanggan', wording);
      const saved = await click(path + '/comment', { comment_text: lines.join('\n'), notify_all: false });
      if (!saved?.id) throw Error('portal_review_comment_unconfirmed');
      return String(saved.id);
    }
    if (!last.id || !Number.isFinite(date)) break;
    cursor = '?start=' + encodeURIComponent(last.date) + '&start_id=' + encodeURIComponent(last.id);
  }
  throw Error('portal_review_comment_history_ambiguous');
}

export async function processPortalReview(db: Db, rpc: Rpc,
  selectAttachment: (attachments: any[], target: string) => any,
  attachmentKey: (url: unknown) => string,
) {
  const token = await setting(db, 'clickup_designer_api_token');
  if (!token) return { ok: false, reason: 'portal_review_clickup_unavailable' };
  const job: Job | undefined = (await rpc('icetak_claim_portal_review', {}))?.[0];
  if (!job) return { ok: true, idle: true };
  const decision = () => rpc('icetak_portal_review_context', { p_review_id: job.review_id }) as Promise<Context | null>;
  const save = async (state: string, error: string) => {
    const changes = {
      state, lease_until: null, error_code: error, updated_at: new Date().toISOString(),
      ...(state === 'queued' ? { next_attempt_at: new Date(Date.now() + 30000).toISOString() } : {}),
    };
    const saved = await db('portal_artwork_review_sync?review_id=eq.' + encodeURIComponent(job.review_id) +
      '&state=eq.running&lease_until=eq.' + encodeURIComponent(job.lease_until), {
      method: 'PATCH', body: JSON.stringify(changes),
    });
    if (saved?.length !== 1) throw Error('portal_review_lease_lost');
    return { ok: state === 'superseded', state };
  };
  try {
    const context = await decision();
    if (!context?.is_current) return await save('superseded', 'portal_review_no_longer_current');
    if (context.task_id !== job.task_id || !/^[a-z0-9_-]{1,80}$/i.test(job.task_id)) {
      throw Error('portal_review_mapping_changed');
    }
    const path = 'task/' + encodeURIComponent(job.task_id);
    const click = clickup(token);
    const task = await click(path);
    if (task.id !== job.task_id || String(task.list?.id) !== '18375902' || task.archived) {
      throw Error('portal_review_mapping_changed');
    }
    const attachments = Array.isArray(task.attachments) ? task.attachments : [];
    const preview = selectAttachment(attachments.filter(entry => !/^REVIEW-REF-/i.test(entry.title || entry.name || '')),
      context.preview_key);
    const actualKey = [preview?.url, preview?.url_w_query, preview?.thumbnail_large].map(attachmentKey)
      .find(value => value === context.preview_key) || normalize(preview?.id).split('.')[0];
    if (!preview || !context.preview_key || actualKey !== context.preview_key) {
      throw Error('portal_review_preview_changed');
    }
    const field = reviewField(task);
    const stage = context.decision === 'approved' ? 'approved' : 'request editing';
    const selected = field.options.filter((option: { id:string; name:string }) => normalize(option.name) === stage);
    if (!field.available || selected.length !== 1) throw Error('portal_review_stage_unavailable');
    const target = selected[0].id;
    if (field.value !== target) {
      if (normalize(task.status?.status) !== 'review') throw Error('portal_review_task_not_in_review');
      if (!(await decision())?.is_current) return await save('superseded', 'portal_review_no_longer_current');
      await click(path + '/field/' + REVIEW_FIELD, { value: target });
      if (reviewField(await click(path)).value !== target) throw Error('portal_review_stage_unconfirmed');
    }
    const commentId = await reviewComment(click, path, job, context, String(preview.title || preview.name || 'Preview'));
    const confirmed = await rpc('icetak_finish_portal_review', {
      p_review_id: job.review_id, p_lease_until: job.lease_until, p_comment_id: commentId,
    });
    if (confirmed !== true) throw Error('portal_review_lease_lost');
    return { ok: true, state: 'synced' };
  } catch (error) {
    const reason = String((error as Error).message || '');
    const code = /^[a-z0-9_]{1,80}$/.test(reason) ? reason : 'portal_review_worker_unavailable';
    return await save(attention.has(code) || job.attempts >= 8 ? 'attention' : 'queued', code);
  }
}
