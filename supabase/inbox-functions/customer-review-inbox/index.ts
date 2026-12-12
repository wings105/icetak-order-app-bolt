import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';
import { sendShopee } from '../_shared/shopee-send.ts';

const inboxUrl = Deno.env.get('SUPABASE_URL') || '';
const db = createClient(inboxUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '', { auth: { persistSession: false } });
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const uuid = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const phone = (value: unknown) => String(value || '').replace(/\D/g, '').replace(/^0/, '60');

async function templateReview(input: Record<string, any>, number: string, media: string) {
  const name = await setting('customer_design_review_template');
  const partner = Deno.env.get('WF_PARTNER_KEY') || Deno.env.get('WASAPFLOW_PARTNER_KEY');
  const waba = Deno.env.get('WF_WABA_ID') || Deno.env.get('WASAPFLOW_WABA_ID');
  if (input.allow_template !== true || !/^[a-z][a-z0-9_]{0,100}$/.test(name) || !partner || !waba) {
    return reply({ ok: false, reason: 'whatsapp_review_template_required' }, 409);
  }
  const endpoint = 'https://officialapi.wasapflow.com/bridge/v1';
  const headers = { 'Content-Type': 'application/json', 'x-partner-key': partner, 'x-waba-id': waba };
  const lookup = await fetch(endpoint + '/templates', {
    headers, redirect: 'error', signal: AbortSignal.timeout(15000),
  });
  if (!lookup.ok) return reply({ ok: false, reason: 'whatsapp_review_template_unverified' }, 409);
  const json = await lookup.json();
  const templates = [json, json.templates, json.data, json.items, json.results].find(Array.isArray) || [];
  const matches = templates.filter((t: any) => t.name === name && t.status === 'APPROVED' && t.category === 'UTILITY' &&
    (t.language?.code || t.language || t.language_code || t.locale) === 'ms');
  const template = matches.length === 1 ? matches[0] : null;
  const components: any[] = Array.isArray(template?.components) ? template.components : [];
  const section = (type: string) => components.find(c => c.type === type);
  const variables = String(section('BODY')?.text || '').match(/\{\{[^}]+\}\}/g) || [];
  const buttons = section('BUTTONS')?.buttons;
  if (section('HEADER')?.format !== 'IMAGE' || variables.length !== 1 || variables[0] !== '{{1}}' ||
      !Array.isArray(buttons) || buttons.length !== 2 || buttons[0].type !== 'QUICK_REPLY' ||
      buttons[1].type !== 'QUICK_REPLY' || buttons[0].text !== 'Lulus design' || buttons[1].text !== 'Minta ubah') {
    return reply({ ok: false, reason: 'whatsapp_review_template_unverified' }, 409);
  }
  const response = await fetch(endpoint + '/messages/template', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
    headers: { ...headers, 'Idempotency-Key': 'review:' + input.request_id },
    body: JSON.stringify({
      to: number, biz_opaque_callback_data: 'review:' + input.request_id,
      template: { name, language: { code: 'ms' }, components: [
        { type: 'header', parameters: [{ type: 'image', image: { link: media } }] },
        { type: 'body', parameters: [{ type: 'text', text: input.reference }] },
        ...['approve', 'revise'].map((action, index) => ({ type: 'button', sub_type: 'quick_reply',
          index: String(index), parameters: [{ type: 'payload', payload: input.request_id + ':' + action }] })),
      ] },
    }),
  });
  const result = await response.json();
  const id = result.message_id || result.messages?.[0]?.id;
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

async function reviewConversation(input: Record<string,any>): Promise<string | null> {
  if (input.direct) {
    if (input.channel !== 'whatsapp' || typeof input.direct !== 'object') return null;
    const expected = phone(input.direct.phone);
    const exact = input.direct.conversation_id;
    if ((exact && !uuid(exact)) || (!exact && !/^60\d{8,11}$/.test(expected))) return null;
    const chats = db.from('conversations').select('id,customer_id').eq('channel','whatsapp').eq('archived',false);
    if (expected) {
      const { data: identities, error } = await db.from('customer_identities').select('customer_id')
        .eq('channel','whatsapp').eq('normalized_phone',expected).limit(11);
      if (error) throw Error('REVIEW_IDENTITY_UNAVAILABLE');
      const customers = [...new Set(identities?.map(i => i.customer_id).filter(Boolean))];
      if (customers.length !== 1 || (identities?.length || 0) > 10) return null;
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
    const id = await reviewConversation(input);
    if (!id || (input.conversation_id && input.conversation_id !== id)) {
      return reply({ ok: false, reason: 'conversation_not_verified' }, 409);
    }
    const { data: c, error: conversationError } = await db.from('conversations')
      .select('id,customer_id,external_customer_id,last_inbound_at,last_customer_message_at,window_expires_at')
      .eq('id', id).eq('channel', channel).eq('archived', false).maybeSingle();
    if (conversationError) throw Error('REVIEW_CONVERSATION_UNAVAILABLE');
    if (!c) return reply({ ok: false, reason: 'conversation_not_verified' }, 409);
    if (input.action === 'resolve') return reply({ ok: true, conversation_id: c.id });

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
      const byId = new Map(outbound.data.map(m => [m.provider_message_id, m.status]));
      for (const event of receipts.data || []) {
        const status = event.event_name.split('.')[1];
        if ((statusRank[status] || 0) > (statusRank[byId.get(event.provider_message_id) || ''] || 0)) {
          byId.set(event.provider_message_id, status);
        }
      }
      return reply({
        ok: true,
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

    if (input.action !== 'send' || input.conversation_id !== c.id || !uuid(input.request_id) ||
        typeof input.text !== 'string' || input.text.length > 700) return reply({ ok: false }, 400);
    if (channel === 'shopee') {
      if (!(input.file instanceof File) || !uuid(input.text_request_id)) return reply({ ok: false }, 400);
      const actor = { id: null, label: 'iCetak Customer Review' };
      const send = (body: Record<string, unknown>) => sendShopee(db, {
        ...body, conversation_id: c.id, order_no: input.reference,
      }, actor).then(r => r.json());
      const image = await send({ file: input.file, message_type: 'image', request_id: input.request_id });
      if (image.status !== 'sent' || !image.provider_message_id) return reply({ ok: false, reason: 'shopee_preview_unconfirmed' }, 409);
      const text = await send({ text: input.text, message_type: 'text', request_id: input.text_request_id });
      if (text.status !== 'sent' || !text.provider_message_id) {
        return reply({ ok: false, reason: 'shopee_instruction_unconfirmed', provider_ids: [image.provider_message_id] }, 409);
      }
      return reply({ ok: true, provider_ids: [image.provider_message_id, text.provider_message_id] });
    }

    const last = c.last_customer_message_at || c.last_inbound_at;
    const expires = c.window_expires_at ? Date.parse(c.window_expires_at) : Date.parse(last || '') + 86400000;
    const { data: identities, error: identityError } = await db.from('customer_identities')
      .select('normalized_phone,external_id').eq('channel', 'whatsapp').eq('customer_id', c.customer_id).limit(10);
    if (identityError) throw Error('REVIEW_IDENTITY_UNAVAILABLE');
    const numbers = [...new Set((identities || []).map(i => phone(i.normalized_phone)).filter(n => /^60\d{8,11}$/.test(n)))];
    const number = numbers[0];
    if (numbers.length !== 1 || (input.phone && phone(input.phone) !== number)) {
      return reply({ ok: false, reason: 'whatsapp_phone_unverified' }, 409);
    }
    const media = new URL(String(input.media_url || ''));
    if (media.origin !== 'https://buivecgahhmrhlmfujgt.supabase.co' ||
        media.pathname !== '/storage/v1/object/sign/customer-review-media/' + input.request_id || !media.searchParams.has('token')) {
      return reply({ ok: false, reason: 'review_media_unverified' }, 400);
    }
    if (!last || !Number.isFinite(expires) || expires <= Date.now()) return templateReview(input, number, media.href);
    const auth = await setting('qrpay_ai_worker_token');
    if (!auth) throw Error('WHATSAPP_SENDER_UNAVAILABLE');
    const send = async (body: Record<string, unknown>) => {
      const response = await fetch(inboxUrl + '/functions/v1/external-whatsapp-send', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
        headers: { 'Content-Type': 'application/json', 'x-client-id': 'icetak-automation', 'x-icetak-key': auth },
        body: JSON.stringify(body),
      });
      return response.json();
    };
    const message = {
      request_id: 'review:' + input.request_id, phone: number, type: 'interactive', url_image: media.href,
      interactive: {
        type: 'button', header: { type: 'image', image: { link: media.href } }, body: { text: input.text },
        action: { buttons: [
          { type: 'reply', reply: { id: input.request_id + ':approve', title: 'Lulus design' } },
          { type: 'reply', reply: { id: input.request_id + ':revise', title: 'Minta ubah' } },
        ] },
      },
    };
    const check = await send({ ...message, dry_run: true });
    if (check.ok !== true || check.can_send !== true || check.conversation_id !== c.id || check.phone !== number) {
      return reply({ ok: false, reason: 'whatsapp_preflight_blocked' }, 409);
    }
    const sent = await send(message);
    if (sent.status !== 'sent' || sent.conversation_id !== c.id || !sent.provider_message_id) {
      return reply({ ok: false, reason: 'whatsapp_dispatch_unconfirmed' }, 409);
    }
    return reply({ ok: true, provider_ids: [sent.provider_message_id] });
  } catch {
    return reply({ ok: false, reason: 'inbox_review_unavailable' }, 503);
  }
});
