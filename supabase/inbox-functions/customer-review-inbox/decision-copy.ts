/** Format a customer decision using the same item name as its preview. */
export function decisionCopy(input: {
  orderId: string;
  item?: string;
  channel: 'whatsapp' | 'shopee';
  decision: string;
}): string {
  const approved = input.decision === 'approved';
  if (!approved && input.decision !== 'revision') return '';
  const item = typeof input.item === 'string'
    ? input.item.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069`]+/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, 150) : '';
  const id = 'ID: ' + input.orderId;
  return [
    'Terima kasih.',
    approved ? 'Permintaan lulus diterima.' : 'Permintaan edit diterima.',
    ...(item ? ['Item: ' + item] : []),
    input.channel === 'whatsapp' ? '`' + id + '`' : id,
    '',
    approved ? 'Kami akan proses secepat mungkin.' : 'Kami akan semak semula secepat mungkin.',
  ].join('\n');
}
