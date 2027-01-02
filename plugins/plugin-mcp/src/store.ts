/**
 * The fleet as the kernel's `mcp-manager` row keeps it: the row's
 * `config.servers`.
 *
 * This module used to be the settings page's whole CRUD adapter over that map.
 * The page is gone (the kernel's Connectors tab manages custom servers as one
 * loader row each), and what remains is the one write the legacy
 * `servers.json` import needs: merge a batch into the map.
 *
 * Two rules survive from the adapter, each paid for by a failure mode:
 *
 * 1. **Every write is computed from the document's LIVE state.** The mutation
 *    runs inside `editor.edit`'s callback and receives `current`/`inherited` as
 *    the editor reads them; a snapshot taken before the await would silently
 *    drop a server another writer added in the window between read and write.
 * 2. **An entry is merged, never rebuilt.** The fields this version knows are
 *    written over the entry's previous raw object and everything else is kept,
 *    so a knob this version does not model survives a write made here.
 *
 * @module @dsh-app/plugin-mcp/store
 */

import { McpValidationError, validateEntry, type McpServerEntry } from './wire.ts'

export { McpValidationError, SERVER_NAME_PATTERN, validateEntry } from './wire.ts'

/** The loader row whose `config.servers` holds the fleet. */
export const MANAGER_ROW_ID = 'mcp-manager'

/** One addressable loader row, as much of it as this plugin reads; `config` is the composed configuration the row runs with. */
export interface ConfigRow {
  readonly options?: { readonly id?: unknown, readonly name?: unknown, readonly config?: unknown }
}

/**
 * Structural slice of the kernel's config editor.
 *
 * Read structurally rather than imported: the service is resolved by name from
 * the shared context. `configuration` is optional for the same reason `entries`
 * is: a line that provides the editor without it can still be told apart from
 * one that has no editor at all.
 */
export interface ConfigEditorLike {
  entries(): readonly ConfigRow[]
  configuration?(): readonly {
    readonly entry: ConfigRow
    readonly inherited: Record<string, unknown>
    readonly override: Record<string, unknown>
  }[]
  edit(
    entry: ConfigRow,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
  /** Append one loader row to the profile patch and start it. */
  insert(row: { id: string, name: string, config: Record<string, unknown> }): Promise<void>
  /**
   * Replace a row's config whether or not the row runs: a row that is switched
   * off stores the config as given and its plugin validates it when the row
   * next starts.
   */
  editRow(
    entry: ConfigRow,
    change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>,
  ): Promise<void>
  /** Remove a row the profile patch's own `insert` item lists, with that patch's overrides of it. */
  remove(entry: ConfigRow): Promise<void>
}

/** One configured server as the manager's schema accepts it. */
export type RawServer = Record<string, unknown>
/** The whole `servers` map. */
export type RawServers = Record<string, unknown>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The effective `servers` map from one editor view.
 *
 * The profile override wins over the composed layer, and only a *missing* key
 * falls through — an explicit `{}` is a real value (the user emptied the map).
 * @param view - one `configuration()` row.
 */
export function serversOf(view: { readonly inherited: Record<string, unknown>, override: Record<string, unknown> }): RawServers {
  if (isRecord(view.override.servers)) return view.override.servers
  if (isRecord(view.inherited.servers)) return view.inherited.servers
  return {}
}

function assign(target: RawServer, key: string, value: unknown): void {
  if (value === undefined) Reflect.deleteProperty(target, key)
  else target[key] = value
}

/**
 * One entry as the manager's config stores it.
 *
 * Merged over the entry's previous raw object (see rule 2 in the module docs).
 * A transport change drops the previous transport's fields, because the
 * manager refuses an entry that names both.
 *
 * @param entry - the validated entry to store.
 * @param previous - its raw form before this write, when it had one.
 * @returns the raw config object.
 */
export function toRawServer(entry: McpServerEntry, previous: RawServer | undefined): RawServer {
  const raw: RawServer = { ...previous }
  // The other transport's fields ALWAYS go, not only on a switch: the manager
  // refuses an entry that names both, and such an entry stays broken forever if
  // a save keeps it.
  for (const field of entry.transport === 'stdio' ? ['url', 'headers'] : ['command', 'args', 'env', 'cwd']) {
    Reflect.deleteProperty(raw, field)
  }
  raw.transport = entry.transport
  raw.enabled = entry.enabled
  // Modelled fields are AUTHORITATIVE: an absent value means the user cleared
  // it, so it is deleted rather than left over.
  if (entry.transport === 'stdio') {
    assign(raw, 'command', entry.command)
    assign(raw, 'args', entry.args === undefined ? undefined : [...entry.args])
    assign(raw, 'env', entry.env === undefined ? undefined : { ...entry.env })
    assign(raw, 'cwd', entry.cwd)
  } else {
    assign(raw, 'url', entry.url)
    assign(raw, 'headers', entry.headers === undefined ? undefined : { ...entry.headers })
  }
  assign(raw, 'toolCallTimeoutMs', entry.toolCallTimeoutMs)
  return raw
}

/**
 * The fleet store: today only the legacy import's batch merge.
 */
export class McpStore {
  /** What the settings page shows as the store's location. */
  constructor(
    /** Resolved per call: the editor may be mounted after activation. */
    private readonly editorOf: () => ConfigEditorLike | undefined,
    /**
     * Runs inside every write's callback, after the editor has chosen the
     * file it is about to write; a throw there leaves that file untouched.
     * The caller uses it to refuse a write whose target is the home patch —
     * the file every profile shares (see `refuseHomeTarget` in `rows.ts`).
     */
    private readonly beforeWrite: () => void = () => {},
  ) {}

  /** The row this store addresses, or undefined when the composition has none. */
  private row(): ConfigRow | undefined {
    return this.editorOf()?.entries().find((entry) => entry.options?.id === MANAGER_ROW_ID)
  }

  /**
   * The effective map, read through the editor's own view.
   *
   * Matched STRUCTURALLY: `configuration()` may hand back row objects that are
   * not the same JS object `entries()` returned, and an identity match would
   * then read nothing.
   */
  private rawServers(): RawServers {
    const editor = this.editorOf()
    if (editor === undefined) return {}
    const view = editor.configuration?.().find((candidate) => candidate.entry.options?.id === MANAGER_ROW_ID)
    if (view === undefined) {
      // The row exists but its configuration cannot be read. Answering `{}` here
      // would report an empty fleet for a manager that is mounting servers.
      throw new McpValidationError('store.unreadable', { row: MANAGER_ROW_ID })
    }
    return serversOf(view)
  }

  /**
   * Apply one mutation to the document's live `servers` map.
   *
   * The callback runs inside `editor.edit`, so it sees the current document
   * (rule 1) and its result is what gets persisted. A callback that returns
   * `undefined` leaves the document untouched.
   *
   * @param change - derives the next `servers` map, or undefined for no write.
   * @throws McpValidationError when the row or its configuration is unreadable, and the beforeWrite hook's error when it refuses the write's target.
   */
  private async mutate(change: (servers: RawServers, previous: (key: string) => RawServer | undefined) => RawServers | undefined): Promise<void> {
    const editor = this.editorOf()
    const row = this.row()
    if (editor === undefined || row === undefined) {
      throw new McpValidationError('store.unavailable', { row: MANAGER_ROW_ID })
    }
    if (editor.configuration === undefined) {
      // Without the view we cannot read what is there, and writing anyway would
      // replace the whole map with a guess. Refuse instead.
      throw new McpValidationError('store.unreadable', { row: MANAGER_ROW_ID })
    }
    await editor.edit(row, (current, inherited) => {
      this.beforeWrite()
      const servers = serversOf({ inherited, override: current })
      const next = change(servers, (key) => (isRecord(servers[key]) ? servers[key] as RawServer : undefined))
      return next === undefined ? current : { ...current, servers: next }
    })
  }

  /**
   * Merge a batch (the one-time migration of the old file) into the row.
   *
   * Keys already configured are left alone: the row is what the kernel reads
   * and a user may have edited it since. One write for the whole batch, so a
   * half-migrated fleet never lands in the document.
   *
   * @param entries - validated entries to add.
   * @returns how many entries were written (0 when every key already existed).
   */
  async importAll(entries: readonly McpServerEntry[]): Promise<number> {
    // This pre-read only decides whether a write is needed.
    const present = this.rawServers()
    if (entries.every((entry) => Object.hasOwn(present, entry.serverName))) return 0
    let written = 0
    await this.mutate((servers, previous) => {
      const next = { ...servers }
      for (const entry of entries) {
        if (Object.hasOwn(next, entry.serverName)) continue
        next[entry.serverName] = toRawServer(entry, previous(entry.serverName))
        written += 1
      }
      return written === 0 ? undefined : next
    })
    return written
  }
}
