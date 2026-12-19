// A task phone or prior chat cannot grant permission. Check the verified CRM
// identity attached to the actual recipient, then a separate opt-in record.
export async function crmDesignReviewConsent(
  db: any, chat: {id: string; customer_id: string}, contact: {bsuid?: string; phone?: string},
  reference: string, now = Date.now()
): Promise<'granted' | 'revoked' | 'none'> {
  if (!contact.bsuid && !contact.phone) return 'none';
  const q = db.from('customer_identities').select('id,customer_id,is_verified').eq('channel','whatsapp');
  q.eq(contact.bsuid ? 'external_id' : 'normalized_phone', contact.bsuid || contact.phone);
  const ids = await q.limit(2);
  if (ids.error) throw Error('REVIEW_CRM_IDENTITY_UNAVAILABLE');
  if (ids.data?.length !== 1 || ids.data[0].is_verified !== true ||
      ids.data[0].customer_id !== chat.customer_id) return 'none';
  const consent = await db.from('crm_whatsapp_design_review_consent')
    .select('evidence_message_id,confirmed_at,revoked_at')
    .eq('identity_id',ids.data[0].id).eq('customer_id',chat.customer_id).maybeSingle();
  if (consent.error) throw Error('REVIEW_CRM_PERMISSION_UNAVAILABLE');
  if (consent.data?.revoked_at) return 'revoked';
  if (!consent.data?.evidence_message_id || !(Date.parse(consent.data.confirmed_at) <= now)) return 'none';
  // This independent canonical lookup excludes a CRM match based only on
  // ClickUp phone. An exact WhatsApp binding or a unique Shopee buyer thread
  // belonging to the same CRM customer may establish the order association.
  const scope = await db.rpc('icetak_order_detail_context',{p_orders:[{reference,key:'crm_review'}]});
  if (scope.error) throw Error('REVIEW_CRM_ORDER_CONTEXT_UNAVAILABLE');
  const context = scope.data?.crm_review;
  if (!context || context.ambiguous) return 'none';
  const active = (context.bindings || []).filter((b:any)=>b.usable===true &&
    (!b.end_at || Date.parse(b.end_at)>now));
  const exact = [...new Set(active.filter((b:any)=>b.channel==='whatsapp' && b.source==='exact_order_id').map((b:any)=>b.id))];
  if (exact.length) return exact.length===1 && exact[0]===chat.id ? 'granted' : 'none';
  const shopee = [...new Set(active.filter((b:any)=>b.channel==='shopee' && b.source==='shopee_session').map((b:any)=>b.id))];
  if (shopee.length!==1) return 'none';
  const buyer = await db.from('conversations').select('customer_id')
    .eq('id',shopee[0]).eq('channel','shopee').eq('archived',false).maybeSingle();
  if (buyer.error) throw Error('REVIEW_CRM_BUYER_UNAVAILABLE');
  return buyer.data?.customer_id === chat.customer_id ? 'granted' : 'none';
}
