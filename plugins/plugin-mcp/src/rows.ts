/**
 * Move the fleet off the manager row's `config.servers`, one loader row per
 * server.
 *
 * Until 0.4.0-rc.2 this plugin's settings page stored every server as an entry
 * of the `mcp-manager` row's `config.servers` map. The kernel's Connectors tab
 * manages a custom server as a loader ROW of its own
 * (`@deepseek-ai/dsh-mcp-manager/server`, id `mcp-server-<name>`) and lists
 * only rows — a `servers` entry keeps running there, but nothing lets the user
 * see, edit or remove it. So each profile-written entry is moved onto its row
 * once, and the page is gone.
 *
 * The move itself is the one the manager's own README describes ("a layer that
 * deletes a `servers` entry and adds the row of the same name moves the server
 * to the row"), done through the kernel's config editor because the profile
 * patch is the kernel's to write:
 *
 *   1. delete the entry from `servers` (`editor.edit`) — it must go first: a
 *      row naming a server a `servers` entry still holds fails to activate;
 *   2. append the row (`editor.insert`). The editor starts the row and refuses
 *      the write — restoring the file — when it does not activate, so a server
 *      the row form cannot carry (a field its schema rejects) puts the entry
 *      back where it was and is reported;
 *   3. an entry that was DISABLED is switched off on its row right after, and
 *      the switch is VERIFIED by reading the plugin manager's list again. The
 *      row has no `enabled` field, so the server starts once during the move;
 *      that is the price of the row form (the kernel's own page inserts the
 *      same way), it is logged when it happens, and a switch that does not
 *      land is retried at every start until it does — a server the user turned
 *      off must not stay running because one call failed.
 *
 * The state file (`storages/dsh-app-plugin-mcp/row-migration.json`, created
 * 0600) carries three lists and nothing else once a start ends well:
 *
 *   - `entries` — originals of moves that did not end well: an interrupted
 *     move (the process died between the two writes) or a refused row whose
 *     entry could not be put back. It is the hand-recovery source, and the
 *     next start reconciles it (see {@link moveServersOntoRows});
 *   - `failed` — names whose row the kernel refused. They are never attempted
 *     again (retrying on every start would unmount and remount a working
 *     server each boot for nothing) and are reported on every start, because
 *     no page shows a `servers` entry any more;
 *   - `switchOff` — rows that should be off and are not.
 *
 * Only entries the PROFILE wrote move (`configuration().override.servers`, the
 * layer this plugin's page and the legacy import wrote to). A server a bundle
 * or deployment layer contributes is not this plugin's to relocate.
 *
 * @module @dsh-app/plugin-mcp/rows
 */

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { MANAGER_ROW_ID, serversOf, type ConfigEditorLike, type ConfigRow, type RawServer, type RawServers } from './store.ts'

/** The loader row one server is declared as. */
export const SERVER_ROW = '@deepseek-ai/dsh-mcp-manager/server'

/** The row id the kernel's Connectors tab gives a server — the same scheme, so a moved server is one it can edit. */
export function serverRowId(name: string): string {
  return `mcp-server-${name}`
}

/** One row of the plugin manager's list, as much as the switch needs. */
export interface PluginListRowLike {
  /** The loader entry's full id — what `setPluginEnabled` addresses (not the bare row id). */
  readonly entryId: string
  readonly moduleName: string
  readonly enabled: boolean
  readonly readOnlyReason?: string
}

/**
 * Structural slice of the kernel's plugin manager: the list and the switch a
 * profile row is turned off with. The switch does not throw on an unknown id;
 * it reports `application: 'failed'` — which is why every result is read.
 */
export interface PluginManagerLike {
  listPlugins(): Promise<readonly PluginListRowLike[]>
  setPluginEnabled(id: string, enabled: boolean): Promise<{ readonly application: string, readonly error?: unknown }>
}

/** The state file: what is still pending, what was refused, and what should be off. */
export interface RowMigrationState {
  readonly version: 1
  /** Originals of moves that did not end well (see the module docs). */
  readonly entries: Record<string, RawServer>
  /** Names whose row the kernel refused; never attempted again. */
  readonly failed: string[]
  /** Rows that should be off and are not; retried at every start. */
  readonly switchOff: string[]
}

/** What one start did. */
export interface RowMigrationReport {
  readonly moved: readonly string[]
  readonly failed: readonly { readonly name: string, readonly reason: string }[]
  /** Names left alone because an earlier start saw their row refused. */
  readonly skipped: readonly string[]
  /** Names still running although they should be off after this start. */
  readonly stillOn: readonly string[]
  /** Why nothing was attempted at all this start, when that is what happened. */
  readonly heldBack?: string
}

/** The dependencies one start needs. */
export interface RowMigrationDeps {
  readonly editor: ConfigEditorLike
  readonly plugins: PluginManagerLike
  /** Absolute path of the state file (see the module docs). */
  readonly stateFile: string
  /**
   * Absolute path of the HOME patch (`<DSH_HOME>/cordis.patch.yml`), the layer
   * every profile of this installation shares. The kernel's editor writes to
   * the topmost layer that configures a row, so a `mcp-manager` row in there
   * would make this migration rewrite that shared file — it is held back then.
   */
  readonly homePatchFile: string
  readonly log: (message: string) => void
  readonly warn: (message: string) => void
}

const EMPTY_STATE: RowMigrationState = { version: 1, entries: {}, failed: [], switchOff: [] }
const NOTHING: RowMigrationReport = { moved: [], failed: [], skipped: [], stillOn: [] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Whether the home patch configures the `mcp-manager` row — and so is the
 * layer the editor would write its `servers` to.
 *
 * Deliberately a prefilter, not a parse: a `mcp-manager` row anywhere in the
 * file (even in a comment) holds the migration back. That can only be too
 * cautious, and too cautious costs nothing here — the servers keep running
 * from where they are. An unreadable file is taken as a match for the same
 * reason.
 * @param file - absolute path of the home patch.
 */
export function homeLayerHoldsManager(file: string): boolean {
  if (!existsSync(file)) return false
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return true
  }
  // The row's own line, written or commented out; a longer id (`mcp-manager-x`) is not a match.
  return /(^|\n)[ \t]*(?:#[ \t]*)?-[ \t]*id:[ \t]*["']?mcp-manager(?![\w-])/u.test(text)
}

/** A name as it appears in a log line: quoted, and unable to forge a line break. */
function quoted(name: string): string {
  return JSON.stringify(name)
}

function namesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string') : []
}

/**
 * Read the state file, if there is one.
 *
 * A file that cannot be parsed, or is of another version, is renamed aside
 * rather than overwritten: it may hold the only copy of a server's
 * configuration.
 * @param file - absolute path of the state file.
 * @param warn - warning sink.
 * @returns the state, empty when there is none.
 */
export function readRowMigrationState(file: string, warn: (message: string) => void): RowMigrationState {
  if (!existsSync(file)) return { ...EMPTY_STATE, entries: {} }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    return setAside(file, `unreadable (${messageOf(error)})`, warn)
  }
  if (!isRecord(parsed) || parsed.version !== 1) return setAside(file, 'not a version 1 state file', warn)
  const entries: Record<string, RawServer> = {}
  if (isRecord(parsed.entries)) {
    for (const [name, raw] of Object.entries(parsed.entries)) {
      if (isRecord(raw)) entries[name] = raw
    }
  }
  return { version: 1, entries, failed: namesOf(parsed.failed), switchOff: namesOf(parsed.switchOff) }
}

/** Rename an unusable state file aside and answer an empty state. */
function setAside(file: string, why: string, warn: (message: string) => void): RowMigrationState {
  const aside = `${file}.unusable-${Date.now()}`
  try {
    renameSync(file, aside)
    warn(`mcp row migration: the state file is ${why}; it was moved to ${aside} and ignored`)
  } catch (error) {
    warn(`mcp row migration: the state file is ${why} and could not be moved aside (${messageOf(error)}); it was ignored`)
  }
  return { ...EMPTY_STATE, entries: {} }
}

/** Write the state file: owner-only, through a rename, so a reader never sees half of it. */
function writeRowMigrationState(file: string, state: RowMigrationState): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  renameSync(tmp, file)
}

/** Remove the state file; a file that is already gone is fine. */
function removeRowMigrationState(file: string): void {
  try {
    unlinkSync(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
}

/** The override's `servers` map without one key. */
function withoutKey(current: Record<string, unknown>, name: string): RawServers {
  const servers: RawServers = isRecord(current.servers) ? { ...current.servers } : {}
  Reflect.deleteProperty(servers, name)
  return servers
}

/** Whether the composition holds the row one server would live on. */
function hasRow(deps: RowMigrationDeps, name: string): boolean {
  const rowId = serverRowId(name)
  return deps.editor.entries().some((entry) => entry.options?.id === rowId)
}

/** The plugin manager's row for one server, by bare id or by its full entry id. */
function listedRow(rows: readonly PluginListRowLike[], name: string): PluginListRowLike | undefined {
  const rowId = serverRowId(name)
  return rows.find((row) => row.moduleName === SERVER_ROW && (row.entryId === rowId || row.entryId.endsWith(`:${rowId}`)))
}

/**
 * Switch one server's row off and verify it; returns why it is still on, or
 * undefined when it is off.
 *
 * The id is the one the manager's own list reports. Passing the bare row id
 * instead is not refused — `setPluginEnabled` answers `unknown-plugin` inside
 * its result — and the server simply stays up, which is why the result and the
 * list are both read before this answers undefined.
 */
async function switchOffRow(deps: RowMigrationDeps, name: string): Promise<string | undefined> {
  const before = listedRow(await deps.plugins.listPlugins(), name)
  if (before === undefined) return `the plugin manager lists no row for ${quoted(serverRowId(name))}`
  if (before.enabled === false) return undefined
  if (before.readOnlyReason !== undefined) return `the row is read-only (${before.readOnlyReason})`
  let result: { readonly application: string, readonly error?: unknown }
  try {
    result = await deps.plugins.setPluginEnabled(before.entryId, false)
  } catch (error) {
    return `switching it off threw: ${messageOf(error)}`
  }
  const after = listedRow(await deps.plugins.listPlugins(), name)
  if (after?.enabled === false) return undefined
  if (result.application === 'failed') return `switching it off was refused: ${JSON.stringify(result.error ?? 'no detail')}`
  if (after?.readOnlyReason !== undefined) return `the row is read-only (${after.readOnlyReason})`
  return `the row still reports enabled after ${result.application}`
}

/** How one move ended: on its row (and off, when it should be), or not moved. */
type MoveOutcome =
  | { readonly moved: true, readonly stillOn: boolean }
  | {
    readonly moved: false
    readonly reason: string
    readonly orphaned: boolean
    /** Whether the kernel refused the row itself (recorded, never retried) or something else stopped the move (retried). */
    readonly recorded: boolean
    /** Whether the `mcp-manager` row could not be written at all — then no later entry can move this start either. */
    readonly stopBatch: boolean
  }

/**
 * Move one entry onto its row.
 */
async function moveOne(deps: RowMigrationDeps, managerRow: ConfigRow, name: string, raw: RawServer): Promise<MoveOutcome> {
  const rowId = serverRowId(name)
  // A clash is not this entry's fault and costs nothing to retry (nothing is
  // written before this check), so it is reported but not recorded.
  if (hasRow(deps, name)) {
    return { moved: false, reason: `a loader row ${JSON.stringify(rowId)} already exists`, orphaned: false, recorded: false, stopBatch: false }
  }
  // The row config is `serverName` plus the entry's own fields; a row takes no
  // `enabled` (its switch is the loader row's).
  const { enabled: _enabled, ...fields } = raw
  const config: RawServer = { serverName: name, ...fields }

  // The editor refuses a write to a row that is not active — one invalid
  // entry anywhere in `servers` fails the whole `mcp-manager` row — and it
  // refuses while an unrelated row failed to re-activate. Either way the row
  // cannot be written this start, for this entry and every other one.
  try {
    await deps.editor.edit(managerRow, (current) => ({ ...current, servers: withoutKey(current, name) }))
  } catch (error) {
    return { moved: false, reason: `the mcp-manager row could not be written (${messageOf(error)})`, orphaned: false, recorded: false, stopBatch: true }
  }
  try {
    await deps.editor.insert({ id: rowId, name: SERVER_ROW, config })
  } catch (error) {
    const reason = messageOf(error)
    try {
      await deps.editor.edit(managerRow, (current) => ({ ...current, servers: { ...withoutKey(current, name), [name]: raw } }))
    } catch (restoreError) {
      deps.warn(`mcp row migration: the row for ${quoted(name)} was refused AND the entry could not be put back `
        + `(${messageOf(restoreError)}); it is now only in ${deps.stateFile}`)
      return { moved: false, reason, orphaned: true, recorded: true, stopBatch: false }
    }
    deps.warn(`mcp row migration: ${quoted(name)} stays in mcp-manager config.servers (its row was refused: ${reason})`)
    return { moved: false, reason, orphaned: false, recorded: true, stopBatch: false }
  }
  if (raw.enabled === false) {
    const why = await switchOffRow(deps, name)
    if (why !== undefined) {
      deps.warn(`mcp row migration: ${quoted(name)} was disabled before the move and is running on its row now `
        + `(${why}); the switch-off is retried at every start — turn it off under Plugins → Connectors to do it now`)
      return { moved: true, stillOn: true }
    }
    deps.log(`mcp row migration: ${quoted(name)} was disabled before the move; it started once and was switched off on its row`)
  }
  return { moved: true, stillOn: false }
}

/** One migration at a time: the scoped `inject` that runs this re-fires whenever an injected service is rebuilt, while the earlier run may still be awaiting a write. */
let inFlight: Promise<RowMigrationReport> | undefined

/**
 * Move every profile-written `servers` entry onto its own loader row, once,
 * and finish what an earlier start left open.
 *
 * A no-op when the profile override holds no servers, nothing is pending and
 * nothing was refused. Re-entrant calls join the run in flight instead of
 * interleaving with it — two runs reading the same state file would each take
 * the other's in-progress move for an interrupted one.
 *
 * @param deps - the editor, the plugin manager, the state file, the home patch and two log sinks.
 * @returns what this start did, for the caller's log.
 */
export function moveServersOntoRows(deps: RowMigrationDeps): Promise<RowMigrationReport> {
  if (inFlight !== undefined) return inFlight
  const run = migrate(deps)
  inFlight = run
  void run.then(() => { if (inFlight === run) inFlight = undefined }, () => { if (inFlight === run) inFlight = undefined })
  return run
}

async function migrate(deps: RowMigrationDeps): Promise<RowMigrationReport> {
  const moved: string[] = []
  const refused: Array<{ name: string, reason: string }> = []
  const managerRow = deps.editor.entries().find((entry) => entry.options?.id === MANAGER_ROW_ID)
  if (managerRow === undefined) {
    deps.warn(`mcp row migration: the composed tree has no ${quoted(MANAGER_ROW_ID)} loader row; nothing was moved`)
    return { ...NOTHING, heldBack: 'no mcp-manager row' }
  }
  // The editor writes to the topmost layer that configures a row. With the
  // `mcp-manager` row in the HOME patch that layer is the one every profile of
  // this installation shares: deleting an entry there would take the server
  // from every other profile, while its row would land in this one only.
  if (homeLayerHoldsManager(deps.homePatchFile)) {
    const why = 'the home patch configures the mcp-manager row'
    deps.warn(`mcp row migration: held back — ${why} (${deps.homePatchFile}); servers configured there are shared by every profile `
      + 'and stay where they are. To manage them on the Connectors page, move them into this profile by hand')
    return { ...NOTHING, heldBack: why }
  }
  const view = deps.editor.configuration?.().find((candidate) => candidate.entry.options?.id === MANAGER_ROW_ID)
  if (view === undefined) {
    const why = 'the mcp-manager row\'s configuration cannot be read'
    deps.warn(`mcp row migration: ${why}; nothing was moved`)
    return { ...NOTHING, heldBack: why }
  }
  // A copy: the view's records are the editor's, and the restore below adds to it.
  const override: RawServers = isRecord(view.override.servers) ? { ...view.override.servers } : {}
  // `serversOf` is what the manager mounts; it is read here only to name, in
  // the log, servers that exist but are not this plugin's to move.
  const inheritedOnly = Object.keys(serversOf(view)).filter((name) => !Object.hasOwn(override, name))
  if (inheritedOnly.length > 0) {
    deps.log(`mcp row migration: ${String(inheritedOnly.length)} server(s) come from a composed layer, not the profile, `
      + `and stay where they are: ${inheritedOnly.map(quoted).join(', ')}`)
  }

  const state = readRowMigrationState(deps.stateFile, deps.warn)
  const entries = state.entries
  const failed = new Set(state.failed)
  const switchOff = new Set(state.switchOff)

  // --- 1. finish what an earlier start left open --------------------------------
  for (const [name, raw] of Object.entries(entries)) {
    if (hasRow(deps, name)) {
      // The insert landed; only the bookkeeping (and maybe the switch) was cut short.
      if (raw.enabled === false) switchOff.add(name)
      Reflect.deleteProperty(entries, name)
      deps.log(`mcp row migration: ${quoted(name)} had reached its row before an earlier start was cut short`)
    } else if (!Object.hasOwn(override, name)) {
      // Cut short between the two writes: the entry is in no live configuration.
      try {
        await deps.editor.edit(managerRow, (current) => ({ ...current, servers: { ...withoutKey(current, name), [name]: raw } }))
        Reflect.deleteProperty(entries, name)
        override[name] = raw
        deps.warn(`mcp row migration: an earlier start was cut short while moving ${quoted(name)}; it was put back into mcp-manager config.servers and moves now`)
      } catch (error) {
        deps.warn(`mcp row migration: an earlier start was cut short while moving ${quoted(name)}, and putting it back failed `
          + `(${messageOf(error)}); it is only in ${deps.stateFile}`)
      }
    } else {
      // The entry is back in `servers` (a refused row whose rollback landed).
      Reflect.deleteProperty(entries, name)
    }
  }

  // --- 2. rows that should be off ---------------------------------------------
  for (const name of [...switchOff]) {
    if (!hasRow(deps, name)) {
      switchOff.delete(name)
      continue
    }
    const why = await switchOffRow(deps, name)
    if (why === undefined) {
      switchOff.delete(name)
      deps.log(`mcp row migration: ${quoted(name)} is switched off on its row now`)
    } else {
      deps.warn(`mcp row migration: ${quoted(name)} should be off and is running (${why}); turn it off under Plugins → Connectors`)
    }
  }

  // --- 3. move what the profile still holds -------------------------------------
  const skipped = Object.keys(override).filter((name) => failed.has(name))
  if (skipped.length > 0) {
    deps.warn(`mcp row migration: ${String(skipped.length)} server(s) could not be moved and no page shows them: `
      + `${skipped.map(quoted).join(', ')}; they keep running from mcp-manager config.servers — `
      + `add them under Plugins → Connectors under a new name, or fix the entry by hand (the record is ${deps.stateFile})`)
  }
  const candidates: Array<[string, RawServer]> = []
  for (const [name, raw] of Object.entries(override)) {
    if (failed.has(name)) continue
    if (!isRecord(raw)) {
      deps.warn(`mcp row migration: the ${quoted(name)} entry is not an object and was left in place`)
      continue
    }
    candidates.push([name, raw])
  }
  if (candidates.length > 0) {
    // The copy comes before the first write: it is the only record of an entry
    // whose move is interrupted between the two writes. A body stays in it only
    // while something is genuinely pending — never after a clean start.
    const pending: Record<string, RawServer> = { ...entries }
    for (const [name, raw] of candidates) pending[name] = raw
    writeRowMigrationState(deps.stateFile, { version: 1, entries: pending, failed: [...failed], switchOff: [...switchOff] })
    deps.log(`mcp row migration: moving ${String(candidates.length)} server(s) onto their own rows; `
      + `the originals are kept at ${deps.stateFile} until each has landed`)

    for (const [name, raw] of candidates) {
      const outcome = await moveOne(deps, managerRow, name, raw)
      // The original leaves the file unless the entry is in no live
      // configuration: a refused row normally puts it back, and then nothing
      // is pending for it any more.
      if (!(outcome.moved === false && outcome.orphaned)) Reflect.deleteProperty(pending, name)
      if (outcome.moved) {
        moved.push(name)
        if (outcome.stillOn) switchOff.add(name)
        continue
      }
      refused.push({ name, reason: outcome.reason })
      if (outcome.recorded) failed.add(name)
      if (outcome.stopBatch) {
        // Nothing else can move this start; the entries not yet attempted are
        // untouched in `servers`, so they are not pending either.
        for (const [rest] of candidates) {
          if (!moved.includes(rest) && !refused.some((item) => item.name === rest)) Reflect.deleteProperty(pending, rest)
        }
        deps.warn(`mcp row migration: ${outcome.reason}; ${String(candidates.length - moved.length - 1)} later server(s) were not attempted `
          + 'and stay in mcp-manager config.servers — fix the mcp-manager row (its activation diagnostic names the entry) and restart')
        break
      }
    }
    for (const key of Object.keys(entries)) Reflect.deleteProperty(entries, key)
    Object.assign(entries, pending)
  }

  if (Object.keys(entries).length === 0 && failed.size === 0 && switchOff.size === 0) {
    removeRowMigrationState(deps.stateFile)
  } else {
    writeRowMigrationState(deps.stateFile, { version: 1, entries, failed: [...failed], switchOff: [...switchOff] })
  }
  if (moved.length > 0) deps.log(`mcp row migration: moved ${String(moved.length)} server(s) onto their own rows: ${moved.map(quoted).join(', ')}`)
  return { moved, failed: refused, skipped, stillOn: [...switchOff] }
}
