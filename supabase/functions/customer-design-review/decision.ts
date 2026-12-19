import { reviewNotice } from '../_shared/review-route.ts';

type Message = { id?: string; timestamp?: string; text?: string; type?: string; button?: string; reply_to?: string };

const printingByJob = new Map([
  ['acrylic cake topper', 'cake topper - printing'],
  ['artpaper', 'cake topper - printing'],
  ['glossy topper', 'cake topper - printing'],
  ['cake topper', 'cake topper - printing'],
  ['edible image', 'edible image -printing'],
  ['print-edible', 'edible image -printing'],
  ['wafer paper', 'wafer - printing'],
  ['wafer', 'wafer - printing'],
  ['print-wafer', 'wafer - printing'],
]);

export function cutoffPrintingStatus(products: string[]) {
  const statuses = new Set(products.map(product => printingByJob.get(product.trim().toLowerCase())));
  return statuses.size === 1 ? [...statuses][0] || null : null;
}

export function dispatchChannel(task: { status?: { status?: string }; custom_fields?: unknown[] }) {
  if (String(task.status?.status ?? '').trim().toLowerCase() !== 'review') {
    throw Error('review_task_not_ready');
  }
  const notice = reviewNotice(task);
  if (!notice) throw Error('review_notice_unavailable');
  const whatsapp = notice.values.includes(notice.choices.whatsapp);
  const shopee = notice.values.includes(notice.choices.shopee);
  if (whatsapp && shopee) throw Error('review_notice_conflict');
  if (whatsapp) return 'whatsapp';
  if (shopee) return 'shopee';
  throw Error('review_route_missing');
}

export function productSizes(text: string) {
  const sizes = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:[×x]\s*\d+(?:[.,]\d+)?\s*)?(?:inch(?:es)?|inci|in\b|″|")/gi)];
  return [...new Set(sizes.map(size => size[1].replace(',','.')))];
}

export function combinedMarketplaceSizes(title: string, sku: string, lines: {variation_name?: string; variation_sku?: string}[]) {
  const sizes = productSizes(title);
  const prefix = sku.trim().toLowerCase() + ' -';
  if (!sku.trim() || sizes.length < 2 || sizes.length !== lines.length) return [];
  const variants = lines.map(line => {
    if (!line.variation_sku?.trim().toLowerCase().startsWith(prefix)) return null;
    const options = productSizes(line.variation_name || '');
    return options.length === 1 ? options[0] : null;
  });
  return sizes.every(size => variants.includes(size)) ? sizes : [];
}

export function previewUploadedAt(value: unknown) {
  return /^\d{13}$/.test(String(value)) ? Number(value) : Date.parse(String(value || ''));
}

export function latestReviewImage<T extends { id?: string; name?: string; is_image?: boolean; at?: string }>(attachments: T[]) {
  // Reference photos copied from a customer's edit request are input for the designer.
  const images = attachments.filter(image => image.id && image.is_image && !/^REVIEW-REF-/i.test(image.name ?? ''));
  if (images.length <= 1) return images[0] ?? null;
  const dated = images.map(image => ({ image, uploadedAt: previewUploadedAt(image.at) }));
  if (dated.some(candidate => !Number.isFinite(candidate.uploadedAt))) return null;
  dated.sort((a, b) => b.uploadedAt - a.uploadedAt);
  return dated[0].uploadedAt > dated[1].uploadedAt ? dated[0].image : null;
}

export function acrylicReviewPreview<T extends { id?: string; is_image?: boolean; mime?: string; source?: string; name?: string }>(
  attachments: T[], detail: { original_attachment?: string; selected?: string | null; action?: {operation?: string; state?: string; release_started?: boolean} },
) {
  const action=detail.action;
  if (detail.selected || !detail.original_attachment || ['queued','running'].includes(action?.state || '') ||
      (action?.operation === 'manual' && action.state === 'failed' && action.release_started)) return null;
  return attachments.find(a => a.id === detail.original_attachment && a.is_image && a.source === 'Attachment task' && !/^REVIEW-REF-/i.test(a.name || '') &&
    /^(image\/png|image\/jpeg)$/.test(a.mime || '')) || null;
}

export function reviewDecision(input: {
  channel: "whatsapp" | "shopee"; reviewId: string; code: string; providerIds: string[];
  sentAt: string; messages: Message[]; truncated?: boolean;
}) {
  if (input.truncated) return { outcome: "attention" as const };
  const candidates = new Map<string, "approved" | "revision">();
  let ambiguous = false;
  const sentAt = Date.parse(input.sentAt);
  for (const m of input.messages) {
    if (!m.id || !Number.isFinite(sentAt) || !(Date.parse(m.timestamp || '') >= sentAt)) continue;
    if (m.reply_to && !input.providerIds.includes(m.reply_to)) continue;
    const linked = !!m.reply_to;
    const text = (m.text || "").trim().replace(/\s+/g, " ");
    const word = text.toUpperCase();
    let action: "approved" | "revision" | undefined;
    if (m.button) {
      if (input.channel !== "whatsapp" || !linked) continue;
      if (m.button === input.reviewId + ":approve") action = "approved";
      if (m.button === input.reviewId + ":revise") action = "revision";
      if (!action) continue;
    } else if (word === "LULUS " + input.code || linked && /^(?:LULUS DESIGN|APPROVED|SAYA LULUSKAN DESIGN)[.!]?$/.test(word)) {
      action = "approved";
    } else if (word === "UBAH " + input.code || word.startsWith("UBAH " + input.code + " ") ||
      linked && (m.type === "image" || /^(?:MINTA UBAH|TUKAR|UBAH|BETULKAN)(?:[\s:.!]|$)/.test(word))) {
      action = "revision";
    } else if (linked && (text || m.type === "image")) {
      ambiguous = true;
    }
    if (action) candidates.set(m.id, action);
  }
  const decisions = [...new Set(candidates.values())];
  if (decisions.length > 1 || ambiguous) return { outcome: "attention" as const };
  const last = [...candidates.entries()].at(-1);
  return last ? { outcome: last[1], replyId: last[0] } : { outcome: "waiting" as const };
}
