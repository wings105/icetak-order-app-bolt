/** Text only. Dates come from the caller and are displayed in Malaysian time. */
const day = new Intl.DateTimeFormat('ms-MY', {
  timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'long',
});

export function previewCopy(input: {
  orderId: string;
  item: string;
  channel: 'whatsapp' | 'shopee';
  pickup: boolean;
  revised?: boolean;
  multipleSizes?: boolean;
  deadline?: number;
  postageDate?: number;
}): string {
  const isWhatsApp = input.channel === 'whatsapp';
  const question = (input.multipleSizes ? 'Semua design' : 'Design') +
    (input.revised ? ' terbaru' : '') + ' okay?';
  const prompt = isWhatsApp ? '`Click button for fast process ⚡`' :
    input.revised ? 'Reply pada gambar terbaru untuk sahkan ⚡' : 'Balas di sini untuk proses cepat ⚡';
  const lines = ['Review order ' + input.orderId, input.item, '', question, prompt];
  if (input.multipleSizes) lines.push('Kalau nak ubah, bagitahu saiz mana ya.');
  if (input.pickup) return lines.join('\n');

  if (typeof input.deadline === 'number' && Number.isFinite(input.deadline)) {
    const notice = 'Kalau tiada balasan sebelum ' + day.format(input.deadline) +
      ', 2.30 petang, kami akan teruskan dengan design ini.';
    lines.push('', isWhatsApp ? '```' + notice + '```' : notice);
  }
  if (typeof input.postageDate === 'number' && Number.isFinite(input.postageDate)) {
    lines.push('', 'Jangkaan pos pada ' + day.format(input.postageDate) + ' sekitar pukul 5.00 petang.');
  }
  return lines.join('\n');
}
