type Message = { id?: string; timestamp?: string; text?: string; type?: string; button?: string; reply_to?: string };

export function verifiedPreview<T extends { id?: string; name?: string; title?: string; is_image?: boolean }>(attachments: T[], reference: string, task: string) {
  const filename = ("PRINT-" + reference + "-" + task + "-1").toLowerCase();
  const candidates = attachments.filter(a => a.id && a.is_image &&
    [filename + ".jpg", filename + ".jpeg", filename + ".png"].includes(String(a.name || a.title || "").toLowerCase()));
  return candidates.length === 1 ? candidates[0] : null;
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
