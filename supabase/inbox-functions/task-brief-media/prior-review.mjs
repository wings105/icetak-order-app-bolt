// Some product readers start at the order-number message. Check the bounded
// Shopee context for an earlier detail without adding anything to the artwork.
const time = m => Date.parse(m.sent_at || m.created_at || "");
const inbound = m => m.channel === "whatsapp" && m.direction === "inbound" &&
  m.is_history === false && m.id && m.conversation_id && (!m.sender_type || m.sender_type === "customer");
const body = m => String(m.caption || m.text_content || "").trim();
const orderRefs = m => body(m).toUpperCase().match(/\b(?:\d{6}[A-Z0-9]{6,18}|IC\d{6}-\d{4})\b/g) || [];
function detail(m) {
  const text = body(m);
  if (orderRefs(m).length || /[?]|\b(?:harga|berapa|sempat|pos|tracking|resit|bayaran|bayar|payment|receipt|invoice|delivery|shipping|courier|order baru|new order)\b/i.test(text)) return false;
  return (m.message_type === "image" && Boolean(m.media_url)) ||
    /\b(?:nama|umur|wording|tulisan|tarikh|font|size|saiz|warna|color|colour|bentuk|shape|tema|design)\s*[:=-]?\s+[\p{L}\d]|\b(?:happy birthday|selamat pengantin|selamat bertunang)\b|\d\s*(?:inci|inch|cm)\b/iu.test(text);
}

export async function priorForReview(call, scope, ctx, now = Date.now()) {
  const sn = String(scope?.order_no || ""), buyer = String(scope?.buyer_user_id || "");
  const placed = Date.parse(scope?.placed_at || "");
  if (scope?.provider !== "shopee" || !/^\d{6}[A-Z0-9]{6,18}$/.test(sn) ||
      !/^\d{3,24}$/.test(buyer) || !(placed <= now) || !ctx?.messages?.length ||
      ctx.unavailable || ctx.truncated || ctx.ambiguous) return ctx;
  const wa = ctx.messages.filter(inbound);
  const anchor = wa.find(m => time(m) >= placed && time(m) <= now && orderRefs(m).includes(sn));
  if (!anchor || wa.some(m => m.conversation_id !== anchor.conversation_id ||
      orderRefs(m).some(ref => ref !== sn))) return ctx;
  try {
    // Repeat buyers with a competing open or same-day order need item-level
    // assignment. Never extend their brief past its original evidence.
    const from = new Date(placed + 8 * 3600000).toISOString().slice(0, 10) + "T00:00:00+08:00";
    const orders = await call("/rest/v1/external_order_summaries?source_channel=eq.shopee&shopee_buyer_id=eq." + buyer +
      "&or=(active_order.eq.true,placed_at.gte." + encodeURIComponent(from) +
      ")&select=order_no,placed_at,active_order,shopee_buyer_id&limit=2");
    if (orders.length !== 1 || orders[0].order_no !== sn || String(orders[0].shopee_buyer_id) !== buyer ||
        orders[0].active_order !== true || Date.parse(orders[0].placed_at) !== placed) return ctx;
    const earlier = await call("/rest/v1/rpc/icetak_print_brief_shopee_context", {p_scope:{
      order_no:sn, buyer_user_id:buyer, placed_at:scope.placed_at, allow_whatsapp_phone_fallback:false,
      previous_whatsapp_closed_at:scope.previous_whatsapp_closed_at || null,
    }});
    if (earlier?.ambiguous || earlier?.unavailable || earlier?.truncated || earlier?.channels?.whatsapp !== "matched") return ctx;
    const rows = earlier.messages.filter(inbound);
    if (!rows.some(m => m.id === anchor.id && orderRefs(m).includes(sn)) ||
        rows.some(m => m.conversation_id !== anchor.conversation_id || orderRefs(m).some(ref => ref !== sn))) return ctx;
    const prior = rows.findLast(m => time(m) >= Date.parse(from) && time(m) < time(anchor) && detail(m));
    if (!prior) return ctx;
    return {...ctx, messages:ctx.messages.map(m => m.id !== anchor.id ? m :
      {...m, review_prior:{id:prior.id, placed_at:placed}})};
  } catch {
    // Optional proof cannot invalidate an already verified brief.
    return ctx;
  }
}
