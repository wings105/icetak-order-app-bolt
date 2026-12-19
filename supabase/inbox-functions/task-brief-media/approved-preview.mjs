const valid = /^\d{1,40}$/;
const hash = /^[A-Za-z0-9+/]{43}=$/;
const at = m => Date.parse(m.sent_at || m.created_at);
const tidy = t => String(t || "").normalize("NFKC").trim().toLowerCase().replace(/[.!]+$/g, "").trim();
const replyText = m => String(m.text_content || m.caption || "").trim();
const affirmative = /^(?:yes|approved|approve|confirmed|confirm|okay|ok|setuju|lulus|ya betul|betul|boleh teruskan|proceed|boleh cetak|ok cetak|ok print)(?:\s*[,!.]\s*|\s+)?(?:thanks|thank you|tq|terima kasih|boleh teruskan|cetak|print)?[.!]*$/i;
const artworkApproval = /^(?:i approve|saya approve|saya setuju|design (?:ok|approved)|gambar (?:ok|betul)|looks good|yes please proceed|ok boleh cetak)[.!]*$/i;
const harmless = /^(?:tq|thanks|thank you|terima kasih|sama sama|sama2)[.!]*$/i;
const payment = /\b(?:resit|receipt|qrpay|qr pay|payment|bank|transfer|bayaran|refund|invoice)\b/i;
export function selectApprovedPreview(rows, start, end, now = Date.now()) {
 if (!Number.isFinite(start) || !Number.isFinite(end) || end<=start || rows.length>200) return null;
 const list=rows.filter(m=>!m.is_history && at(m)>=start && at(m)<end && at(m)<=now)
  .sort((a,b)=>at(a)-at(b));
 const previews=list.filter(m=>m.direction==="outbound" && m.message_type==="image");
 const latest=previews.at(-1); if(!latest || !["sent","delivered","read"].includes(latest.status)) return null;
 if(previews.filter(m=>at(m)===at(latest)).length!==1||payment.test(latest.caption||""))return null;
 const meta=latest.raw_payload?.data?.raw?.echo?.image;
 if(!valid.test(String(meta?.id||""))||!hash.test(String(meta?.sha256||""))||
   !/^image\/(?:jpeg|png|webp)$/.test(String(meta?.mime_type||"")))return null;
 const following=list.filter(m=>at(m)>at(latest));
 const approval=following.find(m=>m.direction==="inbound");
 if(!approval||approval.message_type!=="text"||!approval.id) return null;
 if(!affirmative.test(replyText(approval))&&!artworkApproval.test(replyText(approval)))return null;
 const quoted=approval.reply_to_provider_message_id;
 if(quoted && quoted!==latest.provider_message_id) return null;
 if(!quoted && (at(approval)-at(latest)>5*60*1000 || following[0]!==approval))return null;
 if(following.some(m=>at(m)===at(approval)&&m.id!==approval.id))return null;
 if(following.some(m=>m.id!==approval.id && (m.direction==="inbound"
    ? !harmless.test(tidy(replyText(m))) : payment.test(replyText(m))||m.message_type!=="text")))return null;
 return {message_id:latest.id, approval_id:approval.id, media_id:String(meta.id), sha256:meta.sha256,
  at:new Date(at(latest)).toISOString(), mime:meta.mime_type};
}
