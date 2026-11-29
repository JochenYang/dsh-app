/**
 * The request template, the profile list and one call's substitution. These
 * are the rules the settings page and the generation tool both depend on, so
 * they are pinned without a network.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  configProblem,
  defaultImageConfig,
  defaultImageTemplate,
  defaultProfile,
  findProfile,
  ImageConfigError,
  modelProblem,
  parseResponsePath,
  readResponsePath,
  resolveKey,
  substituteBody,
  substituteHeaders,
  validateImageConfig,
  validateProfile,
  validateTemplate,
} from '../src/image-config.ts'
import type { ImageProfile } from '../src/image-config.ts'
import { normalizeImageEndpoint } from '../src/image-endpoint.ts'

const VALID = {
  url: 'https://example.test/v1/images',
  headers: { Authorization: 'Bearer $KEY', 'Content-Type': 'application/json' },
  body: { model: '$MODEL', prompt: '$PROMPT', size: '$SIZE', n: 1 },
  response: { path: 'data[0].b64_json', encoding: 'base64' },
  sizes: { '16:9': '1536x1024' },
  timeoutMs: 30_000,
}

function profile(overrides: Partial<ImageProfile> = {}): ImageProfile {
  return {
    id: 'p1',
    name: 'P1',
    model: 'm1',
    apiKey: 'sk-test',
    template: validateTemplate(VALID),
    ...overrides,
  }
}

test('template: the shipped default is valid and complete', () => {
  const template = validateTemplate(defaultImageTemplate())
  assert.equal(template.response.encoding, 'base64')
  assert.ok(template.sizes?.['16:9'])
})

test('template: an unknown placeholder is refused by name, not silently kept', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, body: { prompt: '$PROMPT $HOMEPAGE' } }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('$HOMEPAGE'),
  )
})

test('template: $REF in a header is refused (a data URL has no header meaning)', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, headers: { 'X-Ref': '$REF' } }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('$REF'),
  )
})

test('template: only http(s) endpoints, and no userinfo', () => {
  assert.throws(() => validateTemplate({ ...VALID, url: 'file:///tmp/x' }), ImageConfigError)
  assert.throws(() => validateTemplate({ ...VALID, url: 'https://user:pass@example.test/x' }), ImageConfigError)
  assert.throws(() => validateTemplate({ ...VALID, url: 'not a url' }), ImageConfigError)
})

test('template: header names and values are checked', () => {
  assert.throws(() => validateTemplate({ ...VALID, headers: { 'bad name': 'x' } }), ImageConfigError)
  assert.throws(() => validateTemplate({ ...VALID, headers: { Authorization: 'a\r\nb' } }), ImageConfigError)
})

test('template: a header expands $KEY only, and a credential header must use it', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, headers: { 'X-Trace': '$PROMPT' } }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('$PROMPT'),
  )
  assert.throws(
    () => validateTemplate({ ...VALID, headers: { Authorization: 'Bearer sk-live-literal' } }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('$KEY'),
  )
  assert.doesNotThrow(() => { validateTemplate({ ...VALID, headers: { 'X-Trace': 'static-value' } }) })
})

test('template: a literal secret in a credential body field is refused', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, body: { prompt: '$PROMPT', api_key: 'sk-live-literal' } }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('api_key'),
  )
  assert.doesNotThrow(() => validateTemplate({ ...VALID, body: { prompt: '$PROMPT', api_key: '$KEY' } }))
})

test('template: a literal secret in a credential query parameter is refused', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, url: 'https://example.test/v1/images?key=sk-live-literal' }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('密钥'),
  )
})

test('template: a public http endpoint is refused; private http is allowed', () => {
  assert.throws(
    () => validateTemplate({ ...VALID, url: 'http://example.test/v1' }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('https'),
  )
  assert.doesNotThrow(() => { validateTemplate({ ...VALID, url: 'http://127.0.0.1/v1' }) })
  assert.doesNotThrow(() => { validateTemplate({ ...VALID, url: 'http://192.168.1.10/v1' }) })
})

test('endpoint: a bare or version-root URL is completed with the image path', () => {
  assert.equal(normalizeImageEndpoint('https://api.example.test'), 'https://api.example.test/images/generations')
  assert.equal(normalizeImageEndpoint('https://api.example.test/'), 'https://api.example.test/images/generations')
  assert.equal(normalizeImageEndpoint('https://api.example.test/v1'), 'https://api.example.test/v1/images/generations')
  assert.equal(normalizeImageEndpoint('https://api.example.test/api/v3'), 'https://api.example.test/api/v3/images/generations')
  assert.equal(
    normalizeImageEndpoint('https://api.example.test/v1/images/generations'),
    'https://api.example.test/v1/images/generations',
  )
})

test('path: dotted names and numeric indexes, with an optional $ prefix', () => {
  assert.deepEqual(parseResponsePath('$.data[0].b64_json'), ['data', 0, 'b64_json'])
  assert.deepEqual(parseResponsePath('data[0].url'), ['data', 0, 'url'])
  assert.deepEqual(parseResponsePath('output.images[1]'), ['output', 'images', 1])
  assert.throws(() => parseResponsePath('data[*].url'), ImageConfigError)
  assert.throws(() => parseResponsePath(''), ImageConfigError)
})

test('path: a missing field names the field and the response SHAPE, never its values', () => {
  const payload = { data: [{ url: 'https://secret.example/x' }] }
  assert.throws(
    () => readResponsePath(payload, 'data[0].b64_json'),
    (error: unknown) => {
      const message = (error as Error).message
      return message.includes('b64_json') && message.includes('url:') && !message.includes('secret.example')
    },
  )
})

test('path: an index past the array is an explicit error', () => {
  assert.throws(() => readResponsePath({ data: [] }, 'data[0].url'), /越界/u)
})

test('substitute: one pass, so a prompt that mentions a placeholder stays literal', () => {
  const body = substituteBody(
    { prompt: '$PROMPT', model: '$MODEL', size: '$SIZE', ref: '$REF' },
    { prompt: 'a $MODEL scene', model: 'm1', size: '1024x1024', key: 'k', reference: 'data:image/png;base64,AA' },
  )
  assert.deepEqual(body, { prompt: 'a $MODEL scene', model: 'm1', size: '1024x1024', ref: 'data:image/png;base64,AA' })
})

test('substitute: $REF without a reference is refused instead of sending the literal', () => {
  assert.throws(
    () => substituteBody({ image: '$REF' }, { prompt: 'p', model: 'm', size: 's', key: 'k' }),
    /\$REF/u,
  )
})

test('headers: only $KEY is expanded', () => {
  assert.deepEqual(
    substituteHeaders({ Authorization: 'Bearer $KEY', 'X-Prompt': '$PROMPT' }, 'secret'),
    { Authorization: 'Bearer secret', 'X-Prompt': '$PROMPT' },
  )
})

test('key: $ENV resolution reads the environment at call time', () => {
  const name = 'DSH_PPT_TEST_IMAGE_KEY'
  process.env[name] = 'from-env'
  try {
    assert.equal(resolveKey(`$ENV:${name}`), 'from-env')
  } finally {
    delete process.env[name]
  }
  assert.throws(() => resolveKey(`$ENV:${name}`), /未设置/u)
})

test('profile: a valid profile keeps its id, name, model and key', () => {
  const validated = validateProfile({ id: 'p1', name: ' P1 ', model: ' m1 ', apiKey: ' k ', template: VALID })
  assert.equal(validated.id, 'p1')
  assert.equal(validated.name, 'P1')
  assert.equal(validated.model, 'm1')
  assert.equal(validated.apiKey, ' k ')
})

test('profile: id, name and template are checked', () => {
  assert.throws(() => validateProfile({ id: 'Bad Id', name: 'P', model: 'm', apiKey: 'k', template: VALID }), ImageConfigError)
  assert.throws(() => validateProfile({ id: 'p1', name: '   ', model: 'm', apiKey: 'k', template: VALID }), ImageConfigError)
  assert.throws(() => validateProfile({ id: 'p1', name: 'P', model: 'm', apiKey: 'k' }), ImageConfigError)
})

test('profile: a literal key pasted into the template is refused', () => {
  assert.throws(
    () => validateProfile({
      id: 'p1',
      name: 'P',
      model: 'm',
      apiKey: 'sk-live-secret',
      template: { ...VALID, headers: { 'X-Custom': 'sk-live-secret' } },
    }),
    (error: unknown) => error instanceof ImageConfigError && error.message.includes('模板不能包含'),
  )
})

test('profile: control characters are refused; env prototypes are not keys', () => {
  assert.throws(
    () => validateProfile({ id: 'p1', name: 'P', model: 'm', apiKey: 'a\nb', template: VALID }),
    /控制字符/u,
  )
  assert.throws(
    () => validateProfile({ id: 'p1', name: 'P\u202e', model: 'm', apiKey: 'k', template: VALID }),
    /控制字符/u,
  )
  assert.throws(() => resolveKey('$ENV:__proto__'), /未设置/u)
  assert.match(modelProblem(profile({ apiKey: '$ENV:__proto__' })) ?? '', /未设置/u)
})

test('config: the default has one profile and no model or key', () => {
  const config = defaultImageConfig()
  assert.equal(config.version, 2)
  assert.equal(config.defaultProfileId, 'default')
  assert.equal(config.profiles.length, 1)
  assert.equal(defaultProfile(config).model, '')
  assert.equal(defaultProfile(config).apiKey, '')
})

test('config: a version-1 file migrates to one default profile', () => {
  const config = validateImageConfig({ version: 1, model: 'm1', apiKey: 'k1', template: VALID })
  assert.equal(config.version, 2)
  assert.equal(config.defaultProfileId, 'default')
  assert.equal(config.profiles.length, 1)
  assert.equal(config.profiles[0]?.id, 'default')
  assert.equal(config.profiles[0]?.name, '默认')
  assert.equal(config.profiles[0]?.model, 'm1')
  assert.equal(config.profiles[0]?.apiKey, 'k1')
})

test('config: two profiles with a default validate; lookup finds them', () => {
  const config = validateImageConfig({
    version: 2,
    defaultProfileId: 'p2',
    profiles: [
      { id: 'p1', name: 'A', model: 'm1', apiKey: 'k1', template: VALID },
      { id: 'p2', name: 'B', model: 'm2', apiKey: '$ENV:KEY2', template: VALID },
    ],
  })
  assert.equal(config.profiles.length, 2)
  assert.equal(defaultProfile(config).id, 'p2')
  assert.equal(findProfile(config, 'p1')?.model, 'm1')
  assert.equal(findProfile(config, 'nope'), undefined)
})

test('config: duplicate ids, an unknown default and an empty list are refused', () => {
  assert.throws(
    () => validateImageConfig({
      version: 2,
      defaultProfileId: 'p1',
      profiles: [
        { id: 'p1', name: 'A', model: 'm', apiKey: 'k', template: VALID },
        { id: 'p1', name: 'B', model: 'm', apiKey: 'k', template: VALID },
      ],
    }),
    /重复/u,
  )
  assert.throws(
    () => validateImageConfig({
      version: 2,
      defaultProfileId: 'p9',
      profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'k', template: VALID }],
    }),
    /默认/u,
  )
  assert.throws(() => validateImageConfig({ version: 2, defaultProfileId: 'p1', profiles: [] }), /至少/u)
})

test('config: profile id, name, count, version and default type are bounded', () => {
  assert.throws(
    () => validateProfile({ id: 'a'.repeat(33), name: 'P', model: 'm', apiKey: 'k', template: VALID }),
    ImageConfigError,
  )
  assert.throws(
    () => validateProfile({ id: 'p1', name: 'x'.repeat(61), model: 'm', apiKey: 'k', template: VALID }),
    ImageConfigError,
  )
  const nine = Array.from({ length: 9 }, (_, index) => ({
    id: `p${String(index)}`,
    name: 'P',
    model: 'm',
    apiKey: 'k',
    template: VALID,
  }))
  assert.throws(
    () => validateImageConfig({ version: 2, defaultProfileId: 'p0', profiles: nine }),
    /最多/u,
  )
  assert.throws(
    () => validateImageConfig({ version: 3, defaultProfileId: 'p0', profiles: [] }),
    /版本/u,
  )
  assert.throws(
    () => validateImageConfig({
      version: 2,
      defaultProfileId: 42,
      profiles: [{ id: 'p1', name: 'A', model: 'm', apiKey: 'k', template: VALID }],
    }),
    ImageConfigError,
  )
})

test('readiness: names the first missing field and the ratio', () => {
  assert.equal(configProblem(profile({ model: '' })), '尚未填写模型 ID')
  assert.equal(configProblem(profile({ apiKey: '' })), '尚未填写 API Key')
  const ready = profile()
  assert.equal(configProblem(ready), undefined)
  assert.match(configProblem(ready, '3:4') ?? '', /3:4/u)
  assert.match(configProblem(profile({ template: validateTemplate({ ...VALID, sizes: {} }) })) ?? '', /画幅/u)
})
