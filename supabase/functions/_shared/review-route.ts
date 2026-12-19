export type ReviewChannel = "whatsapp" | "shopee";
export const REVIEW_NOTICE_ID = "a8d00473-0010-4310-a0f0-aea2cf1a2f67";
const label: Record<ReviewChannel, string> = {
  whatsapp: "review-wa",
  shopee: "review ke shopeechat",
};
type Data = Record<string, any>;
type Decision = { channel: ReviewChannel | null; reason: string; evidence: string[]; conversation_id?: string };
type ClickUp = (token: string, path: string, method?: string, body?: unknown) => Promise<any>;

const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
const norm = (value: unknown) => text(value).toLowerCase().replace(/\s+/g, " ");
export function reviewPhone(value: unknown) {
  const raw = text(value);
  const digits = /^[+\d\s().-]+$/.test(raw) ? raw.replace(/\D/g, "") : "";
  return /^[0-9]{8,15}$/.test(digits) && /[1-9]/.test(digits) ? digits : "";
}

function hasDetails(value: unknown) {
  const raw = text(value);
  return Boolean(raw && !/^\[(?:shopee|image\]|document\]|unsupported|revoke)/i.test(raw) &&
    !/^(?:hi|hello|salam|ok(?:ay)?|baik|noted|tq|thanks|thank you|terima kasih|yes|ya|confirm|👍|✅)[.!\s]*$/i.test(raw) &&
    !/^(?:detail|gambar|photo|wording).{0,25}(?:send|hantar|bagi|share).{0,15}(?:chat|whatsapp|wasap|ws|shopee)[.!\s]*$/i.test(raw) &&
    !/^(?:bila (?:pos|sampai)|tracking|resit|payment|bayaran|dah bayar|where is my order)\b/i.test(raw));
}

function isOrderDetail(m: Data, details: Set<string>) {
  const body = norm(m.caption || m.text_content);
  if (/^(?:\[[^\]]+\]|(?:order\s*(?:id|no|number)?\s*[:#-]?\s*)?(?:ic)?\d{6}[a-z0-9-]{4,}|done\s*order|dah\s*order|sudah\s*order|saya\s*dah\s*order|i\s*have\s*ordered)[.!✅✔️\s]*$/i.test(body)) {
    return /^\[(?:image|document)\]$/.test(body) && details.has(text(m.id)) &&
      ["image", "document"].includes(m.message_type);
  }
  if (details.has(text(m.id)) && ["image", "document"].includes(m.message_type)) return true;
  if (/^\+?[\d ().-]{8,}$/.test(body) || /\b(?:jangan|stop|unsubscribe|resit|tracking|bayaran|harga|courier|delivery|shipping|payment|receipt)\b/.test(body) || body.includes("?")) return false;
  if (!hasDetails(body) || /^\b(?:bila|sempat|nak\s*tahu|courier|delivery|pos|ship|harga|berapa\s+harga|resit|bayar|tracking)\b/.test(body)) return false;
  return details.has(text(m.id)) ||
    /\b(?:nama|umur|wording|tulisan|tarikh|font|size|saiz|warna|color|colour|bentuk|shape|landscape|portrait|bulat|petak|pcs|keping|inci|inch|cm|tema|design|happy birthday|selamat pengantin|selamat bertunang)\b/.test(body);
}

export function chooseReviewRoute(input: {
  provider: ReviewChannel; phone?: unknown; messages?: Data[]; note?: unknown;
  contextVerified: boolean; detailIds?: string[]; placedAt?: string;
}): Decision {
  // The deployed order workers pass placedAt. Older consumers without an order
  // timestamp retain their existing routing and never gain pre-order evidence.
  if (input.provider === "shopee" && input.placedAt !== undefined) {
    const placed = Date.parse(input.placedAt || "");
    if (!input.contextVerified || !Number.isFinite(placed) || placed > Date.now()) {
      return { channel: "shopee", reason: "shopee_default_unverified_whatsapp", evidence: [] };
    }
    const details = new Set(input.detailIds || []);
    const inbound = (input.messages || []).filter(m => m.channel === "whatsapp" &&
      m.direction === "inbound" && m.is_history !== true && text(m.id) &&
      (!m.sender_type || m.sender_type === "customer"));
    const chats = new Set(inbound.map(m => text(m.conversation_id)).filter(Boolean));
    if (chats.size > 1) return {channel:"shopee",reason:"shopee_default_ambiguous_whatsapp",evidence:[]};
    const [conversation_id] = chats;
    const evidence = new Set<string>();
    for (const m of inbound) {
      const at = Date.parse(text(m.sent_at || m.created_at));
      if (!Number.isFinite(at) || at > Date.now()) continue;
      // The Inbox may have a verified earlier detail outside the artwork reader's
      // range. Only its ID is attached to the exact inbound order anchor.
      if (at >= placed && conversation_id && m.conversation_id === conversation_id &&
          m.review_prior?.placed_at === placed && text(m.review_prior.id)) evidence.add(text(m.review_prior.id));
      if (at < placed && (!conversation_id || m.conversation_id !== conversation_id ||
          (!details.has(text(m.id)) && m.is_history !== false))) continue;
      if (isOrderDetail(m, details)) evidence.add(text(m.id));
    }
    return evidence.size
      ? { channel: "whatsapp", reason: "shopee_whatsapp_details", evidence: [...evidence], ...(conversation_id ? {conversation_id} : {}) }
      : { channel: "shopee", reason: "shopee_default", evidence: [] };
  }
  if (input.provider === "shopee" && !reviewPhone(input.phone)) {
    return { channel: "shopee", reason: "shopee_no_phone", evidence: [] };
  }
  if (!input.contextVerified) return { channel: null, reason: "context_unverified", evidence: [] };
  const supplied = new Set(input.detailIds || []);
  const candidates = (input.messages || []).filter(m => m.direction === "inbound" && m.is_history !== true &&
    (m.channel === "shopee" || m.channel === "whatsapp") && text(m.id));
  const explicit = candidates.filter(m => {
    const body = text(m.text_content || m.caption);
    return /\b(?:review|preview|semak|confirm)\b/i.test(body) && /\b(?:hantar|bagi|send|share)\b/i.test(body) &&
      /\b(?:whatsapp|wasap|shopee(?:chat)?)\b/i.test(body);
  });
  if (explicit.length) {
    const names = new Set(explicit.map(m => {
      const body = text(m.text_content || m.caption);
      const wa = /\b(?:whatsapp|wasap)\b/i.test(body);
      const shopee = /\bshopee(?:chat)?\b/i.test(body);
      return wa === shopee ? null : wa ? "whatsapp" : "shopee";
    }));
    const [channel] = names;
    if (names.size === 1 && channel) return { channel, reason: "buyer_review_channel", evidence: explicit.map(m => text(m.id)) };
    return { channel: null, reason: "conflicting_review_requests", evidence: explicit.map(m => text(m.id)) };
  }
  const relevant = candidates.filter(m => supplied.has(text(m.id)) ||
    hasDetails(m.caption || m.text_content) || (!supplied.size && m.message_type === "image"));
  const channels = new Set<ReviewChannel>(relevant.map(m => m.channel));
  if (input.provider === "shopee" && hasDetails(input.note)) channels.add("shopee");
  const [channel] = channels;
  return channels.size === 1
    ? { channel, reason: relevant.length ? "order_details" : "shopee_buyer_note", evidence: relevant.map(m => text(m.id)) }
    : { channel: null, reason: channels.size ? "mixed_order_details" : "no_order_details", evidence: relevant.map(m => text(m.id)) };
}

export function reviewNotice(task: Data) {
  const field = (task.custom_fields || []).find((f: Data) => f.id === REVIEW_NOTICE_ID && f.type === "labels");
  if (!field || (field.value != null && !Array.isArray(field.value))) return null;
  const values: string[] = (field.value || []).map((entry: unknown) => text(typeof entry === "object" && entry ? (entry as Data).id : entry));
  const options = Array.isArray(field.type_config?.options) ? field.type_config.options : [];
  const choices = {} as Record<ReviewChannel, string>;
  for (const channel of ["whatsapp", "shopee"] as const) {
    const matches = options.filter((o: Data) => norm(o.label || o.name) === label[channel] && text(o.id));
    if (matches.length !== 1) return null;
    choices[channel] = text(matches[0].id);
  }
  if (values.some(v => !v) || choices.whatsapp === choices.shopee) return null;
  return { values, choices };
}

export async function syncReviewNotice(
  clickup: ClickUp, token: string, taskId: string, status: string, decision: Decision, ownedOption: unknown,
) {
  if (!decision.channel) return { ...decision, synced: false, option_id: null };
  const path = "task/" + encodeURIComponent(taskId);
  const task = await clickup(token, path);
  if (task.id !== taskId || String(task.list?.id) !== "18375902" || task.archived ||
      norm(task.status?.status) !== norm(status)) throw Error("REVIEW_ROUTE_TASK_CHANGED");
  const notice = reviewNotice(task);
  if (!notice) return { ...decision, synced: false, option_id: null, error: "NOTICE_LABELS_UNAVAILABLE" };
  const field = (task.custom_fields || []).find((f: Data) => f.id === REVIEW_NOTICE_ID);
  const held = (field?.type_config?.options || []).some((o: Data) =>
    ["manual review", "no review"].includes(norm(o.label || o.name)) && notice.values.includes(text(o.id)));
  if (held) return { ...decision, synced: false, option_id: null, error: "NOTICE_REVIEW_HELD_BY_STAFF" };
  const selected = notice.values.filter(v => Object.values(notice.choices).includes(v));
  const target = notice.choices[decision.channel];
  if (selected.length === 1 && selected[0] === target) {
    return { ...decision, synced: true, option_id: target, owned: target === ownedOption };
  }
  // A verified WhatsApp brief may replace the canonical Shopee default. An
  // unavailable/replayed context must not reset a known WhatsApp route.
  if (decision.reason.startsWith("shopee_default") && selected.includes(notice.choices.whatsapp)) {
    return { ...decision, synced: false, option_id: ownedOption || null, owned: Boolean(ownedOption), error: "NOTICE_EXISTING_WA_PRESERVED" };
  }
  const switchingShopeeDefault = decision.reason === "shopee_whatsapp_details" &&
    selected.length === 1 && selected[0] === notice.choices.shopee;
  if (selected.some(v => v !== ownedOption) && decision.reason !== "shopee_no_phone" && !switchingShopeeDefault) {
    return { ...decision, synced: false, option_id: null, error: "NOTICE_ROUTE_STAFF_CONFLICT" };
  }
  const value = [...notice.values.filter(v => !Object.values(notice.choices).includes(v)), target];
  await clickup(token, path + "/field/" + REVIEW_NOTICE_ID, "POST", { value });
  const verified = reviewNotice(await clickup(token, path));
  if (!verified || value.length !== verified.values.length || value.some(v => !verified.values.includes(v))) {
    throw Error("REVIEW_ROUTE_WRITE_UNCERTAIN");
  }
  return { ...decision, synced: true, option_id: target, owned: true };
}
