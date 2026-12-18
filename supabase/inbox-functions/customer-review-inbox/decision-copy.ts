type Item = {
  orderId: string;
  item?: string;
  channel: 'whatsapp' | 'shopee';
};

function description(input: Item, label = false): string[] {
  const item = typeof input.item === 'string'
    ? input.item.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069`]+/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, 150) : '';
  const id = 'ID: ' + input.orderId;
  return [
    ...(item ? [(label ? 'Item: ' : '') + item] : []),
    input.channel === 'whatsapp' ? '`' + id + '`' : id,
  ];
}

export function editRequestCopy(input: Item, reminder = false): string {
  return [
    reminder ? 'Masih nak ubah design ini? 😊' : 'Okay 😊 Nak ubah bahagian mana ya?',
    '',
    ...description(input),
    '',
    reminder ? 'Kami tunggu butiran perubahan sebelum teruskan ya.'
      : 'Boleh tulis pembetulan di sini atau hantar gambar rujukan sekali.',
  ].join('\n');
}

/** A receipt is sent only after the decision and its proof are recorded. */
export function decisionCopy(input: Item & { decision: string; summary?: string[] }): string {
  const approved = input.decision === 'approved';
  if (!approved && input.decision !== 'revision') return '';
  const lines = input.summary;
  if (!approved && lines !== undefined) {
    if (!Array.isArray(lines) || !lines.length || lines.length > 8 ||
        lines.some(v => typeof v !== 'string' || !v.trim() || /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v)) ||
        lines.join('\n').length > 550) return '';
    return [
      'Terima kasih 😊', '', 'Permintaan edit diterima.', '',
      ...lines.map(line => '• ' + line), '',
      ...description(input), '',
      'Kami akan hantar semula design untuk semakan selepas siap.',
    ].join('\n');
  }
  return [
    'Terima kasih.',
    approved ? 'Permintaan lulus diterima.' : 'Permintaan edit diterima.',
    ...description(input, true),
    '',
    approved ? 'Kami akan proses secepat mungkin.' : 'Kami akan semak semula secepat mungkin.',
  ].join('\n');
}
