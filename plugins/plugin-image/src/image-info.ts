/**
 * Image identity from bytes, without decoding the pixels.
 *
 * The generation path needs three facts before it writes anything: whether the
 * provider really returned an image, which format it is, and how large it is.
 * Trusting the HTTP content type or the file extension is not enough — a
 * gateway that answers `200 text/html` with a login page is a common failure,
 * and writing that page as a `.png` would only surface later, inside a broken
 * PPTX. The magic bytes decide the format; the header decides the dimensions.
 *
 * @module @dsh-app/plugin-image/image-info
 */

/** What the bytes themselves say about one image. */
export interface ImageInfo {
  readonly mime: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'
  readonly width: number
  readonly height: number
}

/**
 * Upper bound on pixels a decoder may allocate.
 *
 * The byte caps on the network and on disk say nothing about decoded memory: a
 * few-kilobyte PNG header can declare 30000×30000, which is 3.6 GB of RGBA. The
 * header already carries the size, so the check happens BEFORE any decode.
 */
export const MAX_DECODE_PIXELS = 50_000_000

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let text = ''
  for (let index = 0; index < length; index += 1) text += String.fromCharCode(bytes[offset + index] ?? 0)
  return text
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)
}

function readUint16LE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset + 1] ?? 0) << 8) | (bytes[offset] ?? 0)
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) << 24) | ((bytes[offset + 1] ?? 0) << 16)
    | ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0)) >>> 0
}

function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset + 3] ?? 0) << 24) | ((bytes[offset + 2] ?? 0) << 16)
    | ((bytes[offset + 1] ?? 0) << 8) | (bytes[offset] ?? 0)) >>> 0
}

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16)) >>> 0
}

/** PNG: IHDR is the first chunk and holds width/height as big-endian u32. */
function pngInfo(bytes: Uint8Array): ImageInfo | undefined {
  if (bytes.length < 24) return undefined
  if (readUint32BE(bytes, 0) !== 0x89504e47 || readUint32BE(bytes, 4) !== 0x0d0a1a0a) return undefined
  if (ascii(bytes, 12, 4) !== 'IHDR') return undefined
  return { mime: 'image/png', width: readUint32BE(bytes, 16), height: readUint32BE(bytes, 20) }
}

/**
 * JPEG: walk the marker segments to the first start-of-frame. The scan stops at
 * SOS (image data) so a large photo costs a few dozen reads, not a full parse.
 */
function jpegInfo(bytes: Uint8Array): ImageInfo | undefined {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined
  let offset = 2
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return undefined
    // Fill bytes: a marker may be preceded by any number of extra 0xFF bytes.
    while (offset + 1 < bytes.length && bytes[offset + 1] === 0xff) offset += 1
    const marker = bytes[offset + 1] ?? 0
    // Standalone markers carry no length.
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2
      continue
    }
    const length = readUint16BE(bytes, offset + 2)
    if (length < 2) return undefined
    // SOF0..SOF15 except DHT (c4), JPG (c8), DAC (cc).
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (isFrame) {
      if (offset + 9 > bytes.length) return undefined
      return { mime: 'image/jpeg', height: readUint16BE(bytes, offset + 5), width: readUint16BE(bytes, offset + 7) }
    }
    offset += 2 + length
  }
  return undefined
}

/** GIF: logical screen descriptor holds width/height as little-endian u16. */
function gifInfo(bytes: Uint8Array): ImageInfo | undefined {
  if (bytes.length < 10) return undefined
  const signature = ascii(bytes, 0, 6)
  if (signature !== 'GIF87a' && signature !== 'GIF89a') return undefined
  return { mime: 'image/gif', width: readUint16LE(bytes, 6), height: readUint16LE(bytes, 8) }
}

/** WebP: RIFF container with VP8 (lossy), VP8L (lossless) or VP8X (extended). */
function webpInfo(bytes: Uint8Array): ImageInfo | undefined {
  if (bytes.length < 30) return undefined
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return undefined
  const chunk = ascii(bytes, 12, 4)
  if (chunk === 'VP8X') {
    return { mime: 'image/webp', width: readUint24LE(bytes, 24) + 1, height: readUint24LE(bytes, 27) + 1 }
  }
  if (chunk === 'VP8 ') {
    return { mime: 'image/webp', width: readUint16LE(bytes, 26) & 0x3fff, height: readUint16LE(bytes, 28) & 0x3fff }
  }
  if (chunk === 'VP8L') {
    const bits = readUint32LE(bytes, 21)
    return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 }
  }
  return undefined
}

/**
 * Identify one image from its leading bytes.
 * @param bytes - the candidate file or response body.
 * @returns format and dimensions, or undefined when the bytes are not a
 *   supported image (the caller reports that instead of writing the file).
 */
export function imageInfo(bytes: Uint8Array): ImageInfo | undefined {
  const info = pngInfo(bytes) ?? jpegInfo(bytes) ?? gifInfo(bytes) ?? webpInfo(bytes)
  if (info === undefined) return undefined
  if (info.width <= 0 || info.height <= 0) return undefined
  return info
}
