import { parseGIF, decompressFrames } from "gifuct-js";
import sharp from "sharp";
import { fitailyPublicUrl } from "../config.js";

/** Hard caps — user/model-supplied media is a trust boundary. */
const MAX_GIF_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 15000;
const CELL_PX = 240;
const CACHE_TTL_MS = 5 * 60 * 1000;

export interface GifMetadata {
  width: number;
  height: number;
  frameCount: number;
  durationMs: number;
  /** Netscape loop count (0 = infinite), or null when absent. */
  loop: number | null;
}

export interface ContactSheet {
  base64: string;
  width: number;
  height: number;
  framesIncluded: number;
}

export interface DecodedGif {
  meta: GifMetadata;
  /** Full RGBA frames (composited), in playback order. */
  frames: { rgba: Uint8ClampedArray; delay: number }[];
}

/** Only allow http(s) URLs whose origin matches the public Fitaily origin. */
export function assertAllowedMediaUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Invalid media URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Unsupported media protocol");
  }
  if (url.host !== new URL(fitailyPublicUrl()).host) {
    throw new Error("Media host not allowed");
  }
  return url;
}

async function fetchWithGuard(raw: string): Promise<Buffer> {
  let current = assertAllowedMediaUrl(raw);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) throw new Error("Redirect without location");
      current = assertAllowedMediaUrl(new URL(location, current).toString());
      continue;
    }
    if (!res.ok) throw new Error(`Media fetch failed (${res.status})`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > MAX_GIF_BYTES) {
      throw new Error("Media is empty or too large");
    }
    return buffer;
  }
  throw new Error("Too many redirects");
}

/** Netscape2.0 loop count from the raw GIF bytes (0 = loop forever). */
function readLoopCount(buffer: Buffer): number | null {
  const idx = buffer.indexOf("NETSCAPE2.0");
  if (idx === -1 || idx + 15 > buffer.length) return null;
  return buffer.readUInt16LE(idx + 13);
}

/** Download, validate and decode a GIF into full composited RGBA frames. */
async function decodeGif(rawUrl: string): Promise<DecodedGif> {
  const buffer = await fetchWithGuard(rawUrl);
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  const parsed = parseGIF(arrayBuffer);
  const decoded = decompressFrames(parsed, true);

  const width = parsed.lsd.width;
  const height = parsed.lsd.height;
  const canvas = new Uint8ClampedArray(width * height * 4);
  const frames: DecodedGif["frames"] = [];

  for (const frame of decoded) {
    const { left, top, width: fw, height: fh } = frame.dims;
    const patch = frame.patch;
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const src = (y * fw + x) * 4;
        const dst = ((top + y) * width + (left + x)) * 4;
        canvas[dst] = patch[src];
        canvas[dst + 1] = patch[src + 1];
        canvas[dst + 2] = patch[src + 2];
        canvas[dst + 3] = patch[src + 3];
      }
    }
    frames.push({ rgba: canvas.slice(), delay: frame.delay || 0 });
    // Disposal 2 = clear this frame's rect before the next one is drawn.
    if (frame.disposalType === 2) {
      for (let y = 0; y < fh; y++) {
        for (let x = 0; x < fw; x++) {
          canvas[((top + y) * width + (left + x)) * 4 + 3] = 0;
        }
      }
    }
  }

  const durationMs = frames.reduce((sum, f) => sum + f.delay, 0);
  const meta: GifMetadata = {
    width,
    height,
    frameCount: frames.length,
    durationMs,
    loop: readLoopCount(buffer),
  };
  return { meta, frames };
}

/** Evenly pick `count` indices from `total` (always includes first & last). */
function pickEvenly(total: number, count: number): number[] {
  if (count >= total) return Array.from({ length: total }, (_, i) => i);
  const step = (total - 1) / (count - 1);
  return Array.from({ length: count }, (_, i) => Math.round(i * step));
}

/** Composite selected frames into a single PNG contact sheet. */
export async function buildContactSheet(decoded: DecodedGif, maxFrames: number, columns = 4): Promise<ContactSheet> {
  const { width, height } = decoded.meta;
  const indices = pickEvenly(decoded.frames.length, Math.min(maxFrames, decoded.frames.length));
  const columnsCount = Math.min(columns, indices.length || 1);
  const rows = Math.ceil(indices.length / columnsCount) || 1;

  const composites: { input: Buffer; left: number; top: number }[] = [];
  for (let k = 0; k < indices.length; k++) {
    const rgba = decoded.frames[indices[k]].rgba;
    const thumb = await sharp(Buffer.from(rgba), {
      raw: { width, height, channels: 4 },
    })
      .resize(CELL_PX, CELL_PX, { fit: "contain", background: "#ffffff" })
      .png()
      .toBuffer();
    composites.push({
      input: thumb,
      left: (k % columnsCount) * CELL_PX,
      top: Math.floor(k / columnsCount) * CELL_PX,
    });
  }

  const sheet = await sharp({
    create: {
      width: columnsCount * CELL_PX,
      height: rows * CELL_PX,
      channels: 4,
      background: "#ffffff",
    },
  })
    .composite(composites)
    .png()
    .toBuffer();

  return {
    base64: sheet.toString("base64"),
    width: columnsCount * CELL_PX,
    height: rows * CELL_PX,
    framesIncluded: indices.length,
  };
}

// --- Cache ---------------------------------------------------------------
// Bounded (oldest evicted past the cap) so a long-lived process cannot grow
// without limit. gifuct-js stays: sharp page extraction does not composite
// disposal=3 frames onto the canvas (verified against synthetic GIFs).
const CACHE_MAX_ENTRIES = 32;
const cache = new Map<string, { expires: number; value: DecodedGif }>();

/** Build individual frame PNGs (base64) for the evenly-picked frames. */
export async function buildFrameImages(decoded: DecodedGif, maxFrames: number): Promise<string[]> {
  const { width, height } = decoded.meta;
  const indices = pickEvenly(decoded.frames.length, Math.min(maxFrames, decoded.frames.length));
  const images: string[] = [];
  for (const i of indices) {
    const png = await sharp(Buffer.from(decoded.frames[i].rgba), {
      raw: { width, height, channels: 4 },
    })
      .png()
      .toBuffer();
    images.push(png.toString("base64"));
  }
  return images;
}

/** Decode with a short in-memory cache keyed by URL. */
export async function decodeGifCached(rawUrl: string): Promise<DecodedGif> {
  const hit = cache.get(rawUrl);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await decodeGif(rawUrl);
  cache.set(rawUrl, { expires: Date.now() + CACHE_TTL_MS, value });
  while (cache.size > CACHE_MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return value;
}
