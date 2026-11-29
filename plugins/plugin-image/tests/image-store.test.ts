/**
 * The image-config store: a missing file is the first-run case, an invalid one
 * degrades with a log line instead of taking the settings page down, a v1 file
 * migrates to one default profile, and a save is a full atomic file the next
 * load reads back.
 */
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { defaultImageTemplate, ImageConfigError } from '../src/image-config.ts'
import { ImageStore } from '../src/image-store.ts'

function storeIn(home: string): { store: ImageStore, warnings: string[] } {
  const warnings: string[] = []
  const store = new ImageStore(home, { warn: message => { warnings.push(message) } })
  return { store, warnings }
}

const VALID = {
  version: 2,
  defaultProfileId: 'p1',
  profiles: [
    { id: 'p1', name: 'A', model: 'm', apiKey: 'k', template: defaultImageTemplate() },
    { id: 'p2', name: 'B', model: 'm2', apiKey: '$ENV:KEY2', template: defaultImageTemplate() },
  ],
}

test('store: a missing file loads the default single profile', () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const { store } = storeIn(home)
  store.load()
  assert.equal(store.get().version, 2)
  assert.equal(store.get().profiles.length, 1)
  assert.equal(store.get().profiles[0]?.model, '')
})

test('store: a save is readable by the next load', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const first = storeIn(home)
  await first.store.save(VALID)
  assert.ok(readFileSync(first.store.filePath, 'utf8').includes('"model": "m"'))
  const second = storeIn(home)
  second.store.load()
  assert.equal(second.store.get().profiles.length, 2)
  assert.equal(second.store.get().defaultProfileId, 'p1')
  assert.equal(second.store.get().profiles[1]?.apiKey, '$ENV:KEY2')
})

test('store: an invalid body is refused, not written', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const { store } = storeIn(home)
  await assert.rejects(store.save({ ...VALID, profiles: [] }), ImageConfigError)
  assert.equal(store.get().profiles.length, 1)
})

test('store: a corrupt file degrades to the defaults with one warning', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const { store, warnings } = storeIn(home)
  await store.save(VALID)
  writeFileSync(store.filePath, '{ not json', 'utf8')
  store.load()
  assert.equal(store.get().profiles.length, 1)
  assert.equal(warnings.length, 1)
  // The defaults are a VIEW, not a replacement: saving over the corrupt file
  // would destroy whatever profiles it still held (keys included).
  await assert.rejects(store.save(VALID), /不可读/u)
})

test('store: a parsed file that fails validation is not overwritten either', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const { store } = storeIn(home)
  await store.save(VALID)
  const broken = JSON.stringify({ version: 2, defaultProfileId: 'gone', profiles: [] })
  writeFileSync(store.filePath, broken, 'utf8')
  store.load()
  assert.equal(store.get().profiles.length, 1, 'the view falls back')
  await assert.rejects(store.save(VALID), /不可读/u)
  assert.equal(readFileSync(store.filePath, 'utf8'), broken, 'the original bytes stay in place')
})

test('store: a version-1 file migrates to one default profile', () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const dir = join(home, 'storages', 'dsh-app-plugin-image')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'image.json'), JSON.stringify({
    version: 1,
    model: 'old-model',
    apiKey: 'old-key',
    template: defaultImageTemplate(),
  }), 'utf8')
  const { store } = storeIn(home)
  store.load()
  assert.equal(store.get().version, 2)
  assert.equal(store.get().profiles.length, 1)
  assert.equal(store.get().profiles[0]?.name, '默认')
  assert.equal(store.get().profiles[0]?.model, 'old-model')
})

test('store: the presentation plugin\'s file is read until the first save', () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-store-'))
  const dir = join(home, 'storages', 'dsh-app-plugin-ppt')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'image.json'), JSON.stringify({
    version: 1,
    model: 'legacy-model',
    apiKey: 'legacy-key',
    template: defaultImageTemplate(),
  }), 'utf8')
  const { store, warnings } = storeIn(home)
  store.load()
  assert.equal(store.get().profiles[0]?.model, 'legacy-model')
  assert.equal(warnings.length, 1)
})
