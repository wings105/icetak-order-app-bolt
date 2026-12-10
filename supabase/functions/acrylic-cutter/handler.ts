import { productionItem, type SourceRow } from '../acrylic-production/model.ts';
import { acrylicDigest } from '../acrylic-production-actions/handler.ts';
import { createTaskClickUpHandler } from '../task-clickup/handler.ts';
import { cutterSvg, nest, orderSize, sheetGeometry, trace, type Design, type Piece } from './geometry.ts';

type Data = Record<string, any>;
type Bitmap = { data: ArrayLike<number>; width: number; height: number };
const taskId = /^[a-zA-Z0-9_-]{1,80}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const maxBytes = 12 * 1024 * 1024;
const printing = 'cake topper - printing';
const address = 'print alamat';
const text: Record<string, string> = {
 SOURCE_CHANGED: 'Order atau kelulusan berubah. Refresh dan semak versi sebelum potong.',
 SHEET_REPLACED: 'Sheet ini telah diganti. Refresh untuk versi semasa.',
 CUTTER_PAUSED: 'Fail Cutter belum diaktifkan.',
 INVALID_CANCEL: 'Beri sebab pembatalan. Sheet yang sudah dipotong tidak boleh dibatalkan.',
 INVALID_SELECTION: 'Pilih sehingga 50 order acrylic.',
 RESOLUTION: 'Resolusi design terlalu rendah atau saiz imej melebihi had trace.',
 NOT_SILHOUETTE: 'Design bukan siluet hitam putih.',
 TOUCHING_CONTOURS: 'Sambungan kontur meragukan pada penjuru piksel.',
 OPEN_CONTOUR: 'Kontur gagal ditutup.',
 COMPLEX_TRACE: 'Kontur terlalu kompleks untuk trace automatik.',
 ARTWORK_CLIPPED: 'Siluet menyentuh tepi imej. Semak artwork Approved.',
 NO_CONTOUR: 'Tiada kontur potong yang jelas.',
 SMALL_FRAGMENT: 'Trace mengesan serpihan atau lubang kecil. Semak artwork.',
 DISCONNECTED: 'Design terputus. Sahkan bahagian berasingan dalam order.',
 BAD_IMAGE: 'Fail Approved bukan JPG atau PNG yang sah.',
 FILE_TOO_LARGE: 'Fail Approved melebihi had 12 MB.',
};

export function createCutterHandler({ url, key, decode, fetcher = fetch, schedule }: {
 url: string; key: string; decode: (bytes: Uint8Array) => Bitmap;
 fetcher?: typeof fetch; schedule: (work: Promise<void>) => void;
}) {
 const cors = {
  'access-control-allow-origin': 'https://shop.decocake.my',
  'access-control-allow-methods': 'POST,OPTIONS',
  'access-control-allow-headers': 'authorization,apikey,content-type,x-client-info',
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin',
 };
 const json = (data: unknown, status = 200) => Response.json(data, { status, headers: cors });
 const headers = { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json' };
 async function db(path: string, body?: unknown) {
  const r = await fetcher(url + '/rest/v1/' + path, {
   headers, method: body === undefined ? 'GET' : 'POST',
   ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(20000),
  });
  const result = await r.json().catch(() => null);
  if (!r.ok) throw Error(result?.message || 'DATABASE_FAILED');
  return result;
 }
 const rpc = (action: string, data: Data = {}) => db('rpc/icetak_acrylic_cutter', { p_action: action, p_data: data });
 const q = encodeURIComponent;
 const setting = async (name: string) => (await db('private_runtime_settings?select=setting_value&setting_key=eq.' + q(name) + '&limit=1'))[0]?.setting_value;
 async function operator(authorization: string) {
  const station = /^Bearer (ap_[a-f0-9]{64})$/.exec(authorization)?.[1];
  let query: string;
  if (station) {
   const config = JSON.parse(await setting('acrylic_production_station') || 'null');
   if (!config?.enabled || !/^acrylic_station_[a-f0-9]{8}$/.test(config.actor) || await acrylicDigest(station) !== config.digest) return null;
   query = 'username=eq.' + q(config.actor);
  } else {
   if (!/^Bearer [a-zA-Z0-9._-]+$/.test(authorization)) return null;
   const r = await fetcher(url + '/auth/v1/user', { headers: { apikey: key, authorization }, signal: AbortSignal.timeout(10000) });
   if (!r.ok) return null;
   const { id } = await r.json();
   if (!id) return null;
   query = 'auth_user_id=eq.' + q(id);
  }
  const [admin] = await db('admin_users?' + query + '&is_active=eq.true&select=username,role,auth_user_id&limit=1');
  if (!admin || (station && (admin.role !== 'staff' || admin.auth_user_id))) return null;
  const [grant] = await db('admin_permissions?username=eq.' + q(admin.username) + '&select=permissions&limit=1');
  const permissions: string[] = grant?.permissions || [];
  if (station && !['view_orders', 'edit_order'].every(p => permissions.includes(p))) return null;
  if (station || admin.role === 'owner' || permissions.includes('approve_production')) return admin.username as string;
  return null;
 }

 async function boundedBytes(response: Response, limit: number) {
  if (Number(response.headers.get('content-length')) > limit) throw Error('FILE_TOO_LARGE');
  const reader = response.body?.getReader();
  if (!reader) throw Error('BAD_IMAGE');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
   const { value, done } = await reader.read();
   if (done) break;
   length += value.length;
   if (length > limit) { await reader.cancel(); throw Error('FILE_TOO_LARGE'); }
   chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
 }

 async function art(asset: string, size: NonNullable<ReturnType<typeof orderSize>>, multipart: boolean) {
  const uri = new URL(asset);
  if (uri.protocol !== 'https:' || uri.username || uri.password || uri.port ||
   !(uri.hostname === 'attachments.clickup.com' || uri.hostname.endsWith('.clickup-attachments.com'))) throw Error('BAD_IMAGE');
  const r = await fetcher(uri, { redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error('ASSET_WAIT');
  const bytes = await boundedBytes(r, maxBytes);
  const bitmap = decode(bytes);
  return trace(bitmap.data, bitmap.width, bitmap.height, size, multipart);
 }

 const hash = acrylicDigest;
 async function plan() {
  const claim = await rpc('claim_plan');
  if (!claim) return;
  const { lease, rows, revision, profiles, allocated, cache } = claim;
  let traced = false;
  try {
   const issues: Data[] = [];
   const groups = new Map<string, { colour: string; thickness: number; margin: number; clearance: number; pieces: (Piece & Data)[] }>();
   const selection = new Set<string>(claim.selection || []);
   const chosen = [...rows].sort((a, b) => Number(selection.has(b.row.task_id)) - Number(selection.has(a.row.task_id)) ||
    Number(b.urgent === true) - Number(a.urgent === true) ||
    (Number(a.row.due_date) || Infinity) - (Number(b.row.due_date) || Infinity) || a.row.task_id.localeCompare(b.row.task_id));
   for (const source of chosen) {
    const item = productionItem(source.row as SourceRow);
    if (!item) continue;
    const { task_id, colour, quantity, order_reference } = item;
    const issue = (reason: string) => issues.push({ task_id, order_reference, reason });
    const prior = allocated.filter(([id]: [string]) => id === task_id);
    if (prior.some((u: unknown[]) => u[2] !== source.signature)) { issue('Versi order berubah selepas dimuat turun. Semak sheet yang dikunci atau keping yang telah dipotong.'); continue; }
    if (!source.attachment_id || !source.asset_url) { issue('Attachment versi Approved belum dapat disahkan.'); continue; }
    const canonicalItem = (source.row as SourceRow).db_items;
    if (!quantity || !order_reference || colour === 'Belum ditentukan' ||
     (canonicalItem?.length === 1 && canonicalItem[0].qty != null && canonicalItem[0].qty !== quantity)) {
     issue('Order ID, warna atau kuantiti tidak jelas.'); continue;
    }
    const reserved = new Set(prior.map((u: unknown[]) => u[1]));
    const remaining: number[] = [];
    for (let unit = 1; unit <= quantity && remaining.length < 60; unit++) if (!reserved.has(unit)) remaining.push(unit);
    if (!remaining.length) continue;
    const spec = source.spec;
    const thickness = spec?.thickness_mm ?? profiles[colour]?.default_thickness_mm;
    const profile = profiles[colour]?.thicknesses?.[String(thickness)];
    const margin = profile?.margin_mm, clearance = profile?.clearance_mm;
    if (!(typeof thickness === 'number' && thickness > 0 && margin >= 1 && margin <= 15 && clearance >= 1 && clearance <= 10)) {
     issue('Ketebalan dan profil mesin untuk warna ini belum disahkan.'); continue;
    }
    const canonical = ((source.row as SourceRow).db_items || []).map(v => orderSize(v.size || '')).filter(Boolean);
    const custom = orderSize(source.row.size_field || '');
    const candidates = custom ? [custom, ...canonical] : canonical;
    const conflicting = new Set(candidates.map(s => JSON.stringify(s))).size > 1;
    const size = spec?.size || (!conflicting ? candidates[0] ?? orderSize(item.size) : null);
    if (!size || !['exact', 'fit'].includes(size.mode) ||
     [size.width, size.height].some(v => v !== undefined && (typeof v !== 'number' || !(v > 0 && v <= 300))) ||
     (size.mode === 'exact' && (!size.width || !size.height)) || (!size.width && !size.height)) {
     issue('Ukuran fizikal atau cara penskalaan order belum disahkan.'); continue;
    }
    let record = cache[source.signature] as { design?: Design; issue?: string } | undefined;
    if (!record && !traced) {
     traced = true;
     try { record = { design: await art(source.asset_url, size, spec?.multipart === true) }; }
     catch (ex) {
      const code = (ex as Error).message;
      if (text[code]) record = { issue: text[code] };
     }
     if (record) await rpc('cache', { lease, task_id, signature: source.signature, ...record });
    }
    if (!record?.design) { issue(record?.issue || 'Trace menunggu fail Approved. Roi akan cuba semula.'); continue; }
    const id = JSON.stringify([colour, thickness, selection.has(task_id)]);
    if (!groups.has(id)) groups.set(id, { colour, thickness, margin, clearance, pieces: [] });
    const { design } = record;
    for (const unit of remaining) groups.get(id)!.pieces.push({
     task_id, unit, signature: source.signature, attachment_id: source.attachment_id, order: order_reference,
     width: design.width, height: design.height, quantity, design,
    });
   }
   const signatures = rows.map((row: Data) => row.signature);
   const basis = await hash(JSON.stringify([signatures, chosen.map(a => a.row.task_id), allocated,
    [...groups.values()].map(g => g.pieces.map(p => [p.signature, p.unit])), issues, claim.selection]));
   const sheets: Data[] = [];
   if (basis === claim.basis) return;
   for (const { colour, thickness, margin, clearance, pieces } of groups.values()) {
    // Keep each invocation within Edge CPU and response limits; the following run fills the queue after allocation.
    const { sheets: ready, rejected } = nest(pieces.slice(0, 60), margin, clearance);
    for (const p of new Map(rejected.map(p => [p.task_id, p])).values()) {
     issues.push({ task_id: p.task_id, order_reference: p.order, reason: 'Design tidak muat dalam ruang potong profil mesin.' });
    }
    for (const sheet of ready) {
     const geometry = sheetGeometry(sheet, margin);
     sheets.push({ colour, thickness, geometry, svg: cutterSvg(geometry),
      units: sheet.map(({ piece }) => {
       const { design: _design, ...unit } = piece as Piece & Data;
       return unit;
      }) });
    }
   }
   await rpc('save_plan', { lease, revision, basis, signatures, sheets, issues });
  } finally {
   await rpc('release', { lease }).catch(() => {});
  }
 }

 async function syncOne() {
  const job = await rpc('claim_sync');
  if (!job) return;
  const finish = (state: string, error?: string, renew = false) =>
   rpc('sync_result', { task_id: job.task_id, lease: job.lease, state, error, renew });
  try {
   const token = await setting('clickup_designer_api_token');
   if (!token) return await finish('failed', 'API ClickUp belum disambungkan.');
   const provider = async (path: string) => {
    const response = await fetcher('https://api.clickup.com/api/v2/' + path, { headers: { authorization: token }, redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw Error('CLICKUP_UNAVAILABLE');
    return response.json();
   };
   const task = await provider('task/' + q(job.task_id));
   const status = String(task.status?.status || '');
   if (task.archived || task.id !== job.task_id || String(task.list?.id) !== '18375902') return await finish('conflict', 'Task asal tiada dalam ORDER LIST aktif.');
   if (status.trim().toLowerCase() === address) {
    // Repair a receipt/projection if the earlier status write succeeded but the response was lost.
    const invoke = createTaskClickUpHandler({ url, key, fetcher, trustedActor: { username: job.actor, role: 'staff', permissions: ['approve_production'] } });
    await invoke(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' },
     body: JSON.stringify({ action: 'receipt', task_id: job.task_id, request_id: job.request_id }) }));
    return await finish('synced');
   }
   if (status.trim().toLowerCase() !== printing) return await finish('conflict', 'Status ClickUp telah berubah. Semak workflow task asal.');
   if (job.other_work) return await finish('conflict', 'Task ini berkongsi komponen production lain. Semak kerja yang masih berbaki.');
   if (!job.current || !job.clickup_revision ||
     !task.attachments?.some((a: Data) => String(a.id) === job.attachment_id && !a.deleted && !a.is_deleted && !a.hidden)) {
    return await finish('conflict', 'Versi design atau order berubah selepas dipotong.');
   }
   if (String(task.date_updated) !== job.clickup_revision) return await finish('failed', 'Menunggu snapshot ClickUp terkini.');
   const list = await provider('list/18375902');
   const target = list.statuses?.find((s: Data) => String(s.status).trim().toLowerCase() === address)?.status;
   if (!target) return await finish('conflict', 'Status print alamat tiada dalam ClickUp.');
   const invoke = createTaskClickUpHandler({ url, key, fetcher, trustedActor: { username: job.actor, role: 'staff', permissions: ['approve_production'] } });
   const result = await invoke(new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'status', task_id: job.task_id, request_id: job.request_id,
     status: target, expected_status: status, expected_updated_at: job.clickup_revision }) }));
   const receipt = await result.json();
   if (result.ok && receipt.verified && receipt.status === target) return await finish('synced');
   const saved = (await db('task_clickup_actions?request_id=eq.' + job.request_id + '&select=state,step&limit=1'))[0];
   // Reuse unknown requests until provider readback proves their outcome.
   // A rejected or pre-dispatch receipt may release its old request ID.
   return await finish('failed', receipt.uncertain ? 'Menunggu pengesahan ClickUp sebelum retry.' : 'ClickUp belum menyegerakkan task.', saved?.state === 'failed');
  } catch {
   return await finish('failed', 'Sambungan ClickUp terganggu. Roi akan cuba semula.');
  }
 }

 return async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST_REQUIRED' }, 405);
  if (req.headers.has('origin') && req.headers.get('origin') !== 'https://shop.decocake.my') return json({ ok: false, error: 'ORIGIN_NOT_ALLOWED' }, 403);
  try {
   const raw = await boundedBytes(new Response(req.body, { headers: req.headers }), 8192);
   const input = JSON.parse(new TextDecoder().decode(raw));
   if (!input || typeof input.action !== 'string') return json({ ok: false, error: 'INVALID_ACTION' }, 400);
   const { action, sheet_id, version, reason } = input;
   if (action === 'run') {
    const token = req.headers.get('x-order-brief-token');
    if (!token || token.length > 500 || await hash(token) !== await hash(await setting('order_brief_worker_token') || '')) {
     return json({ ok: false, error: 'WORKER_REQUIRED' }, 401);
    }
    schedule((async () => {
     for (let i = 0; i < 3; i++) await syncOne();
     await plan();
    })().catch(() => console.warn('Acrylic Cutter run failed; the next schedule retries.')));
    return json({ ok: true }, 202);
   }
   const actor = await operator(req.headers.get('authorization') || '');
   if (!actor) return json({ ok: false, error: 'Guna link PC produksi atau login dengan akses production.' }, 401);
   if (action === 'list') return json(await rpc('list'));
   if (action === 'arrange') {
    if (!Array.isArray(input.tasks) || input.tasks.length > 50 || !input.tasks.every((id: unknown) => typeof id === 'string' && taskId.test(id))) {
     return json({ ok: false, error: text.INVALID_SELECTION }, 400);
    }
    const result = await rpc('arrange', { actor, tasks: input.tasks });
    schedule(plan().catch(() => console.warn('Acrylic Cutter replan deferred to schedule.')));
    return json(result);
   }
   if (!['preview', 'download', 'complete', 'cancel'].includes(action) || !uuid.test(sheet_id || '') ||
    !Number.isSafeInteger(version) || version < 1) return json({ ok: false, error: 'INVALID_ACTION' }, 400);
   const result = await rpc(action, { actor, sheet_id, version, reason: typeof reason === 'string' ? reason.trim() : '' });
   if (action === 'complete' && !result.replayed) schedule(syncOne().catch(() => console.warn('Acrylic Cutter sync deferred to schedule.')));
   if (action === 'cancel') schedule(plan().catch(() => console.warn('Acrylic Cutter replan deferred to schedule.')));
   return json(result);
  } catch (e) {
   const code = (e as Error).message;
   return json({ ok: false, error: text[code] || 'Fail Cutter tidak dapat dimuat. Cuba semula.' },
    code === 'FILE_TOO_LARGE' ? 413 : text[code] ? 409 : 503);
  }
 };
}
