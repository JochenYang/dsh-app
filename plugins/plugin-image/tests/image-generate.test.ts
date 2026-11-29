/**
 * The generation call against a local endpoint.
 *
 * The point is the contract a configurable template has to honour: base64 and
 * URL responses, a refused redirect, a provider error that is shown but never
 * echoes the key, and a response path that points at the wrong field. A real
 * provider is not needed to pin any of it.
 */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { IncomingHttpHeaders, Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, test } from 'node:test'
import { PNG } from 'pngjs'
import { generateImage } from '../src/image-generate.ts'
import { validateProfile } from '../src/image-config.ts'
import type { ImageProfile, ImageRatio } from '../src/image-config.ts'
import { isPrivateHost } from '../src/image-net.ts'

function samplePng(): Uint8Array {
  const png = new PNG({ width: 3, height: 2 })
  png.data.fill(200)
  for (let index = 3; index < png.data.length; index += 4) png.data[index] = 255
  return new Uint8Array(PNG.sync.write(png))
}

const PNG_BYTES = samplePng()
const PNG_BASE64 = Buffer.from(PNG_BYTES).toString('base64')
const captured: { body?: string, headers?: IncomingHttpHeaders } = {}

let server: Server
let base = ''

server = createServer((request, response) => {
  const chunks: Buffer[] = []
  request.on('data', (chunk: Buffer) => chunks.push(chunk))
  request.on('end', () => {
    captured.body = Buffer.concat(chunks).toString('utf8')
    captured.headers = request.headers
    const json = (status: number, body: unknown): void => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    switch (request.url) {
      case '/b64':
        json(200, { data: [{ b64_json: PNG_BASE64 }] })
        return
      case '/url':
        json(200, { data: [{ url: `${base}/file.png` }] })
        return
      case '/file.png':
        response.writeHead(200, { 'content-type': 'image/png' })
        response.end(Buffer.from(PNG_BYTES))
        return
      case '/redirect':
        response.writeHead(302, { location: `${base}/b64` })
        response.end()
        return
      case '/unauthorized':
        json(401, { error: { message: 'bad key sk-test-123' } })
        return
      case '/wrong-path':
        json(200, { result: { image: 'not-where-the-template-looks' } })
        return
      case '/not-image':
        json(200, { data: [{ b64_json: Buffer.from('hello').toString('base64') }] })
        return
      case '/slow':
        setTimeout(() => {
          try {
            json(200, { data: [{ b64_json: PNG_BASE64 }] })
          } catch {
            // The client aborted; the socket is already gone.
          }
        }, 2_000)
        return
      default:
        json(404, { error: 'no such route' })
    }
  })
})

await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve) })
base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`

after(() => {
  server.closeAllConnections()
  server.close()
})

function profileFor(path: string, options: { encoding?: 'base64' | 'url', body?: unknown, key?: string } = {}): ImageProfile {
  return validateProfile({
    id: 'test',
    name: 'Test',
    model: 'test-model',
    apiKey: options.key ?? 'sk-test-123',
    template: {
      url: `${base}${path}`,
      headers: { Authorization: 'Bearer $KEY', 'Content-Type': 'application/json' },
      body: options.body ?? { model: '$MODEL', prompt: '$PROMPT', size: '$SIZE' },
      response: { path: options.encoding === 'url' ? 'data[0].url' : 'data[0].b64_json', encoding: options.encoding ?? 'base64' },
      sizes: { '16:9': '1536x1024', '3:4': '1024x1536', '9:16': '1024x1536', '1:1': '1024x1024' },
      timeoutMs: 10_000,
    },
  })
}

const RATIO: ImageRatio = '16:9'

test('private-host policy: loopback, private, metadata, mapped IPv6 and trailing dots', () => {
  for (const host of [
    '127.0.0.1', 'localhost', 'localhost.', 'foo.localhost.',
    '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '::1', '::', 'fd00::1', 'fe80::1', 'ff02::1',
    '[::ffff:169.254.169.254]', '::ffff:7f00:1', 'metadata.google.internal',
  ]) {
    assert.equal(isPrivateHost(host), true, host)
  }
  for (const host of ['api.openai.com', '8.8.8.8', '1.1.1.1', '172.32.0.1', '100.128.0.1', 'example.com']) {
    assert.equal(isPrivateHost(host), false, host)
  }
})

test('generate: a base64 response becomes image bytes with measured dimensions', async () => {
  const result = await generateImage({ profile: profileFor('/b64'), prompt: 'a plate', ratio: RATIO })
  assert.equal(result.mime, 'image/png')
  assert.equal(result.width, 3)
  assert.equal(result.height, 2)
  assert.equal(result.bytes.byteLength, PNG_BYTES.byteLength)
  assert.match(result.endpoint, /^127\.0\.0\.1:\d+\/b64$/u)
})

test('generate: a URL response is downloaded and measured', async () => {
  const result = await generateImage({ profile: profileFor('/url', { encoding: 'url' }), prompt: 'a plate', ratio: RATIO })
  assert.equal(result.mime, 'image/png')
  assert.equal(result.width, 3)
})

test('generate: the template substitutes the prompt, model, size and key', async () => {
  await generateImage({ profile: profileFor('/b64'), prompt: 'a quiet plate', ratio: RATIO })
  const body = JSON.parse(captured.body ?? '{}') as Record<string, unknown>
  assert.equal(body.prompt, 'a quiet plate')
  assert.equal(body.model, 'test-model')
  assert.equal(body.size, '1536x1024')
  assert.equal(captured.headers?.authorization, 'Bearer sk-test-123')
})

test('generate: a reference image is substituted into the body', async () => {
  await generateImage({
    profile: profileFor('/b64', { body: { prompt: '$PROMPT', image: '$REF' } }),
    prompt: 'a plate',
    ratio: RATIO,
    referenceDataUrl: 'data:image/png;base64,AAAA',
  })
  const body = JSON.parse(captured.body ?? '{}') as Record<string, unknown>
  assert.equal(body.image, 'data:image/png;base64,AAAA')
})

test('generate: a redirect is refused instead of followed with the credential', async () => {
  await assert.rejects(
    () => generateImage({ profile: profileFor('/redirect'), prompt: 'a plate', ratio: RATIO }),
    /重定向/u,
  )
})

test('generate: a provider error is shown, and the key is redacted from it', async () => {
  await assert.rejects(
    () => generateImage({ profile: profileFor('/unauthorized'), prompt: 'a plate', ratio: RATIO }),
    (error: unknown) => {
      const message = (error as Error).message
      return message.includes('401') && message.includes('bad key') && !message.includes('sk-test-123')
    },
  )
})

test('generate: a response path that misses the field names the path and the shape', async () => {
  await assert.rejects(
    () => generateImage({ profile: profileFor('/wrong-path'), prompt: 'a plate', ratio: RATIO }),
    (error: unknown) => {
      const message = (error as Error).message
      return message.includes('data[0].b64_json') && message.includes('image: string')
    },
  )
})

test('generate: a base64 payload that is not an image is refused before it is written', async () => {
  await assert.rejects(
    () => generateImage({ profile: profileFor('/not-image'), prompt: 'a plate', ratio: RATIO }),
    /不是 PNG/u,
  )
})

test('generate: an unconfigured model is refused before any request', async () => {
  const unconfigured = { ...profileFor('/b64'), model: '' }
  await assert.rejects(() => generateImage({ profile: unconfigured, prompt: 'a plate', ratio: RATIO }), /模型 ID/u)
})

test('generate: the per-call timeout cap aborts a slow endpoint', async () => {
  await assert.rejects(
    () => generateImage({ profile: profileFor('/slow'), prompt: 'a plate', ratio: RATIO, timeoutCapMs: 100 }),
    /超时/u,
  )
})
