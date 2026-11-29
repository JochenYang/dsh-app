/**
 * The settings-test preview: bounded on BOTH axes, so an extreme aspect ratio
 * cannot allocate a huge target image for a thumbnail.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PNG } from 'pngjs'
import { previewDataUrl } from '../src/image-preview.ts'

function sample(width: number, height: number): Uint8Array {
  const png = new PNG({ width, height })
  png.data.fill(200)
  for (let index = 3; index < png.data.length; index += 4) png.data[index] = 255
  return new Uint8Array(PNG.sync.write(png))
}

function decode(dataUrl: string): PNG {
  const payload = dataUrl.slice('data:image/png;base64,'.length)
  return PNG.sync.read(Buffer.from(payload, 'base64'))
}

test('preview: a wide image is capped at the preview width', () => {
  const dataUrl = previewDataUrl(sample(640, 480), 320)
  assert.ok(dataUrl !== undefined)
  const png = decode(dataUrl)
  assert.equal(png.width, 320)
  assert.equal(png.height, 240)
})

test('preview: a tall narrow image is capped on the height too', () => {
  const dataUrl = previewDataUrl(sample(1, 400), 320)
  assert.ok(dataUrl !== undefined)
  const png = decode(dataUrl)
  assert.equal(png.width, 1)
  assert.equal(png.height, 320)
})
