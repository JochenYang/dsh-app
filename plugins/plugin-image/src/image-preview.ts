/**
 * A small PNG preview for the settings page's test result.
 *
 * The test call proves the endpoint works; showing the image proves the
 * template points at the image FIELD rather than at a JSON wrapper. The preview
 * is downscaled with nearest-neighbour on purpose: it is evidence, not an
 * asset, and a resampling filter would add cost without telling the user
 * anything more.
 *
 * @module @dsh-app/plugin-image/image-preview
 */

import { decode as decodeJpeg } from 'jpeg-js'
import { PNG } from 'pngjs'
import { imageInfo, MAX_DECODE_PIXELS } from './image-info.ts'

/** Cap on the data URL the settings route returns. */
const MAX_PREVIEW_BYTES = 400 * 1024

function decode(bytes: Uint8Array): { width: number, height: number, data: Uint8Array } | undefined {
  const info = imageInfo(bytes)
  // The preview is optional; an image too large to decode safely simply has no
  // preview, and the test result still reports its dimensions.
  if (info === undefined || info.width * info.height > MAX_DECODE_PIXELS) return undefined
  try {
    if (info?.mime === 'image/png') {
      const png = PNG.sync.read(Buffer.from(bytes))
      return { width: png.width, height: png.height, data: png.data }
    }
    if (info?.mime === 'image/jpeg') {
      const raw = decodeJpeg(Buffer.from(bytes), { useTArray: true, maxResolutionInMP: 50, maxMemoryUsageInMB: 256 })
      return { width: raw.width, height: raw.height, data: raw.data }
    }
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Downscale to a bounded PNG data URL.
 * @param bytes - the generated image.
 * @param maxWidth - preview width cap.
 * @returns a data URL, or undefined when the image cannot be decoded or the
 *   encoded preview would exceed the route's budget.
 */
export function previewDataUrl(bytes: Uint8Array, maxWidth = 320): string | undefined {
  const source = decode(bytes)
  if (source === undefined) return undefined
  // Both axes: an extreme aspect ratio (1×N) would otherwise keep full height
  // and allocate a huge target image for a thumbnail.
  const scale = Math.min(1, maxWidth / source.width, maxWidth / source.height)
  const width = Math.max(1, Math.round(source.width * scale))
  const height = Math.max(1, Math.round(source.height * scale))
  const target = new PNG({ width, height })
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(source.height - 1, Math.floor(y / scale))
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(source.width - 1, Math.floor(x / scale))
      const from = (sourceY * source.width + sourceX) * 4
      const to = (y * width + x) * 4
      target.data[to] = source.data[from] ?? 0
      target.data[to + 1] = source.data[from + 1] ?? 0
      target.data[to + 2] = source.data[from + 2] ?? 0
      target.data[to + 3] = source.data[from + 3] ?? 255
    }
  }
  const encoded = PNG.sync.write(target)
  if (encoded.byteLength > MAX_PREVIEW_BYTES) return undefined
  return `data:image/png;base64,${encoded.toString('base64')}`
}
