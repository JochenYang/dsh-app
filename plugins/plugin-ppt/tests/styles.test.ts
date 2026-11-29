/**
 * The art-style catalog: five valid directions, each with the fields the picker
 * and the prompt depend on, plus the validation rules that keep a malformed
 * direction out of the image model's prompt.
 *
 * @module @dsh-app/plugin-ppt/tests/styles
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allStyles, styleById, styleByIdSync, styleCoverBytes, styleView, validateArtStyle } from '../src/styles.ts'
import { allTemplates } from '../src/templates.ts'

const HEX = /^#[0-9a-f]{6}$/u

test('styles: five bundled directions, ordered and uniquely identified', async () => {
  const styles = await allStyles()
  assert.equal(styles.length, 5)
  assert.deepEqual(styles.map(style => style.id), [
    'anime-cel',
    'cinematic-still',
    'clay-render',
    'collage-editorial',
    'blueprint-dark',
  ])
  assert.deepEqual(styles.map(style => style.order), [1, 2, 3, 4, 5])
  const ids = new Set(styles.map(style => style.id))
  assert.equal(ids.size, styles.length)
})

test('styles: every direction carries a complete, image-ready definition', async () => {
  for (const style of await allStyles()) {
    assert.ok(style.version === 1)
    assert.ok(style.name.length > 0 && style.nameEn.length > 0, `${style.id} has both names`)
    assert.ok(style.description.length > 10, `${style.id} describes the look`)
    assert.ok(style.styleDna.length >= 3, `${style.id} carries a usable DNA`)
    assert.ok(style.styleDna.every(line => line.length > 0))
    assert.ok(style.platePrompt.includes('{subject}'), `${style.id} has the subject slot`)
    assert.match(style.platePrompt, /no text/iu, `${style.id} keeps the no-text rule in the prompt`)
    for (const slot of ['background', 'text', 'accent', 'surface', 'secondary', 'muted'] as const) {
      assert.match(style.palette[slot], HEX, `${style.id} palette.${slot}`)
    }
    assert.ok(style.recommendedTemplates.length > 0, `${style.id} names layout templates`)
  }
})

test('styles: every recommended layout exists in the template catalog', async () => {
  const templates = new Set((await allTemplates()).map(entry => entry.meta.id))
  for (const style of await allStyles()) {
    for (const id of style.recommendedTemplates) {
      assert.ok(templates.has(id), `${style.id} recommends an existing template: ${id}`)
    }
  }
})

test('styles: every card ships a bounded JPEG cover', async () => {
  // The cover is a specimen rendered by scripts/generate-style-covers.mjs; without
  // it the style still works, but the template grid would show an unstyled fallback.
  for (const style of await allStyles()) {
    const bytes = await styleCoverBytes(style)
    assert.ok(bytes !== undefined, `${style.id} ships a cover`)
    assert.equal(bytes.subarray(0, 2).toString('hex'), 'ffd8', `${style.id} cover is JPEG`)
    assert.ok(bytes.byteLength <= 200 * 1024, `${style.id} cover stays under the picker cap`)
  }
})

test('styles: lookup works after the catalog is warm, and the picker view stays lean', async () => {
  const style = await styleById('anime-cel')
  assert.ok(style !== undefined)
  assert.equal(styleByIdSync('anime-cel')?.name, style.name)
  assert.equal(styleByIdSync('nope'), undefined)
  const view = styleView(style)
  assert.equal(view.id, 'anime-cel')
  assert.ok(!('platePrompt' in view), 'the plate prompt stays on the host')
  assert.ok(!('styleDna' in view), 'the DNA stays on the host')
})

test('styles: validation refuses the shapes that would reach an image model broken', () => {
  const base = {
    version: 1,
    order: 1,
    id: 'test-style',
    name: '测试',
    nameEn: 'Test',
    description: '一个用于测试的风格。',
    styleDna: ['画面媒介：测试'],
    platePrompt: 'A test illustration of {subject}, no text',
    palette: {
      background: 'F7F1E6',
      text: '1E1B18',
      accent: 'C2411F',
      surface: 'EFE4D2',
      secondary: '5E554C',
      muted: '857B70',
    },
    recommendedTemplates: ['dsh-blue-professional'],
  }
  assert.ok('style' in validateArtStyle(base))
  const cases: [string, unknown][] = [
    ['version', { ...base, version: 2 }],
    ['id', { ...base, id: 'Bad Id' }],
    ['order', { ...base, order: 0 }],
    ['empty name', { ...base, name: '  ' }],
    ['bidi name', { ...base, name: 'A\u202eB' }],
    ['no subject', { ...base, platePrompt: 'A test illustration' }],
    ['short prompt', { ...base, platePrompt: '{subject}' }],
    ['bad palette', { ...base, palette: { ...base.palette, accent: 'red' } }],
    ['empty DNA', { ...base, styleDna: [] }],
    ['bad template id', { ...base, recommendedTemplates: ['not-a-template'] }],
    ['not an object', 'style'],
  ]
  for (const [label, value] of cases) {
    assert.ok('problem' in validateArtStyle(value), `${label} is refused`)
  }
})
