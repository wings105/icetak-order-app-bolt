export type ReviewChannel = "whatsapp" | "shopee";
export const REVIEW_NOTICE_ID = "a8d00473-0010-4310-a0f0-aea2cf1a2f67";
const label: Record<ReviewChannel, string> = {
  whatsapp: "review-wa",
  shopee: "review ke shopeechat",
};
type Data = Record<string, any>;
type Decision = { channel: ReviewChannel | null; reason: string; evidence: string[] };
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

export function chooseReviewRoute(input: {
  provider: ReviewChannel; phone?: unknown; messages?: Data[]; note?: unknown;
  contextVerified: boolean; detailIds?: string[];
}): Decision {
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
  if (selected.some(v => v !== ownedOption) && decision.reason !== "shopee_no_phone") {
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
