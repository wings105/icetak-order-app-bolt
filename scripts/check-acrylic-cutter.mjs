import assert from 'node:assert/strict';
import { trace, nest, orderSize, cutterSvg, sheetGeometry } from '../supabase/functions/acrylic-cutter/geometry.ts';
import { createCutterHandler } from '../supabase/functions/acrylic-cutter/handler.ts';

function bitmap(rectangles, width = 400, height = 500) {
 const data = new Uint8Array(width * height * 4).fill(255);
 for (const [left, top, right, bottom, value] of rectangles) {
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
   data.fill(value, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
 }
 return { data, width, height };
}
const exact = orderSize('A7 (2.5 × 4 inci)');
const fit = orderSize('Gold,A7 (2.5x 4inch) max');
assert.deepEqual(exact, { width: 63.5, height: 101.6, mode: 'exact' });
assert.deepEqual(fit, { width: 63.5, height: 101.6, mode: 'fit' });
assert.deepEqual(orderSize('A7 (4 x 2.7 in)'), { width: 101.6, height: 68.58, mode: 'exact' });
assert.equal(orderSize('A7'), null);
const { data, width, height } = bitmap([[40, 30, 360, 470, 0], [90, 100, 220, 210, 255]]);
const design = trace(data, width, height, exact);
assert.equal(design.width, 63.5);
assert.equal(design.height, 101.6);
assert.equal(design.paths.length, 2);
assert.ok(trace(data, width, height, fit).height < 101.6);
const disjoint = bitmap([[20, 20, 180, 225, 0], [250, 250, 380, 475, 0]]);
assert.throws(() => trace(disjoint.data, width, height, exact), /DISCONNECTED/);
assert.equal(trace(disjoint.data, width, height, exact, true).paths.length, 2);
const pieces = Array.from({ length: 3 }, (_, i) => ({ task_id: 'fixture', order: 'order', unit: i + 1, signature: 'v1', design }));
const { sheets, rejected } = nest(pieces);
assert.equal(sheets.length, 1);
assert.equal(rejected.length, 0);
const paths = sheetGeometry(sheets[0], 1);
for (const path of paths) for (const [x, y] of path) assert.ok(x >= 9.8 && x <= 287.2 && y >= 4.4 && y <= 205.6);
const svg = cutterSvg(paths);
assert.match(svg, /width="297mm" height="210mm" viewBox="0 0 297 210"/);
assert.match(svg, /fill="none" stroke="#FF0000" stroke-width="0.1"/);
assert.equal((svg.match(/Z"\/>/g) || []).length, 6);
assert.doesNotMatch(svg, /<(rect|image|text|script)\b/);

const calls = [];
const handler = createCutterHandler({
 url: 'https://db.test', key: 'fixture', decode: () => ({ data, width, height }), schedule: () => {},
 fetcher: async (input, options) => {
  const path = new URL(input).pathname;
  if (path === '/auth/v1/user') return Response.json({ id: 'operator-id' });
  if (path.endsWith('/admin_users')) return Response.json([{ username: 'operator', role: 'staff' }]);
  if (path.endsWith('/admin_permissions')) return Response.json([{ permissions: ['approve_production'] }]);
  if (path.endsWith('/icetak_acrylic_cutter')) {
   calls.push(JSON.parse(options.body));
   return Response.json({ ok: true });
  }
  throw Error(path);
 },
});
const request = (body, headers = {}) => handler(new Request('https://edge.test', { method: 'POST', headers, body: JSON.stringify(body) }));
assert.equal((await request({ action: 'list' })).status, 401);
assert.equal((await request({ action: 'list' }, { origin: 'https://other.test' })).status, 403);
assert.equal((await request({ action: 'download' }, { authorization: 'Bearer abc' })).status, 400);
assert.equal((await request({ action: 'download', sheet_id: 'e61f263f-c7ec-4327-b0f9-4b479709335f', version: 1, actor: 'fake' },
 { authorization: 'Bearer abc' })).status, 200);
assert.equal(calls[0].p_data.actor, 'operator');
console.log('PASS Acrylic Cutter: order dimensions, contour holes/QC, spacing and export, HTTP auth and server-derived actor.');
