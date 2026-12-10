export type Point = [number, number];
export type Design = { width: number; height: number; paths: Point[][] };
export type Piece = { task_id: string; unit: number; signature: string; order: string; design: Design };
type Placement = { piece: Piece; x: number; y: number; shape: Design; rows: Row[] };
type Row = [number, number, number];

export const canvas = { width: 297, height: 210, x: 8.8, y: 3.4, usableWidth: 279.4, usableHeight: 203.2 };
type Size = { width?: number; height?: number; mode: 'exact' | 'fit' };

export function orderSize(value: string): Size | null {
 const fit = /\b(?:max(?:imum)?|maks(?:imum)?|fit)\b/i.test(value);
 const text = value.trim().replace(/^.*?,\s*(?=A[3-7]\b)/i, '')
  .replace(/\s+\b(?:max(?:imum)?|maks(?:imum)?|fit)\b\s*$/i, '')
  .replace(/^A[3-7]\s*\((.*)\)$/i, '$1')
  .replace(/\s+\b(?:max(?:imum)?|maks(?:imum)?|fit)\b\s*$/i, '');
 const match = /^(\d+(?:\.\d+)?)\s*(mm|cm|in(?:ch)?|inci|["″])?\s*[×x]\s*(\d+(?:\.\d+)?)\s*(mm|cm|in(?:ch)?|inci|["″])$/i.exec(text);
 if (!match) return null;
 const unit = (name: string) => name.toLowerCase() === 'mm' ? 1 : name.toLowerCase() === 'cm' ? 10 : 25.4;
 return { width: Number(match[1]) * unit(match[2] || match[4]), height: Number(match[3]) * unit(match[4]), mode: fit ? 'fit' : 'exact' };
}

export function trace(rgba: ArrayLike<number>, width: number, height: number, size: Size, multipart = false): Design {
 try { return traceAtThreshold(rgba, width, height, size, multipart, 128); }
 catch (error) {
  if ((error as Error).message !== 'TOUCHING_CONTOURS') throw error;
  // JPG compression can put a diagonal connection exactly on the threshold.
  // Accept a nearby threshold only when both sides agree on topology and area.
  const dark = traceAtThreshold(rgba, width, height, size, multipart, 120);
  const light = traceAtThreshold(rgba, width, height, size, multipart, 144);
  const areas = (design: Design) => design.paths.map(signedArea).sort((a, b) => a - b);
  const a = areas(dark), b = areas(light);
  if (a.length !== b.length || a.some((area, i) => Math.sign(area) !== Math.sign(b[i]) ||
   Math.abs(area - b[i]) > Math.max(.2, Math.abs(area) * .05))) throw error;
  return dark;
 }
}
 
function traceAtThreshold(rgba: ArrayLike<number>, width: number, height: number, size: Size, multipart: boolean, threshold: number): Design {
 if (width * height > 4_000_000 || Math.min(width, height) < 48 || rgba.length !== width * height * 4) throw Error('RESOLUTION');
 const mask = new Uint8Array(width * height);
 for (let i = 0; i < mask.length; i++) {
  const p = i * 4;
  const alpha = rgba[p + 3] / 255;
  const light = (rgba[p] * .2126 + rgba[p + 1] * .7152 + rgba[p + 2] * .0722) * alpha + 255 * (1 - alpha);
  if (alpha > .9 && Math.max(rgba[p], rgba[p + 1], rgba[p + 2]) - Math.min(rgba[p], rgba[p + 1], rgba[p + 2]) > 40) throw Error('NOT_SILHOUETTE');
  mask[i] = light < threshold ? 1 : 0;
 }
 const stride = width + 1;
 const edges = new Map<number, number>();
 const edge = (from: number, to: number) => {
  if (edges.has(from)) throw Error('TOUCHING_CONTOURS');
  if (edges.size >= 50000) throw Error('COMPLEX_TRACE');
  edges.set(from, to);
 };
 let minX = width, minY = height, maxX = 0, maxY = 0;
 for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const i = y * width + x;
  if (!mask[i]) continue;
  const a = y * stride + x, b = a + 1, c = b + stride, d = a + stride;
  if (x === 0 || y === 0 || x === width - 1 || y === height - 1) throw Error('ARTWORK_CLIPPED');
  if (!mask[i - width]) edge(a, b);
  if (!mask[i + 1]) edge(b, c);
  if (!mask[i + width]) edge(c, d);
  if (!mask[i - 1]) edge(d, a);
  minX = Math.min(minX, x);
  minY = Math.min(minY, y);
  maxX = Math.max(maxX, x + 1);
  maxY = Math.max(maxY, y + 1);
 }
 if (Math.min(maxX - minX, maxY - minY) < 24) throw Error('NO_CONTOUR');
 const sx = (size.width ?? Infinity) / (maxX - minX);
 const sy = (size.height ?? Infinity) / (maxY - minY);
 const fx = size.mode === 'fit' ? Math.min(sx, sy) : sx;
 const fy = size.mode === 'fit' ? fx : sy;
 if (!(fx > 0 && fy > 0 && Number.isFinite(fx + fy)) || Math.max(fx, fy) > .45) throw Error('RESOLUTION');
 const paths: Point[][] = [];
 let outer = 0;
 while (edges.size) {
  const start = edges.keys().next().value!;
  const raw: Point[] = [];
  let at = start;
  do {
   raw.push([at % stride, Math.floor(at / stride)]);
   const next = edges.get(at);
   if (next === undefined) throw Error('OPEN_CONTOUR');
   edges.delete(at);
   at = next;
  } while (at !== start);
  let area = 0;
  const path: Point[] = [];
  raw.forEach(([x, y], i) => {
   const [px, py] = raw[(i + raw.length - 1) % raw.length];
   const [nx, ny] = raw[(i + 1) % raw.length];
   area += x * ny - nx * y;
   if ((x - px) * (ny - y) !== (y - py) * (nx - x)) path.push([(x - minX) * fx, (y - minY) * fy]);
  });
  if (Math.abs(area * fx * fy / 2) < .15 || path.length < 4) throw Error('SMALL_FRAGMENT');
  if (area > 0) outer++;
  paths.push(path);
 }
 if (outer !== 1 && !multipart) throw Error('DISCONNECTED');
 // Inner loops cut before the exterior.
 return { width: (maxX - minX) * fx, height: (maxY - minY) * fy, paths: paths.sort((a, b) => signedArea(a) - signedArea(b)) };
}

const signedArea = (path: Point[]) => path.reduce((sum, [x, y], i) => {
 const [nx, ny] = path[(i + 1) % path.length];
 return sum + x * ny - nx * y;
}, 0);

function rotate(shape: Design, turns: number): Design {
 if (!turns) return shape;
 const { width, height, paths } = shape;
 const point = ([x, y]: Point): Point => turns === 1 ? [height - y, x] : turns === 2 ? [width - x, height - y] : [y, width - x];
 return { width: turns % 2 ? height : width, height: turns % 2 ? width : height, paths: paths.map(path => path.map(point)) };
}

// Conservative row envelopes include every contour segment touching the strip.
// Closing holes and gaps here prevents placing loose pieces inside another cut.
function envelope(shape: Design): Row[] {
 const rows: Row[] = Array.from({ length: Math.ceil(shape.height) + 1 }, (_, y) => [y, Infinity, -Infinity]);
 for (const path of shape.paths) path.forEach(([x, y], i) => {
  const [nx, ny] = path[(i + 1) % path.length];
  for (let k = Math.floor(Math.min(y, ny)); k <= Math.floor(Math.max(y, ny)); k++) {
   const position = (v: number) => y === ny ? x : x + (nx - x) * Math.max(0, Math.min(1, (v - y) / (ny - y)));
   const left = y === ny ? Math.min(x, nx) : Math.min(position(k), position(k + 1));
   const right = y === ny ? Math.max(x, nx) : Math.max(position(k), position(k + 1));
   rows[k][1] = Math.min(rows[k][1], left);
   rows[k][2] = Math.max(rows[k][2], right);
  }
 });
 return rows.filter(([, left]) => Number.isFinite(left));
}

export function nest(pieces: Piece[], margin = 1, clearance = 1): { sheets: Placement[][]; rejected: Piece[] } {
 const dimensions = (sheet: Placement[]) => Math.max(...sheet.map(p => p.x + p.shape.width)) *
  Math.max(...sheet.map(p => p.y + p.shape.height));
 const area = (sheets: Placement[][]) => sheets.reduce((sum, sheet) => sum + dimensions(sheet), 0);
 let best = pack(pieces, margin, clearance, 0);
 if (pieces.length > 1 && pieces.length <= 12) for (const firstRotation of [2, 1, 3]) {
  const result = pack(pieces, margin, clearance, firstRotation);
  if (result.rejected.length === best.rejected.length && (
   result.sheets.length < best.sheets.length || (result.sheets.length === best.sheets.length && area(result.sheets) < area(best.sheets))
  )) best = result;
 }
 return best;
}

function pack(pieces: Piece[], margin: number, clearance: number, firstRotation: number) {
 const sheets: Placement[][] = [], rejected: Piece[] = [];
 const width = canvas.usableWidth - 2 * margin, height = canvas.usableHeight - 2 * margin;
 const padding = Math.ceil(clearance + .01);
 const shapes = new Map<Design, { turns: number; shape: Design; rows: Row[] }[]>();
 for (const piece of pieces) {
  let orientations = shapes.get(piece.design);
  if (!orientations) {
   orientations = [0, 2, 1, 3].map(turns => {
    const shape = rotate(piece.design, turns);
    return { turns, shape, rows: envelope(shape) };
   }).filter(({ shape }) => shape.width <= width && shape.height <= height);
   shapes.set(piece.design, orientations);
  }
  if (!orientations.length) { rejected.push(piece); continue; }
  for (let s = 0; s <= sheets.length; s++) {
   const sheet = sheets[s] ?? [];
   const right = Math.max(0, ...sheet.map(p => p.x + p.shape.width));
   const bottom = Math.max(0, ...sheet.map(p => p.y + p.shape.height));
   const occupied: [number, number][][] = Array.from({ length: Math.ceil(height) + 1 }, () => []);
   for (const p of sheet) for (const [row, left, end] of p.rows) {
    for (let y = Math.max(0, p.y + row - padding); y <= Math.min(occupied.length - 1, p.y + row + padding); y++) {
     occupied[y].push([p.x + left - clearance - .01, p.x + end + clearance + .01]);
    }
   }
   let placement: Placement | undefined, score = Infinity;
   const initial = sheet.length === 0 && orientations.find(p => p.turns === firstRotation);
   for (const { shape, rows } of initial ? [initial] : orientations) {
    for (let y = 0; y + shape.height <= height; y += 2) {
     if (Math.max(bottom, y + shape.height) * Math.max(right, shape.width) >= score) break;
     for (let x = 0; x + shape.width <= width; x += 2) {
      const area = Math.max(right, x + shape.width) * Math.max(bottom, y + shape.height);
      if (area >= score) break;
      if (rows.some(([row, left, end]) => occupied[y + row].some(([lo, hi]) => x + end >= lo && x + left <= hi))) continue;
      placement = { piece, x, y, shape, rows };
      score = area;
      break;
     }
    }
   }
   if (placement) {
    if (!sheets[s]) sheets.push(sheet);
    sheet.push(placement);
    break;
   }
  }
 }
 return { sheets, rejected };
}

export function sheetGeometry(sheet: Placement[], margin: number): Point[][] {
 return sheet.flatMap(({ shape, x, y }) => shape.paths.map(path => path.map(([px, py]): Point => [
  +(px + x + canvas.x + margin).toFixed(4), +(py + y + canvas.y + margin).toFixed(4),
 ])));
}

export function cutterSvg(paths: Point[][]): string {
 return '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">\n' +
  '<g fill="none" stroke="#FF0000" stroke-width="0.1">\n' +
  paths.map(path => '<path d="M' + path.map(([x, y]) => x + ' ' + y).join('L') + 'Z"/>').join('\n') +
  '\n</g>\n</svg>';
}
