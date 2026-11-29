/**
 * Image identity from bytes: the magic decides the format, the header decides
 * the dimensions, and a payload with no recognizable header is refused. The
 * JPEG fill-byte case is the one that already broke a scanner: a marker may be
 * preceded by any number of extra 0xFF bytes.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { imageInfo } from '../src/image-info.ts'

function writeU32BE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = (value >>> 24) & 0xff
  target[offset + 1] = (value >>> 16) & 0xff
  target[offset + 2] = (value >>> 8) & 0xff
  target[offset + 3] = value & 0xff
}

function writeU24LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff
  target[offset + 1] = (value >>> 8) & 0xff
  target[offset + 2] = (value >>> 16) & 0xff
}

function writeU32LE(target: Uint8Array, offset: number, value: number): void {
  target[offset] = value & 0xff
  target[offset + 1] = (value >>> 8) & 0xff
  target[offset + 2] = (value >>> 16) & 0xff
  target[offset + 3] = (value >>> 24) & 0xff
}

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d], 8)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  writeU32BE(bytes, 16, width)
  writeU32BE(bytes, 20, height)
  return bytes
}

function jpegHeader(width: number, height: number, fillBytes = 0): Uint8Array {
  const bytes = new Uint8Array(11 + fillBytes)
  bytes[0] = 0xff
  bytes[1] = 0xd8
  let offset = 2
  for (let index = 0; index < fillBytes; index += 1) bytes[offset + index] = 0xff
  offset += fillBytes
  bytes[offset] = 0xff
  bytes[offset + 1] = 0xc0
  bytes[offset + 2] = 0x00
  bytes[offset + 3] = 0x11
  bytes[offset + 4] = 0x08
  bytes[offset + 5] = (height >>> 8) & 0xff
  bytes[offset + 6] = height & 0xff
  bytes[offset + 7] = (width >>> 8) & 0xff
  bytes[offset + 8] = width & 0xff
  return bytes
}

function gifHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(10)
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0)
  bytes[6] = width & 0xff
  bytes[7] = (width >>> 8) & 0xff
  bytes[8] = height & 0xff
  bytes[9] = (height >>> 8) & 0xff
  return bytes
}

function webpVp8x(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x58], 12)
  writeU24LE(bytes, 24, width - 1)
  writeU24LE(bytes, 27, height - 1)
  return bytes
}

function webpVp8l(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30)
  bytes.set([0x52, 0x49, 0x46, 0x46], 0)
  bytes.set([0x57, 0x45, 0x42, 0x50], 8)
  bytes.set([0x56, 0x50, 0x38, 0x4c], 12)
  bytes[20] = 0x2f
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
  writeU32LE(bytes, 21, bits)
  return bytes
}

test('image info: PNG IHDR', () => {
  assert.deepEqual(imageInfo(pngHeader(1536, 864)), { mime: 'image/png', width: 1536, height: 864 })
})

test('image info: JPEG SOF', () => {
  assert.deepEqual(imageInfo(jpegHeader(1024, 1536)), { mime: 'image/jpeg', width: 1024, height: 1536 })
})

test('image info: JPEG with fill bytes before the marker', () => {
  assert.deepEqual(imageInfo(jpegHeader(32, 16, 3)), { mime: 'image/jpeg', width: 32, height: 16 })
})

test('image info: GIF logical screen', () => {
  assert.deepEqual(imageInfo(gifHeader(1080, 1440)), { mime: 'image/gif', width: 1080, height: 1440 })
})

test('image info: WebP extended and lossless headers', () => {
  assert.deepEqual(imageInfo(webpVp8x(1920, 1080)), { mime: 'image/webp', width: 1920, height: 1080 })
  assert.deepEqual(imageInfo(webpVp8l(800, 600)), { mime: 'image/webp', width: 800, height: 600 })
})

test('image info: unknown bytes are refused', () => {
  assert.equal(imageInfo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), undefined)
  assert.equal(imageInfo(new Uint8Array(0)), undefined)
})
