import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { originalAttachment, reviewField, REVIEW_FIELD, taskAttachments } from '../task-clickup/panel.ts';
import { reviewNotice, reviewPhone } from '../_shared/review-route.ts';
import { hasReviewRequired } from '../clickup-order-brief/lifecycle.ts';
import { reviewDecision, verifiedPreview } from './decision.ts';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const db = createClient(base, key, { auth: { persistSession: false } });
const inbox = 'https://uujcqcsfghqkukaydruc.supabase.co/functions/v1/customer-review-inbox';
const table = 'customer_design_review_jobs';
const bucket = 'customer-review-media';
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
type Data = Record<string, any>;
const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const terminal = (v: unknown) => /cancel|complete|shipped|delivered|closed|returned|collected|to.?confirm.?receive/.test(norm(v));
const poll = () => new Date(Date.now() + 60000).toISOString();
const designReady = (stage: string) => /^(?:✨\s*)?ai designed gpt$|^design done(?:\s*✅)?$/.test(stage);

async function setting(name: string) {
  const { data, error } = await db.from('private_runtime_settings').select('setting_value').eq('setting_key', name).maybeSingle();
  if (error) throw Error('review_settings_unavailable');
  return String(data?.setting_value || '').trim();
}

async function equalToken(a: string, b: string) {
  if (!a || !b) return false;
  const hash = (s: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  const expected = new Uint8Array(y);
  return new Uint8Array(x).reduce((sum, n, i) => sum | (n ^ expected[i]), 0) === 0;
}

function connectors(clickToken: string, bridgeToken: string) {
  const click = async (path: string, body?: Data) => {
    const r = await fetch('https://api.clickup.com/api/v2/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: clickToken, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw Error('clickup_review_' + r.status);
    return r.json();
  };
  const bridge = async (body: Data | FormData) => {
    const form = body instanceof FormData;
    const r = await fetch(inbox, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(65000),
      headers: { 'x-admin-window-token': bridgeToken, ...(form ? {} : { 'Content-Type': 'application/json' }) },
      body: form ? body : JSON.stringify(body),
    });
    return r.json();
  };
  return { click, bridge };
}

async function update(job: Data, changes: Data, release = true) {
  const { data, error } = await db.from(table).update({
    ...changes, updated_at: new Date().toISOString(), ...(release ? { lease_until: null } : {}),
  }).eq('id', job.id).eq('lease_until', job.lease_until).select('id').maybeSingle();
  if (error || !data) throw Error(error?.code === '23505' ? 'preview_already_queued' : 'review_writeback_unconfirmed');
}

async function currentOrder(job: Data) {
  const { data: s, error } = await db.from('ai_clickup_work_snapshots')
    .select('order_reference,order_id,marketplace_order_id,list_id').eq('task_id', job.task_id).eq('list_id', '18375902').maybeSingle();
  if (error || !s?.order_reference || (!s.order_id && !s.marketplace_order_id)) throw Error('review_order_unverified');
  if (job.order_reference && job.order_reference !== s.order_reference) throw Error('review_order_changed');
  let orderId = s.order_id;
  if (s.marketplace_order_id) {
    const { data, error: orderError } = await db.from('marketplace_orders')
      .select('provider,order_sn,current_status,fulfillment_status,internal_order_id')
      .eq('id', s.marketplace_order_id).maybeSingle();
    if (orderError || data?.provider !== 'shopee' || data.order_sn !== s.order_reference ||
        !['READY_TO_SHIP', 'PROCESSED', 'RETRY_SHIP'].includes(data.current_status) || terminal(data.fulfillment_status)) {
      throw Error('review_order_not_active');
    }
    const { data: items, error: itemError } = await db.from('marketplace_order_items').select('quantity')
      .eq('order_id', s.marketplace_order_id).eq('is_current', true).limit(2);
    if (itemError || items?.length !== 1 || Number(items[0].quantity) !== 1) throw Error('review_multiple_units');
    orderId = data.internal_order_id || orderId;
  }
  let whatsapp = Boolean(s.marketplace_order_id);
  let templateOptIn = false;
  if (orderId) {
    const { data, error: orderError } = await db.from('orders')
      .select('order_no,status,admin_status,fulfillment_stage,whatsapp_opt_in').eq('id', orderId).maybeSingle();
    if (orderError || !data || (!s.marketplace_order_id && data.order_no !== s.order_reference) ||
        [data.status, data.admin_status, data.fulfillment_stage].some(terminal)) throw Error('review_order_not_active');
    whatsapp = data.whatsapp_opt_in !== false;
    templateOptIn = data.whatsapp_opt_in === true;
  }
  if (!s.marketplace_order_id) {
    const { data: items, error: itemError } = await db.from('order_items').select('qty').eq('order_id', orderId).limit(2);
    if (itemError || items?.length !== 1 || Number(items[0].qty) !== 1) throw Error('review_multiple_units');
  }
  return { reference: s.order_reference, shopee: Boolean(s.marketplace_order_id), whatsapp, templateOptIn };
}

async function taskState(path: string, job: Data, click: ReturnType<typeof connectors>['click']) {
  const task = await click(path);
  if (task.id !== job.task_id || String(task.list?.id) !== '18375902' || task.archived) throw Error('review_task_inactive');
  const preview = verifiedPreview(taskAttachments(task), job.order_reference, job.task_id);
  if (!preview || (job.attachment_id && job.attachment_id !== preview.id)) throw Error('review_preview_unverified');
  const field = reviewField(task);
  const stage = field.options.find((o: Data) => o.id === field.value)?.name;
  return { task, preview, options: field.options, stage: norm(stage) };
}

async function dispatch(job: Data, conn: ReturnType<typeof connectors>) {
  const order = await currentOrder(job);
  const path = 'task/' + job.task_id;
  const { task, preview, stage } = await taskState(path, { ...job, order_reference: order.reference }, conn.click);
  if (norm(task.status?.status) !== 'review' || !designReady(stage)) {
    throw Error('review_task_not_ready');
  }
  if (!hasReviewRequired(task)) throw Error('review_required_unchecked');
  const { data: row, error } = await db.from('clickup_order_brief_jobs').select('brief,order_reference').eq('task_id', job.task_id).maybeSingle();
  if (row?.brief?.review_requested !== true) throw Error('review_requirement_unverified');
  const route = row?.brief?.review_route;
  if (error || row?.order_reference !== order.reference || route?.synced !== true ||
      !['whatsapp', 'shopee'].includes(route.channel)) throw Error('review_route_unverified');
  const notice = reviewNotice(task);
  const picked = notice?.values.filter(v => Object.values(notice.choices).includes(v));
  if (!notice || picked?.length !== 1 || picked[0] !== route.option_id ||
      notice.choices[route.channel as 'whatsapp' | 'shopee'] !== route.option_id) throw Error('review_notice_conflict');
  const phone = reviewPhone(task.custom_fields?.find((f: Data) => f.id === '1a42fde0-d52a-4911-827d-d89e7bd3b7bd')?.value);
  if (route.channel === 'shopee' && !order.shopee) throw Error('review_shopee_order_missing');
  if (route.channel === 'whatsapp') {
    const { data: enabled, error: configError } = await db.from('whatsapp_settings').select('text_value,secret_value').eq('key', 'enabled').maybeSingle();
    if (configError || !order.whatsapp || (order.shopee && !phone) ||
        !['true', '1', 'yes', 'enabled', 'on'].includes(norm(enabled?.secret_value || enabled?.text_value))) {
      throw Error('review_whatsapp_blocked');
    }
  }
  const context = { reference: order.reference, channel: route.channel };
  const destination = await conn.bridge({ ...context, action: 'resolve' });
  if (destination.ok !== true || !destination.conversation_id) throw Error(destination.reason || 'review_conversation_unverified');
  const asset = await originalAttachment(preview);
  const fresh = await taskState(path, { ...job, order_reference: order.reference, attachment_id: preview.id }, conn.click);
  if (fresh.task.date_updated !== task.date_updated) throw Error('review_task_changed_before_send');

  await update(job, { order_reference: order.reference, attachment_id: preview.id, channel: route.channel,
    conversation_id: destination.conversation_id }, false);
  const code = job.id.replace(/-/g, '').slice(0, 10).toUpperCase();
  const request = {
    ...context, action: 'send', conversation_id: destination.conversation_id, request_id: job.id,
    text_request_id: job.text_request_id,
    text: 'Hai, ini preview design untuk pesanan ' + order.reference +
      (route.channel === 'whatsapp' ? '. Tekan Lulus design jika betul atau Minta ubah untuk pembetulan.'
        : '. Balas LULUS ' + code + ' jika betul atau UBAH ' + code + ' dengan butiran pembetulan.'),
  };
  const sentAt = new Date().toISOString();
  let result;
  if (route.channel === 'shopee') {
    const form = new FormData();
    Object.entries(request).forEach(([k, v]) => form.set(k, String(v)));
    form.set('file', new File([asset.bytes], String(preview.name), { type: asset.mime }));
    result = await conn.bridge(form);
  } else {
    const storage = db.storage.from(bucket);
    const upload = await storage.upload(job.id, asset.bytes, { contentType: asset.mime, upsert: false });
    if (upload.error) throw Error('review_media_upload_failed');
    const { data, error: signError } = await storage.createSignedUrl(job.id, 600);
    if (signError || !data?.signedUrl) throw Error('review_media_link_unavailable');
    result = await conn.bridge({ ...request, phone, media_url: data.signedUrl, allow_template: order.templateOptIn });
  }
  const providerIds = Array.isArray(result.provider_ids) ? result.provider_ids : [];
  if (result.ok !== true || providerIds.length !== (route.channel === 'shopee' ? 2 : 1) ||
      providerIds.some((v: unknown) => typeof v !== 'string' || !v)) {
    await update(job, { state: 'attention', provider_ids: providerIds, reason: result.reason || 'dispatch_outcome_unknown' });
    return;
  }
  await update(job, { state: 'delivery', provider_ids: providerIds, sent_at: sentAt, poll_at: poll() });
}

async function noteOnce(path: string, job: Data, marker: string, body: string, conn: ReturnType<typeof connectors>) {
  const tag = '[iCetak review ' + job.id + ' ' + marker + ']';
  const history = await conn.click(path + '/comment');
  if ((history.comments || []).some((c: Data) => String(c.comment_text || '').includes(tag))) return;
  const saved = await conn.click(path + '/comment', { comment_text: tag + '\n' + body, notify_all: false });
  if (!saved?.id) throw Error('review_comment_unconfirmed');
}

async function response(job: Data, conn: ReturnType<typeof connectors>) {
  await currentOrder(job);
  const path = 'task/' + job.task_id;
  const result = await conn.bridge({
    action: 'read', reference: job.order_reference, channel: job.channel, conversation_id: job.conversation_id,
    provider_ids: job.provider_ids, sent_at: job.sent_at,
  });
  if (result.ok !== true) throw Error(result.reason || 'review_response_unavailable');
  const { task, stage, options, preview } = await taskState(path, job, conn.click);
  if (result.outbound?.some((m: Data) => m.status === 'failed')) throw Error('review_delivery_failed');
  const acceptance = job.channel === 'whatsapp' ? ['delivered', 'read'] : ['sent', 'delivered', 'read'];
  const confirmed = job.provider_ids.every((id: string) =>
    result.outbound?.some((m: Data) => m.provider_message_id === id && acceptance.includes(m.status)));
  if (!confirmed) {
    if (Date.now() - Date.parse(job.sent_at) > 300000) throw Error('review_delivery_unconfirmed');
    await update(job, { poll_at: poll() });
    return;
  }
  const decision = reviewDecision({ channel: job.channel, reviewId: job.id,
    code: job.id.replace(/-/g, '').slice(0, 10).toUpperCase(), providerIds: job.provider_ids,
    sentAt: job.sent_at, messages: result.inbound || [], truncated: result.truncated });
  if (job.state === 'delivery' && stage !== 'review by customer') {
    if (norm(task.status?.status) !== 'review' || !designReady(stage)) {
      throw Error('review_delivery_clickup_conflict');
    }
    const option = options.find((o: Data) => norm(o.name) === 'review by customer');
    if (!option) throw Error('review_stage_missing');
    await conn.click(path + '/field/' + REVIEW_FIELD, { value: option.id });
    if ((await taskState(path, job, conn.click)).stage !== 'review by customer') throw Error('review_stage_unconfirmed');
  }
  if (job.state === 'delivery') {
    await noteOnce(path, job, 'delivery', 'Preview dihantar melalui ' + job.channel + ' dan disahkan oleh provider. Fail: ' + preview.name, conn);
    await update(job, { state: 'waiting', poll_at: poll() });
    return;
  }
  if (decision.outcome === 'attention') throw Error('review_response_needs_staff');
  if (decision.outcome === 'waiting') {
    if (stage !== 'review by customer' || norm(task.status?.status) !== 'review') throw Error('review_waiting_clickup_conflict');
    await update(job, { poll_at: new Date(Date.now() + 120000).toISOString() });
    return;
  }
  if (stage !== 'review by customer' && !(stage === 'approved' && decision.outcome === 'approved' && job.reply_id === decision.replyId)) {
    throw Error('review_decision_clickup_conflict');
  }
  if (stage !== 'approved' && norm(task.status?.status) !== 'review') throw Error('review_decision_clickup_conflict');
  if (decision.outcome === 'approved' && stage !== 'approved') {
    const approved = options.find((o: Data) => norm(o.name) === 'approved');
    if (!approved) throw Error('review_approved_option_missing');
    await update(job, { reply_id: decision.replyId }, false);
    await conn.click(path + '/field/' + REVIEW_FIELD, { value: approved.id });
    if ((await taskState(path, job, conn.click)).stage !== 'approved') throw Error('review_approval_write_unconfirmed');
  }
  await noteOnce(path, job, decision.outcome,
    decision.outcome === 'approved' ? 'Pelanggan luluskan preview versi ini. Fail: ' + preview.name
      : 'Pelanggan minta ubah preview versi ini. Semak mesej dan gambar di Unified Inbox. Fail: ' + preview.name, conn);
  await update(job, { state: decision.outcome, reply_id: decision.replyId });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ ok: false }, 405);
  try {
    if (!await equalToken(req.headers.get('x-order-brief-token') || '', await setting('order_brief_worker_token'))) {
      return reply({ ok: false }, 401);
    }
    const cfg = JSON.parse(await setting('customer_design_review_pilot') || '{}');
    if (cfg.enabled !== true) return reply({ ok: true, disabled: true });
    const [click, bridge] = await Promise.all([setting('clickup_designer_api_token'), setting('admin_window_bridge_token')]);
    if (!click || !bridge) return reply({ ok: false, reason: 'review_connections_missing' }, 503);
    const { data, error } = await db.rpc('claim_customer_design_review');
    if (error) return reply({ ok: false, reason: 'review_claim_failed' }, 503);
    const job = data?.[0];
    if (!job) return reply({ ok: true, idle: true });
    try {
      if (!/^[a-z0-9_-]{1,80}$/i.test(job.task_id) || !cfg.task_ids?.includes(job.task_id)) throw Error('review_not_in_pilot');
      const conn = connectors(click, bridge);
      if (job.state === 'dispatching') await dispatch(job, conn);
      else if (Date.now() - Date.parse(job.sent_at) > 7 * 86400000) throw Error('review_expired');
      else await response(job, conn);
      return reply({ ok: true });
    } catch (e) {
      const reason = String((e as Error).message || '');
      const code = /^[a-z0-9_]{1,80}$/i.test(reason) ? reason : 'review_worker_unconfirmed';
      if (job.state !== 'dispatching' && /^(?:review_response_unavailable|clickup_review_(?:429|5\d\d)|review_stage_unconfirmed|review_comment_unconfirmed|inbox_review_unavailable)$/.test(code)) {
        await update(job, { reason: code, poll_at: poll() });
      } else await update(job, { state: 'attention', reason: code });
      return reply({ ok: false, reason: code }, 409);
    }
  } catch {
    return reply({ ok: false, reason: 'review_worker_unavailable' }, 503);
  }
});
