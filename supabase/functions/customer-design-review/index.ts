import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { originalAttachment, panelFields, reviewField, REVIEW_FIELD, taskAttachments } from '../task-clickup/panel.ts';
import { reviewNotice, reviewPhone } from '../_shared/review-route.ts';
import { hasReviewRequired } from '../clickup-order-brief/lifecycle.ts';
import { previewUploadedAt, verifiedPreview } from './decision.ts';
import { approvalForLatestPreview, batchReviews, classify, customerProof, cutoffFor, exactDecision, naturalDecision, responseBatch, reviewCopy, revisionImages } from './conversation.ts';
import type { Inbound, Review, Result } from './conversation.ts';
import { reviewReferenceImage } from './reference.ts';
import { installOpenAiTelemetry, openAiPauseResponse } from '../_shared/openai-telemetry.mjs';

installOpenAiTelemetry('clickup-order-brief');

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
const poll = () => new Date(Date.now() + 15000).toISOString();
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
  const click = async (path: string, body?: Data | FormData) => {
    const multipart = body instanceof FormData;
    const r = await fetch('https://api.clickup.com/api/v2/' + path, {
      method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Authorization: clickToken, ...(multipart ? {} : { 'Content-Type': 'application/json' }) },
      body: multipart ? body : body ? JSON.stringify(body) : undefined,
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
  return { click, bridge, referenceImage: (source: string, channel: 'whatsapp' | 'shopee') =>
    reviewReferenceImage(source,channel,inbox,bridgeToken) };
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
  let shipBy = '';
  let variation = '';
  let marketplaceLines: Data[] = [];
  if (s.marketplace_order_id) {
    const { data, error: orderError } = await db.from('marketplace_orders')
      .select('provider,order_sn,current_status,fulfillment_status,internal_order_id,ship_by_at,buyer_username')
      .eq('id', s.marketplace_order_id).maybeSingle();
    if (orderError || data?.provider !== 'shopee' || data.order_sn !== s.order_reference ||
        !['READY_TO_SHIP', 'PROCESSED', 'RETRY_SHIP'].includes(data.current_status) || terminal(data.fulfillment_status) ||
        norm(data.buyer_username) === 'scommercetrading') {
      throw Error('review_order_not_active');
    }
    const { data: items, error: itemError } = await db.from('marketplace_order_items').select('quantity,variation_name,variation_sku')
      .eq('order_id', s.marketplace_order_id).eq('is_current', true).limit(31);
    if (itemError || !items?.length || items.length > 30) throw Error('review_items_unverified');
    marketplaceLines = items;
    shipBy = data.ship_by_at || '';
    orderId = data.internal_order_id || orderId;
  }
  let whatsapp = Boolean(s.marketplace_order_id);
  let templateOptIn = false;
  let directBinding: { conversation_id?: string; phone?: string } | undefined;
  if (orderId) {
    const { data, error: orderError } = await db.from('orders')
      .select('order_no,status,admin_status,fulfillment_stage,whatsapp_opt_in,delivery_phone,customer_id').eq('id', orderId).maybeSingle();
    if (orderError || !data || (!s.marketplace_order_id && data.order_no !== s.order_reference) ||
        [data.status, data.admin_status, data.fulfillment_stage].some(terminal)) throw Error('review_order_not_active');
    whatsapp = data.whatsapp_opt_in !== false;
    templateOptIn = data.whatsapp_opt_in === true;
    if (!s.marketplace_order_id) {
      const { data: sessions, error: sessionError } = await db.from('order_sessions')
        .select('conversation_id').eq('order_id',orderId).not('conversation_id','is',null).limit(11);
      if (sessionError || (sessions?.length || 0) > 10) throw Error('review_direct_identity_unverified');
      const ids = [...new Set(sessions?.map(r => String(r.conversation_id)))];
      if (ids.length > 1) throw Error('review_direct_identity_unverified');
      let phone = reviewPhone(data.delivery_phone);
      if (!phone && !ids.length && data.customer_id) {
        const { data: customer, error: customerError } = await db.from('customers').select('phone').eq('id',data.customer_id).maybeSingle();
        if (customerError) throw Error('review_direct_identity_unverified');
        phone = reviewPhone(customer?.phone);
      }
      if (!phone && !ids.length) throw Error('review_direct_identity_unverified');
      directBinding = { conversation_id: ids[0], phone: phone || undefined };
    }
  }
  if (marketplaceLines.length === 1) {
    variation = marketplaceLines[0].variation_name || '';
  } else if (orderId) {
    const { data: component, error: componentError } = await db.from('production_components')
      .select('order_item_id').eq('order_id', orderId).eq('clickup_task_id', job.task_id).maybeSingle();
    if (componentError) throw Error('review_item_scope_unavailable');
    const itemsQuery = db.from('order_items').select('size,style').eq('order_id', orderId);
    if (component?.order_item_id) itemsQuery.eq('id', component.order_item_id);
    const { data: items, error: itemError } = await itemsQuery.limit(2);
    if (itemError || (!s.marketplace_order_id && items?.length !== 1)) throw Error('review_item_scope_unverified');
    if (items?.length === 1) variation = [items[0].size, items[0].style].filter(Boolean).join(' · ');
  }
  return { reference: s.order_reference, shopee: Boolean(s.marketplace_order_id), whatsapp, templateOptIn,
    shipBy, variation, marketplaceLines, directBinding };
}

function productLabel(task: Data, brief: Data, order: Awaited<ReturnType<typeof currentOrder>>) {
  const fields = panelFields(task);
  const spec = brief.specification || {};
  if (order.marketplaceLines.length > 1 && !order.variation) {
    const purchased = norm(spec.purchased_size || fields.sku);
    if (!purchased || order.marketplaceLines.filter(i =>
      [i.variation_name, i.variation_sku].some(v => norm(v) === purchased)).length !== 1) {
      throw Error('review_item_scope_unverified');
    }
  }
  const profile = String(brief.profile || spec.profile || '').toLowerCase();
  const job = fields.products.length === 1 ? fields.products[0] : '';
  const product = ({ edible: 'Edible', wafer: 'Wafer', acrylic: 'Acrylic', glossy: 'Glossy Topper' } as Record<string,string>)[profile] || job || 'Design';
  const variant = String(order.variation || spec.purchased_size || fields.sku || '')
    .replace(/\binch(?:es)?\b/gi,'inci').replace(/\s*,\s*/g,' · ').replace(/\s+/g,' ').trim().slice(0,100);
  return [product, variant].filter(Boolean).join(' ');
}
async function taskState(path: string, job: Data, click: ReturnType<typeof connectors>['click']) {
  const task = await click(path);
  if (task.id !== job.task_id || String(task.list?.id) !== '18375902' || task.archived) throw Error('review_task_inactive');
  const attachments = taskAttachments(task);
  const prefix = ('PRINT-' + job.order_reference + '-' + job.task_id + '-').toLowerCase();
  if (attachments.some(a => a.is_image && String(a.name).toLowerCase().startsWith(prefix) &&
    /^(?:[2-9]\d*|1\d+)(?:-v[1-9]\d*)?\./i.test(String(a.name).slice(prefix.length)))) throw Error('review_multiple_artworks');
  const preview = verifiedPreview(attachments,job.order_reference,job.task_id,!!job.previous_review_id);
  if (!preview || (job.attachment_id && job.attachment_id !== preview.id)) throw Error('review_preview_unverified');
  const field = reviewField(task);
  const stage = field.options.find((o: Data) => o.id === field.value)?.name;
  return { task, preview, options: field.options, stage: norm(stage) };
}

async function dispatch(job: Data, conn: ReturnType<typeof connectors>) {
  const order = await currentOrder(job);
  const path = 'task/' + job.task_id;
  const {data:previous,error:previousError} = await db.from(table)
    .select('id,attachment_id,sent_at,channel,conversation_id,provider_ids')
    .eq('task_id',job.task_id).eq('order_reference',order.reference).neq('id',job.id)
    .not('sent_at','is',null).order('sent_at',{ascending:false}).limit(1).maybeSingle();
  if (previousError) throw Error('review_history_unavailable');
  const scoped = {...job,order_reference:order.reference,previous_review_id:previous?.id || null};
  const { task, preview, stage } = await taskState(path,scoped,conn.click);
  const editingStage = previous && ['request editing','review by customer','approved'].includes(stage);
  if (norm(task.status?.status) !== 'review' || (!designReady(stage) && !editingStage)) {
    throw Error('review_task_not_ready');
  }
  if (previous && (!previous.attachment_id || !previous.provider_ids?.length || preview.id === previous.attachment_id ||
      !(previewUploadedAt(preview.at) > Date.parse(previous.sent_at)))) {
    throw Error('review_needs_new_preview');
  }
  if (!hasReviewRequired(task)) throw Error('review_required_unchecked');
  const { data: row, error } = await db.from('clickup_order_brief_jobs').select('brief,order_reference').eq('task_id', job.task_id).maybeSingle();
  if (row?.brief?.review_requested !== true) throw Error('review_requirement_unverified');
  const route = row?.brief?.review_route;
  if (error || row?.order_reference !== order.reference || route?.synced !== true ||
      !['whatsapp', 'shopee'].includes(route.channel)) throw Error('review_route_unverified');
  if (previous && route.channel !== previous.channel) throw Error('review_original_route_changed');
  const notice = reviewNotice(task);
  const picked = notice?.values.filter(v => Object.values(notice.choices).includes(v));
  const manualNotice = task.custom_fields?.find((f: Data) => f.id === 'a8d00473-0010-4310-a0f0-aea2cf1a2f67');
  const blockedLabels = (manualNotice?.type_config?.options || []).filter((o: Data) =>
    ['manual review','no review'].includes(norm(o.label || o.name))).map((o: Data) => o.id);
  if (!notice || notice.values.some(v => blockedLabels.includes(v)) || picked?.length !== 1 || picked[0] !== route.option_id ||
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
  const context = { reference: order.reference, channel: route.channel,
    ...(order.directBinding ? {direct:order.directBinding} : {}) };
  const destination = await conn.bridge({ ...context, action: 'resolve' });
  if (destination.ok !== true || !destination.conversation_id) throw Error(destination.reason || 'review_conversation_unverified');
  if (previous && destination.conversation_id !== previous.conversation_id) throw Error('review_original_conversation_changed');
  const asset = await originalAttachment(preview);
  const fresh = await taskState(path,{...scoped,attachment_id:preview.id},conn.click);
  if (fresh.task.date_updated !== task.date_updated) throw Error('review_task_changed_before_send');

  const label = productLabel(task,row.brief,order);
  const calculated = cutoffFor(task.due_date,order.shipBy);
  const cutoff = calculated && Date.parse(calculated) > Date.now() ? calculated : null;
  await update(job, { order_reference: order.reference, attachment_id: preview.id, channel: route.channel,
    conversation_id: destination.conversation_id, product_label: label, review_cutoff_at: cutoff,
    previous_review_id:scoped.previous_review_id }, false);
  const request = {
    ...context, action: 'send', conversation_id: destination.conversation_id, request_id: job.id,
    text_request_id: job.text_request_id,
    text: reviewCopy(order.reference,label,cutoff,task.due_date,!!previous),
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
    result = await conn.bridge({ ...request, phone: order.directBinding?.phone || phone,
      media_url: data.signedUrl, allow_template: order.templateOptIn });
  }
  const providerIds = Array.isArray(result.provider_ids) ? result.provider_ids : [];
  if (result.ok !== true || providerIds.length !== (route.channel === 'shopee' ? 2 : 1) ||
      providerIds.some((v: unknown) => typeof v !== 'string' || !v)) {
    await update(job, { state: 'attention', provider_ids: providerIds, reason: result.reason || 'dispatch_outcome_unknown' });
    return;
  }
  await update(job, { state: 'delivery', provider_ids: providerIds, sent_at: sentAt,
    // Existing out-of-window templates only promise a review, without a cutoff.
    ...(result.without_cutoff === true ? { review_cutoff_at: null } : {}), poll_at: poll() });
}

async function noteOnce(path: string, job: Data, marker: string, body: string, conn: ReturnType<typeof connectors>) {
  const tag = '[iCetak review ' + job.id + ' ' + marker + ']';
  const history = await conn.click(path + '/comment');
  if ((history.comments || []).some((c: Data) => String(c.comment_text || '').includes(tag))) return;
  const saved = await conn.click(path + '/comment', { comment_text: tag + '\n' + body, notify_all: false });
  if (!saved?.id) throw Error('review_comment_unconfirmed');
}

async function revisionReferences(
  path: string, job: Data, task: Data, images: Inbound[], ambiguous: boolean, conn: ReturnType<typeof connectors>,
) {
  const existing = taskAttachments(task);
  const selected = await Promise.all(images.slice(0,4).map(async message => {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(message.id)));
    const name = 'REVIEW-REF-' + job.id + '-' + Array.from(digest.slice(0,8), b => b.toString(16).padStart(2,'0')).join('');
    const alreadyAttached = existing.some(a => a.is_image && a.name.startsWith(name + '.'));
    const file = !alreadyAttached && message.image_ref
      ? await conn.referenceImage(message.image_ref,job.channel).catch(() => null)
      : null;
    return { name, file };
  }));
  let attemptedUpload = false;
  for (const {name,file} of selected) {
    if (!file) continue;
    const form = new FormData();
    form.append('attachment',new File([file.bytes],name+'.'+file.ext,{type:file.type}));
    attemptedUpload = true;
    await conn.click(path+'/attachment',form).catch(() => null);
  }
  const confirmed = attemptedUpload ? taskAttachments((await taskState(path,job,conn.click)).task) : existing;
  const lines = selected.flatMap(({name},i) => {
    const found = confirmed.find(a => a.is_image && a.name.startsWith(name+'.'));
    return found ? ['Gambar ' + (i+1) + '\n' + found.url] : [];
  });
  const missing = images.length - lines.length;
  if (missing || ambiguous) {
    lines.push('Semak baki gambar rujukan dalam Unified Inbox: https://shop.decocake.my/inbox/');
  }
  return { lines, complete: !missing && !ambiguous };
}

function readRequest(job: Data) {
  return { action: 'read', reference: job.order_reference, channel: job.channel,
    conversation_id: job.conversation_id, provider_ids: job.provider_ids, sent_at: job.sent_at,
    after: job.response_cursor || undefined };
}

async function finishSuperseded(job: Data) {
  const {data,error} = await db.from(table).select('id').eq('previous_review_id',job.id).limit(1).maybeSingle();
  if (error) throw Error('review_scope_unavailable');
  if (!data) return false;
  await update(job,{state:'attention',reason:'review_preview_superseded',resolved_at:new Date().toISOString()});
  return true;
}

async function relatedReviews(job: Data, label: string, messages: Parameters<typeof batchReviews>[1]) {
  const { data: jobs, error } = await db.from(table)
    .select('id,task_id,order_reference,product_label,provider_ids,sent_at,resolved_at,state')
    .eq('conversation_id',job.conversation_id).eq('channel',job.channel).neq('task_id',job.task_id)
    .in('state',['delivery','waiting','approved','revision','attention','no_response'])
    .order('sent_at',{ascending:false}).limit(41);
  if (error || !jobs || jobs.length > 40) throw Error('review_scope_unavailable');
  const peers = jobs.filter(r => r.sent_at && r.provider_ids?.length);
  const peerTasks = [...new Set(peers.filter(r => !r.resolved_at).map(r => r.task_id))];
  const current = peerTasks.length ? await db.from('ai_clickup_work_snapshots').select('task_id,clickup_status')
    .eq('list_id','18375902').in('task_id',peerTasks) : {data:[],error:null};
  if (current.error) throw Error('review_scope_unavailable');
  const active = new Set(current.data?.filter(t => norm(t.clickup_status) === 'review').map(t => t.task_id));
  const target: Review = { id:job.id, reference:job.order_reference, label, providerIds:job.provider_ids, sentAt:job.sent_at };
  const reviews = batchReviews([target, ...peers.filter(r => r.resolved_at || active.has(r.task_id)).map(r => ({
    id:r.id, reference:r.order_reference, label:r.product_label || 'Design',
    providerIds:r.provider_ids, sentAt:r.sent_at, resolvedAt:r.resolved_at,
  }))], messages);
  return { target, reviews };
}

async function response(job: Data, conn: ReturnType<typeof connectors>) {
  if (await finishSuperseded(job)) return;
  const order = await currentOrder(job);
  const path = 'task/' + job.task_id;
  const request = {...readRequest(job),direct:order.directBinding};
  const result = await conn.bridge(request);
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
  const batch = responseBatch(result.inbound || [],job.sent_at,Date.now(),job.response_cursor);
  if (job.state === 'delivery' && stage !== 'review by customer') {
    const editingStage = job.previous_review_id && ['request editing','approved'].includes(stage);
    if (norm(task.status?.status) !== 'review' || (!designReady(stage) && !editingStage)) {
      throw Error('review_delivery_clickup_conflict');
    }
    const option = options.find((o: Data) => norm(o.name) === 'review by customer');
    if (!option) throw Error('review_stage_missing');
    await conn.click(path + '/field/' + REVIEW_FIELD, { value: option.id });
    if ((await taskState(path, job, conn.click)).stage !== 'review by customer') throw Error('review_stage_unconfirmed');
  }
  if (job.state === 'delivery') {
    await noteOnce(path,job,'delivery',(job.previous_review_id ? 'Preview terbaru selepas edit' : 'Preview') +
      ' dihantar melalui ' + job.channel + ' dan disahkan oleh provider. Fail: ' + preview.name,conn);
    await update(job, { state: 'waiting', poll_at: poll() });
    return;
  }
  if (result.truncated) throw Error('review_response_needs_staff');
  if (batch.nextAt) {
    await update(job,{poll_at:batch.nextAt});
    return;
  }
  if (!batch.messages.length && job.review_cutoff_at && !job.response_cursor &&
      Date.now() >= Date.parse(job.review_cutoff_at)) {
    if (stage !== 'review by customer' || norm(task.status?.status) !== 'review') throw Error('review_waiting_clickup_conflict');
    await noteOnce(path,job,'no_response','Tamat tempoh review tanpa balasan. Teruskan ikut due date dengan fail preview ini. Fail: '+preview.name,conn);
    await update(job,{state:'no_response',resolved_at:new Date().toISOString(),reason:'proceed_at_cutoff'});
    return;
  }
  if (!batch.messages.length) {
    if (stage !== 'review by customer' || norm(task.status?.status) !== 'review') throw Error('review_waiting_clickup_conflict');
    await update(job, { poll_at: poll() });
    return;
  }
  const relevant = job.previous_review_id
    ? batch.messages.filter(m => !m.reply_to || job.provider_ids.includes(m.reply_to))
    : batch.messages;
  if (!relevant.length) {
    await update(job,{response_cursor:batch.cursor,poll_at:poll()});
    return;
  }
  const { target, reviews } = await relatedReviews(job,job.product_label || productLabel(task,{},order),relevant);
  const direct = exactDecision(job.channel,target,relevant);
  let decision: Result;
  if (direct) {
    decision = direct;
  } else {
    const apiKey = Deno.env.get('OPENAI_API_KEY');
    if (!apiKey || await openAiPauseResponse('clickup-order-brief')) throw Error('review_classifier_unavailable');
    try {
      const output = await classify(apiKey,Deno.env.get('ICETAK_REVIEW_MODEL') || 'gpt-4.1-mini',reviews,relevant);
      decision = naturalDecision(target,reviews,relevant,output);
    } catch {
      throw Error('review_classifier_unavailable');
    }
  }
  const latest = await conn.bridge(request);
  if (latest.ok !== true) throw Error('review_response_unavailable');
  if (latest.truncated || responseBatch(latest.inbound || [],job.sent_at,Date.now(),job.response_cursor).signature !== batch.signature) {
    await update(job,{poll_at:poll()});
    return;
  }
  if (job.previous_review_id && (
    (decision.outcome === 'approved' && !approvalForLatestPreview(target,decision.evidence,relevant)) ||
    (decision.outcome === 'attention' && !relevant.some(m => m.reply_to))
  )) {
    await noteOnce(path,job,'latest_preview_reply','Kelulusan masih menunggu balasan yang merujuk kepada preview terbaru. Semak Unified Inbox.',conn);
    await update(job,{response_cursor:batch.cursor,poll_at:poll(),reason:'review_latest_preview_reply_required'});
    return;
  }
  if (decision.outcome === 'attention') {
    await noteOnce(path,job,'unclear','Balasan review perlu disemak di Unified Inbox untuk sahkan design yang dimaksudkan.',conn);
    await update(job,{state:'attention',reason:'review_response_needs_staff'});
    return;
  }
  if (decision.outcome === 'waiting') {
    if (stage !== 'review by customer' || norm(task.status?.status) !== 'review') throw Error('review_waiting_clickup_conflict');
    await update(job, { response_cursor: batch.cursor, poll_at: poll() });
    return;
  }
  const replyId = decision.evidence.at(-1);
  if (await finishSuperseded(job)) return;
  const targetStage = decision.outcome === 'approved' ? 'approved' : 'request editing';
  const proof = customerProof(job.channel,job.id,decision.evidence,relevant,decision.outcome);
  if (decision.outcome === 'approved' && !proof) throw Error('review_approval_proof_unavailable');
  const heading = decision.outcome === 'approved' ? 'Pelanggan luluskan preview versi ini.'
    : 'Pelanggan minta ubah preview versi ini.';
  const editImages = decision.outcome === 'revision' ? revisionImages(target,reviews,relevant) : null;
  const evidence = [...new Set([...decision.evidence,...(editImages?.matching.map(m => m.id) || [])])];
  let comment = heading + ' Fail: ' + preview.name + (proof ? '\n\n'+proof : '');
  const fresh = await taskState(path,job,conn.click);
  const stageAlreadySaved = fresh.stage === targetStage && job.reply_id === replyId;
  if (!hasReviewRequired(fresh.task) || (!stageAlreadySaved &&
      (norm(fresh.task.status?.status) !== 'review' || fresh.stage !== 'review by customer'))) {
    throw Error('review_decision_clickup_conflict');
  }
  let stageTask = fresh.task;
  if (!stageAlreadySaved) {
    const option = fresh.options.find((o: Data) => norm(o.name) === targetStage);
    if (!option) throw Error('review_decision_option_missing');
    await update(job, { reply_id: replyId, response_evidence: evidence }, false);
    await conn.click(path + '/field/' + REVIEW_FIELD, { value: option.id });
    const checked = await taskState(path,job,conn.click);
    if (checked.stage !== targetStage) throw Error('review_stage_unconfirmed');
    stageTask = checked.task;
  }
  let referenceProblem = false;
  if (editImages) {
    const media = await revisionReferences(path,job,stageTask,editImages.matching,editImages.ambiguous,conn);
    if (media.lines.length) comment += '\n\nGambar rujukan pelanggan\n' + media.lines.join('\n');
    referenceProblem = !media.complete;
  }
  await noteOnce(path,job,decision.outcome,comment,conn);
  await update(job, { state: decision.outcome, reply_id: replyId, response_evidence: evidence,
    resolved_at:new Date().toISOString(), reason:referenceProblem ? 'review_reference_incomplete' : null });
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
      if (!/^[a-z0-9_-]{1,80}$/i.test(job.task_id) || (cfg.all_eligible !== true && !cfg.task_ids?.includes(job.task_id))) throw Error('review_not_in_pilot');
      const conn = connectors(click, bridge);
      if (job.state === 'dispatching') await dispatch(job, conn);
      else if (Date.now() - Date.parse(job.sent_at) > 7 * 86400000) throw Error('review_expired');
      else await response(job, conn);
      return reply({ ok: true });
    } catch (e) {
      const reason = String((e as Error).message || '');
      const code = /^[a-z0-9_]{1,80}$/i.test(reason) ? reason : 'review_worker_unconfirmed';
      if (job.state !== 'dispatching' && /^(?:review_response_unavailable|review_classifier_unavailable|review_scope_unavailable|clickup_review_(?:429|5\d\d)|review_stage_unconfirmed|review_comment_unconfirmed|inbox_review_unavailable)$/.test(code)) {
        await update(job, { reason: code, poll_at: poll() });
      } else await update(job, { state: 'attention', reason: code });
      return reply({ ok: false, reason: code }, 409);
    }
  } catch {
    return reply({ ok: false, reason: 'review_worker_unavailable' }, 503);
  }
});
