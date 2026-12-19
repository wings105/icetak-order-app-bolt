// Legacy-order lookup only sees order accounts. Use CRM only when it found none,
// and never widen either RPC's existing staff permissions.
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>;
type Row = Record<string, unknown>;

const record = (value: unknown): Row =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';

export function normalizeCrmOrderPhone(raw: string): string {
  if (!/^\+?[\d\s().-]+$/.test(raw.trim())) return '';
  const digits = raw.replace(/\D/g, '');
  const phone = digits.startsWith('0') ? '6' + digits
    : digits.startsWith('1') ? '60' + digits : digits;
  return /^601\d{8,9}$/.test(phone) ? phone : '';
}

export async function lookupLegacyCrmAddress(rawPhone: string, rpc: Rpc) {
  const phone = normalizeCrmOrderPhone(rawPhone);
  if (!phone) return null;
  const list = await rpc('icetak_admin_crm_customers', {
    p_search: phone, p_status: 'all', p_limit: 2, p_offset: 0,
  });
  const page = record(list.data);
  const rows = Array.isArray(page.rows) ? page.rows : [];
  if (list.error || page.total !== 1 || rows.length !== 1) return null;
  const row = record(rows[0]);
  const id = str(row.id);
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)
      || normalizeCrmOrderPhone(str(row.phone)) !== phone) return null;

  const detail = await rpc('icetak_admin_crm_customer_detail', { p_customer_id: id });
  const result = record(detail.data);
  const profile = record(result.profile);
  if (detail.error || profile.id !== id || profile.status !== 'active'
      || normalizeCrmOrderPhone(str(profile.phone)) !== phone) return null;

  const addresses = (Array.isArray(result.addresses) ? result.addresses : [])
    .map(record).filter((address) =>
      ['clickup', 'clickup_legacy'].includes(str(address.source))
      && normalizeCrmOrderPhone(str(address.phone)) === phone
      && ['malaysia', 'my'].includes(str(address.country).toLowerCase())
      && str(address.addressLine1).length >= 10
      && str(address.city).length >= 2
      && /^[0-9]{5}$/.test(str(address.postcode)) && str(address.postcode) !== '00000'
      && str(address.state).length >= 2);
  // Never preselect from multiple historical addresses. No verified/default flags are granted.
  if (addresses.length !== 1) return null;
  const a = addresses[0];
  return {
    id, name: str(profile.name), phone, crm_legacy: true as const,
    addresses: [{
      address_line1: str(a.addressLine1), address_line2: str(a.addressLine2),
      city: str(a.city), postcode: str(a.postcode), state: str(a.state), is_default: false,
    }],
  };
}
