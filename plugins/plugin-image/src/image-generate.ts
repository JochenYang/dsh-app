/**
 * The image-generation call: template substitution, one HTTP request, and the
 * bytes that come back.
 *
 * Two policies here are security, not taste:
 *
 * - **Redirects are refused.** `redirect: 'manual'` plus a 3xx error keeps the
 *   `Authorization` header from travelling to whatever host a provider's edge
 *   points at. A user who needs the final address can paste it into the
 *   template.
 * - **The response is capped while it is read.** `arrayBuffer()` would let a
 *   broken or hostile endpoint decide how much memory the kernel child uses;
 *   the reader counts bytes and cancels past the cap.
 *
 * The request body is never echoed in an error, and the resolved key is
 * redacted from any provider text that is.
 *
 * @module @dsh-app/plugin-image/image-generate
 */

import type { ImageProfile, ImageRatio, Json, TemplateValues } from './image-config.ts'
import {
  endpointLabel,
  modelProblem,
  readResponsePath,
  resolveKey,
  substituteBody,
  substituteHeaders,
} from './image-config.ts'
import { imageInfo } from './image-info.ts'
import type { ImageInfo } from './image-info.ts'
import { isPrivateHost } from './image-net.ts'

/** Largest response body accepted from the endpoint, or from an image URL. */
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024
/** Largest error body read for the message. */
const MAX_ERROR_BYTES = 8 * 1024

/** One generation request. */
export interface GenerateOptions {
  readonly profile: ImageProfile
  readonly prompt: string
  /** The aspect ratio decides which configured size token is used. */
  readonly ratio: ImageRatio
  /** An explicit provider size token; wins over the ratio's configured size. */
  readonly sizeOverride?: string
  /** Data URL of a reference image, when the template uses `$REF`. */
  readonly referenceDataUrl?: string
  /** Per-call model override; the configured model otherwise. */
  readonly model?: string
  /** Test calls use a shorter deadline than the configured one. */
  readonly timeoutCapMs?: number
}

/** What one successful call produced. */
export interface GenerateResult {
  readonly bytes: Uint8Array
  readonly mime: ImageInfo['mime']
  readonly width: number
  readonly height: number
  readonly elapsedMs: number
  readonly endpoint: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Download a provider-supplied image URL, following at most three redirects and
 * re-checking every hop against the private-host policy.
 */
async function downloadImage(raw: string, signal: AbortSignal, allowPrivate: boolean): Promise<Uint8Array> {
  let current: URL
  try {
    current = new URL(raw)
  } catch {
    throw new Error('生图接口返回的图片地址不是合法 URL')
  }
  for (let hop = 0; hop < 4; hop += 1) {
    if (current.protocol !== 'http:' && current.protocol !== 'https:') {
      throw new Error('生图接口返回的图片地址只支持 http/https')
    }
    if (!allowPrivate && isPrivateHost(current.hostname)) {
      throw new Error('图片地址指向本机或内网；如果使用自托管网关，请把接口地址也设为该内网地址')
    }
    const response = await fetch(current, { redirect: 'manual', signal })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (location === null || location === '') throw new Error('图片地址重定向缺少 Location')
      try {
        current = new URL(location, current)
      } catch {
        throw new Error('图片地址重定向到了非法 URL')
      }
      continue
    }
    if (!response.ok) throw new Error(`下载生成的图片失败：HTTP ${String(response.status)}`)
    return readCapped(response, MAX_RESPONSE_BYTES)
  }
  throw new Error('图片地址重定向次数过多')
}

/** Count bytes while reading, so the cap is enforced before allocation. */
async function readCapped(response: Response, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '')
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new Error(`响应超过 ${String(maxBytes)} 字节上限（声明 ${String(declared)} 字节）`)
  }
  const body = response.body
  if (body === null) return new Uint8Array(0)
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value === undefined) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw new Error(`响应超过 ${String(maxBytes)} 字节上限`)
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

/** One line from a provider error body, with the key redacted. */
function providerMessage(text: string, secret: string): string {
  let message = text
  try {
    const parsed: unknown = JSON.parse(text)
    if (isRecord(parsed)) {
      const error = parsed.error
      if (typeof error === 'string') message = error
      else if (isRecord(error) && typeof error.message === 'string') message = error.message
      else if (typeof parsed.message === 'string') message = parsed.message
    }
  } catch {
    // Not JSON: the raw text is the message.
  }
  const normalized = message.replace(/\s+/gu, ' ').trim()
  const redacted = secret === '' ? normalized : normalized.split(secret).join('***')
  return redacted.length > 300 ? `${redacted.slice(0, 300)}…` : redacted
}

/** Refuse a redirect instead of following it. */
function assertNotRedirect(response: Response): void {
  if (response.status >= 300 && response.status < 400) {
    throw new Error('生图接口返回重定向；为避免凭据被带到别的地址，请把最终 URL 直接填进模板')
  }
}

function decodeBase64(value: string): Uint8Array {
  const payload = value.replace(/^data:[^;,]*;base64,/u, '').replace(/\s+/gu, '')
  if (payload === '' || !/^[A-Za-z0-9+/=]+$/u.test(payload)) {
    throw new Error('响应中的图片不是合法的 base64')
  }
  return new Uint8Array(Buffer.from(payload, 'base64'))
}

/**
 * Run one generation.
 *
 * @param options - configuration, prompt, ratio and optional reference.
 * @returns image bytes and their measured identity.
 * @throws an actionable Chinese message; the caller surfaces it verbatim.
 */
export async function generateImage(options: GenerateOptions): Promise<GenerateResult> {
  const { profile } = options
  const problem = modelProblem(profile)
  if (problem !== undefined) throw new Error(problem)

  const key = resolveKey(profile.apiKey)
  const model = (options.model ?? profile.model).trim()
  const size = options.sizeOverride?.trim() || profile.template.sizes?.[options.ratio]
  if (size === undefined || size === '') {
    throw new Error(`请求模板没有为 ${options.ratio} 配置尺寸；也可以直接传 size 指定 provider 尺寸`)
  }
  if (options.prompt.trim() === '') throw new Error('prompt 不能为空')

  const values: TemplateValues = {
    prompt: options.prompt,
    model,
    size,
    key,
    ...(options.referenceDataUrl === undefined ? {} : { reference: options.referenceDataUrl }),
  }
  const body: Json = substituteBody(profile.template.body, values)
  const headers = substituteHeaders(profile.template.headers, key)
  if (!Object.keys(headers).some(name => name.toLowerCase() === 'content-type')) {
    headers['Content-Type'] = 'application/json'
  }

  const configuredTimeout = profile.template.timeoutMs ?? 120_000
  const timeoutMs = Math.min(configuredTimeout, options.timeoutCapMs ?? Number.POSITIVE_INFINITY)
  const started = Date.now()
  // One deadline covers the request, the body read and the image download: a
  // provider that sends headers and then stalls must not hold the tool open.
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, timeoutMs)
  try {
    let response: Response
    try {
      response = await fetch(profile.template.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        redirect: 'manual',
        signal: controller.signal,
      })
    } catch (cause) {
      throw new Error(`生图请求失败：${cause instanceof Error ? cause.message : String(cause)}`)
    }

    assertNotRedirect(response)
    if (!response.ok) {
      let text = ''
      try {
        text = Buffer.from(await readCapped(response, MAX_ERROR_BYTES)).toString('utf8')
      } catch {
        // An oversized error body is not worth failing differently: the status
        // is already the actionable part.
      }
      throw new Error(`生图接口返回 HTTP ${String(response.status)}${text === '' ? '' : `：${providerMessage(text, key)}`}`)
    }

    const payloadBytes = await readCapped(response, MAX_RESPONSE_BYTES)
    let payload: unknown
    try {
      payload = JSON.parse(Buffer.from(payloadBytes).toString('utf8'))
    } catch {
      throw new Error('生图接口返回的不是 JSON；请检查接口地址与鉴权（200 但返回 HTML 常见于网关或登录页）')
    }

    const value = readResponsePath(payload, profile.template.response.path)
    let bytes: Uint8Array
    if (profile.template.response.encoding === 'base64') {
      bytes = decodeBase64(value)
    } else {
      // A self-hosted gateway may legitimately answer with a private image URL;
      // a public endpoint that does is refused (see isPrivateHost).
      const allowPrivate = isPrivateHost(new URL(profile.template.url).hostname)
      bytes = await downloadImage(value, controller.signal, allowPrivate)
    }

    const info = imageInfo(bytes)
    if (info === undefined) {
      throw new Error('生图接口返回的内容不是 PNG/JPEG/GIF/WebP 图片；请检查 response.path 是否指向了图片字段')
    }
    return {
      bytes,
      mime: info.mime,
      width: info.width,
      height: info.height,
      elapsedMs: Date.now() - started,
      endpoint: endpointLabel(profile.template),
    }
  } catch (cause) {
    if (controller.signal.aborted) throw new Error(`生图请求超时（${String(timeoutMs)} ms）`)
    throw cause
  } finally {
    clearTimeout(timer)
  }
}
