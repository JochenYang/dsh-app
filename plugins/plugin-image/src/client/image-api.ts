/**
 * Typed client for the image-generation settings routes. Same-origin fetch
 * against the Connection `/api` channel; the carrier's trust fence and browser
 * authentication run before the route handler.
 *
 * @module @dsh-app/plugin-image/client/image-api
 */

/** The plugin's route prefix on the shared `/api` channel. */
export const ROUTE_PREFIX = '/api/plugins/dsh-app/plugin-image'

/** The request template as the host stores it; `url` is edited separately. */
export interface ImageTemplateView {
  readonly url: string
  readonly headers?: Readonly<Record<string, string>>
  readonly body: unknown
  readonly response: { readonly path: string, readonly encoding: 'base64' | 'url' }
  readonly sizes?: Readonly<Record<string, string>>
  readonly timeoutMs?: number
}

/** The stored key's shape (never its value). */
export interface ImageKeyView {
  readonly kind: 'literal' | 'env' | 'none'
  readonly envName?: string
  readonly configured: boolean
}

/** One named profile as the host serializes it. */
export interface ImageProfileView {
  readonly id: string
  readonly name: string
  readonly model: string
  readonly key: ImageKeyView
  readonly template: ImageTemplateView
  readonly ratios: readonly string[]
  readonly ready: boolean
  readonly reason?: string
}

/** GET /image payload. */
export interface ImageConfigResponse {
  readonly profiles: readonly ImageProfileView[]
  readonly defaultProfileId: string
  readonly ready: boolean
  readonly reason?: string
  readonly example: ImageTemplateView
}

/** What one test generation proved. */
export interface ImageTestResult {
  readonly width: number
  readonly height: number
  readonly mime: string
  readonly bytes: number
  readonly elapsedMs: number
  readonly endpoint: string
  /** Small PNG data URL; absent when the image could not be decoded. */
  readonly preview?: string
}

/** One route failure with the host's code. */
export class ImageApiError extends Error {
  constructor(readonly code: string, message: string) {
    super(message)
  }
}

interface Envelope<T> {
  ok: boolean
  value?: T
  error?: { code: string, message: string }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...init })
  const body = await response.json() as Envelope<T>
  if (!body.ok || body.value === undefined) {
    throw new ImageApiError(body.error?.code ?? 'unknown', body.error?.message ?? `HTTP ${String(response.status)}`)
  }
  return body.value
}

function jsonBody(body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }
}

/** One profile draft: the key is write-only and may name an environment variable. */
export interface ImageProfileDraft {
  readonly id: string
  readonly name: string
  readonly model: string
  readonly keyMode: 'literal' | 'env'
  /** A new literal key; blank keeps this profile's stored one. */
  readonly apiKey?: string
  readonly envName?: string
  readonly template: unknown
}

/** The full settings draft; a test names the profile to try. */
export interface ImageConfigDraft {
  readonly profiles: readonly ImageProfileDraft[]
  readonly defaultProfileId: string
  readonly testProfileId?: string
}

/** Load the current configuration. */
export function loadImageConfig(): Promise<ImageConfigResponse> {
  return request<ImageConfigResponse>(`${ROUTE_PREFIX}/image`)
}

/** Persist the profile list and the default. */
export function saveImageConfig(draft: ImageConfigDraft): Promise<ImageConfigResponse> {
  return request<ImageConfigResponse>(`${ROUTE_PREFIX}/image`, jsonBody(draft))
}

/** Run one test generation against one draft profile. */
export function testImageConfig(draft: ImageConfigDraft): Promise<ImageTestResult> {
  return request<ImageTestResult>(`${ROUTE_PREFIX}/image/test`, jsonBody(draft))
}
