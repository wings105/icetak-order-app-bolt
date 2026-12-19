import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { originalAttachment, panelFields, reviewField, REVIEW_FIELD, taskAttachments } from '../task-clickup/panel.ts';
import { verifiedWhatsAppIdentity, whatsappUserId, WHATSAPP_ID_FIELD } from '../_shared/whatsapp-identity.ts';
import { initialShopeeReview, safeRefusal, fallbackLabels } from './shopee-fallback.ts';
import { reviewPhone, reviewNotice, REVIEW_NOTICE_ID } from '../_shared/review-route.ts';
import { acrylicReviewPreview, combinedMarketplaceSizes, cutoffPrintingStatus, dispatchChannel, latestReviewImage, previewUploadedAt } from './decision.ts';
import { approvalForLatestPreview, batchReviews, classify, customerProof, cutoffFor, exactDecision, naturalDecision, responseBatch, reviewCopy, revisionImages, supportsEditTarget } from './conversation.ts';
import type { Inbound, Review, Result } from './conversation.ts';
import { askForEdit, beginEdit, editBatch, editIntent, editStep, resolveEdit } from './edit-flow.ts';
import type { EditSession } from './edit-flow.ts';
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
  const click = async (path: string, body?: Data | FormData, method = body ? 'POST' : 'GET') => {
    const multipart = body instanceof FormData;
    const r = await fetch('https://api.clickup.com/api/v2/' + path, {
      method, redirect: 'error', signal: AbortSignal.timeout(12000),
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
    .select('order_reference,order_id,marketplace_order_id,list_id,mapping_status').eq('task_id', job.task_id).eq('list_id', '18375902').maybeSingle();
  if (error || !s?.order_reference || (!s.order_id && !s.marketplace_order_id)) throw Error('review_order_unverified');
  let reference = s.order_reference;
  let orderId = s.order_id;
  let shipBy = '';
  let marketplacePlacedAt = '';
  let shopeeIdentity: {shop_id:string; buyer_user_id:string} | undefined;
  let variation = '';
  let marketplaceLines: Data[] = [];
  if (s.marketplace_order_id) {
    const { data, error: orderError } = await db.from('marketplace_orders')
      .select('provider,order_sn,current_status,fulfillment_status,internal_order_id,ship_by_at,buyer_username,placed_at,shop_id,buyer_user_id')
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
    marketplacePlacedAt = data.placed_at || '';
    shopeeIdentity = {shop_id:String(data.shop_id || ''),buyer_user_id:String(data.buyer_user_id || '')};
    orderId = data.internal_order_id || orderId;
  }
  let whatsapp = Boolean(s.marketplace_order_id);
  let templateOptIn = false;
  let pickup = false;
  let directBinding: { conversation_id?: string; phone?: string; bsuid?: string } | undefined;
  if (orderId) {
    const { data, error: orderError } = await db.from('orders')
      .select('order_no,status,admin_status,fulfillment_stage,whatsapp_opt_in,delivery_phone,customer_id,delivery_method,delivery').eq('id', orderId).maybeSingle();
    if (orderError || !data || (!s.marketplace_order_id && data.order_no !== s.order_reference && s.mapping_status !== 'webapp_id') ||
        [data.status, data.admin_status, data.fulfillment_stage].some(terminal)) throw Error('review_order_not_active');
    whatsapp = data.whatsapp_opt_in !== false;
    templateOptIn = data.whatsapp_opt_in === true;
    pickup = /^(?:self[\s_-]+)?pick[\s_-]*up$/.test(norm(data.delivery_method) || norm(data.delivery));
    if (!s.marketplace_order_id) {
      if (!data.order_no) throw Error('review_order_unverified');
      reference = data.order_no;
      const { data: sessions, error: sessionError } = await db.from('order_sessions')
        .select('conversation_id').eq('order_id',orderId).not('conversation_id','is',null).limit(11);
      if (sessionError || (sessions?.length || 0) > 10) throw Error('review_direct_identity_unverified');
      const ids = [...new Set<string>(sessions?.map(r => String(r.conversation_id)))];
      if (ids.length > 1) throw Error('review_direct_identity_unverified');
      let phone = reviewPhone(data.delivery_phone);
      let bsuid = '';
      if (!phone && data.customer_id) {
        const { data: customer, error: customerError } = await db.from('customers')
          .select('phone,customer_master_id').eq('id',data.customer_id).maybeSingle();
        if (customerError) throw Error('review_direct_identity_unverified');
        if (!ids.length) phone = reviewPhone(customer?.phone);
        if (!phone && !reviewPhone(customer?.phone)) {
          bsuid = (await verifiedWhatsAppIdentity(db,customer?.customer_master_id))?.bsuid || '';
        }
      }
      if (!phone && !bsuid && !ids.length) throw Error('review_direct_identity_unverified');
      directBinding = { conversation_id: ids[0], phone: phone || undefined, bsuid: bsuid || undefined };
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
  if (job.order_reference && job.order_reference !== reference) throw Error('review_order_changed');
  return { reference, shopee: Boolean(s.marketplace_order_id), whatsapp, templateOptIn,
    shipBy, variation, marketplaceLines, directBinding, pickup, marketplacePlacedAt, shopeeIdentity };
}

function productLabel(task: Data, brief: Data, order: Awaited<ReturnType<typeof currentOrder>>) {
  const fields = panelFields(task);
  const spec = brief.specification || {};
  const profile = String(brief.profile || spec.profile || '').toLowerCase();
  const job = fields.products.length === 1 ? fields.products[0] : '';
  const product = ({ edible: 'Edible', wafer: 'Wafer', acrylic: 'Acrylic', glossy: 'Glossy Topper' } as Record<string,string>)[profile] || job || 'Design';
  if (order.marketplaceLines.length > 1 && !order.variation) {
    const combined = job ? combinedMarketplaceSizes(fields.title,fields.sku,order.marketplaceLines) : [];
    if (combined.length) return product + ' · ' + combined.map(size => size + ' inci').join(' + ');
    const purchased = norm(spec.purchased_size || fields.sku);
    if (!purchased || order.marketplaceLines.filter(i =>
      [i.variation_name, i.variation_sku].some(v => norm(v) === purchased)).length !== 1) {
      throw Error('review_item_scope_unverified');
    }
  }
  const variant = String(order.variation || spec.purchased_size || fields.sku || '')
    .replace(/\binch(?:es)?\b/gi,'inci').replace(/\s*,\s*/g,' · ').replace(/\s+/g,' ').trim().slice(0,100);
  return [product, variant].filter(Boolean).join(' ');
}
async function taskState(path: string, job: Data, click: ReturnType<typeof connectors>['click']) {
  const task = await click(path);
  if (task.id !== job.task_id || String(task.list?.id) !== '18375902' || task.archived) throw Error('review_task_inactive');
  const attachments = taskAttachments(task);
  let preview = latestReviewImage(attachments);
  const products = panelFields(task).products.map(norm);
  if (products.includes('acrylic cake topper') && !products.includes('artpaper')) {
    const {data:detail,error} = await db.rpc('icetak_acrylic_design_review',{p_action:'detail',p_data:{task_id:job.task_id}});
    if (!error && detail) preview = acrylicReviewPreview(attachments,detail);
    else if (error && error.message !== 'TASK_NOT_REVIEWABLE') throw Error('review_preview_unverified');
  }
  if (!preview || (job.attachment_id && job.attachment_id !== preview.id)) throw Error('review_preview_unverified');
  const field = reviewField(task);
  const stage = field.options.find((o: Data) => o.id === field.value)?.name;
  return { task, preview, options: field.options, stage: norm(stage) };
}

async function whatsappReviewAllowed(order: Awaited<ReturnType<typeof currentOrder>>, contact: string) {
  const { data, error } = await db.from('whatsapp_settings').select('text_value,secret_value').eq('key', 'enabled').maybeSingle();
  return !error && order.whatsapp && (!order.shopee || Boolean(contact)) &&
    ['true', '1', 'yes', 'enabled', 'on'].includes(norm(data?.secret_value || data?.text_value));
}

function taskReviewPhone(task: Data) {
  return reviewPhone(task.custom_fields?.find((f: Data) => f.id === '1a42fde0-d52a-4911-827d-d89e7bd3b7bd')?.value);
}

function taskWhatsAppId(task: Data) {
  return whatsappUserId(task.custom_fields?.find((f: Data) => f.id === WHATSAPP_ID_FIELD)?.value);
}

function sentReviewBinding(job: Data, order: Awaited<ReturnType<typeof currentOrder>>) {
  if (order.shopee && job.channel === 'whatsapp' && job.conversation_id && job.provider_ids?.length) {
    return { conversation_id: job.conversation_id };
  }
  return order.directBinding;
}

// Scope marketplace permission to this task and the conversation verified by Inbox.
// A phone number, an active shop order or a notice alone never supplies consent.
async function reviewTemplatePermission(job: Data, order: Awaited<ReturnType<typeof currentOrder>>,
    conversationId: string) {
  if (!order.whatsapp) return false;
  if (!order.shopee) return order.templateOptIn;
  const {data,error} = await db.from('customer_review_whatsapp_permissions')
    .select('source,confirmed_at,revoked_at').eq('order_reference',order.reference)
    .eq('task_id',job.task_id).eq('conversation_id',conversationId).maybeSingle();
  if (error) throw Error('whatsapp_review_permission_unavailable');
  if (data?.revoked_at) throw Error('whatsapp_review_permission_revoked');
  return order.templateOptIn || Boolean(data && ['buyer_request','owner_confirmed'].includes(data.source) &&
    Date.parse(data.confirmed_at) <= Date.now());
}

type ShopeeSwitch = { shop_id: string; buyer_user_id: string; labels: string[] };
async function dispatch(job: Data, conn: ReturnType<typeof connectors>, switched?: ShopeeSwitch): Promise<void> {
  const order = await currentOrder(job);
  const path = 'task/' + job.task_id;
  const {data:previous,error:previousError} = await db.from(table)
    .select('id,attachment_id,sent_at,channel,conversation_id,provider_ids')
    .eq('task_id',job.task_id).eq('order_reference',order.reference).neq('id',job.id)
    .not('sent_at','is',null).order('sent_at',{ascending:false}).limit(1).maybeSingle();
  if (previousError) throw Error('review_history_unavailable');
  const scoped = {...job,order_reference:order.reference,previous_review_id:previous?.id || null};
  const { task, preview } = await taskState(path,scoped,conn.click);
  const channel = dispatchChannel(task);
  if (switched) {
    const notice = reviewNotice(task);
    if (previous || channel !== 'shopee' || !order.shopee || !notice ||
        order.shopeeIdentity?.buyer_user_id !== switched.buyer_user_id ||
        order.shopeeIdentity?.shop_id !== switched.shop_id ||
        notice.values.length !== switched.labels.length || switched.labels.some(id => !notice.values.includes(id))) {
      throw Error('review_fallback_readback_failed');
    }
  }
  const retry = job.reason === 'whatsapp_review_retry_preflight';
  if (retry && (channel !== 'whatsapp' || job.channel !== channel || !job.conversation_id ||
      job.attachment_id !== preview.id || job.sent_at || job.provider_ids?.length || job.resolved_at ||
      job.reply_id || job.cutoff_printing_at)) throw Error('whatsapp_review_retry_scope_changed');
  const {data:legacy,error:legacyError} = await db.from('acrylic_customer_review_sends')
    .select('id').eq('task_id',job.task_id).eq('artwork_key',preview.id).in('state',['sending','sent','synced','unknown']).limit(1);
  if (legacyError) throw Error('review_history_unavailable');
  if (legacy?.length) throw Error('review_legacy_preview_already_sent');
  if (previous && (!previous.attachment_id || !previous.provider_ids?.length || preview.id === previous.attachment_id ||
      !(previewUploadedAt(preview.at) > Date.parse(previous.sent_at)))) {
    throw Error('review_needs_new_preview');
  }
  if (previous && channel !== previous.channel) throw Error('review_original_route_changed');
  const initial = channel === 'whatsapp' && !switched && initialShopeeReview(job,order,previous);
  const toShopee = async (reason: string) => {
    if (!initial || !order.shopeeIdentity) throw Error(reason);
    const bound = {...scoped, attachment_id:preview.id};
    const current = await currentOrder(bound);
    if (current.shopeeIdentity?.shop_id !== order.shopeeIdentity.shop_id ||
        current.shopeeIdentity?.buyer_user_id !== order.shopeeIdentity.buyer_user_id) throw Error('review_order_changed');
    const before = await taskState(path,bound,conn.click);
    if (!task.date_updated || before.task.date_updated !== task.date_updated ||
        dispatchChannel(before.task) !== 'whatsapp') throw Error('review_task_changed_before_send');
    const labels = fallbackLabels(before.task);
    // Claim this exact artwork before any side effect. Keep the same lease and
    // request IDs. The second pass verifies the Notice and reruns all checks.
    await update(job,{order_reference:order.reference,attachment_id:preview.id,channel:'shopee',
      reason:'shopee_fallback_' + reason},false);
    await conn.click(path + '/field/' + REVIEW_NOTICE_ID,{value:labels});
    await dispatch({...bound,channel:'shopee'},conn,{...order.shopeeIdentity,labels});
  };
  const phone = taskReviewPhone(task);
  if (channel === 'shopee' && !order.shopee) throw Error('review_shopee_order_missing');
  const taskBsuid = channel === 'whatsapp' ? taskWhatsAppId(task) : '';
  // Cutoff applies only to newly enabled exact-order WhatsApp ID resolution.
  const needsBoundWhatsAppId = channel === 'whatsapp' && order.shopee && !phone && !taskBsuid &&
    Date.parse(order.marketplacePlacedAt)>=Date.parse("2026-12-16T00:17:14Z");
  if (initial && (!order.whatsapp || (!phone && !taskBsuid && !needsBoundWhatsAppId))) {
    return toShopee(order.whatsapp ? 'whatsapp_contact_missing' : 'whatsapp_order_opt_out');
  }
  if (channel === 'whatsapp' && !needsBoundWhatsAppId &&
      !await whatsappReviewAllowed(order,phone || taskBsuid)) throw Error('review_whatsapp_blocked');
  if (taskBsuid && order.directBinding?.bsuid && taskBsuid !== order.directBinding.bsuid) throw Error('review_whatsapp_id_changed');
  const direct = order.shopee && phone && channel === 'whatsapp' ? { phone, from_notice: true } : order.directBinding;
  // A task field is a cross-check only. A session, CRM identity or order
  // binding must independently establish the recipient in Unified Inbox.
  const context = { reference: order.reference, channel, ...(direct ? { direct } : {}),
    ...(switched ? {shop_id:switched.shop_id,buyer_user_id:switched.buyer_user_id} : {}),
    ...(taskBsuid ? { expected_bsuid:taskBsuid } : {}) };
  let destination = await conn.bridge({ ...context, action: 'resolve',
    phone: channel === 'whatsapp' ? order.directBinding?.phone || phone : undefined });
  if (initial && safeRefusal(destination)) return toShopee(destination.reason);
  // Resolve is read-only. Only the first dispatch can open a new thread,
  // after the task, its routing and the actual file have been checked.
  const openChat = channel === 'shopee' && !previous && destination.ok === false &&
    ['conversation_not_verified','shopee_order_card_required'].includes(destination.reason);
  if (!openChat && (destination.ok !== true || !destination.conversation_id)) {
    throw Error(destination.reason || 'review_conversation_unverified');
  }
  if (retry && destination.conversation_id !== job.conversation_id) throw Error('review_original_conversation_changed');
  if (initial && needsBoundWhatsAppId && !whatsappUserId(destination.bsuid)) {
    return toShopee('whatsapp_contact_missing');
  }
  if (needsBoundWhatsAppId &&
      (!whatsappUserId(destination.bsuid) ||
       !await whatsappReviewAllowed(order,whatsappUserId(destination.bsuid)))) {
    throw Error('review_whatsapp_identity_unverified');
  }
  if (channel === 'whatsapp' && (taskBsuid || order.directBinding?.bsuid) &&
      destination.bsuid !== (taskBsuid || order.directBinding?.bsuid)) throw Error('review_whatsapp_id_changed');
  if (previous && destination.conversation_id !== previous.conversation_id) throw Error('review_original_conversation_changed');
  const { data: brief, error: briefError } = await db.from('clickup_order_brief_jobs').select('brief')
    .eq('task_id', job.task_id).eq('order_reference', order.reference).maybeSingle();
  if (initial) {
    if (briefError) throw Error('review_context_unavailable');
    const target = brief?.brief?.review_route;
    if (target?.channel === 'whatsapp' && target.conversation_id && target.conversation_id !== destination.conversation_id) {
      throw Error('review_whatsapp_conversation_changed');
    }
    let allowTemplate;
    try {
      allowTemplate = await reviewTemplatePermission(job,order,destination.conversation_id);
    } catch (e) {
      if ((e as Error).message === 'whatsapp_review_permission_revoked') return toShopee('whatsapp_review_permission_revoked');
      throw e;
    }
    const check = await conn.bridge({...context,action:'review_eligibility',
      conversation_id:destination.conversation_id,request_id:job.id,
      phone:phone || undefined,expected_bsuid:destination.bsuid || taskBsuid || undefined,
      allow_template:allowTemplate});
    if (safeRefusal(check)) return toShopee(check.reason);
    if (check.ok !== true || check.conversation_id !== destination.conversation_id ||
        !['session','template'].includes(check.mode)) throw Error('review_eligibility_unconfirmed');
  }
  const label = productLabel(task,brief?.brief || {},order);
  const asset = await originalAttachment(preview);
  const supportedImage = asset.mime === 'image/png' || asset.mime === 'image/jpeg';
  if (!supportedImage && !(channel === 'shopee' && asset.mime === 'image/gif')) {
    throw Error('review_preview_format_unsupported');
  }
  const fresh = await taskState(path,{...scoped,attachment_id:preview.id},conn.click);
  if (fresh.task.date_updated !== task.date_updated || dispatchChannel(fresh.task) !== channel ||
      (channel === 'whatsapp' && (taskReviewPhone(fresh.task) !== phone || taskWhatsAppId(fresh.task) !== taskBsuid))) {
    throw Error('review_task_changed_before_send');
  }

  if (switched) {
    const current = await currentOrder(scoped);
    if (current.shopeeIdentity?.buyer_user_id !== switched.buyer_user_id ||
        current.shopeeIdentity?.shop_id !== switched.shop_id) throw Error('review_order_changed');
  }
  if (openChat) {
    if (!asset.bytes.length || asset.bytes.length > 10*1024*1024) throw Error('review_preview_size_unsupported');
    const current = await currentOrder(job);
    if (!order.shopeeIdentity || current.reference !== order.reference ||
        current.shopeeIdentity?.buyer_user_id !== order.shopeeIdentity.buyer_user_id ||
        current.shopeeIdentity?.shop_id !== order.shopeeIdentity.shop_id) throw Error('review_order_changed');
    destination = await conn.bridge({action:'open_review_chat',channel,reference:order.reference,
      request_id:job.id,...order.shopeeIdentity});
    if (destination.ok !== true || !destination.conversation_id) throw Error(destination.reason || 'review_conversation_unverified');
    const afterCard = await taskState(path,{...scoped,attachment_id:preview.id},conn.click);
    if (dispatchChannel(afterCard.task) !== channel || afterCard.task.date_updated !== task.date_updated) {
      throw Error('review_task_changed_after_card');
    }
  }

  const calculated = cutoffFor(task.due_date,order.shipBy);
  const cutoff = calculated && Date.parse(calculated) > Date.now() ? calculated : null;
  await update(job, { order_reference: order.reference, attachment_id: preview.id, channel,
    conversation_id: destination.conversation_id, product_label: label, review_cutoff_at: cutoff,
    previous_review_id:scoped.previous_review_id }, false);
  const request = {
    ...context, action: 'send', conversation_id: destination.conversation_id, request_id: job.id,
    text_request_id: job.text_request_id,
    text: reviewCopy(order.reference,label,cutoff,task.due_date,{ revised: !!previous, pickup: order.pickup, channel }),
  };
  const sentAt = new Date().toISOString();
  let result;
  if (channel === 'shopee') {
    const form = new FormData();
    Object.entries(request).forEach(([k, v]) => form.set(k, String(v)));
    form.set('file', new File([asset.bytes], String(preview.name), { type: asset.mime }));
    result = await conn.bridge(form);
  } else {
    const storage = db.storage.from(bucket);
    const current = await currentOrder(job);
    if (current.reference !== order.reference || current.shopee !== order.shopee ||
        current.shopeeIdentity?.shop_id !== order.shopeeIdentity?.shop_id ||
        current.shopeeIdentity?.buyer_user_id !== order.shopeeIdentity?.buyer_user_id ||
        JSON.stringify(current.directBinding) !== JSON.stringify(order.directBinding) ||
        !await whatsappReviewAllowed(current,phone || taskBsuid || destination.bsuid || '')) {
      throw Error('review_whatsapp_blocked');
    }
    const allowTemplate = await reviewTemplatePermission(job,current,destination.conversation_id);
    if (!retry) {
      const upload = await storage.upload(job.id, asset.bytes, { contentType: asset.mime, upsert: false });
      if (upload.error) throw Error('review_media_upload_failed');
    } else {
      // A preflight refusal already uploaded an immutable private object. Require
      // byte equality before signing it again, even for an identical filename.
      const {data:stored,error:readError} = await storage.download(job.id);
      if (readError || !stored || stored.size !== asset.bytes.length) throw Error('review_retry_media_changed');
      const existing = new Uint8Array(await stored.arrayBuffer());
      if (!existing.every((v,i)=>v===asset.bytes[i])) throw Error('review_retry_media_changed');
    }
    const { data, error: signError } = await storage.createSignedUrl(job.id, 600);
    if (signError || !data?.signedUrl) throw Error('review_media_link_unavailable');
    result = await conn.bridge({ ...request, phone: order.directBinding?.phone || phone,
      expected_bsuid:destination.bsuid || taskBsuid || undefined,
      media_url: data.signedUrl, allow_template: allowTemplate });
  }
  const providerIds = Array.isArray(result.provider_ids) ? result.provider_ids : [];
  if (result.ok !== true || providerIds.length !== (channel === 'shopee' ? 2 : 1) ||
      providerIds.some((v: unknown) => typeof v !== 'string' || !v)) {
    await update(job, { state: 'attention', provider_ids: providerIds, reason: result.reason || 'dispatch_outcome_unknown',
      ...(channel === 'whatsapp' ? {review_cutoff_at:null} : {}) });
    return;
  }
  await update(job, { state: 'delivery', provider_ids: providerIds, sent_at: sentAt, reason:null,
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

type MediaFile = Awaited<ReturnType<typeof reviewReferenceImage>>;
async function revisionReferences(
  path: string, job: Data, task: Data, images: Inbound[], ambiguous: boolean, conn: ReturnType<typeof connectors>, files: Map<string,MediaFile>,
) {
  const existing = taskAttachments(task);
  const selected = await Promise.all(images.slice(0,4).map(async message => {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(message.id)));
    const name = 'REVIEW-REF-' + job.id + '-' + Array.from(digest.slice(0,8), b => b.toString(16).padStart(2,'0')).join('');
    const alreadyAttached = existing.some(a => a.is_image && a.name.startsWith(name + '.'));
    const file = !alreadyAttached ? files.get(message.id) : null;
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

async function completeCutoff(job: Data, task: Data, order: Awaited<ReturnType<typeof currentOrder>>,
    path: string, conn: ReturnType<typeof connectors>) {
  if (task.id !== job.task_id || String(task.list?.id) !== '18375902' || task.archived ||
      norm(task.status?.status) !== norm(job.cutoff_printing_status)) throw Error('review_cutoff_status_unconfirmed');
  const preview = taskAttachments(task).find(a => a.id === job.attachment_id && a.is_image);
  if (!preview) throw Error('review_preview_unverified');
  if (!job.cutoff_printing_at) {
    job.cutoff_printing_at = new Date().toISOString();
    await update(job,{cutoff_printing_at:job.cutoff_printing_at},false);
  }
  if (!job.cutoff_notice_status) {
    const phone = taskReviewPhone(task);
    const expected_bsuid = job.channel === 'whatsapp' ? taskWhatsAppId(task) || undefined : undefined;
    const allowed = job.channel !== 'whatsapp' || await whatsappReviewAllowed(order,phone || expected_bsuid || '');
    const result = allowed ? await conn.bridge({
      action:'proceed', reference:order.reference, channel:job.channel, conversation_id:job.conversation_id,
      request_id:job.cutoff_notice_request_id, expected_bsuid, direct:sentReviewBinding(job,order), phone:order.directBinding?.phone || phone,
      pickup:order.pickup,
    }).catch(() => ({ok:false,reason:'inbox_review_unavailable'})) : {ok:false,reason:'whatsapp_preflight_blocked'};
    const receipt = result.ok === true && typeof result.provider_message_id === 'string' && result.provider_message_id
      ? result.provider_message_id : null;
    const reason = /^[a-z0-9_]{1,80}$/.test(String(result.reason || '')) ? result.reason : 'cutoff_notice_unconfirmed';
    if (!receipt && reason === 'inbox_review_unavailable' && Date.now()-Date.parse(job.cutoff_printing_at)<120000) {
      throw Error(reason);
    }
    const blocked = ['whatsapp_cutoff_window_closed','whatsapp_preflight_blocked','whatsapp_phone_unverified',
      'conversation_not_verified'].includes(reason);
    job.cutoff_notice_status = receipt ? 'sent' : blocked ? 'blocked' : 'unconfirmed';
    await update(job,{cutoff_notice_status:job.cutoff_notice_status,cutoff_notice_provider_id:receipt,
      cutoff_notice_reason:receipt ? null : reason},false);
  }
  await noteOnce(path,job,'no_response','Tamat tempoh review tanpa balasan. Task dipindahkan ke ' +
    job.cutoff_printing_status + ' dengan fail ' + preview.name + '. ' +
    (job.cutoff_notice_status === 'sent' ? 'Notis teruskan design dihantar kepada pelanggan.' :
      'Notis teruskan design belum disahkan dihantar.'),conn);
  await update(job,{state:'no_response',resolved_at:new Date().toISOString(),reason:'proceed_at_cutoff'});
}

async function releaseAtCutoff(job: Data, initial: Awaited<ReturnType<typeof taskState>>,
    order: Awaited<ReturnType<typeof currentOrder>>, path: string, request: Data, conn: ReturnType<typeof connectors>) {
  if (job.edit_flow) throw Error('review_edit_blocks_cutoff');
  if (initial.stage !== 'review by customer' || norm(initial.task.status?.status) !== 'review') {
    throw Error('review_waiting_clickup_conflict');
  }
  const status = cutoffPrintingStatus(panelFields(initial.task).products);
  if (!status || (job.cutoff_printing_status && norm(job.cutoff_printing_status) !== status)) {
    throw Error('review_cutoff_printing_unmapped');
  }
  let printingStatus = job.cutoff_printing_status;
  if (!printingStatus) {
    const list = await conn.click('list/' + initial.task.list.id);
    const matches = (list.statuses || []).filter((option: Data) => norm(option.status) === status);
    if (String(list.id) !== String(initial.task.list.id) || matches.length !== 1) throw Error('review_cutoff_printing_unmapped');
    printingStatus = matches[0].status;
  }
  const pending = await db.rpc('icetak_review_cutoff_portal_response',{
    p_task_id:job.task_id,p_attachment_id:job.attachment_id,p_sent_at:job.sent_at,
  });
  if (pending.error || typeof pending.data !== 'boolean') throw Error('review_scope_unavailable');
  if (pending.data) {
    await update(job,{cutoff_printing_status:null,poll_at:poll(),reason:'review_cutoff_portal_response_pending'});
    return;
  }
  const fresh = await taskState(path,job,conn.click);
  if (fresh.stage !== 'review by customer' || norm(fresh.task.status?.status) !== 'review' ||
      cutoffPrintingStatus(panelFields(fresh.task).products) !== status) throw Error('review_waiting_clickup_conflict');
  if (!job.cutoff_printing_status) {
    job.cutoff_printing_status = printingStatus;
    await update(job,{cutoff_printing_status:printingStatus},false);
  }
  // Re-read after checking the portal and task, immediately before printing.
  const latest = await conn.bridge(request);
  if (latest.ok !== true) throw Error(latest.reason || 'review_response_unavailable');
  if (latest.truncated) throw Error('review_response_needs_staff');
  if (latest.outbound?.some((m: Data) => m.status === 'failed')) throw Error('review_delivery_failed');
  const batch = responseBatch(latest.inbound || [],job.sent_at,Date.now(),job.response_cursor);
  if (batch.messages.length) {
    await update(job,{cutoff_printing_status:null,poll_at:poll()});
    return;
  }
  try {
    await conn.click(path,{status:job.cutoff_printing_status},'PUT');
  } catch (error) {
    const code = String((error as Error).message || '');
    if (/^clickup_review_4\d\d$/.test(code) && code !== 'clickup_review_429') throw error;
    throw Error('review_cutoff_status_unconfirmed');
  }
  await completeCutoff(job,await conn.click(path),order,path,conn);
}

const newSession = () => beginEdit(() => crypto.randomUUID());

async function holdEdit(job: Data, session: EditSession) {
  const changes = {edit_flow:session,review_cutoff_at:null,cutoff_printing_status:null};
  await update(job,changes,false);
  Object.assign(job,changes);
}

async function returnRevision(job:Data, path:string, conn:ReturnType<typeof connectors>, signature:string, request:Data) {
  const pending = job.edit_flow.pendingProof;
  const stop = () => { throw Error('review_original_status_unverified'); };
  if (!job.event_key || !job.attachment_id || !job.sent_at || !job.provider_ids?.length ||
      !pending || pending.signature !== signature || pending.replyId !== job.reply_id ||
      !job.response_evidence?.includes(job.reply_id) || !job.edit_flow.summary?.length ||
      pending.preview !== job.attachment_id || pending.event !== job.event_key) return stop();
  const {data:event,error} = await db.from('clickup_webhook_events')
    .select('before_value,after_value,received_at').eq('task_id',job.task_id)
    .eq('list_id','18375902').eq('changed_field','status')
    .eq('event_key',job.event_key+':status').maybeSingle();
  const original = norm(event?.before_value?.status);
  if (error || norm(event?.after_value?.status)!=='review' ||
      !['design edible image','wafer paper','acrylic','design editing -topper'].includes(original) ||
      (pending.original && pending.original!==original)) return stop();
  const list = await conn.click('list/18375902');
  const choices = (list.statuses||[]).filter((v:Data)=>norm(v.status)===original);
  if (String(list.id)!=='18375902'||choices.length!==1) return stop();
  const history = await conn.click(path+'/comment');
  const tag = '[iCetak review '+job.id+' ';
  const receipt = history.comments?.find((c:Data)=>String(c.comment_text).startsWith(tag+'delivery]'));
  if (!receipt || !Number(receipt.date) || history.comments.some((c:Data)=>
      c.id!==receipt.id && (!Number(c.date) || Number(c.date)>=Number(receipt.date)) &&
      !String(c.comment_text).startsWith(tag+'revision]'))) return stop();
  const latest = await conn.bridge(request);
  if (!latest.ok || latest.truncated || responseBatch(latest.inbound||[],job.sent_at,Date.now(),job.response_cursor).signature!==signature) return stop();
  if (await finishSuperseded(job)) return;
  const read = () => taskState(path,job,conn.click);
  let fresh = await read();
  if (!String(receipt.comment_text).includes('Fail: '+fresh.preview.name)) return stop();
  const status = () => norm(fresh.task.status?.status);
  if (status()==='review') {
    const other = await db.from('clickup_webhook_events').select('id').eq('task_id',job.task_id)
      .eq('changed_field','status').gte('received_at',event.received_at).neq('event_key',job.event_key+':status').limit(1);
    if (other.error || other.data?.length!==0) return stop();
    if (fresh.stage==='review by customer' && !pending.original) {
      const option = fresh.options.find((o:Data)=>norm(o.name)==='request editing');
      if (!option) return stop();
      await update(job,{edit_flow:job.edit_flow,reply_id:job.reply_id,response_evidence:job.response_evidence},false);
      await conn.click(path+'/field/'+REVIEW_FIELD,{value:option.id});
      fresh = await read();
    }
    if (fresh.stage!=='request editing'||status()!=='review') return stop();
    pending.original=original;
    await update(job,{edit_flow:job.edit_flow},false);
    await conn.click(path,{status:choices[0].status},'PUT');
    fresh = await read();
  }
  if (fresh.stage!=='request editing'||status()!==original||pending.original!==original) return stop();
  await noteOnce(path,job,'revision',pending.comment,conn);
  const session = {...job.edit_flow,originalStatus:original};
  delete session.pendingProof;
  await update(job,{state:'revision',edit_flow:session,resolved_at:new Date().toISOString(),reason:null});
}

async function response(job: Data, conn: ReturnType<typeof connectors>) {
  if (await finishSuperseded(job)) return;
  const order = await currentOrder(job);
  const path = 'task/' + job.task_id;
  if (job.edit_flow && job.cutoff_printing_status) throw Error('review_edit_blocks_cutoff');
  if (job.cutoff_printing_status) {
    const task = await conn.click(path);
    if (norm(task.status?.status) === norm(job.cutoff_printing_status)) {
      await completeCutoff(job,task,order,path,conn);
      return;
    }
    if (job.cutoff_printing_at) throw Error('review_cutoff_task_changed_after_release');
  }
  const request = {...readRequest(job),direct:sentReviewBinding(job,order),
    include_verified_id:job.channel === 'whatsapp' && job.state === 'delivery'};
  const result = await conn.bridge(request);
  if (result.ok !== true) throw Error(result.reason || 'review_response_unavailable');
  const initial = await taskState(path, job, conn.click);
  const { task, options, preview } = initial;
  let stage = initial.stage;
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
  if (job.cutoff_printing_status && (batch.messages.length || job.response_cursor)) {
    job.cutoff_printing_status = null;
    await update(job,{cutoff_printing_status:null},false);
  }
  if (job.state === 'delivery') {
    if (norm(task.status?.status) !== 'review') throw Error('review_delivery_clickup_conflict');
    if (stage !== 'review by customer') {
      const option = options.find((o: Data) => norm(o.name) === 'review by customer');
      if (!option) throw Error('review_stage_missing');
      await conn.click(path + '/field/' + REVIEW_FIELD, { value: option.id });
      stage = (await taskState(path, job, conn.click)).stage;
      if (stage !== 'review by customer') throw Error('review_stage_unconfirmed');
    }
    // Recover missing metadata on existing tasks without replacing a human username.
    const id = job.channel === 'whatsapp' && !taskReviewPhone(task) && whatsappUserId(result.bsuid);
    const field = task.custom_fields?.find((f: Data) => f.id === WHATSAPP_ID_FIELD);
    let warning = '';
    if (id && field && !String(field.value || '').trim()) {
      try {
        const current = await conn.click(path);
        const latest = current.custom_fields?.find((f: Data) => f.id === WHATSAPP_ID_FIELD);
        if (latest && !String(latest.value || '').trim() && !taskReviewPhone(current)) {
          await conn.click(path + '/field/' + WHATSAPP_ID_FIELD,{value:id});
          if (taskWhatsAppId(await conn.click(path)) !== id) throw Error('whatsapp_id_unconfirmed');
        }
      } catch { warning = ' Sila semak medan WhatsApp User ID.'; }
    }
    await noteOnce(path,job,'delivery',(job.previous_review_id ? 'Preview terbaru selepas edit' : 'Preview') +
      ' dihantar melalui ' + job.channel + ' dan disahkan oleh provider. Fail: ' + preview.name + warning,conn);
    if (!batch.messages.length) {
      await update(job,{state:'waiting',poll_at:poll()});
      return;
    }
    await update(job,{state:'waiting'},false);
    job.state = 'waiting';
  }
  if (result.truncated) throw Error('review_response_needs_staff');
  if (!batch.messages.length && !job.edit_flow && job.review_cutoff_at && !job.response_cursor &&
      Date.now() >= Date.parse(job.review_cutoff_at)) {
    await releaseAtCutoff(job,{task,stage,options,preview},order,path,request,conn);
    return;
  }
  if (job.edit_flow?.pendingProof) return returnRevision(job,path,conn,batch.signature,request);
  if (stage !== 'review by customer' || norm(task.status?.status) !== 'review') {
    if (!(stage === 'approved' && job.reply_id)) throw Error('review_waiting_clickup_conflict');
  }
  if (!batch.messages.length && !job.edit_flow) {
    await update(job,{poll_at:poll()});
    return;
  }

  let session: EditSession | undefined = job.edit_flow || undefined;
  const previewIds: string[] = job.provider_ids;
  const { messages:relevant, threads } = editBatch(batch.messages,job.id,previewIds,job.channel === 'whatsapp',session);
  if (!relevant.length && !session) {
    await update(job,{response_cursor:batch.cursor,poll_at:poll()});
    return;
  }
  const { target, reviews } = await relatedReviews(job,job.product_label || productLabel(task,{},order),relevant);
  target.providerIds = threads;
  const intents = relevant.filter(m => editIntent(m,job.id,previewIds,reviews.length === 1));
  if (intents.length) {
    session ||= newSession();
    const fresh = intents.filter(m => !session!.examined.includes(m.id));
    if (fresh.length) {
      session.examined.push(...fresh.map(m => m.id));
      await holdEdit(job,session);
    }
  }
  const unchanged = async () => {
    const latest = await conn.bridge(request);
    if (latest.ok !== true) throw Error('review_response_unavailable');
    if (latest.outbound?.some((m: Data) => m.status === 'failed')) throw Error('review_delivery_failed');
    return !latest.truncated &&
      responseBatch(latest.inbound || [],job.sent_at,Date.now(),job.response_cursor).signature === batch.signature;
  };
  const collect = async (flow: EditSession) => {
    const step = editStep(flow,relevant,Date.now());
    if (step.action === 'attention') throw Error('review_response_needs_staff');
    if (step.action === 'classify') return false;
    if (step.action === 'prompt' || step.action === 'reminder') {
      if (await finishSuperseded(job)) return true;
      await askForEdit(flow,step.action,{
        now:Date.now,
        persist:state => holdEdit(job,state),
        stillCurrent:async () => {
          const fresh = await taskState(path,job,conn.click);
          if (fresh.stage !== 'review by customer' || norm(fresh.task.status?.status) !== 'review' ||
              dispatchChannel(fresh.task) !== job.channel) throw Error('review_edit_scope_changed');
          if (job.channel === 'whatsapp' && !(await whatsappReviewAllowed(order,job.conversation_id))) {
            throw Error('whatsapp_edit_disabled');
          }
          return unchanged();
        },
        send:async (action,key) => {
          const receipt = await conn.bridge({
            action:'edit_'+action,request_id:key,reference:order.reference,product_label:target.label,
            channel:job.channel,conversation_id:job.conversation_id,direct:sentReviewBinding(job,order),
          });
          if (receipt.ok !== true || !receipt.provider_message_id) {
            if (receipt.reason === 'review_ack_unconfirmed') throw Error('review_edit_unconfirmed');
            throw Error(receipt.reason || 'review_edit_blocked');
          }
          return receipt.provider_message_id;
        },
      });
    }
    await update(job,{poll_at:poll()});
    return true;
  };
  if (session) {
    if (await collect(session)) return;
  } else if (batch.nextAt) {
    // Keep checking for a button while a split text response is pending.
    await update(job,{poll_at:new Date(Math.min(Date.parse(batch.nextAt),Date.now()+15000)).toISOString()});
    return;
  }
  const direct = exactDecision(job.channel,target,relevant);
  const photos = revisionImages(target,reviews,relevant);
  const files = new Map<string,MediaFile>();
  let decision: Result;
  let proposal: Data | undefined;
  if (direct?.outcome === 'approved' && !session) {
    decision = direct;
  } else {
    if (photos.ambiguous || photos.matching.length > 4 ||
        relevant.some(m => ['audio','document','video'].includes(m.type || '') || (m.text?.length || 0) > 1600)) {
      throw Error('review_response_needs_staff');
    }
    const apiKey = Deno.env.get('OPENAI_API_KEY');
    if (!apiKey || await openAiPauseResponse('clickup-order-brief')) throw Error('review_classifier_unavailable');
    let total = 0;
    for (const m of photos.matching) {
      const file = m.image_ref ? await conn.referenceImage(m.image_ref,job.channel).catch(() => null) : null;
      if (!file || (total += file.bytes.length) > 10*1024*1024) throw Error('review_reference_incomplete');
      files.set(m.id,file);
    }
    try {
      const output = await classify(apiKey,Deno.env.get('ICETAK_REVIEW_MODEL') || 'gpt-4.1-mini',reviews,relevant,
        [...files].map(([id,file]) => ({id,...file})),session ? job.id : undefined);
      decision = naturalDecision(target,reviews,relevant,output);
      proposal = output.decisions?.find((d:Data) => d.review_id === job.id);
    } catch {
      throw Error('review_classifier_unavailable');
    }
  }
  if (!await unchanged()) {
    await update(job,{poll_at:poll()});
    return;
  }
  if (decision.outcome === 'revision' || direct?.outcome === 'revision') {
    session ||= newSession();
    await holdEdit(job,session);
  }
  // A button alone does not identify the target of a separate correction.
  const details = relevant.filter(m => !m.button && !intents.includes(m) && decision.evidence.includes(m.id));
  const plan = resolveEdit({
    holding:!!session, intent:decision.outcome, status:proposal?.edit_status, evidence:decision.evidence,
    messages:relevant, verifiedImages:[...files.keys()], changes:proposal?.changes,
    targetConfirmed:reviews.length === 1 || (details.length > 0 && supportsEditTarget(target,reviews,details)),
  });
  if (plan.action === 'revision' && session) session.summary = plan.summary;
  if (plan.action === 'collect' && session) {
    session.examined = [...new Set([...session.examined,...relevant.map(m => m.id)])];
    await holdEdit(job,session);
    await collect(session);
    return;
  }
  if (plan.action === 'attention' && decision.outcome !== 'attention') {
    throw Error('review_edit_evidence_unverified');
  }
  if (job.previous_review_id && !session && (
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
  if (await finishSuperseded(job)) return;
  const editing = decision.outcome === 'revision';
  const targetStage = editing ? 'request editing' : 'approved';
  const cited = new Set([...decision.evidence,...(editing ? [...files.keys(),...intents.map(m => m.id)] : [])]);
  const evidence = relevant.filter(m => cited.has(m.id)).map(m => m.id);
  const replyId = evidence.at(-1);
  const proof = customerProof(job.channel,job.id,evidence,relevant,decision.outcome);
  if (!proof || !replyId) throw Error('review_decision_proof_unavailable');
  const heading = editing ? 'Pelanggan minta ubah preview versi ini.' : 'Pelanggan luluskan preview versi ini.';
  let comment = heading + ' Fail: ' + preview.name + '\n\n' + proof;
  if (editing) {
    if (!session?.summary?.length) throw Error('review_edit_evidence_unverified');
    comment += '\n\nRingkasan edit\n' + session.summary.map(line => '• ' + line).join('\n');
    if (files.size) {
      const media = await revisionReferences(path,job,task,photos.matching,photos.ambiguous,conn,files);
      if (!media.complete) throw Error('review_reference_incomplete');
      comment += '\n\nGambar rujukan pelanggan\n' + media.lines.join('\n');
      if (!await unchanged()) {
        await update(job,{poll_at:poll()});
        return;
      }
    }
    comment += '\nKekalkan unsur lain seperti preview ini. Lampirkan versi baharu pada task yang sama untuk semakan admin.';
    if (comment.length > 24000) throw Error('review_response_needs_staff');
  }
  if (editing) {
    const pendingProof={replyId,comment,preview:job.attachment_id,event:job.event_key,signature:batch.signature};
    return returnRevision({...job,reply_id:replyId,response_evidence:evidence,edit_flow:{...session,pendingProof}},path,conn,batch.signature,request);
  }
  const fresh = await taskState(path,job,conn.click);
  const stageAlreadySaved = fresh.stage === targetStage && job.reply_id === replyId;
  if (!stageAlreadySaved &&
      (norm(fresh.task.status?.status) !== 'review' || fresh.stage !== 'review by customer')) {
    throw Error('review_decision_clickup_conflict');
  }
  if (!stageAlreadySaved) {
    const option = fresh.options.find((o: Data) => norm(o.name) === targetStage);
    if (!option) throw Error('review_decision_option_missing');
    await update(job, { reply_id: replyId, response_evidence: evidence }, false);
    await conn.click(path + '/field/' + REVIEW_FIELD, { value: option.id });
    const checked = await taskState(path,job,conn.click);
    if (checked.stage !== targetStage) throw Error('review_stage_unconfirmed');
  }
  await noteOnce(path,job,decision.outcome,comment,conn);
  await update(job, { state: decision.outcome, reply_id: replyId, response_evidence: evidence,
    resolved_at:new Date().toISOString(), reason:null });
}

// The decision has already been committed with ClickUp proof. A messaging
// failure here must never repeat a stage change, comment, or cutoff action.
async function acknowledge(job: Data, conn: ReturnType<typeof connectors>) {
  if (job.ack_status !== 'pending') return;
  let result: Data;
  try {
    const portal = job.reason === 'resolved_in_order_portal';
    if (!job.ack_request_id || !job.conversation_id || !job.order_reference || !job.provider_ids?.length ||
        !job.sent_at || !job.resolved_at || !job.attachment_id || !['whatsapp','shopee'].includes(job.channel) ||
        (!portal && (!job.reply_id || !job.response_evidence?.includes(job.reply_id)))) {
      throw Error('review_ack_evidence_missing');
    }
    if (Number(job.ack_attempts) > 3 || !(Date.parse(job.resolved_at) > Date.now() - 3600000)) {
      throw Error('review_ack_expired');
    }
    const order = await currentOrder(job);
    if (job.channel === 'whatsapp' && !(await whatsappReviewAllowed(order,job.conversation_id))) {
      throw Error('whatsapp_ack_disabled');
    }
    if (job.channel === 'shopee' && !order.shopee) throw Error('review_order_changed');
    const {data:newer,error} = await db.from(table).select('id').eq('task_id',job.task_id)
      .gt('created_at',job.created_at).not('sent_at','is',null).limit(1).maybeSingle();
    if (error) throw Error('review_scope_unavailable');
    if (newer) throw Error('review_preview_superseded');
    result = await conn.bridge({
      action:'acknowledge', decision:job.state, request_id:job.ack_request_id, reference:order.reference,
      // Repeat the item shown with this preview, even if the task has been renamed.
      product_label:job.product_label,
      summary:job.state === 'revision' && !portal ? job.edit_flow?.summary : undefined,
      channel:job.channel, conversation_id:job.conversation_id, direct:sentReviewBinding(job,order),
    }).catch(() => ({ok:false,reason:'inbox_review_unavailable'}));
  } catch (e) {
    result = {ok:false,reason:(e as Error).message};
  }
  if (result?.ok === true && result.provider_message_id) {
    await update(job,{ack_status:'sent',ack_provider_id:String(result.provider_message_id),ack_reason:null,
      ack_sent_at:new Date().toISOString()});
    return;
  }
  const reason = /^(?:review_|inbox_|whatsapp_|conversation_)[a-z0-9_]{1,65}$/.test(result?.reason)
    ? result.reason : 'review_ack_unconfirmed';
  const uncertain = ['inbox_review_unavailable','review_scope_unavailable','review_ack_unconfirmed','review_ack_expired'].includes(reason);
  const retry = uncertain && reason !== 'review_ack_expired' && job.ack_attempts < 3;
  await update(job,{ack_status:retry ? 'pending' : uncertain ? 'unconfirmed' : 'blocked',ack_reason:reason,
    ...(retry ? {poll_at:new Date(Date.now() + job.ack_attempts * 30000).toISOString()} : {})});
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
    if (job.state === 'approved' || job.state === 'revision') {
      await acknowledge(job,connectors(click,bridge));
      return reply({ ok: true });
    }
    try {
      if (!/^[a-z0-9_-]{1,80}$/i.test(job.task_id)) throw Error('review_task_id_invalid');
      const conn = connectors(click, bridge);
      if (job.state === 'dispatching') await dispatch(job, conn);
      else if (Date.now() - Date.parse(job.sent_at) > 7 * 86400000) throw Error('review_expired');
      else await response(job, conn);
      return reply({ ok: true });
    } catch (e) {
      const reason = String((e as Error).message || '');
      const code = /^[a-z0-9_]{1,80}$/i.test(reason) ? reason : 'review_worker_unconfirmed';
      if (job.state !== 'dispatching' && /^(?:review_response_unavailable|review_edit_unconfirmed|review_classifier_unavailable|review_scope_unavailable|clickup_review_(?:429|5\d\d)|review_cutoff_status_unconfirmed|review_stage_unconfirmed|review_comment_unconfirmed|inbox_review_unavailable)$/.test(code)) {
        await update(job, { reason: code, poll_at: poll() });
      } else await update(job, { state: 'attention', reason: code });
      return reply({ ok: false, reason: code }, 409);
    }
  } catch {
    return reply({ ok: false, reason: 'review_worker_unavailable' }, 503);
  }
});
