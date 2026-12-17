import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { inflateSync } from "node:zlib";
import { Image, loadImage } from "@napi-rs/canvas";

export const MAX_IMAGE_BYTES = 1024 * 1024;
export const MAX_DOC_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;
export const MAX_CACHE_ENTRIES = 16;
export const MAX_CACHE_PIXELS = 32_000_000;
export const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

const DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i;
const PNG_COLOR_SPEC = {
  0: { channels: 1, depths: [1, 2, 4, 8, 16] },
  2: { channels: 3, depths: [8, 16] },
  3: { channels: 1, depths: [1, 2, 4, 8] },
  4: { channels: 2, depths: [8, 16] },
  6: { channels: 4, depths: [8, 16] },
};
const ADAM7_PASSES = [
  [0, 8, 0, 8],
  [4, 8, 0, 8],
  [0, 4, 4, 8],
  [2, 4, 0, 4],
  [0, 2, 2, 4],
  [1, 2, 0, 2],
  [0, 1, 1, 2],
];

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buffer, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) {
    c = CRC32_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const decodeCache = new Map();
let decodeCachePixels = 0;

export function clearEmbeddedImageCache() {
  decodeCache.clear();
  decodeCachePixels = 0;
}

export function getEmbeddedImageCacheStats() {
  return {
    entries: decodeCache.size,
    pixels: decodeCachePixels,
    maxEntries: MAX_CACHE_ENTRIES,
    maxPixels: MAX_CACHE_PIXELS,
  };
}

function cacheKeyForSrc(src) {
  return src.length <= MAX_IMAGE_BYTES * 2
    ? createHash("sha256").update(src).digest("hex")
    : null;
}

function setCachedEntry(key, entry) {
  if (!key) return;
  const pixels = entry.width * entry.height;
  if (!Number.isFinite(pixels) || pixels < 1 || pixels > MAX_CACHE_PIXELS) {
    return;
  }
  if (decodeCache.has(key)) {
    const prev = decodeCache.get(key);
    decodeCache.delete(key);
    if (prev) {
      decodeCachePixels = Math.max(0, decodeCachePixels - prev.width * prev.height);
    }
  }
  while (
    decodeCache.size > 0 &&
    (decodeCache.size >= MAX_CACHE_ENTRIES ||
      decodeCachePixels + pixels > MAX_CACHE_PIXELS)
  ) {
    const oldestKey = decodeCache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = decodeCache.get(oldestKey);
    decodeCache.delete(oldestKey);
    if (oldest) {
      decodeCachePixels = Math.max(
        0,
        decodeCachePixels - oldest.width * oldest.height,
      );
    }
  }
  decodeCache.set(key, entry);
  decodeCachePixels += pixels;
}

export function detectImageMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 3) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // GIF: GIF87a or GIF89a
  if (buffer.length >= 6) {
    const header = buffer.toString("ascii", 0, 6);
    if (header === "GIF87a" || header === "GIF89a") {
      return "image/gif";
    }
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function readHeaderDimensions(buffer, mime) {
  if (!Buffer.isBuffer(buffer)) return null;

  if (mime === "image/png") {
    if (buffer.length >= 24 && buffer.toString("ascii", 12, 16) === "IHDR") {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }
    return null;
  }

  if (mime === "image/gif") {
    if (buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }
    return null;
  }

  if (mime === "image/webp") {
    if (buffer.length < 16) return null;
    const chunk = buffer.toString("ascii", 12, 16);
    if (
      chunk === "VP8 " &&
      buffer.length >= 30 &&
      buffer[23] === 0x9d &&
      buffer[24] === 0x01 &&
      buffer[25] === 0x2a
    ) {
      return {
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && buffer.length >= 25 && buffer[20] === 0x2f) {
      const bits = buffer.readUInt32LE(21);
      return {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      };
    }
    if (chunk === "VP8X" && buffer.length >= 30) {
      return {
        width: (buffer[24] | (buffer[25] << 8) | (buffer[26] << 16)) + 1,
        height: (buffer[27] | (buffer[28] << 8) | (buffer[29] << 16)) + 1,
      };
    }
    return null;
  }

  if (mime === "image/jpeg") {
    let pos = 2;
    while (pos + 1 < buffer.length) {
      if (buffer[pos] !== 0xff) {
        pos += 1;
        continue;
      }
      while (pos < buffer.length && buffer[pos] === 0xff) pos += 1;
      if (pos >= buffer.length) break;
      const marker = buffer[pos++];
      if (
        marker === 0x00 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd8)
      ) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      if (pos + 2 > buffer.length) break;
      const segLen = buffer.readUInt16BE(pos);
      if (segLen < 2 || pos + segLen > buffer.length) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        if (segLen >= 7 && pos + 7 <= buffer.length) {
          return {
            height: buffer.readUInt16BE(pos + 3),
            width: buffer.readUInt16BE(pos + 5),
          };
        }
        break;
      }
      pos += segLen;
    }
  }

  return null;
}

function assertValidDimensions(width, height) {
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    throw Error("Embedded image dimensions must be 1–4096 px per side");
  }
}

function validatePngStructure(buffer) {
  if (
    buffer.length < 33 ||
    buffer.readUInt32BE(8) !== 13 ||
    buffer.toString("ascii", 12, 16) !== "IHDR"
  ) {
    throw Error("Corrupt or unreadable embedded image");
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  // Check dimensions before CRC so dimension-bomb inputs report the explicit limit error.
  assertValidDimensions(width, height);

  const bitDepth = buffer[24];
  const colorType = buffer[25];
  const compression = buffer[26];
  const filter = buffer[27];
  const interlace = buffer[28];
  const spec = PNG_COLOR_SPEC[colorType];
  if (
    !spec ||
    !spec.depths.includes(bitDepth) ||
    compression !== 0 ||
    filter !== 0 ||
    (interlace !== 0 && interlace !== 1)
  ) {
    throw Error("Corrupt or unreadable embedded image");
  }

  let pos = 8;
  const idatChunks = [];
  let hasPlte = false;
  let hasIend = false;
  while (pos + 12 <= buffer.length) {
    const chunkLen = buffer.readUInt32BE(pos);
    if (chunkLen > buffer.length - pos - 12) {
      throw Error("Corrupt or unreadable embedded image");
    }
    for (let i = 0; i < 4; i++) {
      const ch = buffer[pos + 4 + i];
      if (!((ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122))) {
        throw Error("Corrupt or unreadable embedded image");
      }
    }
    const chunkType = buffer.toString("ascii", pos + 4, pos + 8);
    const expectedCrc = crc32(buffer, pos + 4, pos + 8 + chunkLen);
    const actualCrc = buffer.readUInt32BE(pos + 8 + chunkLen);
    if (expectedCrc !== actualCrc) {
      throw Error("Corrupt or unreadable embedded image");
    }
    if (chunkType === "PLTE") {
      if (chunkLen === 0 || chunkLen % 3 !== 0 || chunkLen > 768) {
        throw Error("Corrupt or unreadable embedded image");
      }
      hasPlte = true;
    } else if (chunkType === "IDAT") {
      idatChunks.push(buffer.subarray(pos + 8, pos + 8 + chunkLen));
    } else if (chunkType === "IEND") {
      if (chunkLen !== 0) {
        throw Error("Corrupt or unreadable embedded image");
      }
      hasIend = true;
      break;
    }
    pos += 12 + chunkLen;
  }
  if (idatChunks.length === 0 || !hasIend || (colorType === 3 && !hasPlte)) {
    throw Error("Corrupt or unreadable embedded image");
  }

  const bitsPerPixel = spec.channels * bitDepth;
  const passes = interlace === 1 ? ADAM7_PASSES : [[0, 1, 0, 1]];
  const filterOffsets = [];
  let expectedLen = 0;
  for (const [x0, dx, y0, dy] of passes) {
    if (width <= x0 || height <= y0) continue;
    const passW = Math.ceil((width - x0) / dx);
    const passH = Math.ceil((height - y0) / dy);
    const stride = 1 + Math.ceil((passW * bitsPerPixel) / 8);
    for (let y = 0; y < passH; y++) {
      filterOffsets.push(expectedLen);
      expectedLen += stride;
    }
  }

  let raw;
  try {
    raw = inflateSync(Buffer.concat(idatChunks), {
      maxOutputLength: expectedLen,
    });
  } catch {
    throw Error("Corrupt or unreadable embedded image");
  }
  if (raw.length !== expectedLen) {
    throw Error("Corrupt or unreadable embedded image");
  }
  for (const offset of filterOffsets) {
    if (raw[offset] > 4) {
      throw Error("Corrupt or unreadable embedded image");
    }
  }

  return { width, height };
}

function validateWebpStructure(buffer) {
  if (buffer.length < 20) {
    throw Error("Corrupt or unreadable embedded image");
  }
  const riffSize = buffer.readUInt32LE(4);
  if (riffSize < 12 || riffSize > buffer.length - 8) {
    throw Error("Corrupt or unreadable embedded image");
  }
  const riffEnd = 8 + riffSize;
  let pos = 12;
  let hasBitstream = false;
  let dims = null;

  while (pos < riffEnd) {
    if (pos + 8 > riffEnd) {
      throw Error("Corrupt or unreadable embedded image");
    }
    const chunkId = buffer.toString("ascii", pos, pos + 4);
    const chunkSize = buffer.readUInt32LE(pos + 4);
    const dataStart = pos + 8;
    const dataEnd = dataStart + chunkSize;
    if (chunkSize > riffEnd - dataStart) {
      throw Error("Corrupt or unreadable embedded image");
    }

    if (chunkId === "VP8 ") {
      if (
        chunkSize < 10 ||
        buffer[dataStart + 3] !== 0x9d ||
        buffer[dataStart + 4] !== 0x01 ||
        buffer[dataStart + 5] !== 0x2a
      ) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const frameTag =
        buffer[dataStart] |
        (buffer[dataStart + 1] << 8) |
        (buffer[dataStart + 2] << 16);
      if ((frameTag & 1) !== 0 || 10 + (frameTag >>> 5) > chunkSize) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const w = buffer.readUInt16LE(dataStart + 6) & 0x3fff;
      const h = buffer.readUInt16LE(dataStart + 8) & 0x3fff;
      assertValidDimensions(w, h);
      if (!dims) dims = { width: w, height: h };
      hasBitstream = true;
    } else if (chunkId === "VP8L") {
      if (chunkSize < 5 || buffer[dataStart] !== 0x2f) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const bits = buffer.readUInt32LE(dataStart + 1);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >> 14) & 0x3fff) + 1;
      assertValidDimensions(w, h);
      if (!dims) dims = { width: w, height: h };
      hasBitstream = true;
    } else if (chunkId === "VP8X") {
      if (chunkSize !== 10) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const w =
        (buffer[dataStart + 4] |
          (buffer[dataStart + 5] << 8) |
          (buffer[dataStart + 6] << 16)) +
        1;
      const h =
        (buffer[dataStart + 7] |
          (buffer[dataStart + 8] << 8) |
          (buffer[dataStart + 9] << 16)) +
        1;
      assertValidDimensions(w, h);
      dims = { width: w, height: h };
    } else if (chunkId === "ANMF") {
      if (chunkSize < 24) {
        throw Error("Corrupt or unreadable embedded image");
      }
      let subPos = dataStart + 16;
      let frameHasBitstream = false;
      while (subPos < dataEnd) {
        if (subPos + 8 > dataEnd) {
          throw Error("Corrupt or unreadable embedded image");
        }
        const subId = buffer.toString("ascii", subPos, subPos + 4);
        const subSize = buffer.readUInt32LE(subPos + 4);
        const subDataStart = subPos + 8;
        const subDataEnd = subDataStart + subSize;
        if (subSize > dataEnd - subDataStart) {
          throw Error("Corrupt or unreadable embedded image");
        }
        if (subId === "VP8 " || subId === "VP8L") {
          frameHasBitstream = true;
        }
        const subPad = subSize & 1;
        if (subPad && subDataEnd + 1 > dataEnd) {
          throw Error("Corrupt or unreadable embedded image");
        }
        subPos = subDataEnd + subPad;
      }
      if (!frameHasBitstream || subPos !== dataEnd) {
        throw Error("Corrupt or unreadable embedded image");
      }
      hasBitstream = true;
    }

    const pad = chunkSize & 1;
    if (pad && dataEnd + 1 > riffEnd) {
      throw Error("Corrupt or unreadable embedded image");
    }
    pos = dataEnd + pad;
  }

  if (pos !== riffEnd || !hasBitstream || !dims) {
    throw Error("Corrupt or unreadable embedded image");
  }
  return dims;
}

function validateGifStructure(buffer) {
  if (buffer.length < 14) {
    throw Error("Corrupt or unreadable embedded image");
  }
  const width = buffer.readUInt16LE(6);
  const height = buffer.readUInt16LE(8);
  assertValidDimensions(width, height);

  const packed = buffer[10];
  let pos = 13;
  if (packed & 0x80) {
    pos += 3 * (1 << ((packed & 0x07) + 1));
  }
  if (pos >= buffer.length) {
    throw Error("Corrupt or unreadable embedded image");
  }

  function skipSubBlocks(start) {
    let p = start;
    let totalDataBytes = 0;
    while (true) {
      if (p >= buffer.length) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const blockSize = buffer[p++];
      if (blockSize === 0) {
        return { nextPos: p, totalDataBytes };
      }
      if (p + blockSize > buffer.length) {
        throw Error("Corrupt or unreadable embedded image");
      }
      totalDataBytes += blockSize;
      p += blockSize;
    }
  }

  let hasImage = false;
  let hasTrailer = false;
  while (pos < buffer.length) {
    const intro = buffer[pos++];
    if (intro === 0x3b) {
      hasTrailer = true;
      break;
    }
    if (intro === 0x21) {
      if (pos >= buffer.length) {
        throw Error("Corrupt or unreadable embedded image");
      }
      pos += 1;
      pos = skipSubBlocks(pos).nextPos;
    } else if (intro === 0x2c) {
      if (pos + 9 > buffer.length) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const imgW = buffer.readUInt16LE(pos + 4);
      const imgH = buffer.readUInt16LE(pos + 6);
      const imgPacked = buffer[pos + 8];
      assertValidDimensions(imgW, imgH);
      pos += 9;
      if (imgPacked & 0x80) {
        pos += 3 * (1 << ((imgPacked & 0x07) + 1));
      }
      if (pos >= buffer.length) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const lzwMinCodeSize = buffer[pos++];
      if (lzwMinCodeSize < 2 || lzwMinCodeSize > 8) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const sub = skipSubBlocks(pos);
      if (sub.totalDataBytes === 0) {
        throw Error("Corrupt or unreadable embedded image");
      }
      pos = sub.nextPos;
      hasImage = true;
    } else {
      throw Error("Corrupt or unreadable embedded image");
    }
  }

  if (!hasImage || !hasTrailer) {
    throw Error("Corrupt or unreadable embedded image");
  }
  return { width, height };
}

function validateJpegStructure(buffer) {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw Error("Corrupt or unreadable embedded image");
  }
  let pos = 2;
  let dims = null;
  let hasSof = false;
  let hasSos = false;
  let hasEoi = false;

  while (pos < buffer.length) {
    if (buffer[pos] !== 0xff) {
      throw Error("Corrupt or unreadable embedded image");
    }
    while (pos < buffer.length && buffer[pos] === 0xff) pos += 1;
    if (pos >= buffer.length) {
      throw Error("Corrupt or unreadable embedded image");
    }
    const marker = buffer[pos++];
    if (marker === 0xd9) {
      hasEoi = true;
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    if (marker === 0x00) {
      throw Error("Corrupt or unreadable embedded image");
    }
    if (pos + 2 > buffer.length) {
      throw Error("Corrupt or unreadable embedded image");
    }
    const segLen = buffer.readUInt16BE(pos);
    if (segLen < 2 || pos + segLen > buffer.length) {
      throw Error("Corrupt or unreadable embedded image");
    }
    if (
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf)
    ) {
      if (segLen < 8) {
        throw Error("Corrupt or unreadable embedded image");
      }
      const h = buffer.readUInt16BE(pos + 3);
      const w = buffer.readUInt16BE(pos + 5);
      assertValidDimensions(w, h);
      dims = { width: w, height: h };
      hasSof = true;
    }
    pos += segLen;
    if (marker === 0xda) {
      if (!hasSof) {
        throw Error("Corrupt or unreadable embedded image");
      }
      hasSos = true;
      let foundMarker = false;
      while (pos < buffer.length) {
        if (buffer[pos] !== 0xff) {
          pos += 1;
          continue;
        }
        let nextPos = pos + 1;
        while (nextPos < buffer.length && buffer[nextPos] === 0xff) nextPos += 1;
        if (nextPos >= buffer.length) {
          throw Error("Corrupt or unreadable embedded image");
        }
        const nextMarker = buffer[nextPos];
        if (nextMarker === 0x00 || (nextMarker >= 0xd0 && nextMarker <= 0xd7)) {
          pos = nextPos + 1;
          continue;
        }
        foundMarker = true;
        break;
      }
      if (!foundMarker) {
        throw Error("Corrupt or unreadable embedded image");
      }
    }
  }

  if (!hasSof || !hasSos || !hasEoi || !dims) {
    throw Error("Corrupt or unreadable embedded image");
  }
  return dims;
}

export function parseEmbeddedImageDataUrl(src) {
  if (typeof src !== "string") {
    throw Error(
      "Image layers require an embedded data:image/(png|jpeg|webp|gif);base64,... URL",
    );
  }
  const match = DATA_URL_RE.exec(src);
  if (!match) {
    throw Error(
      "Image layers require an embedded data:image/(png|jpeg|webp|gif);base64,... URL",
    );
  }
  const mimeType = match[1].toLowerCase();
  const b64 = match[2];
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw Error("Unsupported embedded image MIME type: " + mimeType);
  }
  if (b64.length % 4 !== 0) {
    throw Error("Invalid base64 image data");
  }

  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  const approxBytes = (b64.length * 3) / 4 - padding;
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw Error("Embedded image exceeds 1 MB limit");
  }

  const buffer = Buffer.from(b64, "base64");
  if (buffer.length === 0) {
    throw Error("Empty embedded image");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw Error("Embedded image exceeds 1 MB limit");
  }

  const actualMime = detectImageMime(buffer);
  if (actualMime !== mimeType) {
    throw Error(
      "Embedded image bytes do not match declared MIME type: " + mimeType,
    );
  }

  let dims = null;
  if (mimeType === "image/png") {
    dims = validatePngStructure(buffer);
  } else if (mimeType === "image/webp") {
    dims = validateWebpStructure(buffer);
  } else if (mimeType === "image/gif") {
    dims = validateGifStructure(buffer);
  } else if (mimeType === "image/jpeg") {
    dims = validateJpegStructure(buffer);
  }
  if (!dims) {
    throw Error("Corrupt or unreadable embedded image");
  }
  assertValidDimensions(dims.width, dims.height);

  return {
    mimeType,
    buffer,
    bytes: buffer.length,
    width: dims.width,
    height: dims.height,
  };
}

export function decodeEmbeddedImage(src) {
  if (typeof src !== "string") {
    throw Error(
      "Image layers require an embedded data:image/(png|jpeg|webp|gif);base64,... URL",
    );
  }

  const key = cacheKeyForSrc(src);
  if (key && decodeCache.has(key)) {
    const cached = decodeCache.get(key);
    decodeCache.delete(key);
    decodeCache.set(key, cached);
    return cached;
  }

  const parsed = parseEmbeddedImageDataUrl(src);
  const image = new Image();
  image.src = parsed.buffer;

  if (
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    image.width < 1 ||
    image.height < 1
  ) {
    throw Error("Corrupt or unreadable embedded image");
  }
  assertValidDimensions(image.width, image.height);

  const entry = {
    mimeType: parsed.mimeType,
    bytes: parsed.bytes,
    width: image.width,
    height: image.height,
    image,
    verified: false,
  };

  setCachedEntry(key, entry);
  return entry;
}

export async function verifyEmbeddedImage(src) {
  if (typeof src !== "string") {
    throw Error(
      "Image layers require an embedded data:image/(png|jpeg|webp|gif);base64,... URL",
    );
  }

  const key = cacheKeyForSrc(src);
  if (key && decodeCache.has(key)) {
    const cached = decodeCache.get(key);
    if (cached?.verified) {
      decodeCache.delete(key);
      decodeCache.set(key, cached);
      return cached;
    }
  }

  const parsed = parseEmbeddedImageDataUrl(src);
  let image;
  try {
    image = await loadImage(parsed.buffer);
  } catch {
    throw Error("Corrupt or unreadable embedded image");
  }

  if (
    !Number.isFinite(image.width) ||
    !Number.isFinite(image.height) ||
    image.width < 1 ||
    image.height < 1
  ) {
    throw Error("Corrupt or unreadable embedded image");
  }
  assertValidDimensions(image.width, image.height);

  const entry = {
    mimeType: parsed.mimeType,
    bytes: parsed.bytes,
    width: image.width,
    height: image.height,
    image,
    verified: true,
  };

  setCachedEntry(key, entry);
  return entry;
}

export async function readLocalImageAsDataUrl(filePath, baseDir = process.cwd()) {
  if (
    typeof filePath !== "string" ||
    !filePath.trim() ||
    filePath.includes("\0")
  ) {
    throw Error("Provide a valid local image file path");
  }

  const root = resolve(baseDir);
  const realRoot = realpathSync(root);
  const candidate = resolve(root, filePath.trim());
  const rel = relative(root, candidate);
  if (
    !rel ||
    rel === "." ||
    rel === ".." ||
    rel.startsWith(".." + sep) ||
    isAbsolute(rel)
  ) {
    throw Error("Image file must be inside the project directory");
  }

  let realCandidate;
  try {
    realCandidate = realpathSync(candidate);
  } catch (error) {
    if (error?.code === "ENOENT") {
      throw Error("Image file not found: " + filePath);
    }
    throw error;
  }

  const realRel = relative(realRoot, realCandidate);
  if (
    !realRel ||
    realRel === "." ||
    realRel === ".." ||
    realRel.startsWith(".." + sep) ||
    isAbsolute(realRel)
  ) {
    throw Error("Image file must be inside the project directory");
  }

  const st = statSync(realCandidate);
  if (!st.isFile()) {
    throw Error("Image path must be a regular file");
  }
  if (st.size <= 0) {
    throw Error("Image file is empty");
  }
  if (st.size > MAX_IMAGE_BYTES) {
    throw Error("Image file exceeds 1 MB limit");
  }

  const buffer = readFileSync(realCandidate);
  if (buffer.length <= 0) {
    throw Error("Image file is empty");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw Error("Image file exceeds 1 MB limit");
  }

  const mimeType = detectImageMime(buffer);
  if (!mimeType) {
    throw Error("Unsupported image format (use PNG, JPEG, WebP, or GIF)");
  }

  const src = "data:" + mimeType + ";base64," + buffer.toString("base64");
  const decoded = await verifyEmbeddedImage(src);

  return {
    src,
    mimeType: decoded.mimeType,
    bytes: decoded.bytes,
    width: decoded.width,
    height: decoded.height,
  };
}
