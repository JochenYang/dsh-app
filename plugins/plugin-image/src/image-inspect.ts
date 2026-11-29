/**
 * Deterministic inspection of one generated plate.
 *
 * This is the substitute for vision, not a nicety: the model writes native text
 * on top of a generated background, and without seeing the image it needs three
 * facts to do that safely — the field colour, a small palette it can borrow for
 * accents, and which regions are quiet enough to hold text. The numbers come
 * from the pixels, so two runs over one file agree.
 *
 * Sampling is bounded: a 4K plate is read at a stride that keeps the analysis
 * near 250k pixels, which is well under a second and independent of the file's
 * resolution.
 *
 * @module @dsh-app/plugin-image/image-inspect
 */

import { decode as decodeJpeg } from 'jpeg-js'
import { PNG } from 'pngjs'
import { imageInfo, MAX_DECODE_PIXELS } from './image-info.ts'

/** One palette colour and the share of sampled pixels it covers. */
export interface PaletteEntry {
  readonly hex: string
  /** 0..1 over sampled pixels. */
  readonly share: number
}

/** One region quiet enough for text. */
export interface SafeArea {
  readonly column: number
  readonly row: number
  /** Fractions of the image, 0..1. */
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** Suggested text colour on this region. */
  readonly ink: string
  /** WCAG contrast between `ink` and the region's mean colour. */
  readonly contrast: number
  /** 0 = flat, 1 = busy; lower is safer for text. */
  readonly busy: number
}

/** What the inspection returns. */
export interface ImageInspection {
  readonly width: number
  readonly height: number
  /** Dominant corner tone, as the page field. */
  readonly background: string
  /** The higher-contrast of #FFFFFF / #111111 against `background`. */
  readonly suggestedInk: string
  readonly palette: readonly PaletteEntry[]
  readonly grid: { readonly columns: number, readonly rows: number }
  readonly safeAreas: readonly SafeArea[]
}

interface Pixels {
  readonly width: number
  readonly height: number
  readonly data: Uint8Array
}

const COLUMNS = 6
const ROWS = 4
const MAX_SAMPLES = 250_000
const MAX_PALETTE = 8
/** Colours closer than this in RGB distance are one palette entry. */
const MERGE_DISTANCE = 24
/** A cell above this busy score is not offered as a text seat. */
const MAX_SAFE_BUSY = 0.32
const MIN_SAFE_CONTRAST = 4.5

function channel(value: number): number {
  const scaled = value / 255
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
}

function luminance(red: number, green: number, blue: number): number {
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
}

function contrastRatio(first: number, second: number): number {
  const lighter = Math.max(first, second)
  const darker = Math.min(first, second)
  return (lighter + 0.05) / (darker + 0.05)
}

function hex(red: number, green: number, blue: number): string {
  const part = (value: number): string => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')
  return `#${part(red)}${part(green)}${part(blue)}`.toUpperCase()
}

function distance(red: number, green: number, blue: number, other: { r: number, g: number, b: number }): number {
  return Math.hypot(red - other.r, green - other.g, blue - other.b)
}

function decode(bytes: Uint8Array): Pixels {
  const info = imageInfo(bytes)
  if (info === undefined) throw new Error('无法识别图片格式；只支持 PNG/JPEG/GIF/WebP，检查只支持 PNG/JPEG')
  if (info.width * info.height > MAX_DECODE_PIXELS) {
    throw new Error(`图片像素超过解码上限（${String(info.width)}×${String(info.height)}，上限 ${String(MAX_DECODE_PIXELS)} 像素）`)
  }
  try {
    if (info.mime === 'image/png') {
      const png = PNG.sync.read(Buffer.from(bytes))
      return { width: png.width, height: png.height, data: png.data }
    }
    if (info.mime === 'image/jpeg') {
      const decoded = decodeJpeg(Buffer.from(bytes), { useTArray: true, maxResolutionInMP: 50, maxMemoryUsageInMB: 256 })
      return { width: decoded.width, height: decoded.height, data: decoded.data }
    }
  } catch (cause) {
    throw new Error(`图片解码失败：${cause instanceof Error ? cause.message : String(cause)}`)
  }
  throw new Error('检查只支持 PNG 或 JPEG 图片；其他格式可以直接在 PPTD 里引用，但无法给出取色与安全区')
}

function paletteOf(pixels: Pixels, step: number): { palette: PaletteEntry[], total: number } {
  const buckets = new Map<number, { r: number, g: number, b: number, count: number }>()
  let total = 0
  for (let y = 0; y < pixels.height; y += step) {
    for (let x = 0; x < pixels.width; x += step) {
      const offset = (y * pixels.width + x) * 4
      const alpha = pixels.data[offset + 3] ?? 255
      if (alpha < 128) continue
      const red = pixels.data[offset] ?? 0
      const green = pixels.data[offset + 1] ?? 0
      const blue = pixels.data[offset + 2] ?? 0
      const key = ((red >> 4) << 8) | ((green >> 4) << 4) | (blue >> 4)
      const bucket = buckets.get(key)
      if (bucket === undefined) buckets.set(key, { r: red, g: green, b: blue, count: 1 })
      else {
        bucket.r += red
        bucket.g += green
        bucket.b += blue
        bucket.count += 1
      }
      total += 1
    }
  }
  const merged: { r: number, g: number, b: number, count: number }[] = []
  for (const bucket of [...buckets.values()].sort((left, right) => right.count - left.count)) {
    const red = bucket.r / bucket.count
    const green = bucket.g / bucket.count
    const blue = bucket.b / bucket.count
    const near = merged.find(entry => distance(red, green, blue, entry) < MERGE_DISTANCE)
    if (near === undefined) merged.push({ r: red, g: green, b: blue, count: bucket.count })
    else near.count += bucket.count
  }
  const palette = merged
    .sort((left, right) => right.count - left.count)
    .slice(0, MAX_PALETTE)
    .map(entry => ({ hex: hex(entry.r, entry.g, entry.b), share: Math.round((entry.count / Math.max(1, total)) * 1000) / 1000 }))
  return { palette, total }
}

/** Average RGB of one rectangle, sampled at `step`. */
function meanColor(pixels: Pixels, left: number, top: number, right: number, bottom: number, step: number): { r: number, g: number, b: number, count: number } {
  let red = 0
  let green = 0
  let blue = 0
  let count = 0
  for (let y = top; y < bottom; y += step) {
    for (let x = left; x < right; x += step) {
      const offset = (y * pixels.width + x) * 4
      red += pixels.data[offset] ?? 0
      green += pixels.data[offset + 1] ?? 0
      blue += pixels.data[offset + 2] ?? 0
      count += 1
    }
  }
  return { r: red / Math.max(1, count), g: green / Math.max(1, count), b: blue / Math.max(1, count), count }
}

function inspectPixels(pixels: Pixels): ImageInspection {
  const step = Math.max(1, Math.ceil(Math.sqrt((pixels.width * pixels.height) / MAX_SAMPLES)))
  const { palette } = paletteOf(pixels, step)

  // The corner average is the page field: a plate's edges are what a full-bleed
  // background will read as, even when the centre holds a subject.
  const marginX = Math.max(1, Math.floor(pixels.width * 0.08))
  const marginY = Math.max(1, Math.floor(pixels.height * 0.08))
  const corners = [
    meanColor(pixels, 0, 0, marginX, marginY, step),
    meanColor(pixels, pixels.width - marginX, 0, pixels.width, marginY, step),
    meanColor(pixels, 0, pixels.height - marginY, marginX, pixels.height, step),
    meanColor(pixels, pixels.width - marginX, pixels.height - marginY, pixels.width, pixels.height, step),
  ]
  const background = hex(
    corners.reduce((sum, corner) => sum + corner.r, 0) / corners.length,
    corners.reduce((sum, corner) => sum + corner.g, 0) / corners.length,
    corners.reduce((sum, corner) => sum + corner.b, 0) / corners.length,
  )
  const backgroundLuminance = luminance(
    Number.parseInt(background.slice(1, 3), 16),
    Number.parseInt(background.slice(3, 5), 16),
    Number.parseInt(background.slice(5, 7), 16),
  )
  const suggestedInk = contrastRatio(backgroundLuminance, 1) >= contrastRatio(backgroundLuminance, 0.0055)
    ? '#FFFFFF'
    : '#111111'

  const cellWidth = pixels.width / COLUMNS
  const cellHeight = pixels.height / ROWS
  const cells: { column: number, row: number, busy: number, ink: string, contrast: number, mean: { r: number, g: number, b: number } }[] = []
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const left = Math.floor(column * cellWidth)
      const right = Math.min(pixels.width, Math.floor((column + 1) * cellWidth))
      const top = Math.floor(row * cellHeight)
      const bottom = Math.min(pixels.height, Math.floor((row + 1) * cellHeight))
      const mean = meanColor(pixels, left, top, right, bottom, step)
      let sum = 0
      let squared = 0
      let edges = 0
      let samples = 0
      for (let y = top; y < bottom; y += step) {
        for (let x = left; x < right; x += step) {
          const offset = (y * pixels.width + x) * 4
          const value = luminance(pixels.data[offset] ?? 0, pixels.data[offset + 1] ?? 0, pixels.data[offset + 2] ?? 0)
          sum += value
          squared += value * value
          samples += 1
          const nextX = Math.min(right - 1, x + step)
          const nextY = Math.min(bottom - 1, y + step)
          const offsetX = (y * pixels.width + nextX) * 4
          const offsetY = (nextY * pixels.width + x) * 4
          const valueX = luminance(pixels.data[offsetX] ?? 0, pixels.data[offsetX + 1] ?? 0, pixels.data[offsetX + 2] ?? 0)
          const valueY = luminance(pixels.data[offsetY] ?? 0, pixels.data[offsetY + 1] ?? 0, pixels.data[offsetY + 2] ?? 0)
          edges += Math.abs(value - valueX) + Math.abs(value - valueY)
        }
      }
      const meanLuminance = sum / Math.max(1, samples)
      const variance = squared / Math.max(1, samples) - meanLuminance * meanLuminance
      const edgeDensity = edges / Math.max(1, samples * 2)
      const busy = Math.min(1, Math.max(0, Math.sqrt(Math.max(0, variance)) * 1.6 + edgeDensity * 2.0))
      const ink = meanLuminance > 0.55 ? '#111111' : '#FFFFFF'
      const inkLuminance = ink === '#FFFFFF' ? 1 : luminance(0x11, 0x11, 0x11)
      const contrast = contrastRatio(inkLuminance, luminance(mean.r, mean.g, mean.b))
      cells.push({ column, row, busy, ink, contrast, mean })
    }
  }

  const safeAreas = cells
    .filter(cell => cell.busy <= MAX_SAFE_BUSY && cell.contrast >= MIN_SAFE_CONTRAST)
    .sort((left, right) => left.busy - right.busy)
    .slice(0, 8)
    .map(cell => ({
      column: cell.column,
      row: cell.row,
      x: Math.round((cell.column / COLUMNS) * 10_000) / 10_000,
      y: Math.round((cell.row / ROWS) * 10_000) / 10_000,
      width: Math.round((1 / COLUMNS) * 10_000) / 10_000,
      height: Math.round((1 / ROWS) * 10_000) / 10_000,
      ink: cell.ink,
      contrast: Math.round(cell.contrast * 10) / 10,
      busy: Math.round(cell.busy * 1000) / 1000,
    }))

  return {
    width: pixels.width,
    height: pixels.height,
    background,
    suggestedInk,
    palette,
    grid: { columns: COLUMNS, rows: ROWS },
    safeAreas,
  }
}

/**
 * Inspect one PNG or JPEG.
 * @param bytes - the image file's bytes.
 * @returns field colour, palette and quiet regions.
 */
export function inspectImage(bytes: Uint8Array): ImageInspection {
  return inspectPixels(decode(bytes))
}
