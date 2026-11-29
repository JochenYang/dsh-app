/**
 * The image tools end to end, against a local endpoint and a real workspace:
 * profile selection, path confinement, the extension correction, the overwrite
 * guard, the size override and the inspection a consumer uses.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { Context } from '@deepseek-ai/cordis'
import { PNG } from 'pngjs'
import { defaultImageTemplate } from '../src/image-config.ts'
import { registerImageTools } from '../src/image-tools.ts'
import { ImageStore } from '../src/image-store.ts'

function samplePng(width = 8, height = 4): Uint8Array {
  const png = new PNG({ width, height })
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      png.data[offset] = 0x10
      png.data[offset + 1] = 0x18
      png.data[offset + 2] = 0x20
      png.data[offset + 3] = 255
    }
  }
  return new Uint8Array(PNG.sync.write(png))
}

const PNG_BYTES = samplePng()
const captured: { body?: string } = {}

let server: Server
let base = ''

server = createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', () => {
    captured.body = Buffer.concat(chunks).toString('utf8')
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ b64_json: Buffer.from(PNG_BYTES).toString('base64') }] }))
  })
})
await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve) })
base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

after(() => {
  server.closeAllConnections()
  server.close()
})

interface CapturedTool {
  readonly name: string
  readonly execute: (args: Record<string, unknown>, exec: unknown) => Promise<Record<string, unknown>>
}

function captureContext(definitions: CapturedTool[]): Context {
  return {
    tools: {
      register: (definition: unknown) => {
        definitions.push(definition as CapturedTool)
        return () => undefined
      },
    },
  } as unknown as Context
}

async function setup(): Promise<{
  run: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>
  workspace: string
  store: ImageStore
}> {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-tools-home-'))
  const workspace = mkdtempSync(join(os.tmpdir(), 'ppt-image-tools-ws-'))
  const store = new ImageStore(home)
  store.load()
  const template = { ...defaultImageTemplate(), url: `${base}/generate` }
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [
      { id: 'p1', name: 'Main', model: 'test-model', apiKey: 'sk-test', template },
      { id: 'p2', name: 'Alt', model: 'alt-model', apiKey: 'sk-alt', template },
    ],
  })
  const definitions: CapturedTool[] = []
  registerImageTools(captureContext(definitions), store)
  const exec = { agent: { session: { header: { cwd: workspace } } } }
  return {
    workspace,
    store,
    run: async (name, args) => {
      const definition = definitions.find(entry => entry.name === name)
      assert.ok(definition, `tool ${name} is registered`)
      return await definition.execute(args, exec)
    },
  }
}

test('tools: status lists every profile and marks the default, without keys', async () => {
  const { run } = await setup()
  const result = await run('image_status', {})
  assert.equal(result.configured, true)
  assert.equal(result.defaultProfileId, 'p1')
  const profiles = result.profiles as {
    id: string
    name: string
    model: string
    default: boolean
    ready: boolean
    ratios: string[]
    endpoint: string
  }[]
  assert.equal(profiles.length, 2)
  assert.equal(profiles[0]?.id, 'p1')
  assert.equal(profiles[0]?.model, 'test-model')
  assert.equal(profiles[0]?.default, true)
  assert.equal(profiles[0]?.ready, true)
  assert.equal(profiles[1]?.default, false)
  assert.equal(profiles[1]?.ready, true)
  assert.ok(Array.isArray(profiles[0]?.ratios))
  assert.equal('apiKey' in (profiles[0] ?? {}), false)
})

test('tools: generate uses the default profile', async () => {
  const { run, workspace } = await setup()
  const result = await run('image_generate', {
    prompt: 'a quiet plate',
    ratio: '16:9',
    output: 'assets/bg.png',
  })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  assert.equal(result.path, 'assets/bg.png')
  assert.equal(result.width, 8)
  assert.equal(result.height, 4)
  const written = readFileSync(join(workspace, 'assets', 'bg.png'))
  assert.deepEqual(new Uint8Array(written), PNG_BYTES)
  const body = JSON.parse(captured.body ?? '{}') as Record<string, unknown>
  assert.equal(body.model, 'test-model')
})

test('tools: a named profile is used instead of the default', async () => {
  const { run } = await setup()
  const result = await run('image_generate', {
    prompt: 'an alt plate',
    output: 'alt.png',
    profile: 'p2',
  })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  const body = JSON.parse(captured.body ?? '{}') as Record<string, unknown>
  assert.equal(body.model, 'alt-model')
})

test('tools: an unknown profile names the available ids', async () => {
  const { run } = await setup()
  const result = await run('image_generate', { prompt: 'p', output: 'x.png', profile: 'nope' })
  assert.equal(result.status, 'error')
  assert.match(String(result.error), /p1/u)
  assert.match(String(result.error), /p2/u)
})

test('tools: an explicit size token overrides the ratio mapping', async () => {
  const { run } = await setup()
  const result = await run('image_generate', {
    prompt: 'an icon',
    size: '640x640',
    output: 'icon.png',
  })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  const body = JSON.parse(captured.body ?? '{}') as Record<string, unknown>
  assert.equal(body.size, '640x640')
})

test('tools: an existing output is kept unless overwrite is explicit', async () => {
  const { run } = await setup()
  const args = { prompt: 'p', ratio: '16:9', output: 'assets/bg.png' }
  await run('image_generate', args)
  const refused = await run('image_generate', args)
  assert.equal(refused.status, 'error')
  assert.match(String(refused.error), /overwrite/u)
  const allowed = await run('image_generate', { ...args, overwrite: true })
  assert.equal(allowed.status, 'ok')
})

test('tools: an extension that contradicts the returned format is corrected, not charged twice', async () => {
  const { run, workspace } = await setup()
  const result = await run('image_generate', { prompt: 'p', ratio: '16:9', output: 'assets/bg.jpg' })
  assert.equal(result.status, 'ok', JSON.stringify(result))
  assert.equal(result.path, 'assets/bg.png')
  assert.match(String(result.warning), /\.jpg/u)
  assert.ok(readFileSync(join(workspace, 'assets', 'bg.png')).byteLength > 0)
})

test('tools: a path that leaves the workspace is refused', async () => {
  const { run } = await setup()
  const result = await run('image_generate', { prompt: 'p', ratio: '16:9', output: '../outside.png' })
  assert.equal(result.status, 'error')
  assert.match(String(result.error), /越出/u)
})

test('tools: inspect answers the field, palette and safe areas of a written image', async () => {
  const { run } = await setup()
  await run('image_generate', { prompt: 'p', ratio: '16:9', output: 'bg.png' })
  const result = await run('image_inspect', { src: 'bg.png' })
  assert.equal(result.width, 8)
  assert.equal(result.height, 4)
  assert.equal(result.background, '#101820')
  assert.ok(Array.isArray(result.palette))
  assert.ok(Array.isArray(result.safeAreas))
})

test('tools: status is explicit when the default profile is not configured', async () => {
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-tools-home-'))
  const store = new ImageStore(home)
  store.load()
  const definitions: CapturedTool[] = []
  registerImageTools(captureContext(definitions), store)
  const status = definitions.find(entry => entry.name === 'image_status')
  assert.ok(status)
  const result = await status.execute({}, {})
  assert.equal(result.configured, false)
  assert.match(String(result.reason), /模型 ID/u)
  const profiles = result.profiles as { id: string, default: boolean }[]
  assert.equal(profiles[0]?.default, true)
})
