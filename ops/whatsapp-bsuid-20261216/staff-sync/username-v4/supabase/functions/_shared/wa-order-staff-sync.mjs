// Shared by the order-side sweep and the protected Inbox lookup.
export const WA_FIELD = "a42bd160-0e80-4b28-947d-8463248fc5d8";
export const orderRef = (v) => /^[0-9]{6}[A-Z0-9]{8}$/.test(String(v ?? ""));
export const uuid = (v) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(String(v ?? ""));
export const normalizedHandle = (v) => {
  const s = String(v ?? "").trim().replace(/^@/, "");
  return /^[A-Za-z0-9][A-Za-z0-9._]{1,29}$/.test(s) ? "@" + s : "";
};
// Keep in sync with the deployed customer-design-review receiver's validator.
export const bsuidValue = (v) => {
  const s = String(v ?? "").trim();
  return /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/i.test(s) ? s : "";
};
export function selectProof(messages, ref, placed, now, expectedBsuid) {
  if (!orderRef(ref) || !Number.isFinite(placed) || !bsuidValue(expectedBsuid) || messages.length >= 101) return null;
  const hasExact = new RegExp("(^|[^A-Z0-9])" + ref + "([^A-Z0-9]|$)", "i");
  const hits = messages.filter((m) => {
    const at = Date.parse(m.sent_at ?? m.created_at ?? "");
    return m.channel === "whatsapp" && m.direction === "inbound" && m.sender_type === "customer" && m.is_history === false
      && m.message_type === "text" && Number.isFinite(at) && at >= placed && at <= now + 60000
      && hasExact.test(String(m.text_content ?? ""));
  });
  if (!hits.length || hits.some((m) => bsuidValue(m.sender_bsuid) !== expectedBsuid)) return null;
  if (hits.some((m) => String(m.sender_phone ?? "").trim())) return null;
  const ordered = hits.sort((a,b)=>Date.parse(b.sent_at ?? b.created_at)-Date.parse(a.sent_at ?? a.created_at));
  const handle = normalizedHandle(ordered[0].sender_username);
  return {bsuid:expectedBsuid,handle:handle || null};
}
export function handleLink(handle) {
  const valid = normalizedHandle(handle);
  return valid ? "https://wa.me/" + valid.slice(1) : "";
}
export function sameExistingNote(comments, ref, waHandle, link = "") {
  const marker = "[WA-LINK:" + ref + "]";
  return comments.some((c) => {
    const s = String(c.comment_text ?? "").trim();
    if (link && !s.split(/\s+/).includes(link)) return false;
    if (s.includes(marker)) return true;
    return Boolean(waHandle) && s.toLowerCase().startsWith(("#NOTA WA: " + waHandle).toLowerCase())
      && /[.\s]/.test(s.slice(10 + waHandle.length, 11 + waHandle.length));
  });
}
export function buildNote(ref, handle, link = "") {
  if (!orderRef(ref)) throw Error("invalid_order_ref");
  const prefix = handle ? "#NOTA WA: " + handle + "." : "#NOTA WA: Chat WhatsApp dipadankan.";
  if (link && link !== handleLink(handle)) throw Error("invalid_username_link");
  return prefix + (link ? " WhatsApp: " + link : "") + " Pelanggan beri Order ID tepat. Cari " + ref + " di Unified Inbox. Tiada nombor WhatsApp pengirim disahkan; jangan guna nombor penghantaran. [WA-LINK:" + ref + "]";
}
export function fieldDecision(existing, candidate) {
  const have = String(existing ?? "").trim(), want = bsuidValue(candidate);
  if (!want) return "skip";
  if (!have) return "fill";
  if (have === want) return "same";
  return "preserve"; // Includes manually entered @handles; no silent migration.
}
