/**
 * Plate inspection: the numbers a text-only model needs before it writes native
 * text on a generated background. A synthetic plate with a known field and a
 * known subject pins the field colour, the palette and the quiet regions; a
 * checkerboard pins the busy score.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PNG } from 'pngjs'
import { inspectImage } from '../src/image-inspect.ts'

interface Rgb {
  readonly r: number
  readonly g: number
  readonly b: number
}

function plate(width: number, height: number, paint: (x: number, y: number) => Rgb): Uint8Array {
  const png = new PNG({ width, height })
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const { r, g, b } = paint(x, y)
      png.data[offset] = r
      png.data[offset + 1] = g
      png.data[offset + 2] = b
      png.data[offset + 3] = 255
    }
  }
  return new Uint8Array(PNG.sync.write(png))
}

const DARK: Rgb = { r: 0x10, g: 0x18, b: 0x20 }
const LIGHT: Rgb = { r: 0xe8, g: 0xe8, b: 0xe8 }

test('inspect: a dark field with a light subject reports the field, both tones and quiet seats', () => {
  const bytes = plate(120, 80, (x, y) => (
    x >= 30 && x < 90 && y >= 20 && y < 60 ? LIGHT : DARK
  ))
  const result = inspectImage(bytes)
  assert.equal(result.width, 120)
  assert.equal(result.height, 80)
  assert.equal(result.background, '#101820')
  assert.equal(result.suggestedInk, '#FFFFFF')
  assert.ok(result.palette.length >= 2)
  assert.equal(result.palette[0]?.hex, '#101820')
  assert.ok((result.palette[0]?.share ?? 0) > 0.5)
  assert.ok(result.palette.some(entry => entry.hex === '#E8E8E8'))
  assert.ok(result.safeAreas.length > 0)
  for (const area of result.safeAreas) {
    assert.ok(area.contrast >= 4.5, `${area.ink} on a cell needs 4.5:1, got ${String(area.contrast)}`)
    assert.ok(area.busy <= 0.32)
    assert.ok(area.x >= 0 && area.x < 1 && area.y >= 0 && area.y < 1)
  }
})

test('inspect: a checkerboard has no quiet seat, so no safe area is offered', () => {
  const bytes = plate(120, 80, (x, y) => ((Math.floor(x / 6) + Math.floor(y / 6)) % 2 === 0 ? DARK : LIGHT))
  const result = inspectImage(bytes)
  assert.equal(result.safeAreas.length, 0)
})

test('inspect: an unsupported format is refused with the supported list', () => {
  const gif = new Uint8Array(20)
  gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0) // GIF89a
  gif[6] = 1
  gif[8] = 1
  assert.throws(() => inspectImage(gif), /只支持 PNG 或 JPEG/u)
})
