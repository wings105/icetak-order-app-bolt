import { reviewNotice } from '../_shared/review-route.ts';

type Message = { id?: string; timestamp?: string; text?: string; type?: string; button?: string; reply_to?: string };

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

export function previewUploadedAt(value: unknown) {
  return /^\d{13}$/.test(String(value)) ? Number(value) : Date.parse(String(value || ''));
}

export function verifiedPreview<T extends { id?: string; name?: string; title?: string; is_image?: boolean; at?: string }>(
  attachments: T[], reference: string, task: string, revised = false,
) {
  const filename = ("PRINT-" + reference + "-" + task + "-1").toLowerCase();
  const candidates = attachments.filter(a => {
    const name = String(a.name || a.title || "").toLowerCase();
    return a.id && a.is_image && name.startsWith(filename) &&
      /^(?:-v[1-9]\d*)?\.(?:jpe?g|png)$/.test(name.slice(filename.length));
  });
  if (candidates.length <= 1) return candidates[0] || null;
  if (!revised || candidates.some(a => !Number.isFinite(previewUploadedAt(a.at)))) return null;
  const sorted = candidates.sort((a,b) => previewUploadedAt(b.at) - previewUploadedAt(a.at));
  return previewUploadedAt(sorted[0].at) > previewUploadedAt(sorted[1].at) ? sorted[0] : null;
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
