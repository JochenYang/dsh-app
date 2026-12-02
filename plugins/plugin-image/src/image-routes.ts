/**
 * The image-generation settings routes on the shared Connection `/api` channel:
 *
 *   GET  /image       — the current configuration (key masked), readiness, the
 *                       ratio list and the example template.
 *   POST /image       — validate + persist a full configuration.
 *   POST /image/test  — run ONE generation with the submitted (unsaved) config
 *                       and return its size, latency and a small preview.
 *
 * The test route is what makes a configurable request template usable: a
 * template that parses but points at the wrong response field fails only at
 * generation time, and the user would otherwise discover it after a whole deck
 * was planned. It runs against the SUBMITTED draft, so the user can prove a
 * configuration before saving it.
 *
 * Trust is the carrier's: the Connection transport applies its Host/Origin
 * fence and browser authentication before a route handler runs.
 *
 * @module @dsh-app/plugin-image/image-routes
 */

import type { HostConnectionFetch } from '@deepseek-ai/dsh-client-connection'
import {
  configProblem,
  configuredRatios,
  defaultImageTemplate,
  defaultProfile,
  findProfile,
  ImageConfigError,
  validateImageConfig,
} from './image-config.ts'
import type { ImageConfigFile, ImageProfile } from './image-config.ts'
import { generateImage } from './image-generate.ts'
import { previewDataUrl } from './image-preview.ts'
import type { ImageStore } from './image-store.ts'

/**
 * Route namespace on the shared Connection `/api` channel. The registry admits
 * only path segments matching `[A-Za-z0-9_$.-]`, so the npm scope's `@` cannot
 * appear in the URL: `@dsh-app/plugin-image` travels as `dsh-app/plugin-image`.
 */
export const ROUTE_PREFIX = '/api/plugins/dsh-app/plugin-image'

/** The template body is capped at 64 KiB; the key and model add little. */
const MAX_BODY_BYTES = 256 * 1024

/** The test prompt: a background, no words — the shape the workflow uses. */
const TEST_PROMPT = 'A calm abstract gradient background with soft light and a quiet, uncluttered composition. No text, no letters, no logos.'

/** One test is one paid provider call; this is the shortest gap between two. */
const TEST_COOLDOWN_MS = 1_500

/** When the last test started (module-wide; one plugin instance per process). */
let lastTestAt = 0

function sendJson(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

function ok(value: unknown): Response {
  return sendJson(200, { ok: true, value })
}

function fail(status: number, code: string, message: string): Response {
  return sendJson(status, { ok: false, error: { code, message } })
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new Error('payload-too-large')
  const text = await request.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) throw new Error('payload-too-large')
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    // The parser's message quotes the offending input, which can carry a
    // literal credential — a fixed code, never the rethrown SyntaxError.
    throw new Error('invalid-json')
  }
  return typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
}

/** One stored key's shape, for the write-only secret field. */
function keyView(stored: string): { kind: 'literal' | 'env' | 'none', envName?: string, configured: boolean } {
  if (stored === '') return { kind: 'none', configured: false }
  if (stored.startsWith('$ENV:')) return { kind: 'env', envName: stored.slice('$ENV:'.length).trim(), configured: true }
  return { kind: 'literal', configured: true }
}

/** One profile as the settings page sees it: the key's shape, never its value. */
function profileView(profile: ImageProfile): Record<string, unknown> {
  const problem = configProblem(profile)
  return {
    id: profile.id,
    name: profile.name,
    model: profile.model,
    key: keyView(profile.apiKey),
    template: profile.template,
    ratios: configuredRatios(profile.template),
    ready: problem === undefined,
    ...(problem === undefined ? {} : { reason: problem }),
  }
}

/** The client-facing view: every profile's shape plus the default's readiness. */
function viewOf(store: ImageStore): Record<string, unknown> {
  const config = store.get()
  const fallback = defaultProfile(config)
  const problem = configProblem(fallback)
  return {
    profiles: config.profiles.map(profileView),
    defaultProfileId: config.defaultProfileId,
    ready: problem === undefined,
    ...(problem === undefined ? {} : { reason: problem }),
    example: defaultImageTemplate(),
  }
}

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/u

/** Merge one submitted profile's key with the stored one; blank keeps a literal. */
function mergedKey(raw: Record<string, unknown>, stored: ImageProfile | undefined): string {
  const mode = raw.keyMode
  if (mode === 'env') {
    const name = typeof raw.envName === 'string' ? raw.envName.trim() : ''
    if (!ENV_NAME_RE.test(name)) {
      throw new ImageConfigError('环境变量名不合法（只允许字母、数字、下划线，且不以数字开头）')
    }
    return `$ENV:${name}`
  }
  if (mode === 'literal') {
    const submitted = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
    if (submitted !== '') return submitted
    return stored !== undefined && !stored.apiKey.startsWith('$ENV:') ? stored.apiKey : ''
  }
  // No keyMode: a submitted literal still wins (a hand-written request must
  // never be silently rejected back to the stored key); an empty one keeps the
  // stored value for compatibility.
  if (mode === undefined) {
    const submitted = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : ''
    if (submitted !== '') return submitted
    return stored?.apiKey ?? ''
  }
  return stored?.apiKey ?? ''
}

/**
 * Build a configuration from a submitted body.
 *
 * The key is per profile and write-only: a blank literal draft keeps that
 * profile's stored literal, switching to an environment reference names the
 * variable, and a removed profile drops its key. The rest must be a valid
 * profile list with an existing default.
 */
function draftFromBody(body: Record<string, unknown>, stored: ImageConfigFile): ImageConfigFile {
  const submitted = body.profiles
  if (!Array.isArray(submitted)) throw new ImageConfigError('profiles 必须是数组')
  const storedById = new Map(stored.profiles.map(profile => [profile.id, profile]))
  const profiles = submitted.map((raw: unknown) => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw new ImageConfigError('配置项必须是 JSON 对象')
    }
    const entry = raw as Record<string, unknown>
    const id = typeof entry.id === 'string' ? entry.id : ''
    return {
      id: entry.id,
      name: entry.name,
      model: entry.model,
      apiKey: mergedKey(entry, storedById.get(id)),
      template: entry.template,
    }
  })
  const config = validateImageConfig({
    version: 2,
    defaultProfileId: body.defaultProfileId,
    profiles,
  })
  const submittedById = new Map<string, Record<string, unknown>>()
  for (const raw of submitted) {
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) {
      const entry = raw as Record<string, unknown>
      if (typeof entry.id === 'string') submittedById.set(entry.id, entry)
    }
  }
  // A stored key must not follow a URL change: saving a new endpoint with a
  // blank key used to carry the old secret to that endpoint and persist it. A
  // literal re-entry proves the caller intends to use the key there.
  for (const profile of config.profiles) {
    const previous = storedById.get(profile.id)
    if (previous === undefined || previous.template.url === profile.template.url) continue
    const entry = submittedById.get(profile.id)
    const submittedLiteral = entry !== undefined
      && entry.keyMode !== 'env'
      && typeof entry.apiKey === 'string'
      ? entry.apiKey.trim()
      : ''
    if (submittedLiteral === '' || profile.apiKey !== submittedLiteral) {
      throw new ImageConfigError(`「${profile.name}」的接口地址已变更；请重新输入 API Key 后再保存`)
    }
  }
  return config
}

/**
 * Register the image-configuration routes.
 * @param connectionFetch - the Connection exact-Fetch registry.
 * @param store - the persisted configuration.
 * @returns disposer removing the routes.
 */
export function registerImageRoutes(
  connectionFetch: HostConnectionFetch,
  store: ImageStore,
): () => Promise<void> {
  const disposers = [
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/image`,
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        if (request.method === 'GET') return ok(viewOf(store))
        try {
          const body = await readJsonBody(request)
          await store.save(draftFromBody(body, store.get()))
          return ok(viewOf(store))
        } catch (error: unknown) {
          if (error instanceof ImageConfigError) return fail(400, 'bad-request', error.message)
          const message = error instanceof Error ? error.message : 'invalid body'
          if (message === 'payload-too-large') return fail(413, 'payload-too-large', 'request body too large (256 KiB cap)')
          return fail(400, 'bad-request', message)
        }
      },
    }),
    connectionFetch.register({
      path: `${ROUTE_PREFIX}/image/test`,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request) => {
        let body: Record<string, unknown>
        let config: ImageConfigFile
        try {
          body = await readJsonBody(request)
          config = draftFromBody(body, store.get())
        } catch (error: unknown) {
          if (error instanceof ImageConfigError) return fail(400, 'bad-request', error.message)
          const message = error instanceof Error ? error.message : 'invalid body'
          if (message === 'payload-too-large') return fail(413, 'payload-too-large', 'request body too large (256 KiB cap)')
          return fail(400, 'bad-request', message)
        }
        const testId = typeof body.testProfileId === 'string' ? body.testProfileId : config.defaultProfileId
        const profile = findProfile(config, testId)
        if (profile === undefined) return fail(400, 'bad-request', `未知配置：${testId}`)
        // A configuration problem is the user's to fix, not a provider fault:
        // report it as 400 with the same sentence the settings page shows.
        const problem = configProblem(profile)
        if (problem !== undefined) return fail(400, 'not-configured', problem)
        const ratio = configuredRatios(profile.template)[0]
        if (ratio === undefined) return fail(400, 'not-configured', '请求模板没有配置任何画幅尺寸')
        // A stored key or an environment reference must not be sent to a NEW
        // endpoint (host OR path), or under a brand-new profile id: that is a
        // one-call credential-export primitive. The submitted literal must be
        // the key that is ACTUALLY sent (profile.apiKey after merging), not
        // merely a non-empty field — otherwise a request without keyMode could
        // present a literal while the stored key was used.
        const storedProfile = findProfile(store.get(), testId)
        const submittedProfile = Array.isArray(body.profiles)
          ? (body.profiles as unknown[]).find((entry): entry is Record<string, unknown> => (
            typeof entry === 'object' && entry !== null && !Array.isArray(entry)
            && (entry as Record<string, unknown>).id === testId
          ))
          : undefined
        const submittedLiteral = submittedProfile !== undefined && typeof submittedProfile.apiKey === 'string'
          ? submittedProfile.apiKey.trim()
          : ''
        const providesLiteral = submittedProfile !== undefined
          && submittedProfile.keyMode !== 'env'
          && submittedLiteral !== ''
          && profile.apiKey === submittedLiteral
          && !profile.apiKey.startsWith('$ENV:')
        // An environment reference is only allowed when it names the STORED
        // variable for this profile: a caller must not swap the name and export
        // an arbitrary process variable to the configured provider.
        const submittedEnvName = submittedProfile?.keyMode === 'env' && typeof submittedProfile.envName === 'string'
          ? submittedProfile.envName.trim()
          : ''
        const providesStoredEnv = storedProfile !== undefined
          && submittedEnvName !== ''
          && storedProfile.apiKey === `$ENV:${submittedEnvName}`
        const usesNewEnv = submittedProfile?.keyMode === 'env' && !providesStoredEnv
        const changedEndpoint = storedProfile === undefined
          || profile.template.url !== storedProfile.template.url
        if ((changedEndpoint && !providesLiteral) || usesNewEnv) {
          return fail(400, 'key-required', '测试新地址或新密钥来源需要重新输入 API Key（或先保存再测试）；已存密钥只会发送到已保存的接口地址')
        }
        // One test is one paid provider call; a short cooldown keeps a script
        // from turning the button into a loop. Saving first is always free.
        const now = Date.now()
        if (now - lastTestAt < TEST_COOLDOWN_MS) return fail(429, 'too-soon', '测试请求过于频繁，请稍后再试')
        lastTestAt = now
        try {
          const result = await generateImage({
            profile,
            prompt: TEST_PROMPT,
            ratio,
            timeoutCapMs: 60_000,
          })
          const preview = previewDataUrl(result.bytes)
          return ok({
            width: result.width,
            height: result.height,
            mime: result.mime,
            bytes: result.bytes.byteLength,
            elapsedMs: result.elapsedMs,
            endpoint: result.endpoint,
            ...(preview === undefined ? {} : { preview }),
          })
        } catch (error: unknown) {
          return fail(502, 'provider-error', error instanceof Error ? error.message : String(error))
        }
      },
    }),
  ]
  return async () => { for (const dispose of disposers) await dispose() }
}
