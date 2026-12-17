import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Image } from "@napi-rs/canvas";

export const MAX_IMAGE_BYTES = 1024 * 1024;
export const MAX_DOC_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;
export const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);

const DATA_URL_RE =
  /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i;
const MAX_CACHE_ENTRIES = 16;
const decodeCache = new Map();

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
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_DIMENSION ||
    height > MAX_IMAGE_DIMENSION
  ) {
    throw Error("Embedded image dimensions must be 1–4096 px per side");
  }
  let pos = 8;
  let hasIdat = false;
  let hasIend = false;
  while (pos + 12 <= buffer.length) {
    const chunkLen = buffer.readUInt32BE(pos);
    const chunkType = buffer.toString("ascii", pos + 4, pos + 8);
    const nextPos = pos + 12 + chunkLen;
    if (chunkLen > buffer.length || nextPos > buffer.length) {
      throw Error("Corrupt or unreadable embedded image");
    }
    if (chunkType === "IDAT") hasIdat = true;
    if (chunkType === "IEND") {
      hasIend = true;
      break;
    }
    pos = nextPos;
  }
  if (!hasIdat || !hasIend) {
    throw Error("Corrupt or unreadable embedded image");
  }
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

  if (mimeType === "image/png") {
    validatePngStructure(buffer);
  }

  const dims = readHeaderDimensions(buffer, mimeType);
  if (!dims) {
    throw Error("Corrupt or unreadable embedded image");
  }
  if (
    dims.width < 1 ||
    dims.height < 1 ||
    dims.width > MAX_IMAGE_DIMENSION ||
    dims.height > MAX_IMAGE_DIMENSION
  ) {
    throw Error("Embedded image dimensions must be 1–4096 px per side");
  }

  return { mimeType, buffer, bytes: buffer.length };
}

export function decodeEmbeddedImage(src) {
  if (typeof src !== "string") {
    throw Error(
      "Image layers require an embedded data:image/(png|jpeg|webp|gif);base64,... URL",
    );
  }

  const key =
    src.length <= MAX_IMAGE_BYTES * 2
      ? createHash("sha256").update(src).digest("hex")
      : null;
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
  if (
    image.width > MAX_IMAGE_DIMENSION ||
    image.height > MAX_IMAGE_DIMENSION
  ) {
    throw Error("Embedded image dimensions must be 1–4096 px per side");
  }

  const entry = {
    mimeType: parsed.mimeType,
    bytes: parsed.bytes,
    width: image.width,
    height: image.height,
    image,
  };

  if (key) {
    if (decodeCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = decodeCache.keys().next().value;
      if (oldestKey !== undefined) decodeCache.delete(oldestKey);
    }
    decodeCache.set(key, entry);
  }

  return entry;
}

export function readLocalImageAsDataUrl(filePath, baseDir = process.cwd()) {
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
  const decoded = decodeEmbeddedImage(src);

  return {
    src,
    mimeType: decoded.mimeType,
    bytes: decoded.bytes,
    width: decoded.width,
    height: decoded.height,
  };
}
