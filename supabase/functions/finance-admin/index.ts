import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST,OPTIONS",
  "access-control-allow-headers": "content-type,authorization,apikey,x-client-info",
};

type JsonObject = Record<string, unknown>;
type FinanceAdmin = { username: string; role: string; permissions: string[] };

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "content-type": "application/json", "cache-control": "no-store" },
  });
}

function malaysiaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

async function rest(path: string) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: SERVICE_ROLE_KEY, authorization: `Bearer ${SERVICE_ROLE_KEY}` },
  });
  const data = await response.json().catch(() => []);
  if (!response.ok) throw new Error(data?.message || data?.error || `REST request failed with HTTP ${response.status}`);
  return data;
}

async function rpc(name: string, body: JsonObject = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SERVICE_ROLE_KEY, authorization: `Bearer ${SERVICE_ROLE_KEY}` },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({ error: `RPC ${name} returned invalid JSON` }));
  if (!response.ok) throw new Error(data?.message || data?.error || `RPC ${name} failed with HTTP ${response.status}`);
  return data;
}

async function currentFinanceAdmin(req: Request): Promise<FinanceAdmin | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_ROLE_KEY, authorization: `Bearer ${token}` },
  });
  const user = await authResponse.json().catch(() => null);
  if (!authResponse.ok || !user?.id) return null;
  const admins = await rest(`admin_users?auth_user_id=eq.${encodeURIComponent(user.id)}&is_active=eq.true&select=username,role&limit=1`);
  const admin = admins?.[0];
  if (!admin?.username) return null;
  const rows = await rest(`admin_permissions?username=eq.${encodeURIComponent(admin.username)}&select=permissions&limit=1`);
  const permissions = Array.isArray(rows?.[0]?.permissions) ? rows[0].permissions.map(String) : [];
  if (admin.username !== "admin1" || admin.role !== "owner" || !permissions.includes("view_finance")) return null;
  return { username: admin.username, role: admin.role, permissions };
}


function needsSuggestion(row: JsonObject) {
  return row.source === "unmatched" && !!row.transaction_id && !!row.provider &&
    !row.phone && !row.identity_confirmed && !row.order_id && !row.order_no &&
    !row.draft_id && !row.bundle_checkout_id && !Number(row.bundle_order_count || 0) &&
    row.workflow_state !== "ignored" &&
    ["needs_review","missed","processing","pending"].includes(String(row.workflow_status));
}

// Preserve original ranking. Never move an excluded lower candidate up to Rank #1.
function qrpaySuggestions(row: JsonObject, job: any) {
  if (!job || !needsSuggestion(row) || job.order_id || job.matched_phone || job.mode !== "live" ||
      job.transaction_id !== row.transaction_id || job.provider !== row.provider ||
      job.match_reason !== "awaiting_admin_confirmation" ||
      !["retry","unmatched","needs_review"].includes(job.status) ||
      job.evidence?.requires_admin_confirmation !== true) return [];
  const raw=job.evidence.review_candidates;
  if (!Array.isArray(raw) || (job.evidence.excluded_conversation_ids != null &&
      !Array.isArray(job.evidence.excluded_conversation_ids))) return [];
  const excluded=Array.isArray(job.evidence.excluded_conversation_ids)?job.evidence.excluded_conversation_ids:[];
  return raw.slice(0,3).flatMap((candidate,index)=>{
    if(!candidate || typeof candidate!=="object" || candidate.requires_admin_confirmation!==true ||
       !candidate.conversation_id || excluded.includes(candidate.conversation_id))return [];
    let phone=typeof candidate.phone==="string"?candidate.phone.replace(/[ +()-]/g,""):"";
    if (phone.startsWith("0")) phone="6"+phone;
    if (!/^60[1-9]\d{7,10}$/.test(phone)) return [];
    const name=typeof candidate.name==="string"?candidate.name.trim().slice(0,200):"";
    const message_at=typeof candidate.message_at==="string"&&Number.isFinite(Date.parse(candidate.message_at))?new Date(candidate.message_at).toISOString():null;
    const reasons=Array.isArray(candidate.reasons)?candidate.reasons.filter((reason: unknown)=>typeof reason==="string"&&(/^(receipt_near_payment|customer_payment_claim|exact_amount_quote|amaun_sama_dengan_baki|bayaran_sebahagian_atau_berbeza|calon_order_berdasarkan_amaun_baki|tiada_mesej_berhampiran)$/.test(reason)||/^closest_message_\d{1,5}m$/.test(reason))).slice(0,8):[];
    return [{rank:index+1,name,phone,message_at,reasons}];
  });
}

async function addQrpaySuggestions(rows: JsonObject[]) {
  const eligible = rows.filter(needsSuggestion);
  const ids = [...new Set(eligible.map(row => String(row.transaction_id || "")).filter(Boolean))];
  const jobs = new Map<string, any>();
  for (let i = 0; i < ids.length; i += 40) {
    // Canonical transaction IDs from the authenticated summary, not raw request inputs.
    const values = ids.slice(i, i + 40).map(value => '"' + value.replaceAll('\\', '\\\\').replaceAll('"', '\\"') + '"');
    const query = new URLSearchParams({
      select: "transaction_id,provider,status,mode,match_reason,matched_phone,order_id,evidence",
      transaction_id: "in.(" + values.join(",") + ")",
      match_reason: "eq.awaiting_admin_confirmation",
    });
    const found = await rest("qrpay_ai_jobs?" + query.toString());
    if (!Array.isArray(found)) throw new Error("Invalid QRPay suggestions response");
    for (const job of found) {
      const key=String(job.transaction_id);
      // A conflicting result must never silently replace the first result.
      jobs.set(key, jobs.has(key) ? null : job);
    }
  }
  return rows.map(row => {
    const suggestions = qrpaySuggestions(row, jobs.get(String(row.transaction_id || "")));
    return suggestions.length ? { ...row, suggested_customers: suggestions } : row;
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return json({ success: false, error: "Finance runtime is not configured" }, 500);

  try {
    const admin = await currentFinanceAdmin(req);
    if (!admin) return json({ success: false, error: "Finance access is restricted to Zaim" }, 403);
    const body = await req.json().catch(() => ({})) as JsonObject;
    const action = String(body.action || "snapshot");
    if (action === "billing_snapshot") return json({success:true,data:await rpc("finance_billing_snapshot",{p_filter:body.filter||{}})});
    if (action === "billing_payments") {
      if (!/^[0-9a-f-]{36}$/i.test(String(body.bill_id||''))) return json({success:false,error:'Valid bill required'},400);
      return json({success:true,data:await rpc('finance_billing_payments',{p_bill_id:body.bill_id})});
    }
    if (action === "billing_action") {
      if (!admin.permissions.includes("manage_finance")) return json({success:false,error:"Manage Finance permission required"},403);
      return json({success:true,data:await rpc("finance_billing_action",{p_action:String(body.operation||""),p_payload:body.payload||{},p_actor:admin.username})});
    }
    if (action === 'business_report') {
      const operation=String(body.operation||'read');
      if(operation!=='read'&&!admin.permissions.includes('manage_finance'))return json({success:false,error:'Finance write permission required'},403);
      const date=String(body.date||'');
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({success:false,error:'Tarikh tidak sah'},400);
      return json({success:true,data:await rpc('finance_business_control',{p_action:operation,p_date:date||null,p_settings:body.settings||{}})});
    }


    if (action === "contribution_report") return json({success:true,data:await rpc("finance_contribution_report",{p_filter:{month:body.month||null,channel:body.channel||"all",state:body.state||"all",query:String(body.query||"").slice(0,200),from:body.from||null,to:body.to||null,sort:body.sort||"day_desc",offset:Math.max(0,Math.trunc(Number(body.offset)||0))}})});
    if (action === "contribution_detail") {
      const orderId=String(body.order_id||"");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return json({success:false,error:"Valid direct order required"},400);
      return json({success:true,data:await rpc("finance_contribution_detail",{p_order_id:orderId})});
    }
    if (action === "sales_channel_report") return json({success:true,data:await rpc("finance_sales_channel_report",{p_filter:{from:body.from||null,to:body.to||null,channel:body.channel||"all",kind:body.kind||"all",query:String(body.query||"").slice(0,200),offset:Math.max(0,Math.trunc(Number(body.offset)||0)),limit:Math.min(5000,Math.max(1,Math.trunc(Number(body.limit)||50)))}})});
    if (action === "sales_sku_report") return json({success:true,data:await rpc("finance_sales_sku_report",{p_filter:{from:body.from||null,to:body.to||null,currency:body.currency||"MYR",shop_id:body.shop_id||null,query:String(body.query||"").slice(0,200),sku_key:body.sku_key||null,category:body.category||null,colour:body.colour||null}})});
    if (action === "sales_sku_colour_save") {
      if (!admin.permissions.includes("manage_finance")) return json({success:false,error:"Finance write permission required"},403);
      return json({success:true,data:await rpc("finance_sales_sku_colour_save",{p_sku_key:String(body.sku_key||""),p_variation:String(body.variation||""),p_colour:body.colour?String(body.colour):null,p_actor:admin.username})});
    }
    if (action === "order_finance_options") return json({success:true,data:await rpc("finance_order_finance_options")});
    if (action === "order_finance_report" || action === "order_finance_export") return json({success:true,data:await rpc("finance_order_report",{p_filter:{
      from:body.from||null,to:body.to||null,query:String(body.query||"").slice(0,200),category:body.category||null,state:body.state||null,status:body.status||"all",
      currency:body.currency||"MYR",sort:body.sort||"newest",offset:Math.max(0,Math.trunc(Number(body.offset)||0)),
      courier:body.courier||null,shop_id:body.shop_id||null,sku:body.sku||null,source:body.source||null,reason:body.reason||null,income_state:body.income_state||null,
      metric:body.metric||"profit",min:body.min??null,max:body.max??null,date_basis:body.date_basis||"placed",
    },p_export:action==="order_finance_export"})});
    if (action === "material_cost_settings") return json({ success: true, data: await rpc("finance_material_settings") });
    if (action === "order_profit_list") return json({ success: true, data: await rpc("finance_order_profit_list", { p_filter: {
      from: body.from || null, to: body.to || null, query: String(body.query || "").slice(0,200),
      category: body.category || null, state: body.state || null, status: body.status || "active",
      currency: body.currency || "MYR", sort: body.sort || "newest", limit: 50, offset: Math.max(0,Math.trunc(Number(body.offset)||0)),
    } }) });
    if (action === "order_profit_detail") {
      const orderId = String(body.order_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return json({ success: false, error: "Valid marketplace order required" },400);
      return json({ success: true, data: await rpc("finance_order_profit_detail", { p_order_id: orderId }) });
    }
    if (action === "order_profit_summaries") {
      const ids = Array.isArray(body.order_ids) ? body.order_ids : [];
      if (ids.length>100 || ids.some(id=>!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id)))) return json({ success:false,error:"Valid marketplace orders required" },400);
      return json({ success:true,data:await rpc("finance_order_profit_summaries",{p_order_ids:ids}) });
    }

    if (action === "snapshot") return json({ success: true, data: await rpc("finance_admin_snapshot") });
    if (action === "transactions") return json({ success: true, data: await rpc("finance_admin_transactions", {
      p_limit: Math.min(Math.max(Number(body.limit) || 100, 1), 500), p_offset: Math.max(Number(body.offset) || 0, 0),
      p_status: body.status || null, p_direction: body.direction || null, p_query: body.query || null, p_from: body.from || null, p_to: body.to || null,
    }) });
    if (action === "qrpay_daily") {
      const date = String(body.date || "");
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ success: false, error: "Valid QRPay summary date is required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_qrpay_daily", { p_date: date || null }) });
    }
    if (action === "qrpay_range") {
      const from = String(body.from || ""), to = String(body.to || "");
      const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
      if ((from && !validDate(from)) || !validDate(to) || (from && from > to) || to > malaysiaToday()) return json({ success: false, error: "Valid QRPay date range is required" }, 400);
      const summary = await rpc("finance_admin_qrpay_range_with_progress", { p_from: from || null, p_to: to });
      const rows = Array.isArray(summary?.rows) ? summary.rows : [];
      const transactionIds = [...new Set(rows.map((row: JsonObject) => String(row.transaction_id || "")).filter(Boolean))];
      const linkedDrafts = transactionIds.length ? await rpc("finance_admin_qrpay_linked_drafts", { p_transaction_ids: transactionIds }) : {};
      const linkedRows = rows.map((row: JsonObject) => {
        const linked = linkedDrafts?.[String(row.transaction_id || "")];
        return linked ? { ...row, draft_id: linked.draft_id, draft_status: linked.draft_status, draft_payment_status: linked.payment_status } : row;
      });
      try {
        return json({ success: true, data: { ...summary, rows: await addQrpaySuggestions(linkedRows) } });
      } catch {
        // A failed optional read must not take down the bank reconciliation view.
        return json({ success: true, data: { ...summary, rows: linkedRows, suggestions_unavailable: true } });
      }
    }
    if (action === "qrpay_bulk_candidates") {
      const transactionId = String(body.transaction_id || "").trim();
      if (!transactionId) return json({ success: false, error: "QRPay transaction is required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_qrpay_bulk_candidates", {
        p_transaction_id: transactionId,
        p_query: String(body.query || "").trim().slice(0,200) || null,
      }) });
    }
    if (action === "qrpay_match_candidates") {
      const transactionId = String(body.transaction_id || "").trim();
      if (!transactionId) return json({ success: false, error: "QRPay transaction is required" }, 400);
      const args = { p_transaction_id: transactionId, p_query: String(body.query || "").trim() || null };
      const [orders, drafts] = await Promise.all([
        rpc("finance_admin_qrpay_match_candidates", args),
        rpc("finance_admin_qrpay_draft_candidates", args),
      ]);
      const draftCandidates = Array.isArray(drafts?.candidates) ? drafts.candidates : [];
      const orderCandidates = Array.isArray(orders?.candidates) ? orders.candidates : [];
      return json({ success: true, data: { ...orders, transaction: orders?.transaction || drafts?.transaction, candidates: [...draftCandidates, ...orderCandidates] } });
    }
    if (action === "draft_report") return json({ success: true, data: await rpc("finance_admin_draft_report", {p_filter: {
      period:body.period||"month",date:body.date||null,date_basis:body.date_basis||"created",
      query:String(body.query||"").slice(0,200),state:body.state||"all",status:body.status||"all",
      source:body.source||"all",payment_mode:body.payment_mode||"all",delivery:body.delivery||"all",reason:body.reason||"all",cancel_source:body.cancel_source||"all",
      sort:body.sort||"newest",offset:Math.max(0,Math.trunc(Number(body.offset)||0)),limit:50,
    }} ) });
    if (action === "draft_cancellation_history") {
      const draftId=String(body.draft_id||"");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draftId)) return json({success:false,error:"Valid draft is required"},400);
      return json({success:true,data:await rpc("finance_admin_draft_cancellation_history",{
        p_draft_id:draftId,p_offset:Math.max(0,Math.trunc(Number(body.offset)||0)),
      })});
    }
    if (action === "draft_orders") return json({ success: true, data: await rpc("finance_admin_draft_orders", {
      p_query: String(body.query || "").trim() || null,
      p_status: String(body.status || "").trim() || null,
      p_limit: Math.min(Math.max(Number(body.limit) || 100, 1), 300),
    }) });
    if (action === "draft_followups") return json({ success: true, data: await rpc("finance_admin_draft_followups", {
      p_filter: String(body.filter || "").trim() || null,
      p_query: String(body.query || "").trim() || null,
      p_limit: Math.min(Math.max(Number(body.limit) || 200, 1), 300),
    }) });
    if (action === "draft_followup_settings") return json({ success: true, data: await rpc("icetak_admin_draft_followup_settings", {
      p_payload: null, p_actor: admin.username,
    }) });
    if (action === "report") {
      const from = String(body.from || ""), to = String(body.to || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return json({ success: false, error: "Valid report dates are required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_report", { p_from: from, p_to: to }) });
    }
    if (!admin.permissions.includes("manage_finance")) return json({ success: false, error: "Manage Finance permission required" }, 403);

    if (action === "contribution_settings_save") return json({success:true,data:await rpc("finance_contribution_settings_save",{p_version:body.version,p_settings:body.settings,p_actor:admin.username})});
    if (action === "direct_costs_save") {
      const orderId=String(body.order_id||"");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return json({success:false,error:"Valid direct order required"},400);
      return json({success:true,data:await rpc("finance_direct_costs_save",{p_order_id:orderId,p_version:body.version,p_signature:body.signature,p_costs:body.costs,p_actor:admin.username})});
    }
    if (action === "order_finance_import") return json({success:true,data:await rpc("finance_import_order_finance",{
      p_orders:body.orders,p_shop_id:body.shop_id,p_currency:body.currency,p_actor:admin.username,p_commit:body.commit===true,p_expected_hash:body.hash||null,
    })});
    if (action === "material_cost_settings_save") return json({ success:true,data:await rpc("finance_material_settings_save",{
      p_expected_version:body.version,p_rates:body.rates,p_sku_costs:body.sku_costs,p_actor:admin.username,
    }) });
    if (action === "order_costs_save") {
      const orderId = String(body.order_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) return json({ success:false,error:"Valid marketplace order required" },400);
      return json({ success:true,data:await rpc("finance_order_costs_save",{
        p_order_id:orderId,p_expected_version:body.version,p_lines:body.lines,p_extras:body.extras,
        p_work_minutes:body.work_minutes??null,p_reviewed:body.reviewed===true,p_note:String(body.note||""),p_actor:admin.username,
      }) });
    }

    if (action === "qrpay_review_action") {
      const transactionId = String(body.transaction_id || "").trim();
      const reviewAction = String(body.review_action || "").trim();
      const remark = String(body.remark || "").trim();
      const category = String(body.category || "").trim() || null;
      if (!transactionId || !["save_remark", "ignore", "reopen"].includes(reviewAction)) return json({ success: false, error: "Valid QRPay review action is required" }, 400);
      if (remark.length > 2000) return json({ success: false, error: "Remark cannot exceed 2000 characters" }, 400);
      if (reviewAction === "ignore" && (!remark || !category)) return json({ success: false, error: "Category and remark are required before ignoring a payment" }, 400);
      return json({ success: true, data: await rpc("finance_admin_qrpay_review_action", { p_transaction_id: transactionId, p_action: reviewAction, p_remark: remark || null, p_category: category, p_actor: admin.username }) });
    }
    if (action === "draft_detach_payment") {
      const draftId = String(body.draft_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId)) return json({ success: false, error: "Valid draft is required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_detach_qrpay_from_draft", {
        p_draft_id: draftId, p_actor: admin.username,
      }) });
    }
    if (action === "draft_cancel") {
      const reviewToken = String(body.review_token || "").trim();
      const reasonCode = String(body.reason_code || "").trim();
      const reasonDetail = String(body.reason_detail || "").trim();
      if (!/^qrd_[a-f0-9]{32}$/i.test(reviewToken) || !reasonCode) return json({ success: false, error: "Draft and cancellation reason are required" }, 400);
      if (reasonCode.length > 80 || reasonDetail.length > 500) return json({ success: false, error: "Cancellation reason is too long" }, 400);
      return json({ success: true, data: await rpc("icetak_admin_cancel_draft", {
        p_review_token: reviewToken, p_reason_code: reasonCode, p_reason_detail: reasonDetail || null,
        p_actor: admin.username, p_source: "admin",
      }) });
    }
    if (action === "draft_reopen") {
      const draftId = String(body.draft_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId)) return json({ success: false, error: "Valid draft is required" }, 400);
      return json({ success: true, data: await rpc("icetak_admin_reopen_cancelled_draft", { p_draft_id: draftId, p_actor: admin.username }) });
    }
    if (action === "draft_followup_action") {
      const draftId = String(body.draft_id || "").trim();
      const followupAction = String(body.followup_action || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId) || !["pause","resume","send_now","responded"].includes(followupAction)) return json({ success: false, error: "Valid draft follow-up action is required" }, 400);
      const result = await rpc("icetak_admin_set_draft_followup", { p_draft_id: draftId, p_action: followupAction, p_actor: admin.username });
      if (followupAction === "send_now") await rpc("icetak_schedule_due_draft_followups", { p_limit: 10, p_force: true });
      return json({ success: true, data: result });
    }
    if (action === "draft_followup_manual_sent") {
      const draftId = String(body.draft_id || "").trim();
      const remark = String(body.remark || "").trim();
      const message = String(body.message || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId) || !remark) return json({ success: false, error: "Valid draft and remark are required" }, 400);
      if (remark.length > 500 || message.length > 2000) return json({ success: false, error: "Manual follow-up content is too long" }, 400);
      return json({ success: true, data: await rpc("icetak_admin_record_manual_draft_followup", {
        p_draft_id: draftId, p_remark: remark, p_message: message, p_actor: admin.username,
      }) });
    }
    if (action === "draft_followup_manual_undo") {
      const draftId = String(body.draft_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId)) return json({ success: false, error: "Valid draft is required" }, 400);
      return json({ success: true, data: await rpc("icetak_admin_undo_manual_draft_followup", {
        p_draft_id: draftId, p_actor: admin.username,
      }) });
    }
    if (action === "draft_followup_settings_save") {
      const payload = body.settings && typeof body.settings === "object" && !Array.isArray(body.settings) ? body.settings as JsonObject : {};
      return json({ success: true, data: await rpc("icetak_admin_draft_followup_settings", { p_payload: payload, p_actor: admin.username }) });
    }
    if (action === "draft_manual_paid") {
      const reviewToken = String(body.review_token || "").trim();
      const method = String(body.payment_method || "").trim();
      const reference = String(body.reference || "").trim();
      if (!/^qrd_[a-f0-9]{32}$/i.test(reviewToken) || !["bank_transfer","card","other","qr_pay_manual"].includes(method)) {
        return json({ success: false, error: "Draft and valid manual payment method are required" }, 400);
      }
      if (reference.length > 180) return json({ success: false, error: "Payment reference is too long" }, 400);
      return json({ success: true, data: await rpc("icetak_admin_confirm_paid_draft", {
        p_review_token: reviewToken, p_payment_method: method, p_reference: reference || null, p_actor: admin.username,
      }) });
    }
    if (action === "draft_link_payment") {
      const draftId = String(body.draft_id || "").trim();
      const transactionId = String(body.transaction_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(draftId) || !transactionId) return json({ success: false, error: "Draft and QRPay transaction are required" }, 400);
      const data = await rpc("icetak_admin_link_payment_to_draft_and_finalize", {
        p_transaction_id: transactionId, p_draft_id: draftId, p_actor: admin.username,
        p_confirm_mismatch: body.confirm_mismatch === true,
      });
      return json({ success: data?.success !== false, data, error: data?.success === false ? "Confirmation required before linking draft" : undefined });
    }
    if (action === "qrpay_identity_update") {
      const transactionId = String(body.transaction_id || "").trim(), name = String(body.name || "").trim(), phone = String(body.phone || "").trim();
      if (!transactionId || !name || !phone) return json({ success: false, error: "Transaction, customer name and phone are required" }, 400);
      if (name.length > 200 || phone.length > 30) return json({ success: false, error: "Customer contact is too long" }, 400);
      if (body.suggestion_rank !== undefined) {
        // Manual contact overrides keep their existing path. A proposed identity must
        // still belong to this live, unlinked bank row at the point of admin review.
        const day=String(body.suggestion_date || "");
        if (body.identity_reviewed !== true || body.update_order !== false ||
            ![1,2,3].includes(Number(body.suggestion_rank)) || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
            day > malaysiaToday()) return json({success:false,error:"Semak identiti calon dahulu"},400);
        const range=await rpc("finance_admin_qrpay_range_with_progress",{p_from:day,p_to:day});
        const matches=Array.isArray(range?.rows)
          ? range.rows.filter((row:JsonObject)=>row.transaction_id===transactionId && needsSuggestion(row)) : [];
        const drafts=await rpc("finance_admin_qrpay_linked_drafts",{p_transaction_ids:[transactionId]});
        const fresh=matches.length===1 && drafts && !drafts[transactionId] ? (await addQrpaySuggestions(matches))[0] : null;
        const candidates=fresh && "suggested_customers" in fresh ? fresh.suggested_customers : null;
        if (!Array.isArray(candidates) || !candidates.some(x=>x.rank===body.suggestion_rank && x.phone===phone))
          return json({success:false,error:"Calon sudah berubah. Muat semula dan semak identiti."},409);
      }
      return json({ success: true, data: await rpc("finance_admin_qrpay_identity_update", { p_transaction_id: transactionId, p_name: name, p_phone: phone, p_update_order: body.update_order === true, p_actor: admin.username }) });
    }
    if (action === "qrpay_bulk_unmatch") {
      const checkoutId = String(body.checkout_id || "").trim();
      const reason = String(body.reason || "").trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(checkoutId) || !reason || reason.length > 500)
        return json({ success: false, error: "Valid bundle and unmatch reason required" }, 400);
      const data = await rpc("finance_admin_qrpay_bulk_unmatch", {
        p_checkout_id: checkoutId, p_reason: reason, p_actor: admin.username,
      });
      return json({ success: data?.success === true, data });
    }
    if (action === "qrpay_bulk_match") {
      const transactionId = String(body.transaction_id || "").trim();
      const ids = Array.isArray(body.order_ids) ? body.order_ids.map(String) : [];
      if (!transactionId || ids.length < 2 || ids.length > 200 || new Set(ids).size !== ids.length ||
          ids.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) ||
          body.confirm_customer !== true) {
        return json({ success: false, error: "Select at least two unique orders and confirm customer" }, 400);
      }
      const data = await rpc("finance_admin_qrpay_bulk_match", {
        p_transaction_id: transactionId, p_order_ids: ids, p_actor: admin.username, p_confirm_customer: true,
      });
      return json({ success: data?.success === true, data });
    }
    if (action === "qrpay_manual_match") {
      const transactionId = String(body.transaction_id || "").trim();
      const orderNo = String(body.order_no || "").trim();
      if (!transactionId || !orderNo) return json({ success: false, error: "QRPay transaction and order/draft are required" }, 400);
      if (/^DRAFT:[0-9a-f-]{36}$/i.test(orderNo)) {
        const draftId = orderNo.slice(6);
        const data = await rpc("icetak_admin_link_payment_to_draft_and_finalize", {
          p_transaction_id: transactionId,
          p_draft_id: draftId,
          p_actor: admin.username,
          p_confirm_mismatch: body.confirm_mismatch === true,
        });
        return json({ success: data?.success !== false, data, error: data?.success === false ? "Confirmation required before linking draft" : undefined });
      }
      const data = await rpc("finance_admin_manual_match_qrpay", {
        p_transaction_id: transactionId, p_order_no: orderNo, p_actor: admin.username, p_confirm_mismatch: body.confirm_mismatch === true,
      });
      return json({ success: data?.success !== false, data, error: data?.success === false ? "Confirmation required before matching" : undefined });
    }
    if (action === "qrpay_correct_match") {
      const transactionId = String(body.transaction_id || "").trim();
      const correctionAction = String(body.correction_action || "").trim();
      if (!transactionId || !["unmatch", "unmatch_create", "relink"].includes(correctionAction)) return json({ success: false, error: "Valid QRPay correction action is required" }, 400);
      if (correctionAction === "relink" && !String(body.target_order_no || "").trim()) return json({ success: false, error: "Target order is required for relink" }, 400);
      const data = await rpc("finance_admin_correct_qrpay_match", {
        p_transaction_id: transactionId, p_action: correctionAction, p_target_order_no: String(body.target_order_no || "").trim() || null,
        p_actor: admin.username, p_confirm_processed: body.confirm_processed === true, p_confirm_mismatch: body.confirm_mismatch === true,
        p_cancel_source: body.cancel_source === true,
      });
      return json({ success: data?.success !== false, data, error: data?.success === false ? "Confirmation required before correcting this match" : undefined });
    }
    if (action === "classify") {
      const transactionId = Number(body.transaction_id), accountCode = String(body.account_code || "");
      if (!Number.isInteger(transactionId) || !accountCode) return json({ success: false, error: "Transaction and account are required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_classify_transaction", { p_transaction_id: transactionId, p_account_code: accountCode, p_actor: admin.username }) });
    }
    if (action === "resolve") {
      const caseId = Number(body.case_id), resolution = String(body.resolution || "");
      if (!Number.isInteger(caseId) || !["confirm_same", "keep_separate", "ignore"].includes(resolution)) return json({ success: false, error: "Valid reconciliation action is required" }, 400);
      return json({ success: true, data: await rpc("finance_admin_resolve_reconciliation", { p_case_id: caseId, p_action: resolution, p_actor: admin.username, p_notes: body.notes || null }) });
    }
    if (action === "sync_shopee") return json({ success: true, data: await rpc("finance_admin_sync_shopee") });
    return json({ success: false, error: `Unknown Finance action: ${action}` }, 404);
  } catch (error) {
    return json({ success: false, error: error instanceof Error ? error.message : "Finance server error" }, 500);
  }
});
