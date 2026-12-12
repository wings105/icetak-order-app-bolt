const maxImageBytes = 10 * 1024 * 1024;
const types = {
  jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
} as const;

export async function reviewReferenceImage(
  source: string, channel: 'whatsapp' | 'shopee', inbox: string, bridgeToken: string,
) {
  const remoteMedia = /^wasapflow-media:\/\/(\d{1,40})$/.exec(source);
  let sourceUrl: URL;
  let headers: HeadersInit | undefined;
  if (channel === 'whatsapp' && remoteMedia) {
    sourceUrl = new URL('wasapflow-media?id=' + remoteMedia[1], inbox);
    headers = { 'x-admin-window-token': bridgeToken };
  } else if (channel === 'shopee') {
    sourceUrl = new URL(source);
    if (sourceUrl.protocol !== 'https:' || sourceUrl.port || sourceUrl.username || sourceUrl.password ||
        !/(?:^|\.)(?:shopee\.sg|shopee\.com\.my|shopee\.com|susercontent\.com)$/.test(sourceUrl.hostname)) {
      throw Error('review_reference_host_unverified');
    }
  } else {
    throw Error('review_reference_source_unverified');
  }
  const response = await fetch(sourceUrl, { headers, redirect:'error', signal:AbortSignal.timeout(12000) });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxImageBytes) {
    await response.body?.cancel();
    throw Error('review_reference_unavailable');
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    total += value.length;
    if (total > maxImageBytes) {
      await reader.cancel();
      throw Error('review_reference_too_large');
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part,offset);
    offset += part.length;
  }
  const signature = new TextDecoder().decode(bytes.slice(0,12));
  const ext = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'jpg'
    : [137,80,78,71,13,10,26,10].every((b,i) => bytes[i] === b) ? 'png'
    : signature.startsWith('RIFF') && signature.slice(8) === 'WEBP' ? 'webp'
    : /^GIF8[79]a/.test(signature) ? 'gif' : null;
  if (!ext) throw Error('review_reference_format_invalid');
  return { bytes, ext, type: types[ext] };
}
