/**
 * Entry validation for the MCP server fleet's two one-time imports.
 *
 * Until 0.4.0-rc.2 this plugin owned a settings page; the kernel's Connectors
 * tab manages custom servers now, and what is left here is the validator the
 * legacy `servers.json` import and the row migration share. Zero node builtins.
 *
 * @module @dsh-app/plugin-mcp/wire
 */

/** Upstream mcp-client contract: server namespace shape and size. */
export const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

/** Transport of one external MCP server (upstream mcp-client contract). */
export type McpTransport = 'stdio' | 'streamable-http'

/**
 * One configured MCP server as this validator accepts it. Field presence
 * follows the transport: stdio carries `command`/`args`/`env`/`cwd`,
 * streamable-http carries `url`/`headers`.
 */
export interface McpServerEntry {
  /** The entry's key, which is also its `serverName`. */
  readonly id: string
  /** Tool namespace, `[A-Za-z0-9_-]{1,32}`, unique among ENABLED servers. */
  readonly serverName: string
  readonly transport: McpTransport
  /** Disabled entries stay persisted but are never mounted. */
  readonly enabled: boolean
  // --- stdio ---
  readonly command?: string
  readonly args?: readonly string[]
  /** Values may reference a credential as `${credential:NAME}`; the manager resolves it per instance. */
  readonly env?: Readonly<Record<string, string>>
  readonly cwd?: string
  // --- streamable-http ---
  readonly url?: string
  /** Values may reference a credential as `${credential:NAME}`; the manager resolves it per instance. */
  readonly headers?: Readonly<Record<string, string>>
  /** Per-tool-call timeout in ms; omitted uses the upstream default (60s). */
  readonly toolCallTimeoutMs?: number
}

/**
 * Validation failure of a stored entry.
 *
 * Carries a code rather than a sentence, and `super()` keeps an English
 * developer-facing message for logs.
 */
export class McpValidationError extends Error {
  /**
   * @param code - stable message code.
   * @param params - values a message may interpolate.
   */
  constructor(readonly code: string, readonly params?: Readonly<Record<string, string | number>>) {
    super(`mcp config rejected: ${code}`)
    this.name = 'McpValidationError'
  }
}

type Raw = Record<string, unknown>

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

/**
 * Validate a string→string map (env / headers).
 * @param value - the raw field.
 * @param field - field path used in the diagnostic (`env`, `env.FOO`).
 */
function asStringRecord(value: unknown, field: string): Record<string, string> | undefined {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new McpValidationError('field.keyValue', { field })
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw new McpValidationError('field.stringValue', { field: `${field}.${key}` })
    out[key] = entry
  }
  return out
}

/**
 * Validate one raw entry object into a {@link McpServerEntry}. Throws
 * {@link McpValidationError} with a code, usable for load-time degradation
 * (caught and logged).
 * @param existingIds - ids taken by OTHER entries (the entry keeps its own).
 */
export function validateEntry(raw: unknown, existingIds: ReadonlySet<string>): McpServerEntry {
  if (!isRecord(raw)) throw new McpValidationError('entry.notObject')
  const id = asString(raw.id)
  // The id IS the key the fleet is stored under (the kernel manager derives
  // `mcp__<name>__<tool>` from it), so it carries the server-name contract.
  if (id === undefined || !SERVER_NAME_PATTERN.test(id) || existingIds.has(id)) {
    throw new McpValidationError('entry.badId')
  }
  const serverName = asString(raw.serverName)
  if (serverName === undefined || !SERVER_NAME_PATTERN.test(serverName)) {
    throw new McpValidationError('serverName.pattern')
  }
  const transport = asString(raw.transport)
  if (transport !== 'stdio' && transport !== 'streamable-http') {
    throw new McpValidationError('transport.invalid')
  }
  const entry: {
    id: string
    serverName: string
    transport: McpTransport
    enabled: boolean
    command?: string
    args?: string[]
    env?: Record<string, string>
    cwd?: string
    url?: string
    headers?: Record<string, string>
    toolCallTimeoutMs?: number
  } = { id, serverName, transport, enabled: raw.enabled !== false }

  if (transport === 'stdio') {
    const command = asString(raw.command)?.trim() ?? ''
    if (command === '') throw new McpValidationError('stdio.commandRequired')
    entry.command = command
    if (raw.args !== undefined) {
      if (!Array.isArray(raw.args) || raw.args.some(arg => typeof arg !== 'string')) {
        throw new McpValidationError('stdio.argsNotArray')
      }
      entry.args = raw.args as string[]
    }
    if (raw.env !== undefined) {
      const env = asStringRecord(raw.env, 'env')
      if (env === undefined) throw new McpValidationError('field.keyValue', { field: 'env' })
      entry.env = env
    }
    if (raw.cwd !== undefined) {
      const cwd = asString(raw.cwd)
      if (cwd === undefined || cwd.trim() === '') throw new McpValidationError('stdio.cwdRequired')
      entry.cwd = cwd.trim()
    }
  } else {
    const url = asString(raw.url)?.trim() ?? ''
    let parsed: URL | undefined
    try {
      parsed = url === '' ? undefined : new URL(url)
    } catch {
      parsed = undefined
    }
    if (parsed === undefined || (parsed.protocol !== 'http:' && parsed.protocol !== 'https:')) {
      throw new McpValidationError('http.urlInvalid')
    }
    entry.url = url
    if (raw.headers !== undefined) {
      const headers = asStringRecord(raw.headers, 'headers')
      if (headers === undefined) throw new McpValidationError('field.keyValue', { field: 'headers' })
      entry.headers = headers
    }
  }

  if (raw.toolCallTimeoutMs !== undefined) {
    const timeout = raw.toolCallTimeoutMs
    if (typeof timeout !== 'number' || !Number.isFinite(timeout) || timeout <= 0) {
      throw new McpValidationError('timeout.notPositive')
    }
    entry.toolCallTimeoutMs = Math.floor(timeout)
  }
  return entry
}
