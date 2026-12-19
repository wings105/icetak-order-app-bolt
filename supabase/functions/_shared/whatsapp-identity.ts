// ClickUp's WhatsApp text field is separate from the shop/Shopee User ID.
export const WHATSAPP_ID_FIELD = 'a42bd160-0e80-4b28-947d-8463248fc5d8';

export function whatsappUserId(value: unknown) {
  const raw = String(value ?? '').trim();
  return /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/i.test(raw) ? raw : '';
}

export function contactPhone(value: unknown) {
  const raw = String(value ?? '').trim();
  return /^[+\d\s().-]+$/.test(raw) && /^\d{8,15}$/.test(raw.replace(/\D/g,'')) && /[1-9]/.test(raw) ? raw : '';
}

// A recent username or the last seen phone is not proof of ownership.
export async function verifiedWhatsAppIdentity(db: any, masterId: string) {
  if (!masterId) return null;
  const {data,error} = await db.from('customer_identifiers_master')
    .select('identifier_value,metadata').eq('customer_master_id',masterId)
    .eq('identifier_type','whatsapp_bsuid').eq('channel','whatsapp')
    .eq('is_verified',true).limit(2);
  if (error || data?.length > 1) throw Error('review_direct_identity_unverified');
  if (!data?.length) return null;
  const bsuid = whatsappUserId(data[0].identifier_value);
  if (!bsuid) throw Error('review_direct_identity_unverified');
  return { bsuid, username: String(data[0].metadata?.current_username || '').trim() };
}
