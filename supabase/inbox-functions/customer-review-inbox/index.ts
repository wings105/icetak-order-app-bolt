import { crmDesignReviewConsent } from './crm-review-consent.ts';
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { readiness, shopeeRequest } from '../_shared/shopee-direct.ts';
import { sendShopee } from '../_shared/shopee-send.ts';
import { decisionCopy, editRequestCopy } from './decision-copy.ts';

const inboxUrl = Deno.env.get('SUPABASE_URL') || '';
const db = createClient(inboxUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false } });
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const bsuid = (value: unknown) => {
  const raw = String(value || '').trim();
  return /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/i.test(raw) ? raw : '';
};
const phone = (value: unknown) => {
  const raw = String(value || '').trim();
  return /^[+\d\s().-]+$/.test(raw) ? raw.replace(/\D/g, '').replace(/^0/, '60') : '';
};
const cutoffMessage = "We'll proceed with this design so your order can arrive on time. Thanks!";
const pickupCutoffMessage = 'Kami akan teruskan dengan design ini. Kami akan maklumkan bila order sedia untuk pickup. Terima kasih!';

async function sendWhatsAppReview(body: Record<string, unknown>) {
  const auth = await setting('qrpay_ai_worker_token');
  if (!auth) throw Error('WHATSAPP_SENDER_UNAVAILABLE');
  const response = await fetch(inboxUrl + '/functions/v1/external-whatsapp-send', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
    headers: { 'Content-Type': 'application/json', 'x-client-id': 'icetak-automation', 'x-icetak-key': auth },
    body: JSON.stringify(body),
  });
  return response.json();
}

function textReceipt(result: Record<string, any>, acknowledgement: boolean, conversationId?: string) {
  if (result.status === 'sent' && result.provider_message_id && (!conversationId || result.conversation_id === conversationId)) {
    return reply({ ok: true, provider_message_id: result.provider_message_id });
  }
  return reply({ ok: false, reason: acknowledgement ? 'review_ack_unconfirmed' : 'cutoff_notice_unconfirmed' }, 409);
}

async function approvedReviewTemplate() {
  const name = await setting('customer_design_review_template');
  const partner = Deno.env.get('WF_PARTNER_KEY') || Deno.env.get('WASAPFLOW_PARTNER_KEY');
  const waba = Deno.env.get('WF_WABA_ID') || Deno.env.get('WASAPFLOW_WABA_ID');
  if (!/^[a-z][a-z0-9_]{0,100}$/.test(name) || !partner || !waba) {
    return reply({ ok: false, reason: 'whatsapp_review_template_required' }, 409);
  }
  const endpoint = 'https://officialapi.wasapflow.com/bridge/v1';
  const headers = { 'Content-Type': 'application/json', 'x-partner-key': partner, 'x-waba-id': waba };
  const lookup = await fetch(endpoint + '/templates', {
    headers, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!lookup.ok) return reply({ ok: false, reason: 'whatsapp_review_template_unverified' }, 409);
  const json = await lookup.json();
  const templates = [json, json.templates, json.data, json.data?.templates, json.items, json.results].find(Array.isArray) || [];
  const matches = templates.filter((t: any) => t.name === name && t.status === 'APPROVED' && t.category === 'UTILITY' &&
    (t.language?.code || t.language || t.language_code || t.locale) === 'ms');
  if (matches.length !== 1) {
    const named = templates.filter((t:any) => t.name === name);
    const status = named.length === 1 ? String(named[0].status || '') : '';
    const category = named.length === 1 ? String(named[0].category || '') : '';
    return reply({ok:false,reason:'whatsapp_review_template_unverified',matches:named.length,
      status:/^[A-Z_]{1,30}$/.test(status) ? status : null,
      category:/^[A-Z_]{1,30}$/.test(category) ? category : null},409);
  }
  const template = matches[0];
  const components: any[] = Array.isArray(template?.components) ? template.components : [];
  const section = (type: string) => components.find(c => c.type === type);
  const variables = String(section('BODY')?.text || '').match(/\{\{[^}]+\}\}/g) || [];
  const buttons = section('BUTTONS')?.buttons;
  if (section('HEADER')?.format !== 'IMAGE' || variables.length !== 1 || variables[0] !== '{{1}}' ||
      !Array.isArray(buttons) || buttons.length !== 2 || buttons[0].type !== 'QUICK_REPLY' ||
      buttons[1].type !== 'QUICK_REPLY' || buttons[0].text !== 'Lulus design' || buttons[1].text !== 'Minta ubah') {
    return reply({ ok: false, reason: 'whatsapp_review_template_layout' }, 409);
  }
  return { name, endpoint, headers };
}

async function templateReview(input: Record<string, any>, recipient: {user_id:string} | {to:string}, media: string) {
  if (input.allow_template !== true) return reply({ok:false,reason:'whatsapp_review_opt_in_required'},409);
  const verified = await approvedReviewTemplate();
  if (verified instanceof Response) return verified;
  const { name, endpoint, headers } = verified;
  const response = await fetch(endpoint + '/messages/template', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
    headers: { ...headers, 'Idempotency-Key': 'review:' + input.request_id },
    body: JSON.stringify({
      ...recipient, biz_opaque_callback_data: 'review:' + input.request_id,
      template: { name, language: { code: 'ms' }, components: [
        { type: 'header', parameters: [{ type: 'image', image: { link: media } }] },
        { type: 'body', parameters: [{ type: 'text', text: input.reference }] },
        ...['approve', 'revise'].map((action, index) => ({ type: 'button', sub_type: 'quick_reply',
          index: String(index), parameters: [{ type: 'payload', payload: input.request_id + ':' + action }] })),
      ] },
    }),
  });
  const result = await response.json();
  const id = result.message_id || result.messages?.[0]?.id || result.data?.message_id || result.data?.messages?.[0]?.id;
  if (!response.ok || result.success === false || !id) return reply({ ok: false, reason: 'whatsapp_template_unconfirmed' }, 409);
  return reply({ ok: true, provider_ids: [id], without_cutoff: true });
}

async function setting(key: string) {
  const { data, error } = await db.from('private_runtime_settings').select('setting_value').eq('setting_key', key).maybeSingle();
  if (error) throw Error('INBOX_SETTINGS_UNAVAILABLE');
  return String(data?.setting_value || '').trim();
}

async function equalToken(a: string, b: string) {
  if (!a || !b) return false;
  const digest = (v: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(v));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  return new Uint8Array(x).reduce((sum, n, i) => sum | (n ^ new Uint8Array(y)[i]), 0) === 0;
}

async function identityOwner(userId: string) {
  const { data, error } = await db.from('customer_identities').select('customer_id,is_verified,external_id')
    .eq('channel','whatsapp').eq('external_id',userId).limit(2);
  if (error) throw Error('REVIEW_IDENTITY_UNAVAILABLE');
  return data?.length === 1 && data[0].is_verified === true && data[0].external_id === userId
    ? data[0].customer_id : null;
}

async function reviewConversation(input: Record<string,any>): Promise<string | null> {
  if (input.direct) {
    if (input.channel !== 'whatsapp' || typeof input.direct !== 'object') return null;
    const expected = phone(input.direct.phone);
    const userId = bsuid(input.direct.bsuid);
    if ((input.direct.bsuid && !userId) || (input.direct.phone && !expected) || (userId && expected)) return null;
    const exact = input.direct.conversation_id;
    const fromNotice = input.direct.from_notice === true;
    if (fromNotice && (exact || !/^60\d{8,11}$/.test(expected))) return null;
    if ((exact && !uuid(exact)) || (!exact && !userId && !/^60\d{8,11}$/.test(expected))) return null;
    const chats = db.from('conversations').select('id,customer_id').eq('channel','whatsapp').eq('archived',false);
    if (userId) {
      const customer = await identityOwner(userId);
      if (!customer) return null;
      chats.eq('customer_id',customer).eq('external_customer_id',userId);
    }
    if (expected) {
      const { data: identities, error } = await db.from('customer_identities').select('customer_id,is_verified')
        .eq('channel','whatsapp').eq('normalized_phone',expected).limit(11);
      if (error) throw Error('REVIEW_IDENTITY_UNAVAILABLE');
      const customers = [...new Set(identities?.map(i => i.customer_id).filter(Boolean))];
      if (customers.length !== 1 || (identities?.length || 0) > 10) return null;
      if (fromNotice && !identities?.some(i => i.customer_id === customers[0] && i.is_verified === true)) return null;
      chats.eq('customer_id',customers[0]);
    }
    if (exact) chats.eq('id',exact);
    const { data, error } = await chats.limit(2);
    if (error) throw Error('REVIEW_CONVERSATION_UNAVAILABLE');
    return data?.length === 1 ? data[0].id : null;
  }
  const { data, error } = await db.rpc('icetak_order_detail_context', { p_orders: [{ reference: input.reference, key: 'review' }] });
  if (error) throw Error('REVIEW_CONTEXT_UNAVAILABLE');
  const scope = data?.review;
  const ids = [...new Set<string>((scope?.bindings || []).filter((b: any) => b.channel === input.channel && b.usable === true &&
    (!b.end_at || Date.parse(b.end_at) > Date.now())).map((b: any) => b.id))];
  return !scope?.ambiguous && ids.length === 1 && uuid(ids[0]) ? ids[0] : null;
}

// Shopee may publish the conversation ID only after accepting the first
// message. Resolve it from the seller's authenticated list and confirm both
// IDs independently. The inbound webhook remains the fallback if it is late.
async function linkProviderChat(conversationId:string) {
  const {data:c,error} = await db.from('conversations')
    .select('external_customer_id,external_conversation_id,metadata,last_outbound_at')
    .eq('id',conversationId).eq('channel','shopee').eq('archived',false).maybeSingle();
  if (error || !c?.last_outbound_at || c.metadata?.review_card_pending) return false;
  const shop = String(c.metadata?.shop_id || ''), buyer = String(c.external_customer_id || '');
  const pending = 'review-pending:' + shop + ':' + buyer;
  if (c.external_conversation_id !== pending) return /^[1-9]\d{0,23}$/.test(c.external_conversation_id);
  const cfg = await db.rpc('icetak_shopee_chat_config',{p_action:'get',p_body:{shop_id:shop}});
  if (cfg.error || !cfg.data || readiness(cfg.data,shop) !== 'READY') return false;
  const get = async (path:'/api/v2/sellerchat/get_conversation_list'|'/api/v2/sellerchat/get_one_conversation', params:Record<string,string|number>) => {
    const res = await shopeeRequest(cfg.data,path,params,'GET',
      (url,init) => fetch(url,{...init,signal:AbortSignal.timeout(4500)}));
    if (!res.ok) throw Error('shopee_thread_lookup_failed');
    const result = JSON.parse((await res.text()).replace(/("conversation_id"\s*:\s*)(\d{15,})/g,'$1"$2"'));
    if (result.error || result.error_code || !result.response) throw Error('shopee_thread_lookup_failed');
    return result.response;
  };
  const owner = (row:Record<string,any>) => String(row.to_id || row.buyer_id || row.user_id || '');
  const listed = await get('/api/v2/sellerchat/get_conversation_list',{direction:'older',type:'all',page_size:100});
  const matches = (listed.conversations || listed.conversation_list || [])
    .filter((row:Record<string,any>) => owner(row) === buyer);
  if (matches.length !== 1) return false;
  const real = String(matches[0].conversation_id);
  if (!/^[1-9]\d{0,23}$/.test(real)) return false;
  const one = await get('/api/v2/sellerchat/get_one_conversation',{conversation_id:real});
  const verified = one.conversation || one;
  if (owner(verified) !== buyer || String(verified.conversation_id) !== real) return false;
  const saved = await db.from('conversations').update({external_conversation_id:real})
    .eq('id',conversationId).eq('channel','shopee').eq('archived',false).eq('external_customer_id',buyer)
    .eq('metadata->>shop_id',shop).eq('external_conversation_id',pending).select('id').maybeSingle();
  return !saved.error && saved.data?.id === conversationId;
}

async function openReviewChat(input: Record<string,any>) {
  if (input.channel !== 'shopee' || input.direct || input.conversation_id || !uuid(input.request_id) ||
      !/^[A-Z0-9]{10,32}$/.test(input.reference) ||
      ![input.shop_id,input.buyer_user_id].every(id => typeof id === 'string' && /^[1-9]\d{0,14}$/.test(id))) {
    return reply({ok:false,reason:'shopee_order_identity_required'},409);
  }
  const bind = (confirm:boolean) => db.rpc('icetak_review_shopee_chat',{
    p_order_no:input.reference,p_shop:input.shop_id,p_buyer:input.buyer_user_id,p_confirm:confirm,
  });
  const {data:plan,error} = await bind(false);
  if (error || !uuid(plan?.conversation_id) || typeof plan.card_required !== 'boolean') {
    return reply({ok:false,reason:error?.message === 'review_order_card_unconfirmed'
      ? 'shopee_order_card_unconfirmed':'shopee_order_binding_unverified'},409);
  }
  if (plan.card_required) {
    if (!uuid(plan.card_request_id)) return reply({ok:false,reason:'shopee_card_request_unverified'},409);
    // Reuse the normal Shopee order ownership check and atomic card claim.
    // All retries and tasks for this order share one request ID.
    const response = await sendShopee(db, {
      order_no:input.reference, conversation_id:plan.conversation_id,
      message_type:'order', request_id:plan.card_request_id,
    },{id:null,label:'iCetak Customer Review'});
    const card = await response.json();
    if (!response.ok || card.ok !== true || card.status !== 'sent' || !card.provider_message_id) {
      return reply({ok:false,reason:'shopee_order_card_unconfirmed'},409);
    }
    const saved = await bind(true);
    if (saved.error || !saved.data?.card_confirmed || saved.data.conversation_id !== plan.conversation_id) {
      return reply({ok:false,reason:'shopee_order_card_receipt_missing'},409);
    }
  }
  const verified = await reviewConversation(input);
  if (verified !== plan.conversation_id) return reply({ok:false,reason:'shopee_order_session_unverified'},409);
  if (plan.card_required || plan.card_confirmed === true) await linkProviderChat(verified).catch(()=>false);
  return reply({ok:true,conversation_id:verified,order_card_confirmed:plan.card_required || plan.card_confirmed===true});
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ ok: false }, 405);
  try {
    if (!await equalToken(req.headers.get('x-admin-window-token') || '', await setting('admin_window_bridge_token'))) {
      return reply({ ok: false }, 401);
    }
    const input = req.headers.get('content-type')?.startsWith('multipart/form-data')
      ? Object.fromEntries(await req.formData()) : await req.json();
    const channel = input?.channel;
    if (!['whatsapp', 'shopee'].includes(channel) || !/^[a-z0-9-]{5,40}$/i.test(input?.reference || '')) {
      return reply({ ok: false, reason: 'order_scope_required' }, 400);
    }
    if (input.action === 'template_status' && channel === 'whatsapp') {
      // Authenticated health check. Never return provider credentials or send a message.
      const verified = await approvedReviewTemplate();
      if (verified instanceof Response) return verified;
      return reply({ok:true,name:verified.name,status:'APPROVED',category:'UTILITY',language:'ms',image:true,quick_replies:2});
    }
    if (input.action === 'open_review_chat') return await openReviewChat(input);
    const id = await reviewConversation(input);
    if (!id || (input.conversation_id && input.conversation_id !== id)) {
      return reply({ ok: false, reason: 'conversation_not_verified' }, 409);
    }
    if (input.action === 'sync_review_chat' && channel === 'shopee' && input.conversation_id === id) {
      const linked = await linkProviderChat(id);
      return reply({ok:linked},linked?200:409);
    }
    const { data: c, error: conversationError } = await db.from('conversations')
      .select('id,customer_id,external_customer_id,last_inbound_at,last_customer_message_at,window_expires_at,last_message_at,card_pending:metadata->>review_card_pending,shop_id:metadata->>shop_id')
      .eq('id', id).eq('channel', channel).eq('archived', false).maybeSingle();
    if (conversationError) throw Error('REVIEW_CONVERSATION_UNAVAILABLE');
    if (!c) return reply({ ok: false, reason: 'conversation_not_verified' }, 409);
    if (channel === 'shopee' && (input.action === 'resolve' || input.action === 'send')) {
      if ((input.buyer_user_id || input.shop_id) &&
          (input.buyer_user_id !== c.external_customer_id || input.shop_id !== c.shop_id)) {
        return reply({ok:false,reason:'shopee_review_buyer_mismatch'},409);
      }
      if (c.card_pending) return reply({ok:false,reason:'shopee_order_card_required'},409);
      if (!c.last_message_at) {
        const seen = await db.from('messages').select('id').eq('channel','shopee').eq('conversation_id',c.id)
          .not('provider_message_id','is',null).in('status',['sent','delivered','read','received']).limit(1);
        if (seen.error) throw Error('REVIEW_MESSAGES_UNAVAILABLE');
        if (!seen.data?.length) return reply({ok:false,reason:'shopee_order_card_required'},409);
      }
    }
    // Resolve the order first, then check any ClickUp ID against that chat.
    // A username, digit suffix, or another chat belonging to the customer is insufficient.
    const requested = bsuid(input.expected_bsuid || input.direct?.bsuid);
    const chatId = channel === 'whatsapp' ? bsuid(c.external_customer_id) : '';
    if ((input.expected_bsuid || input.direct?.bsuid) && (!requested || requested !== chatId ||
        (input.direct?.bsuid && input.direct.bsuid !== requested))) {
      return reply({ ok: false, reason:'whatsapp_id_mismatch' },409);
    }
    const useId = chatId && (input.action !== 'read' || input.include_verified_id === true) &&
      !input.direct?.phone && !input.phone;
    if (requested && (input.phone || input.direct?.phone)) return reply({ok:false,reason:'whatsapp_id_conflict'},409);
    let verifiedId = '';
    if (requested || useId) {
      const owner = await identityOwner(chatId);
      if (owner && owner === c.customer_id) verifiedId = chatId;
      else if (requested || input.action !== 'read') return reply({ok:false,reason:'whatsapp_id_unverified'},409);
    }
    const identity = verifiedId ? {bsuid:verifiedId} : {};
    if (input.action === 'resolve') return reply({ ok: true, conversation_id: c.id, ...identity });

    if (input.action === 'read') {
      const providers: string[] = Array.isArray(input.provider_ids) ? input.provider_ids : [];
      if (!providers.length || providers.length > 2 || providers.some(id => typeof id !== 'string' || id.length > 400) ||
          !Number.isFinite(Date.parse(input.sent_at))) return reply({ ok: false }, 400);
      if (input.after && (!Number.isFinite(Date.parse(input.after)) || Date.parse(input.after) < Date.parse(input.sent_at))) {
        return reply({ ok: false, reason: 'review_cursor_invalid' }, 400);
      }
      const incoming = db.from('messages').select('provider_message_id,reply_to_provider_message_id,text_content,message_type,caption,media_url,raw_payload,sent_at,created_at')
        .eq('conversation_id', c.id).eq('channel', channel).eq('direction', 'inbound')
        .gte('created_at', input.sent_at).not('is_history','is',true);
      if (input.after) incoming.gt('created_at', input.after);
      const [outbound, inbound, receipts] = await Promise.all([
        db.from('messages').select('provider_message_id,status').eq('conversation_id', c.id)
          .eq('channel', channel).eq('direction', 'outbound').in('provider_message_id', providers),
        incoming.order('created_at').order('provider_message_id').limit(41),
        channel === 'whatsapp'
          ? db.from('wasapflow_webhook_events').select('provider_message_id,event_name')
            .in('provider_message_id', providers).in('event_name', ['message.sent','message.delivered','message.read','message.failed'])
            .eq('signature_valid', true).order('created_at')
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (outbound.error || inbound.error || receipts.error) throw Error('REVIEW_MESSAGES_UNAVAILABLE');
      const statusRank: Record<string,number> = { sent: 1, delivered: 2, read: 3, failed: 4 };
      const byId = new Map<string,string>(outbound.data.map(m => [m.provider_message_id, m.status]));
      for (const event of receipts.data || []) {
        const status = event.event_name.split('.')[1];
        if ((statusRank[status] || 0) > (statusRank[byId.get(event.provider_message_id) || ''] || 0)) {
          byId.set(event.provider_message_id, status);
        }
      }
      return reply({
        ok: true,
        ...identity,
        outbound: [...byId].map(([provider_message_id,status]) => ({provider_message_id,status})),
        truncated: inbound.data.length > 40,
        inbound: inbound.data.slice(0, 40).map(m => {
          const raw = m.raw_payload?.data?.raw?.message || {};
          const image = m.message_type === 'image';
          const caption = image ? (m.caption || raw.image?.caption || m.text_content || '') : m.text_content;
          return {
            id: m.provider_message_id, timestamp: m.sent_at || m.created_at, received_at: m.created_at,
            text: image && /^\[(?:image|gambar)\]$/i.test(String(caption).trim()) ? '' : caption,
            type: m.message_type, ...(image && m.media_url ? {image_ref:m.media_url} : {}),
            button: raw.interactive?.button_reply?.id || raw.button?.payload || null,
            reply_to: m.reply_to_provider_message_id || raw.context?.id || null,
          };
        }),
      });
    }

    // Private, read-only probe. The real send runs the same checks again.
    const eligibility = input.action === 'review_eligibility';
    if (eligibility && channel !== 'whatsapp') return reply({ok:false},400);
    const proceed = input.action === 'proceed';
    const asking = input.action === 'edit_prompt' || input.action === 'edit_reminder';
    const acknowledgement = input.action === 'acknowledge';
    const decisionText = acknowledgement ? decisionCopy({
      orderId:input.reference, item:input.product_label, channel, decision:input.decision, summary:input.summary,
    }) : '';
    if (acknowledgement && !decisionText) return reply({ok:false,reason:'review_decision_required'},400);
    const textOnly = proceed || acknowledgement || asking;
    const messageText = asking ? editRequestCopy({
      orderId:input.reference, item:input.product_label, channel,
    }, input.action === 'edit_reminder') : acknowledgement ? decisionText :
      input.pickup === true ? pickupCutoffMessage : cutoffMessage;
    if (input.conversation_id !== c.id || !uuid(input.request_id) ||
        (!textOnly && !eligibility && (input.action !== 'send' || typeof input.text !== 'string' || input.text.length > 700))) {
      return reply({ ok: false }, 400);
    }
    if (channel === 'shopee') {
      const actor = { id: null, label: 'iCetak Customer Review' };
      const send = (body: Record<string, unknown>) => sendShopee(db, {
        ...body, conversation_id: c.id, order_no: input.reference,
      }, actor).then(r => r.json());
      if (textOnly) return textReceipt(await send({ text: messageText, message_type: 'text', request_id: input.request_id }), acknowledgement || asking);
      if (!(input.file instanceof File) || !uuid(input.text_request_id)) return reply({ ok: false }, 400);
      const image = await send({ file: input.file, message_type: 'image', request_id: input.request_id });
      if (image.status !== 'sent' || !image.provider_message_id) return reply({ ok: false, reason: 'shopee_preview_unconfirmed' }, 409);
      const text = await send({ text: input.text, message_type: 'text', request_id: input.text_request_id });
      if (text.status !== 'sent' || !text.provider_message_id) {
        return reply({ ok: false, reason: 'shopee_instruction_unconfirmed', provider_ids: [image.provider_message_id] }, 409);
      }
      return reply({ ok: true, provider_ids: [image.provider_message_id, text.provider_message_id] });
    }

    const last = c.last_customer_message_at || c.last_inbound_at;
    const lastAt = Date.parse(last || '');
    const expires = lastAt <= Date.now() ? Math.min(lastAt + 86400000,
      c.window_expires_at ? Date.parse(c.window_expires_at) : Infinity) : NaN;
    const windowOpen = Number.isFinite(expires) && expires > Date.now();
    let number = '';
    if (!verifiedId) {
      const { data: identities, error: identityError } = await db.from('customer_identities')
        .select('normalized_phone,external_id').eq('channel', 'whatsapp').eq('customer_id', c.customer_id).limit(11);
      if (identityError) throw Error('REVIEW_IDENTITY_UNAVAILABLE');
      const numbers = [...new Set<string>((identities || []).map(i => phone(i.normalized_phone)).filter(n => /^60\d{8,11}$/.test(n)))];
      number = numbers[0];
      if ((identities?.length || 0) > 10 || numbers.length !== 1 || (input.phone && phone(input.phone) !== number) ||
          (input.direct?.phone && phone(input.direct.phone) !== number)) {
        return reply({ ok: false, reason: 'whatsapp_phone_unverified' }, 409);
      }
    }
    const crmConsent = await crmDesignReviewConsent(db,c,verifiedId ? {bsuid:verifiedId} : {phone:number},input.reference);
    if (crmConsent === 'revoked') return reply({ok:false,reason:'whatsapp_review_permission_revoked'},409);
    if (eligibility) {
      if (!windowOpen) {
        if (input.allow_template !== true && crmConsent !== 'granted') {
          return reply({ok:false,reason:'whatsapp_review_opt_in_required'},409);
        }
        const verified = await approvedReviewTemplate();
        if (verified instanceof Response) return verified;
      }
      return reply({ok:true,conversation_id:c.id,mode:windowOpen ? 'session' : 'template'});
    }
    const recipient = verifiedId ? {recipient_bsuid:verifiedId, expected_conversation_id:c.id} : {phone:number};
    const valid = (check: Record<string,any>) => check.ok === true && check.can_send === true &&
      check.conversation_id === c.id && (verifiedId
        ? check.recipient_type === 'bsuid' && check.recipient === verifiedId && !check.phone
        : check.phone === number);
    if (textOnly) {
      const requestId = (asking ? 'review-edit:' : acknowledgement ? 'review-ack:' : 'review-cutoff:') + input.request_id;
      const existing = await db.from('external_whatsapp_requests').select('status,provider_message_id,conversation_id')
        .eq('source','icetak-automation').eq('request_id',requestId).maybeSingle();
      if (existing.error) throw Error('WHATSAPP_RECEIPT_UNAVAILABLE');
      if (existing.data) return textReceipt(existing.data,acknowledgement || asking,c.id);
      if (!windowOpen || expires <= Date.now()) {
        return reply({ ok: false, reason: asking ? 'whatsapp_edit_window_closed' : acknowledgement ? 'whatsapp_ack_window_closed' : 'whatsapp_cutoff_window_closed' }, 409);
      }
      const message = { request_id:requestId, ...recipient, type:'text', text:messageText };
      const check = await sendWhatsAppReview({ ...message, request_id:requestId + ':preflight', dry_run:true });
      if (!valid(check)) {
        return reply({ ok: false, reason: 'whatsapp_preflight_blocked' }, 409);
      }
      return textReceipt(await sendWhatsAppReview(message),acknowledgement || asking,c.id);
    }
    const media = new URL(String(input.media_url || ''));
    if (media.origin !== 'https://buivecgahhmrhlmfujgt.supabase.co' ||
        media.pathname !== '/storage/v1/object/sign/customer-review-media/' + input.request_id || !media.searchParams.has('token')) {
      return reply({ ok: false, reason: 'review_media_unverified' }, 400);
    }
    if (!windowOpen || expires <= Date.now()) return templateReview({...input,allow_template:input.allow_template === true || crmConsent === 'granted'},
      verifiedId ? {user_id:verifiedId} : {to:number}, media.href);
    const message = {
      request_id: 'review:' + input.request_id, ...recipient, type: 'interactive', url_image: media.href,
      interactive: {
        type: 'button', header: { type: 'image', image: { link: media.href } }, body: { text: input.text },
        action: { buttons: [
          { type: 'reply', reply: { id: input.request_id + ':approve', title: 'Lulus design' } },
          { type: 'reply', reply: { id: input.request_id + ':revise', title: 'Minta ubah' } },
        ] },
      },
    };
    const check = await sendWhatsAppReview({ ...message, dry_run: true });
    if (!valid(check)) {
      return reply({ ok: false, reason: 'whatsapp_preflight_blocked' }, 409);
    }
    const sent = await sendWhatsAppReview(message);
    if (sent.status !== 'sent' || sent.conversation_id !== c.id || !sent.provider_message_id) {
      return reply({ ok: false, reason: 'whatsapp_dispatch_unconfirmed' }, 409);
    }
    return reply({ ok: true, provider_ids: [sent.provider_message_id] });
  } catch {
    return reply({ ok: false, reason: 'inbox_review_unavailable' }, 503);
  }
});
