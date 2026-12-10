import jpeg from 'npm:jpeg-js@0.4.4';
import { decode as decodePng } from 'npm:fast-png@7.0.1';
import { createCutterHandler } from './handler.ts';
declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

function decode(bytes: Uint8Array) {
 if (bytes[0] === 255 && bytes[1] === 216) {
  try {
   return jpeg.decode(bytes, { useTArray: true, maxResolutionInMP: 4, maxMemoryUsageInMB: 64, tolerantDecoding: false });
  } catch { throw Error('BAD_IMAGE'); }
 }
 const signature = [137, 80, 78, 71, 13, 10, 26, 10];
 if (bytes.length < 33 || !signature.every((byte, i) => bytes[i] === byte)) throw Error('BAD_IMAGE');
 const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const width = header.getUint32(16), height = header.getUint32(20);
 if (!(width && height) || width * height > 4_000_000) throw Error('RESOLUTION');
 try {
  const png = decodePng(bytes, { checkCrc: true });
  if (png.depth !== 8 || png.palette || png.transparency || png.width !== width || png.height !== height) throw Error('BAD_IMAGE');
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
   const p = i * png.channels, position = i * 4;
   data[position] = png.data[p];
   data[position + 1] = png.channels < 3 ? png.data[p] : png.data[p + 1];
   data[position + 2] = png.channels < 3 ? png.data[p] : png.data[p + 2];
   data[position + 3] = png.channels % 2 ? 255 : png.data[p + png.channels - 1];
  }
  return { width, height, data };
 } catch { throw Error('BAD_IMAGE'); }
}

Deno.serve(createCutterHandler({
 url: Deno.env.get('SUPABASE_URL') || '',
 key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
 decode,
 schedule: work => EdgeRuntime.waitUntil(work),
}));
