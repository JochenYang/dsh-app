/**
 * The settings form's split/merge round-trip: the URL is a field, the rest is
 * the advanced JSON, and putting them back together must reproduce the stored
 * template exactly — with the visible URL winning over a stray one typed into
 * the JSON.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ImageTemplateView } from '../src/client/image-api.ts'
import { mergeTemplate, splitTemplate } from '../src/client/image-template-view.ts'

const TEMPLATE: ImageTemplateView = {
  url: 'https://example.test/v1/images',
  headers: { Authorization: 'Bearer $KEY', 'Content-Type': 'application/json' },
  body: { model: '$MODEL', prompt: '$PROMPT', size: '$SIZE' },
  response: { path: 'data[0].b64_json', encoding: 'base64' },
  sizes: { '16:9': '1536x1024' },
  timeoutMs: 30_000,
}

test('template view: split removes the URL and keeps every other part', () => {
  const { url, rest } = splitTemplate(TEMPLATE)
  assert.equal(url, TEMPLATE.url)
  const parsed = JSON.parse(rest) as Record<string, unknown>
  assert.equal('url' in parsed, false)
  assert.deepEqual(parsed.headers, TEMPLATE.headers)
  assert.deepEqual(parsed.body, TEMPLATE.body)
  assert.deepEqual(parsed.response, TEMPLATE.response)
  assert.deepEqual(parsed.sizes, TEMPLATE.sizes)
  assert.equal(parsed.timeoutMs, 30_000)
})

test('template view: merge round-trips the stored template', () => {
  const { url, rest } = splitTemplate(TEMPLATE)
  assert.deepEqual(mergeTemplate(url, JSON.parse(rest)), TEMPLATE)
})

test('template view: the URL field wins over a stray url in the advanced JSON', () => {
  const merged = mergeTemplate('https://field.test/x', { url: 'https://stray.test/y', body: {} })
  assert.equal(merged.url, 'https://field.test/x')
})
