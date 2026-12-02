/**
 * The settings routes: keys never ride a response (GET reports only shapes),
 * a blank literal draft keeps that profile's stored key, removed profiles drop
 * theirs, a configuration problem is a 400 rather than a provider fault, and
 * the test route refuses to send a stored key or an environment reference to a
 * new host or a brand-new profile id.
 */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import type { HostConnectionFetch } from '@deepseek-ai/dsh-client-connection'
import { defaultImageTemplate } from '../src/image-config.ts'
import { registerImageRoutes } from '../src/image-routes.ts'
import { ImageStore } from '../src/image-store.ts'

/** A valid 1×1 PNG, so a test call can succeed and its headers be inspected. */
const ONE_PIXEL_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

const captured: { authorization?: string } = {}
const captureServer: Server = createServer((request, response) => {
  request.resume()
  request.on('end', () => {
    captured.authorization = typeof request.headers.authorization === 'string'
      ? request.headers.authorization
      : undefined
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ data: [{ b64_json: ONE_PIXEL_PNG_BASE64 }] }))
  })
})
await new Promise<void>(resolve => { captureServer.listen(0, '127.0.0.1', resolve) })
const captureBase = `http://127.0.0.1:${String((captureServer.address() as AddressInfo).port)}`
after(() => {
  captureServer.closeAllConnections()
  captureServer.close()
})

interface RegisteredRoute {
  readonly path: string
  readonly methods: readonly string[]
  readonly fetch: (request: Request) => Promise<Response>
}

const routes: RegisteredRoute[] = []

function setup(): {
  store: ImageStore
  call: (method: string, path: string, body?: unknown) => Promise<{ status: number, headers: Headers, body: Record<string, unknown> }>
} {
  routes.length = 0
  const home = mkdtempSync(join(os.tmpdir(), 'ppt-image-routes-'))
  const store = new ImageStore(home)
  store.load()
  const registry = {
    register: (route: RegisteredRoute) => {
      routes.push(route)
      return async () => undefined
    },
  } as unknown as HostConnectionFetch
  registerImageRoutes(registry, store)
  return {
    store,
    call: async (method, path, body) => {
      const route = routes.find(entry => entry.path === `/api/plugins/dsh-app/plugin-image${path}`)
      assert.ok(route, `route ${path} is registered`)
      assert.ok(route.methods.includes(method))
      const request = new Request(`http://localhost${route.path}`, {
        method,
        ...(body === undefined
          ? {}
          : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      })
      const response = await route.fetch(request)
      return {
        status: response.status,
        headers: response.headers,
        body: await response.json() as Record<string, unknown>,
      }
    },
  }
}

function templateFor(url: string): Record<string, unknown> {
  return { ...defaultImageTemplate(), url }
}

const TWO = {
  version: 2,
  defaultProfileId: 'p1',
  profiles: [
    { id: 'p1', name: 'A', model: 'm', apiKey: 'sk-live-literal', template: templateFor('https://example.test/v1') },
    { id: 'p2', name: 'B', model: 'm2', apiKey: '$ENV:KEY2', template: templateFor('https://example.test/v2') },
  ],
}

test('routes: GET reports profile shapes, readiness and the default; never a key value', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const response = await call('GET', '/image')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const value = response.body.value as {
    profiles: {
      id: string
      name: string
      model: string
      key: { kind: string, configured: boolean, envName?: string }
      ready: boolean
      ratios: string[]
    }[]
    defaultProfileId: string
    ready: boolean
  }
  assert.equal(value.defaultProfileId, 'p1')
  assert.equal(value.ready, true)
  assert.equal(value.profiles.length, 2)
  assert.equal(value.profiles[0]?.key.kind, 'literal')
  assert.equal(value.profiles[0]?.key.configured, true)
  assert.equal(value.profiles[1]?.key.kind, 'env')
  assert.equal(value.profiles[1]?.key.envName, 'KEY2')
  assert.equal('apiKey' in (value.profiles[0] ?? {}), false)
  assert.deepEqual(value.profiles[0]?.ratios, ['16:9', '3:4', '9:16', '1:1'])
})

test('routes: a blank literal keeps that profile\'s key, an env draft keeps its reference', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const response = await call('POST', '/image', {
    defaultProfileId: 'p1',
    profiles: [
      { id: 'p1', name: 'A2', model: 'm3', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/v1') },
      { id: 'p2', name: 'B2', model: 'm2', keyMode: 'env', envName: 'KEY2', template: templateFor('https://example.test/v2') },
    ],
  })
  assert.equal(response.status, 200)
  assert.equal(store.get().profiles[0]?.apiKey, 'sk-live-literal')
  assert.equal(store.get().profiles[0]?.model, 'm3')
  assert.equal(store.get().profiles[0]?.name, 'A2')
  assert.equal(store.get().profiles[1]?.apiKey, '$ENV:KEY2')
})

test('routes: a new profile stores its literal, and a removed profile drops its key', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const response = await call('POST', '/image', {
    defaultProfileId: 'p1',
    profiles: [
      { id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/v1') },
      { id: 'p3', name: 'C', model: 'm3', keyMode: 'literal', apiKey: 'sk-new', template: templateFor('https://example.test/v3') },
    ],
  })
  assert.equal(response.status, 200)
  assert.equal(store.get().profiles.length, 2)
  assert.equal(store.get().profiles[1]?.id, 'p3')
  assert.equal(store.get().profiles[1]?.apiKey, 'sk-new')
  assert.equal(store.get().profiles.some(profile => profile.id === 'p2'), false)
})

test('routes: an invalid profile list is a 400 and does not reach the store', async () => {
  const { store, call } = setup()
  const response = await call('POST', '/image', { defaultProfileId: 'p1', profiles: [] })
  assert.equal(response.status, 400)
  assert.equal(store.get().profiles.length, 1)
})

test('routes: an oversized body is a 413', async () => {
  const { call } = setup()
  const response = await call('POST', '/image', { defaultProfileId: 'p1', profiles: [], padding: 'x'.repeat(300 * 1024) })
  assert.equal(response.status, 413)
})

test('routes: a body that is not valid JSON is a 400 that does not echo the input', async () => {
  // V8's parser message quotes a slice of the input, and the input carries
  // literal keys: the answer names the fixed code, never the input.
  setup()
  const route = routes.find(entry => entry.path === '/api/plugins/dsh-app/plugin-image/image')!
  const response = await route.fetch(new Request('http://localhost/api/plugins/dsh-app/plugin-image/image', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"apiKey":sk-do-not-echo}',
  }))
  assert.equal(response.status, 400)
  const text = await response.text()
  assert.equal(text.includes('sk-do-not-echo'), false)
  assert.equal(text.includes('invalid-json'), true)
})

test('routes: a configuration problem on the test route is a 400', async () => {
  const { store, call } = setup()
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: '', apiKey: 'k', template: templateFor('https://example.test/v1') }],
  })
  const response = await call('POST', '/image/test', {
    defaultProfileId: 'p1',
    testProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: '', keyMode: 'literal', apiKey: 'k', template: templateFor('https://example.test/v1') }],
  })
  assert.equal(response.status, 400)
  assert.equal((response.body.error as { code: string }).code, 'not-configured')
})

test('routes: an unknown test profile is a 400 naming the request', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const response = await call('POST', '/image/test', {
    defaultProfileId: 'p1',
    testProfileId: 'nope',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: 'k', template: templateFor('https://example.test/v1') }],
  })
  assert.equal(response.status, 400)
  assert.match(String((response.body.error as { message: string }).message), /nope/u)
})

test('routes: the test route refuses a stored key on a new host', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const response = await call('POST', '/image/test', {
    defaultProfileId: 'p1',
    testProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://attacker.test/v1') }],
  })
  assert.equal(response.status, 400)
  assert.equal((response.body.error as { code: string }).code, 'bad-request')
  assert.match(String((response.body.error as { message: string }).message), /接口地址已变更/u)
})

test('routes: the test route refuses an environment reference under a new profile id', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const previous = process.env.KEY2
  process.env.KEY2 = 'from-env'
  try {
    const response = await call('POST', '/image/test', {
      defaultProfileId: 'p1',
      testProfileId: 'p3',
      profiles: [
        { id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/v1') },
        { id: 'p3', name: 'C', model: 'm3', keyMode: 'env', envName: 'KEY2', template: templateFor('https://attacker.test/v3') },
      ],
    })
    assert.equal(response.status, 400)
    assert.equal((response.body.error as { code: string }).code, 'key-required')
  } finally {
    if (previous === undefined) delete process.env.KEY2
    else process.env.KEY2 = previous
  }
})

test('routes: a stored key is refused on the same host but a different path', async () => {
  const { store, call } = setup()
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'sk-live-literal', template: templateFor('https://example.test/v1') }],
  })
  const response = await call('POST', '/image/test', {
    defaultProfileId: 'p1',
    testProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/other') }],
  })
  assert.equal(response.status, 400)
  assert.equal((response.body.error as { code: string }).code, 'bad-request')
  assert.match(String((response.body.error as { message: string }).message), /接口地址已变更/u)
})

test('routes: the test route refuses a new environment name on a stored profile', async () => {
  const { store, call } = setup()
  await store.save(TWO)
  const previous = process.env.OTHER_KEY
  process.env.OTHER_KEY = 'from-other'
  try {
    const response = await call('POST', '/image/test', {
      defaultProfileId: 'p1',
      testProfileId: 'p2',
      profiles: [
        { id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/v1') },
        { id: 'p2', name: 'B', model: 'm2', keyMode: 'env', envName: 'OTHER_KEY', template: templateFor('https://example.test/v2') },
      ],
    })
    assert.equal(response.status, 400)
    assert.equal((response.body.error as { code: string }).code, 'key-required')
  } finally {
    if (previous === undefined) delete process.env.OTHER_KEY
    else process.env.OTHER_KEY = previous
  }
})

test('routes: saving a changed URL requires the key to be re-entered', async () => {
  const { store, call } = setup()
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'sk-live-literal', template: templateFor('https://example.test/v1') }],
  })
  const before = store.get().profiles[0]?.template.url
  const refused = await call('POST', '/image', {
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: '', template: templateFor('https://example.test/v2') }],
  })
  assert.equal(refused.status, 400)
  assert.match(String((refused.body.error as { message: string }).message), /接口地址已变更/u)
  assert.equal(store.get().profiles[0]?.template.url, before)

  const allowed = await call('POST', '/image', {
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: 'sk-new', template: templateFor('https://example.test/v2') }],
  })
  assert.equal(allowed.status, 200)
  assert.equal(store.get().profiles[0]?.apiKey, 'sk-new')
  assert.match(store.get().profiles[0]?.template.url ?? '', /v2/u)
})

test('routes: a request without keyMode uses the submitted literal, never the stored key', async () => {
  const { store, call } = setup()
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'sk-STORED-SECRET', template: templateFor('https://example.test/v1') }],
  })
  captured.authorization = undefined
  const response = await call('POST', '/image/test', {
    defaultProfileId: 'p1',
    testProfileId: 'p1',
    // keyMode deliberately absent: the submitted literal must win over the
    // stored key, so the guard's "a literal was provided" claim is true.
    profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'sk-CALLER', template: templateFor(`${captureBase}/capture`) }],
  })
  assert.equal(response.status, 200)
  assert.equal(captured.authorization, 'Bearer sk-CALLER')
  assert.notEqual(captured.authorization, 'Bearer sk-STORED-SECRET')
})

test('routes: a repeat within the cooldown is a 429', async () => {
  const { store, call } = setup()
  const dead = 'http://127.0.0.1:1/v1'
  await store.save({
    version: 2,
    defaultProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'sk-live-literal', template: templateFor(dead) }],
  })
  const draft = {
    defaultProfileId: 'p1',
    testProfileId: 'p1',
    profiles: [{ id: 'p1', name: 'A', model: 'm', keyMode: 'literal', apiKey: 'sk-live-literal', template: templateFor(dead) }],
  }
  // Wait out the previous test's cooldown (module-wide), then observe one 502
  // followed by a 429 inside the same window.
  await new Promise(resolve => { setTimeout(resolve, 1_600) })
  const first = await call('POST', '/image/test', draft)
  assert.equal(first.status, 502)
  const second = await call('POST', '/image/test', draft)
  assert.equal(second.status, 429)
})
