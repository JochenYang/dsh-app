/**
 * Image-generation configuration and its request template.
 *
 * Image endpoints do not share one request shape: OpenAI-style JSON, Ark,
 * Zhipu, OpenAI-compatible gateways and self-hosted servers all differ. The
 * plugin therefore does not hardcode a provider. A template is a JSON value
 * whose STRING LEAVES may carry placeholders; the host substitutes them and
 * sends the result. Keeping the template a JSON value rather than a raw
 * request string is what makes prompt injection impossible: the prompt always
 * lands inside a JSON string, never in the request syntax.
 *
 * Scope: ONE POST and ONE response. Asynchronous task APIs (submit, then poll
 * a task id) cannot be expressed; use the provider's synchronous or
 * OpenAI-compatible endpoint instead. The settings hint says so.
 *
 * Placeholders: `$PROMPT`, `$MODEL`, `$SIZE`, `$KEY`, `$REF`. `$KEY` is
 * allowed in headers and body (some gateways take it as a body field); `$REF`
 * is body-only because a data URL has no meaning in a header. Headers refuse
 * every placeholder except `$KEY`, and the endpoint URL refuses all of them:
 * a silently unsubstituted `$MODEL` in a header used to reach the provider as
 * a literal. `$PROMPT` and every other placeholder are substituted in ONE
 * pass, so a prompt that itself contains `$MODEL` is never expanded twice.
 *
 * The response is read through a bounded path (`data[0].b64_json`) and is
 * either base64 bytes or an image URL the host downloads. A missing path is
 * reported with the response SHAPE (keys and types only), never its values.
 *
 * @module @dsh-app/plugin-image/image-config
 */

/** Aspect ratios a deck plate can target. */
export const IMAGE_RATIOS = ['16:9', '3:4', '9:16', '1:1'] as const
export type ImageRatio = (typeof IMAGE_RATIOS)[number]

/** The JSON subset a request body may hold. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }

/** How one response carries the image. */
export interface ImageResponseSpec {
  /** Dotted path with numeric indexes, e.g. `data[0].b64_json` or `output.url`. */
  readonly path: string
  /** `base64` decodes the value; `url` downloads it through the host. */
  readonly encoding: 'base64' | 'url'
}

/** One provider's request/response template. */
export interface ImageTemplate {
  /** Absolute http(s) endpoint. */
  readonly url: string
  /** Request headers; values may contain `$KEY`. */
  readonly headers?: Readonly<Record<string, string>>
  /** JSON body; string leaves may contain the placeholders. */
  readonly body: Json
  /** Where the image is in the response. */
  readonly response: ImageResponseSpec
  /** Ratio → provider size token (e.g. `1536x1024`). */
  readonly sizes?: Readonly<Partial<Record<ImageRatio, string>>>
  /** Request deadline; default 120s. */
  readonly timeoutMs?: number
}

/** One named image configuration: its own endpoint, template, model and key. */
export interface ImageProfile {
  /** Stable id (`[a-z0-9][a-z0-9_-]{0,31}`); the tool's `profile` argument. */
  readonly id: string
  /** Display name shown in the settings page and the status tool. */
  readonly name: string
  /** Model id sent as `$MODEL`. */
  readonly model: string
  /** Literal key or `$ENV:NAME`; write-only, never returned to the client. */
  readonly apiKey: string
  readonly template: ImageTemplate
}

/** The persisted configuration: named profiles plus the default's id. */
export interface ImageConfigFile {
  readonly version: 2
  readonly defaultProfileId: string
  readonly profiles: readonly ImageProfile[]
}

/** A template or config the user can fix; routes map this to 400. */
export class ImageConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImageConfigError'
  }
}

/**
 * Credential-bearing header/body/query names, matched by SEGMENT rather than an
 * exact list: `api_key`, `api-key`, `apiKey`, `x-goog-api-key`, `access_token`,
 * `token`, `secret`, `password`, `auth`, `signature`, `sig`, `cookie`. A value
 * under one of these MUST reference `$KEY`; a literal pasted there would be
 * returned by GET, shown in the settings page and stored in `image.json`, so the
 * key field's protection would be bypassed. A plain substring rule would flag
 * `monkey`; the segment boundaries avoid it.
 */
function isCredentialName(name: string): boolean {
  if (/^(?:authorization|proxy-authorization|cookie)$/iu.test(name)) return true
  if (/(?:^|[_-])(?:api[_-]?key|apikey|key|token|secret|password|auth|signature|sig|cookie)(?:$|[_-])/iu.test(name)) return true
  return /(?:apiKey|accessToken|authToken|clientSecret|apiSecret)$/u.test(name)
}

/** C0 controls, DEL and the bidi overrides that can disguise a name. */
const CONTROL_RE = /[\u0000-\u001f\u007f]/u
const BIDI_RE = /[\u202a-\u202e\u2066-\u2069]/u

/** Small enough that 8 profiles stay under the 256 KiB route body cap. */
const MAX_TEMPLATE_BYTES = 24 * 1024
const MAX_HEADERS = 32
const MAX_HEADER_VALUE = 4_096
const MAX_MODEL_LENGTH = 200
const MAX_KEY_LENGTH = 4_096
const MAX_PROFILES = 8
const PROFILE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/u
const MAX_PROFILE_NAME = 60
const MAX_BODY_DEPTH = 16
const MIN_TIMEOUT_MS = 5_000
const MAX_TIMEOUT_MS = 300_000
const DEFAULT_TIMEOUT_MS = 120_000

/** Allowed placeholder names. */
export const PLACEHOLDERS = ['PROMPT', 'MODEL', 'SIZE', 'KEY', 'REF'] as const
type Placeholder = (typeof PLACEHOLDERS)[number]

/** Matches one placeholder at a token boundary (`$PROMPTX` is not a match). */
const PLACEHOLDER_RE = /\$(PROMPT|MODEL|SIZE|KEY|REF)(?![A-Za-z0-9_])/gu
/** Matches any `$NAME` token, for the unknown-placeholder check. */
const ANY_PLACEHOLDER_RE = /\$([A-Z][A-Z0-9_]*)/gu
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/u

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new ImageConfigError(`${what} 必须是字符串`)
  return value
}

function depthOf(value: Json, depth = 0): number {
  if (depth > MAX_BODY_DEPTH) return depth
  if (Array.isArray(value)) {
    let deepest = depth
    for (const item of value) deepest = Math.max(deepest, depthOf(item, depth + 1))
    return deepest
  }
  if (isRecord(value)) {
    let deepest = depth
    for (const item of Object.values(value)) deepest = Math.max(deepest, depthOf(item as Json, depth + 1))
    return deepest
  }
  return depth
}

/**
 * Walk every string leaf and reject a placeholder the host does not know.
 *
 * The check is per string, not per template, so the message can name the exact
 * token and the allowed set. `$` followed by a digit (`$100`) is ordinary text
 * and passes.
 */
function assertPlaceholders(value: Json, where: string): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(ANY_PLACEHOLDER_RE)) {
      const name = match[1] ?? ''
      if (!(PLACEHOLDERS as readonly string[]).includes(name)) {
        throw new ImageConfigError(`${where} 含未知占位符 $${name}；可用：${PLACEHOLDERS.map(item => `$${item}`).join('、')}`)
      }
    }
    return
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertPlaceholders(item, `${where}[${String(index)}]`))
    return
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) assertPlaceholders(item as Json, `${where}.${key}`)
  }
}

/**
 * Refuse a literal secret in a credential-named field.
 *
 * The key input is masked on read, so a literal pasted into `Authorization` or
 * `{"api_key": "..."}` would be the one thing the mask cannot protect. Such a
 * field must contain `$KEY`, which is substituted at call time and never
 * stored.
 */
function assertCredentialFields(value: Json, where: string): void {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertCredentialFields(item, `${where}[${String(index)}]`))
    return
  }
  if (!isRecord(value)) return
  for (const [key, item] of Object.entries(value)) {
    if (isCredentialName(key) && typeof item === 'string' && !item.includes('$KEY')) {
      throw new ImageConfigError(`${where}.${key} 是凭据字段，必须用 $KEY 引用密钥，不要直接写密钥`)
    }
    assertCredentialFields(item as Json, `${where}.${key}`)
  }
}

/** Does any string leaf (or object key) contain the needle? */
function containsText(value: Json, needle: string): boolean {
  if (typeof value === 'string') return value.includes(needle)
  if (Array.isArray(value)) return value.some(item => containsText(item, needle))
  if (isRecord(value)) {
    return Object.entries(value).some(([key, item]) => key.includes(needle) || containsText(item as Json, needle))
  }
  return false
}

/**
 * Whether a template carries a literal secret.
 *
 * The credential-name checks catch a key pasted into an auth-shaped field; this
 * catches one pasted anywhere else (a custom header, a path segment, an
 * arbitrary body field). The key field's write-only protection would otherwise
 * be undone by the first GET, which returns the template verbatim.
 */
function templateContains(template: ImageTemplate, needle: string): boolean {
  if (template.url.includes(needle)) return true
  if (Object.entries(template.headers ?? {}).some(([name, value]) => name.includes(needle) || value.includes(needle))) {
    return true
  }
  return containsText(template.body, needle)
}

/**
 * Parse a response path into tokens.
 *
 * Grammar: an optional `$`/`$.` prefix, then `name` segments separated by
 * dots, each optionally followed by `[index]` groups. This is deliberately not
 * JSONPath: a filter or wildcard would make the response shape unpredictable,
 * and the host needs exactly one string.
 *
 * @param path - the template's `response.path`.
 * @returns names and numeric indexes in walk order.
 */
export function parseResponsePath(path: string): (string | number)[] {
  const trimmed = path.trim()
  if (trimmed === '') throw new ImageConfigError('response.path 不能为空')
  const rest = trimmed.replace(/^\$(\.)?/u, '')
  if (rest === '') throw new ImageConfigError('response.path 不能只有 $')
  const tokens: (string | number)[] = []
  let index = 0
  while (index < rest.length) {
    const char = rest[index] ?? ''
    if (char === '.') {
      index += 1
      continue
    }
    const name = /^[A-Za-z_][A-Za-z0-9_-]*/u.exec(rest.slice(index))
    if (name !== null) {
      tokens.push(name[0])
      index += name[0].length
      continue
    }
    const bracket = /^\[(\d+)\]/u.exec(rest.slice(index))
    if (bracket !== null) {
      tokens.push(Number(bracket[1]))
      index += bracket[0].length
      continue
    }
    throw new ImageConfigError(`response.path 无法解析：${path}（支持 a.b[0].c 形式）`)
  }
  if (tokens.length === 0) throw new ImageConfigError(`response.path 无法解析：${path}`)
  return tokens
}

/** One response value, described by keys and types only — never values. */
function describeShape(value: unknown, depth = 0): string {
  if (depth >= 3) return '…'
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    const head = describeShape(value[0], depth + 1)
    return value.length > 1 ? `[${head}, …]` : `[${head}]`
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).slice(0, 8)
    const body = entries.map(([key, item]) => `${key}: ${describeShape(item, depth + 1)}`).join(', ')
    return `{ ${body}${Object.keys(value).length > entries.length ? ', …' : ''} }`
  }
  if (value === null) return 'null'
  return typeof value
}

/**
 * Read one string through the template's response path.
 *
 * @param payload - parsed JSON response.
 * @param path - template path.
 * @returns the string at that path.
 */
export function readResponsePath(payload: unknown, path: string): string {
  const tokens = parseResponsePath(path)
  let current: unknown = payload
  for (const token of tokens) {
    if (typeof token === 'number') {
      if (!Array.isArray(current)) {
        throw new Error(`响应路径 ${path} 期望数组，实际是 ${describeShape(current)}`)
      }
      if (token >= current.length) {
        throw new Error(`响应路径 ${path} 的索引 ${String(token)} 越界（长度 ${String(current.length)}）`)
      }
      current = current[token]
      continue
    }
    if (!isRecord(current)) {
      throw new Error(`响应路径 ${path} 期望对象，实际是 ${describeShape(current)}`)
    }
    if (!Object.prototype.hasOwnProperty.call(current, token)) {
      throw new Error(`响应路径 ${path} 缺少字段 ${token}；响应结构：${describeShape(payload)}`)
    }
    current = current[token]
  }
  if (typeof current !== 'string' || current === '') {
    throw new Error(`响应路径 ${path} 不是非空字符串（实际是 ${describeShape(current)}）`)
  }
  return current
}

import { normalizeImageEndpoint } from './image-endpoint.ts'
import { isPrivateHost } from './image-net.ts'

/**
 * Validate one template and return its normalized copy.
 * @param raw - untrusted template value.
 */
export function validateTemplate(raw: unknown): ImageTemplate {
  if (!isRecord(raw)) throw new ImageConfigError('请求模板必须是 JSON 对象')
  const urlText = requireString(raw.url, 'template.url').trim()
  let url: URL
  try {
    url = new URL(urlText)
  } catch {
    throw new ImageConfigError('template.url 不是合法的 URL')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ImageConfigError('template.url 只支持 http/https')
  }
  if (url.username !== '' || url.password !== '') {
    throw new ImageConfigError('template.url 不能内嵌账号密码；请改用请求头里的 $KEY')
  }
  // A public http endpoint sends the credential in clear text; https is the
  // only scheme allowed off the local machine. Private/LAN self-hosting stays
  // available over http.
  if (url.protocol === 'http:' && !isPrivateHost(url.hostname)) {
    throw new ImageConfigError('公网接口必须使用 https；http 仅允许本机或内网地址')
  }
  // A placeholder in the URL would be sent literally (the substitution covers
  // the body and header values only), so refuse it instead of failing at the
  // provider with a confusing message.
  assertPlaceholders(urlText, 'template.url')
  if (urlText.includes('$KEY')) {
    throw new ImageConfigError('template.url 不能使用 $KEY；请把密钥放进请求头或请求体的 $KEY')
  }
  for (const [name, value] of url.searchParams) {
    if (isCredentialName(name) && value !== '') {
      throw new ImageConfigError('接口地址的查询参数里不能直接写密钥；请把密钥放进请求头或请求体的 $KEY')
    }
  }

  let headers: Record<string, string> | undefined
  if (raw.headers !== undefined) {
    if (!isRecord(raw.headers)) throw new ImageConfigError('template.headers 必须是对象')
    const entries = Object.entries(raw.headers)
    if (entries.length > MAX_HEADERS) throw new ImageConfigError(`template.headers 最多 ${String(MAX_HEADERS)} 项`)
    headers = {}
    for (const [name, value] of entries) {
      if (!HEADER_NAME_RE.test(name)) throw new ImageConfigError(`请求头名称不合法：${name}`)
      const text = requireString(value, `请求头 ${name}`)
      if (/[\r\n]/u.test(text)) throw new ImageConfigError(`请求头 ${name} 不能含换行`)
      if (text.length > MAX_HEADER_VALUE) throw new ImageConfigError(`请求头 ${name} 超过 ${String(MAX_HEADER_VALUE)} 字符`)
      assertPlaceholders(text, `请求头 ${name}`)
      // Headers expand ONLY $KEY. Any other placeholder would reach the
      // provider as a literal, so it is refused by name.
      const other = /\$(PROMPT|MODEL|SIZE|REF)(?![A-Za-z0-9_])/u.exec(text)
      if (other !== null) {
        throw new ImageConfigError(`请求头 ${name} 只能使用 $KEY；$${other[1] ?? ''} 只能放进请求体`)
      }
      if (isCredentialName(name) && !text.includes('$KEY')) {
        throw new ImageConfigError(`请求头 ${name} 是凭据字段，必须用 $KEY 引用密钥，不要直接写密钥`)
      }
      headers[name] = text
    }
  }

  if (raw.body === undefined) throw new ImageConfigError('template.body 不能为空')
  const body = raw.body as Json
  // Depth first: a deeply nested value would overflow the placeholder walk
  // before the depth check could reject it.
  if (depthOf(body) > MAX_BODY_DEPTH) throw new ImageConfigError(`template.body 嵌套超过 ${String(MAX_BODY_DEPTH)} 层`)
  assertPlaceholders(body, 'template.body')
  assertCredentialFields(body, 'template.body')
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > MAX_TEMPLATE_BYTES) {
    throw new ImageConfigError(`template.body 超过 ${String(MAX_TEMPLATE_BYTES)} 字节`)
  }

  if (!isRecord(raw.response)) throw new ImageConfigError('template.response 必须是对象')
  const path = requireString(raw.response.path, 'template.response.path')
  parseResponsePath(path)
  const encoding = raw.response.encoding
  if (encoding !== 'base64' && encoding !== 'url') {
    throw new ImageConfigError('template.response.encoding 必须是 base64 或 url')
  }

  let sizes: Partial<Record<ImageRatio, string>> | undefined
  if (raw.sizes !== undefined) {
    if (!isRecord(raw.sizes)) throw new ImageConfigError('template.sizes 必须是对象')
    sizes = {}
    for (const [ratio, value] of Object.entries(raw.sizes)) {
      if (!(IMAGE_RATIOS as readonly string[]).includes(ratio)) {
        throw new ImageConfigError(`template.sizes 的键必须是 ${IMAGE_RATIOS.join('、')}（收到 ${ratio}）`)
      }
      const text = requireString(value, `template.sizes.${ratio}`).trim()
      if (text === '' || text.length > 32) throw new ImageConfigError(`template.sizes.${ratio} 必须是 1–32 个字符`)
      sizes[ratio as ImageRatio] = text
    }
  }

  let timeoutMs: number | undefined
  if (raw.timeoutMs !== undefined) {
    if (typeof raw.timeoutMs !== 'number' || !Number.isInteger(raw.timeoutMs)) {
      throw new ImageConfigError('template.timeoutMs 必须是整数毫秒')
    }
    if (raw.timeoutMs < MIN_TIMEOUT_MS || raw.timeoutMs > MAX_TIMEOUT_MS) {
      throw new ImageConfigError(`template.timeoutMs 必须在 ${String(MIN_TIMEOUT_MS)}–${String(MAX_TIMEOUT_MS)} 之间`)
    }
    timeoutMs = raw.timeoutMs
  }

  return {
    url: normalizeImageEndpoint(url.toString()),
    ...(headers === undefined ? {} : { headers }),
    body,
    response: { path, encoding },
    ...(sizes === undefined ? {} : { sizes }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  }
}

/** Validate one profile. */
export function validateProfile(raw: unknown): ImageProfile {
  if (!isRecord(raw)) throw new ImageConfigError('配置项必须是 JSON 对象')
  const id = requireString(raw.id, 'profile.id').trim()
  if (!PROFILE_ID_RE.test(id)) {
    throw new ImageConfigError('profile.id 只允许小写字母、数字、下划线和连字符，且不以符号开头（最长 32）')
  }
  const name = requireString(raw.name ?? id, 'profile.name').trim()
  if (name === '' || name.length > MAX_PROFILE_NAME) {
    throw new ImageConfigError(`profile.name 必须是 1–${String(MAX_PROFILE_NAME)} 个字符`)
  }
  if (CONTROL_RE.test(name) || BIDI_RE.test(name)) {
    throw new ImageConfigError('profile.name 不能含控制字符或方向控制符')
  }
  const model = requireString(raw.model ?? '', 'model').trim()
  if (model.length > MAX_MODEL_LENGTH) throw new ImageConfigError(`model 超过 ${String(MAX_MODEL_LENGTH)} 字符`)
  const apiKey = requireString(raw.apiKey ?? '', 'apiKey')
  if (apiKey.length > MAX_KEY_LENGTH) throw new ImageConfigError(`apiKey 超过 ${String(MAX_KEY_LENGTH)} 字符`)
  if (CONTROL_RE.test(apiKey)) throw new ImageConfigError('apiKey 不能含控制字符')
  const template = validateTemplate(raw.template)
  // A literal key inside the template would be returned by GET and shown in
  // the settings editor; short keys are skipped to avoid false positives.
  if (apiKey !== '' && !apiKey.startsWith('$ENV:') && apiKey.length >= 8 && templateContains(template, apiKey)) {
    throw new ImageConfigError('请求模板不能包含 API Key 明文；请改用 $KEY')
  }
  return { id, name, model, apiKey, template }
}

/** Wrap the pre-profile single configuration into one default profile. */
function migrateSingleProfile(raw: Record<string, unknown>): ImageConfigFile {
  return {
    version: 2,
    defaultProfileId: 'default',
    profiles: [{
      id: 'default',
      name: '默认',
      model: requireString(raw.model ?? '', 'model').trim(),
      apiKey: requireString(raw.apiKey ?? '', 'apiKey'),
      template: validateTemplate(raw.template),
    }],
  }
}

/**
 * Validate one persisted configuration.
 *
 * A file from the single-profile generation (`version: 1`, or the same fields
 * without `profiles`) is migrated in place: it becomes one profile named
 * 默认. Everything else must be a v2 profile list with a unique default.
 */
export function validateImageConfig(raw: unknown): ImageConfigFile {
  if (!isRecord(raw)) throw new ImageConfigError('图像生成配置必须是 JSON 对象')
  if (!Array.isArray(raw.profiles)) {
    if (raw.version !== undefined && raw.version !== 1) throw new ImageConfigError('图像生成配置版本必须是 1 或 2')
    if (raw.template === undefined) throw new ImageConfigError('图像生成配置缺少 template')
    return migrateSingleProfile(raw)
  }
  if (raw.version !== undefined && raw.version !== 2) throw new ImageConfigError('图像生成配置版本必须是 2')
  if (raw.profiles.length === 0) throw new ImageConfigError('至少需要一个图像配置')
  if (raw.profiles.length > MAX_PROFILES) throw new ImageConfigError(`最多 ${String(MAX_PROFILES)} 个图像配置`)
  const profiles = raw.profiles.map(validateProfile)
  const ids = new Set<string>()
  for (const profile of profiles) {
    if (ids.has(profile.id)) throw new ImageConfigError(`配置 id 重复：${profile.id}`)
    ids.add(profile.id)
  }
  const defaultProfileId = requireString(raw.defaultProfileId, 'defaultProfileId').trim()
  if (!ids.has(defaultProfileId)) {
    throw new ImageConfigError(`默认配置不在列表中：${defaultProfileId}`)
  }
  return { version: 2, defaultProfileId, profiles }
}

/** The profile selected as default; the validator guarantees it exists. */
export function defaultProfile(config: ImageConfigFile): ImageProfile {
  return config.profiles.find(profile => profile.id === config.defaultProfileId) ?? config.profiles[0]
}

/** One profile by id, or undefined. */
export function findProfile(config: ImageConfigFile, id: string): ImageProfile | undefined {
  return config.profiles.find(profile => profile.id === id)
}

/**
 * The OpenAI-shaped starting template the settings page offers.
 *
 * The size tokens are the closest sizes the provider supports, not exact
 * ratios: 3:4 is served as 1024x1536 (2:3) and 9:16 as the same portrait
 * token. The generated image reports its real width/height, and the PPTD page
 * fits it with `cover`, so a near ratio is not a distortion.
 */
export function defaultImageTemplate(): ImageTemplate {
  return {
    url: 'https://api.openai.com/v1/images/generations',
    headers: { Authorization: 'Bearer $KEY', 'Content-Type': 'application/json' },
    body: { model: '$MODEL', prompt: '$PROMPT', size: '$SIZE', n: 1, response_format: 'b64_json' },
    response: { path: 'data[0].b64_json', encoding: 'base64' },
    sizes: { '16:9': '1536x1024', '3:4': '1024x1536', '9:16': '1024x1536', '1:1': '1024x1024' },
    timeoutMs: DEFAULT_TIMEOUT_MS,
  }
}

/** A configuration with one empty profile: present, but not usable yet. */
export function defaultImageConfig(): ImageConfigFile {
  return {
    version: 2,
    defaultProfileId: 'default',
    profiles: [{ id: 'default', name: '默认', model: '', apiKey: '', template: defaultImageTemplate() }],
  }
}

/** One environment value, only when it is an OWN string (not a prototype member). */
function environmentValue(name: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(process.env, name)) return undefined
  const value = process.env[name]
  return typeof value === 'string' ? value : undefined
}

/** The model, key and environment problems; says nothing about sizes. */
export function modelProblem(profile: ImageProfile): string | undefined {
  if (profile.model.trim() === '') return '尚未填写模型 ID'
  if (profile.apiKey.trim() === '') return '尚未填写 API Key'
  if (profile.apiKey.startsWith('$ENV:')) {
    const name = profile.apiKey.slice('$ENV:'.length).trim()
    if (name === '') return 'API Key 的 $ENV: 引用缺少变量名'
    const value = environmentValue(name)
    if (value === undefined || value === '') return `环境变量 ${name} 未设置`
  }
  return undefined
}

/** The reason a profile cannot be used, or undefined when it can. */
export function configProblem(profile: ImageProfile, ratio?: ImageRatio): string | undefined {
  const base = modelProblem(profile)
  if (base !== undefined) return base
  if (ratio !== undefined) {
    if (profile.template.sizes?.[ratio] === undefined) return `请求模板没有为 ${ratio} 配置尺寸`
    return undefined
  }
  // Without a ratio the question is "can this generate at all": a template
  // with no size entry fails every call, so it must not read as configured.
  if (Object.keys(profile.template.sizes ?? {}).length === 0) {
    return '请求模板没有配置任何画幅尺寸'
  }
  return undefined
}

/** The ratios a template can actually generate, in the canonical order. */
export function configuredRatios(template: ImageTemplate): ImageRatio[] {
  return IMAGE_RATIOS.filter(ratio => template.sizes?.[ratio] !== undefined)
}

/** Resolve the key at call time; `$ENV:NAME` is read from the environment. */
export function resolveKey(raw: string): string {
  if (!raw.startsWith('$ENV:')) return raw
  const name = raw.slice('$ENV:'.length).trim()
  if (name === '') throw new Error('API Key 的 $ENV: 引用缺少变量名')
  const value = environmentValue(name)
  if (value === undefined || value === '') throw new Error(`环境变量 ${name} 未设置`)
  return value
}

/** Values one call substitutes into the template. */
export interface TemplateValues {
  readonly prompt: string
  readonly model: string
  readonly size: string
  readonly key: string
  readonly reference?: string
}

function substituteString(value: string, values: TemplateValues): string {
  return value.replace(PLACEHOLDER_RE, (_match, name: string) => {
    switch (name as Placeholder) {
      case 'PROMPT': return values.prompt
      case 'MODEL': return values.model
      case 'SIZE': return values.size
      case 'KEY': return values.key
      case 'REF':
        if (values.reference === undefined) {
          throw new Error('请求模板含 $REF，但本次调用没有提供参考图')
        }
        return values.reference
      default:
        return _match
    }
  })
}

/**
 * Substitute the body in one pass. The replacement text is never rescanned,
 * so a prompt that mentions `$MODEL` stays literal.
 * @param body - template body.
 * @param values - call values.
 */
export function substituteBody(body: Json, values: TemplateValues): Json {
  if (typeof body === 'string') return substituteString(body, values)
  if (Array.isArray(body)) return body.map(item => substituteBody(item, values))
  if (isRecord(body)) {
    const out: Record<string, Json> = {}
    for (const [key, item] of Object.entries(body)) out[key] = substituteBody(item as Json, values)
    return out
  }
  return body
}

/**
 * Substitute header values. Only `$KEY` is meaningful here; the validator
 * already refused `$REF`.
 * @param headers - template headers.
 * @param key - resolved key.
 */
export function substituteHeaders(
  headers: Readonly<Record<string, string>> | undefined,
  key: string,
): Record<string, string> {
  if (headers === undefined) return {}
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(headers)) {
    out[name] = value.replace(PLACEHOLDER_RE, (match, placeholder: string) => (
      placeholder === 'KEY' ? key : match
    ))
  }
  return out
}

/** `host/path` of the template endpoint, for a status line without the query. */
export function endpointLabel(template: ImageTemplate): string {
  try {
    const url = new URL(template.url)
    return `${url.host}${url.pathname}`
  } catch {
    return template.url
  }
}
