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
 * patch is the kernel's to write. Three things can hold the whole migration
 * back, and each leaves every server exactly where it is:
 *
 *   - the HOME patch overrides the `mcp-manager` row's config. The editor
 *     writes to the topmost layer that configures a row, so that would be the
 *     file every profile of this installation shares: deleting an entry there
 *     takes the server from every other profile, while its row would land in
 *     this one only. The patch is PARSED with the kernel's own YAML dialect,
 *     never matched by text — a `name:` written before `id:`, a flow mapping
 *     or an anchor are all the same row to the kernel, and a pattern that
 *     misses one of them rewrites the shared file. The same test runs again
 *     INSIDE every write's callback, after the editor has chosen that write's
 *     target — the home patch is one file every profile's editor writes, and a
 *     check made before the batch is stale by then;
 *   - the Connectors tab's own row (`client-ui-connectors`) is not in the
 *     composition. The shell mounts it; a shell older than this plugin ships
 *     an overlay without it, and a row moved there would be on no page;
 *   - the kernel services the migration writes through are missing.
 *
 * An ENABLED entry moves in two writes: delete it from `servers`
 * (`editor.edit`) — it must go first, a row naming a server a `servers`
 * entry still holds fails to activate — then append the row (`editor.insert`).
 * The editor starts the row and refuses the write, restoring the file, when it
 * does not activate; the entry then goes back where it was.
 *
 * A DISABLED entry never starts. A row takes no `enabled` (its switch is the
 * loader row's own) and `insert` always starts what it inserts, so the row is
 * created with a PLACEHOLDER config — an unreachable loopback URL, nothing
 * executable — switched off through the plugin manager (with the entry id its
 * own list reports, and verified by reading that list again), and only then
 * given the server's real configuration through `editRow`, which stores a
 * switched-off row's config without starting it. Turning a server off is the
 * user's standing decision; the migration must not be the thing that runs it
 * once. If the switch or the write does not land, the placeholder row is
 * removed and the entry goes back — off, as it was.
 *
 * The state file (`storages/dsh-app-plugin-mcp/row-migration.json`, created
 * 0600) carries three maps and nothing else once a start ends well:
 *
 *   - `entries` — originals of moves that did not end well: an interrupted
 *     move (the process died between two writes) or a refused row whose entry
 *     could not be put back. It is the hand-recovery source, and the next
 *     start reconciles it (see {@link moveServersOntoRows}). A pending move
 *     whose row now carries ANOTHER configuration — the user's — is left
 *     alone and its original moves to `conflicts`. Another module's row
 *     under the same id is no row of this server's: the original goes back
 *     into `servers`, where it runs, and the clash is reported;
 *   - `failed` — name → digest of the entry for every server whose row the
 *     kernel refused. The same entry is never attempted again (retrying on
 *     every start would unmount and remount a working server each boot for
 *     nothing); an entry edited since then is a different entry and is tried
 *     once more. They are reported on every start, because no page shows a
 *     `servers` entry any more;
 *   - `conflicts` — originals of pending moves whose row the user has since
 *     taken over on the Connectors page. Kept for hand recovery only; no
 *     start restores them. Kept in `entries` instead, a server the user
 *     later deletes would be put back and started.
 *
 * Only entries the PROFILE wrote move (`configuration().override.servers`, the
 * layer this plugin's page and the legacy import wrote to — guaranteed by the
 * home-patch hold-back). A server a bundle or deployment layer contributes is
 * not this plugin's to relocate.
 *
 * @module @dsh-app/plugin-mcp/rows
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { MANAGER_ROW_ID, serversOf, type ConfigEditorLike, type ConfigRow, type RawServer, type RawServers } from './store.ts'

/** The loader row one server is declared as. */
export const SERVER_ROW = '@deepseek-ai/dsh-mcp-manager/server'

/** The module of the row whose `config.servers` holds the fleet. */
export const MANAGER_ROW_PACKAGE = '@deepseek-ai/dsh-mcp-manager'

/** The kernel's Connectors page: the row the shell mounts, and the only page that lists server rows. */
export const CONNECTORS_ROW_ID = 'client-ui-connectors'

/** The filename of the home patch every profile of an installation shares. */
export const HOME_PATCH_FILENAME = 'cordis.patch.yml'

/**
 * What a disabled server's row is created with: an unreachable loopback
 * address, so the row activates (it must, for `insert` to keep it) while
 * nothing executable and nothing remote is ever reached.
 */
export const PLACEHOLDER_URL = 'http://127.0.0.1:1/.dsh-app-mcp-migration-placeholder'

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

/** The state file: what is still pending, which entries the kernel refused, and what is kept for hand recovery only. */
export interface RowMigrationState {
  readonly version: 1
  /** Originals of moves that did not end well (see the module docs). */
  readonly entries: Record<string, RawServer>
  /** name → digest of each entry whose row the kernel refused. */
  readonly failed: Record<string, string>
  /** Originals whose row the user has since taken over: kept, never restored (see the module docs). */
  readonly conflicts: Record<string, RawServer>
}

/** What one start did. */
export interface RowMigrationReport {
  readonly moved: readonly string[]
  readonly failed: readonly { readonly name: string, readonly reason: string }[]
  /** Names left alone because the kernel refused this very entry on an earlier start. */
  readonly skipped: readonly string[]
  /** Why nothing was attempted at all this start, when that is what happened. */
  readonly heldBack?: string
}

/** The dependencies one start needs. */
export interface RowMigrationDeps {
  readonly editor: ConfigEditorLike
  readonly plugins: PluginManagerLike
  /** Absolute path of the state file (see the module docs). */
  readonly stateFile: string
  /** Absolute path of the HOME patch (`<DSH_HOME>/cordis.patch.yml`). */
  readonly homePatchFile: string
  readonly log: (message: string) => void
  readonly warn: (message: string) => void
}

/** How one move ended: on its row, or not moved. */
type MoveOutcome =
  | { readonly moved: true }
  | {
    readonly moved: false
    readonly reason: string
    /** The entry is in no live configuration — the state file holds its only copy. */
    readonly orphaned: boolean
    /** Whether the kernel refused the row itself (recorded, not retried until the entry changes). */
    readonly recorded: boolean
    /** Whether the `mcp-manager` row could not be written at all — then no later entry can move this start either. */
    readonly stopBatch: boolean
  }

const NOTHING: RowMigrationReport = { moved: [], failed: [], skipped: [] }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** A name as it appears in a log line: quoted, and unable to forge a line break. */
function quoted(name: string): string {
  return JSON.stringify(name)
}

/** JSON with sorted keys, so two configs compare by content and not by key order. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (!isRecord(value)) return JSON.stringify(value) ?? 'null'
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`
}

/** A digest of one entry's content: what tells an edited entry apart from the one the kernel refused. */
function fingerprint(raw: RawServer): string {
  return createHash('sha256').update(stableJson(raw)).digest('hex')
}

/**
 * Whether the home patch overrides the `mcp-manager` row's CONFIG — the one
 * condition under which the kernel's editor makes that shared file its write
 * target for the row.
 *
 * The predicate is the editor's own (`matchesOverride` + `overridesConfig` in
 * `dsh-config-editor`): an item with the row's id, no `insert` list, no `name`
 * — absent, empty or null all count as none, exactly as the kernel's
 * `!patch.name` reads them — or this module's own name, and an own `config`
 * key. The text is parsed with the kernel's YAML dialect, so key order,
 * quoting, flow style, anchors and aliases all resolve to the same answer the
 * kernel computes; `<<` merge keys are EXPANDED here, which can only make this
 * more cautious. Anything that cannot be parsed is taken as a match: the
 * migration can only be too cautious here, and cautious costs nothing — the
 * servers keep running from where they are.
 * @param text - the home patch's contents.
 */
export function homeLayerOverridesManager(text: string): boolean {
  return homeLayerOverrides(text, MANAGER_ROW_ID, MANAGER_ROW_PACKAGE)
}

/** {@link homeLayerOverridesManager} for any one loader row: the editor's predicate, parametrized by row. */
function homeLayerOverrides(text: string, rowId: string, rowName: string): boolean {
  let items: unknown
  try {
    items = parseYaml(text, { merge: true })
  } catch {
    return true
  }
  // An empty document overrides nothing. The kernel reads the file as a LIST
  // of patch items; any other shape is not one this plugin can reason about,
  // so it is not proven safe either.
  if (items === null || items === undefined) return false
  if (!Array.isArray(items)) return true
  return items.some((item) => isRecord(item)
    && item.id === rowId
    && item.insert === undefined
    && (!item.name || item.name === rowName)
    && Object.hasOwn(item, 'config'))
}

/**
 * {@link homeLayerOverridesManager} for the file on disk; absent means no
 * override, unreadable means not proven safe.
 * @param file - absolute path of the home patch.
 */
export function homeFileOverridesManager(file: string): boolean {
  return homeFileOverrides(file, MANAGER_ROW_ID, MANAGER_ROW_PACKAGE)
}

function homeFileOverrides(file: string, rowId: string, rowName: string): boolean {
  if (!existsSync(file)) return false
  try {
    return homeLayerOverrides(readFileSync(file, 'utf8'), rowId, rowName)
  } catch {
    return true
  }
}

/** Why a write was refused inside the editor's callback: its target is the home patch. */
export class HomeOverrideError extends Error {
  constructor(file: string, rowId: string) {
    super(`the home patch came to configure the ${rowId} row (${file})`)
    this.name = 'HomeOverrideError'
  }
}

/**
 * Refuse a write whose target is the home patch — from INSIDE the editor's
 * write callback.
 *
 * `editor.edit` and `editRow` choose their target file under the profile and
 * home locks, right before the callback runs, and commit only what it returns.
 * A check made before the batch is stale by the time of the write: the home
 * patch is the one file every profile's editor writes, and a hand edit is
 * serialized with nothing. Here the same bytes the editor just read are read
 * once more; a throw leaves the file untouched and the state file the only
 * record, which the next start reconciles.
 * @param file - absolute path of the home patch.
 * @param rowId - the loader row about to be written.
 * @param rowName - that row's module, for the `name` test.
 * @throws HomeOverrideError when the home patch overrides the row.
 */
export function refuseHomeTarget(file: string, rowId: string = MANAGER_ROW_ID, rowName: string = MANAGER_ROW_PACKAGE): void {
  if (homeFileOverrides(file, rowId, rowName)) throw new HomeOverrideError(file, rowId)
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
  if (!existsSync(file)) return { version: 1, entries: {}, failed: {}, conflicts: {} }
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
  const failed: Record<string, string> = {}
  if (isRecord(parsed.failed)) {
    for (const [name, digest] of Object.entries(parsed.failed)) {
      if (typeof digest === 'string') failed[name] = digest
    }
  }
  // Absent in a file written before this field existed; nothing else reads it.
  const conflicts: Record<string, RawServer> = {}
  if (isRecord(parsed.conflicts)) {
    for (const [name, raw] of Object.entries(parsed.conflicts)) {
      if (isRecord(raw)) conflicts[name] = raw
    }
  }
  return { version: 1, entries, failed, conflicts }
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
  return { version: 1, entries: {}, failed: {}, conflicts: {} }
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

/** The config a server's row carries: `serverName` plus the entry's own fields. A row takes no `enabled`. */
function rowConfigFor(name: string, raw: RawServer): RawServer {
  const { enabled: _enabled, ...fields } = raw
  return { serverName: name, ...fields }
}

function placeholderConfig(name: string): RawServer {
  return { serverName: name, transport: 'streamable-http', url: PLACEHOLDER_URL }
}

/** Whether a row still carries the placeholder a disabled server's row was created with. */
function isPlaceholderConfig(config: unknown): boolean {
  return isRecord(config) && Object.keys(config).length === 3 && stableJson(config) === stableJson(placeholderConfig(String(config.serverName)))
}

/** The loader entry of one server's row, when the composition holds it. */
function rowEntryOf(deps: RowMigrationDeps, name: string): ConfigRow | undefined {
  const rowId = serverRowId(name)
  return deps.editor.entries().find((entry) => entry.options?.id === rowId)
}

/**
 * One server's own row: the entry with its id whose module is the server
 * row's. A row of another module that happens to carry the id is not this
 * server's, whatever a pending move says.
 */
function ownRowEntry(deps: RowMigrationDeps, name: string): ConfigRow | undefined {
  const entry = rowEntryOf(deps, name)
  const moduleName = entry?.options?.name
  return entry !== undefined && (!moduleName || moduleName === SERVER_ROW) ? entry : undefined
}

/**
 * The configuration one server's row RUNS with: the composed config the
 * loader entry carries. Not the editor's `override` — that is empty for a row
 * only an `insert` item lists, which is exactly a row mid-move.
 */
function rowConfigOf(deps: RowMigrationDeps, name: string): Record<string, unknown> | undefined {
  const config = ownRowEntry(deps, name)?.options?.config
  return isRecord(config) ? config : undefined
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

/**
 * Bring a disabled server's row to its final state — off, carrying the real
 * configuration — without starting it; returns why it could not, or undefined.
 *
 * Off FIRST, then the config: `editRow` stores a switched-off row's config
 * without starting it, but a row that is on would start the server the moment
 * the real config lands.
 */
async function settleDisabledRow(deps: RowMigrationDeps, name: string, config: RawServer): Promise<string | undefined> {
  const why = await switchOffRow(deps, name)
  if (why !== undefined) return why
  if (stableJson(rowConfigOf(deps, name)) !== stableJson(config)) {
    const rowEntry = ownRowEntry(deps, name)
    if (rowEntry === undefined) return `the composed tree holds no server row for ${quoted(serverRowId(name))}`
    try {
      await deps.editor.editRow(rowEntry, () => {
        refuseHomeTarget(deps.homePatchFile, serverRowId(name), SERVER_ROW)
        return config
      })
    } catch (error) {
      return `writing its configuration was refused (${messageOf(error)})`
    }
    if (stableJson(rowConfigOf(deps, name)) !== stableJson(config)) {
      return 'the row does not carry its configuration after the write'
    }
  }
  return undefined
}

/**
 * Put one entry back into `servers`, as it was.
 * @returns why the write was refused, or undefined when it landed.
 */
async function putBack(deps: RowMigrationDeps, managerRow: ConfigRow, name: string, raw: RawServer): Promise<string | undefined> {
  try {
    await deps.editor.edit(managerRow, (current) => {
      refuseHomeTarget(deps.homePatchFile)
      return { ...current, servers: { ...withoutKey(current, name), [name]: raw } }
    })
    return undefined
  } catch (error) {
    return messageOf(error)
  }
}

/**
 * Undo a move that did not land: drop the row, then put the entry back.
 * @returns why the entry is in no live configuration (the state file holds its only copy), or undefined when it is back.
 */
async function undoMove(deps: RowMigrationDeps, managerRow: ConfigRow, name: string, raw: RawServer): Promise<string | undefined> {
  const rowEntry = rowEntryOf(deps, name)
  // The row goes first: while it holds the name, the manager refuses the entry.
  if (rowEntry !== undefined) {
    try {
      await deps.editor.remove(rowEntry)
    } catch (error) {
      return `its row could not be removed (${messageOf(error)})`
    }
  }
  return putBack(deps, managerRow, name, raw)
}

/**
 * Move one entry onto its row.
 */
async function moveOne(deps: RowMigrationDeps, managerRow: ConfigRow, name: string, raw: RawServer): Promise<MoveOutcome> {
  const rowId = serverRowId(name)
  // A clash is not this entry's fault and costs nothing to retry (nothing is
  // written before this check), so it is reported but not recorded.
  if (rowEntryOf(deps, name) !== undefined) {
    return { moved: false, reason: `a loader row ${JSON.stringify(rowId)} already exists`, orphaned: false, recorded: false, stopBatch: false }
  }
  const disabled = raw.enabled === false
  const config = rowConfigFor(name, raw)

  // The editor refuses a write to a row that is not active — one invalid
  // entry anywhere in `servers` fails the whole `mcp-manager` row — and it
  // refuses while an unrelated row failed to re-activate. Either way the row
  // cannot be written this start, for this entry and every other one.
  try {
    await deps.editor.edit(managerRow, (current) => {
      refuseHomeTarget(deps.homePatchFile)
      return { ...current, servers: withoutKey(current, name) }
    })
  } catch (error) {
    return { moved: false, reason: `the mcp-manager row could not be written (${messageOf(error)})`, orphaned: false, recorded: false, stopBatch: true }
  }
  try {
    await deps.editor.insert({ id: rowId, name: SERVER_ROW, config: disabled ? placeholderConfig(name) : config })
  } catch (error) {
    const reason = messageOf(error)
    const notBack = await putBack(deps, managerRow, name, raw)
    deps.warn(`mcp row migration: the row for ${quoted(name)} was refused (${reason})`
      + (notBack === undefined ? '; it stays in mcp-manager config.servers' : `; and it could not be put back (${notBack}) — it is now only in ${deps.stateFile}`))
    return { moved: false, reason, orphaned: notBack !== undefined, recorded: true, stopBatch: false }
  }
  if (!disabled) return { moved: true }

  const why = await settleDisabledRow(deps, name, config)
  if (why === undefined) {
    deps.log(`mcp row migration: ${quoted(name)} was disabled before the move; its row was created switched off and the server was never started`)
    return { moved: true }
  }
  // Not settled: a live placeholder with the server unaccounted for is worse
  // than no move at all. Undo it — the entry goes back, off, as it was.
  const notBack = await undoMove(deps, managerRow, name, raw)
  deps.warn(`mcp row migration: ${quoted(name)} stays disabled in mcp-manager config.servers (its row could not be settled: ${why})`
    + (notBack === undefined ? '; the next start tries again' : `; and putting it back failed (${notBack}) — it is now only in ${deps.stateFile}`))
  return { moved: false, reason: why, orphaned: notBack !== undefined, recorded: false, stopBatch: false }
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
 * the other's in-progress move for an interrupted one. A pending move is
 * finished only when its row still carries the placeholder or the original's
 * own configuration; a row that came to carry anything else is not this
 * migration's to switch off or overwrite.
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
  let heldBack: string | undefined
  const managerRow = deps.editor.entries().find((entry) => entry.options?.id === MANAGER_ROW_ID)
  if (managerRow === undefined) {
    const why = 'no mcp-manager row'
    deps.warn(`mcp row migration: held back — ${why}; nothing was moved`)
    return { ...NOTHING, heldBack: why }
  }
  if (homeFileOverridesManager(deps.homePatchFile)) {
    const why = 'the home patch configures the mcp-manager row'
    deps.warn(`mcp row migration: held back — ${why} (${deps.homePatchFile}); servers configured there are shared by every profile `
      + 'and stay where they are. To manage them on the Connectors page, move them into this profile by hand')
    return { ...NOTHING, heldBack: why }
  }
  const view = deps.editor.configuration?.().find((candidate) => candidate.entry.options?.id === MANAGER_ROW_ID)
  if (view === undefined) {
    const why = 'the mcp-manager row\'s configuration cannot be read'
    deps.warn(`mcp row migration: held back — ${why}; nothing was moved`)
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
  const failed = state.failed
  const conflicts = state.conflicts

  // --- 1. finish what an earlier start left open --------------------------------
  // Before any hold-back that is only about the destination: these entries
  // are mid-move, and leaving them there is what loses a server.
  for (const [name, raw] of Object.entries(entries)) {
    if (ownRowEntry(deps, name) === undefined) {
      if (!Object.hasOwn(override, name)) {
        // Cut short between the two writes: the entry is in no live configuration.
        try {
          await deps.editor.edit(managerRow, (current) => {
            refuseHomeTarget(deps.homePatchFile)
            return { ...current, servers: { ...withoutKey(current, name), [name]: raw } }
          })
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
      continue
    }
    // A row with this id exists. Whether it is the move's own is read off the
    // configuration it RUNS with, never off the id alone: between the cut-short
    // start and this one the user may have rewritten the row on the Connectors
    // page, and the original below may be the only copy of what they had.
    const live = rowConfigOf(deps, name)
    const want = rowConfigFor(name, raw)
    if (raw.enabled === false && isPlaceholderConfig(live)) {
      // The insert landed; the row is still the placeholder: off first, then the real configuration.
      const why = await settleDisabledRow(deps, name, want)
      if (why !== undefined) {
        deps.warn(`mcp row migration: ${quoted(name)} is on its way to a switched-off row and not there yet (${why}); the next start finishes it`)
        continue
      }
      Reflect.deleteProperty(entries, name)
      deps.log(`mcp row migration: ${quoted(name)} had reached its row before an earlier start was cut short`)
    } else if (stableJson(live) === stableJson(want)) {
      // Settled, and only the state file's bookkeeping was cut short.
      Reflect.deleteProperty(entries, name)
      deps.log(`mcp row migration: ${quoted(name)} had reached its row before an earlier start was cut short`)
    } else {
      // Not this migration's row any more. The original moves from `entries` —
      // the queue the next start restores from — to `conflicts`, which nothing
      // restores: kept in the queue, a server the user later deletes would be
      // put back here and started on a later start. The state file is the one
      // record: if it cannot be written, nothing this run did can be, and the
      // copy on disk still names this entry — the next start redoes this move.
      conflicts[name] = raw
      Reflect.deleteProperty(entries, name)
      deps.warn(`mcp row migration: ${quoted(name)} was on its way to a row that now carries another configuration; the row was left alone, `
        + `and its original is kept in ${deps.stateFile} under "conflicts" for hand recovery only — nothing restores it`)
    }
  }

  // --- 2. the destination ------------------------------------------------------
  // Rows are what the Connectors page lists; without that page a moved server
  // is on no page at all. An older shell ships an overlay without the row.
  if (!deps.editor.entries().some((entry) => entry.options?.id === CONNECTORS_ROW_ID)) {
    const why = 'the Connectors page is not mounted'
    deps.warn(`mcp row migration: held back — ${why} (this shell's overlay mounts no ${JSON.stringify(CONNECTORS_ROW_ID)} row); `
      + 'servers stay in mcp-manager config.servers until the desktop app is updated')
    if (Object.keys(entries).length === 0 && Object.keys(failed).length === 0 && Object.keys(conflicts).length === 0) removeRowMigrationState(deps.stateFile)
    else writeRowMigrationState(deps.stateFile, { version: 1, entries, failed, conflicts })
    return { moved, failed: refused, skipped: [], heldBack: why }
  }

  // --- 3. move what the profile still holds -------------------------------------
  const skipped: string[] = []
  const candidates: Array<[string, RawServer]> = []
  for (const [name, raw] of Object.entries(override)) {
    if (!isRecord(raw)) {
      deps.warn(`mcp row migration: the ${quoted(name)} entry is not an object and was left in place`)
      continue
    }
    // The kernel refused this very entry on an earlier start. An entry edited
    // since then digests differently and is tried once more.
    if (failed[name] === fingerprint(raw)) {
      skipped.push(name)
      continue
    }
    candidates.push([name, raw])
  }
  if (skipped.length > 0) {
    deps.warn(`mcp row migration: ${String(skipped.length)} server(s) could not be moved and no page shows them: `
      + `${skipped.map(quoted).join(', ')}; they keep running from mcp-manager config.servers — `
      + `fix or delete the entry in this profile's cordis.patch.yml (an edit makes this migration try it again). `
      + 'Do not add a second copy under another name: that would run both')
  }
  if (candidates.length > 0) {
    // The copy comes before the first write: it is the only record of an entry
    // whose move is interrupted between two writes. A body stays in it only
    // while something is genuinely pending — never after a clean start.
    const pending: Record<string, RawServer> = { ...entries }
    for (const [name, raw] of candidates) pending[name] = raw
    writeRowMigrationState(deps.stateFile, { version: 1, entries: pending, failed: { ...failed }, conflicts })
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
        Reflect.deleteProperty(failed, name)
        continue
      }
      refused.push({ name, reason: outcome.reason })
      if (outcome.recorded) failed[name] = fingerprint(raw)
      if (outcome.stopBatch) {
        // Nothing else can move this start; the entries not yet attempted are
        // untouched in `servers`, so they are not pending either.
        for (const [rest] of candidates) {
          if (!moved.includes(rest) && !refused.some((item) => item.name === rest)) Reflect.deleteProperty(pending, rest)
        }
        // The removal's callback refused the write because the home patch came
        // to configure the row: the advice for a broken row would mislead.
        const homeTurned = homeFileOverridesManager(deps.homePatchFile)
        heldBack = homeTurned ? 'the home patch came to configure the mcp-manager row during the move' : heldBack
        // `refused` already holds this entry; what is left were never attempted.
        const untouched = candidates.length - moved.length - refused.length
        deps.warn(`mcp row migration: ${outcome.reason}; ${untouched === 0 ? 'it stays' : `it and ${String(untouched)} later server(s) stay`} in mcp-manager config.servers — `
          + (homeTurned
            ? 'servers configured in the home patch are shared by every profile and stay where they are'
            : 'fix the mcp-manager row (its activation diagnostic names the entry) and restart'))
        break
      }
    }
    for (const key of Object.keys(entries)) Reflect.deleteProperty(entries, key)
    Object.assign(entries, pending)
  }

  // The file stays while anything is kept in it: a pending original, a
  // recorded refusal, or a conflict copy — the last is a hand-recovery record.
  if (Object.keys(entries).length === 0 && Object.keys(failed).length === 0 && Object.keys(conflicts).length === 0) {
    removeRowMigrationState(deps.stateFile)
  } else {
    writeRowMigrationState(deps.stateFile, { version: 1, entries, failed, conflicts })
  }
  if (moved.length > 0) deps.log(`mcp row migration: moved ${String(moved.length)} server(s) onto their own rows: ${moved.map(quoted).join(', ')}`)
  return heldBack === undefined ? { moved, failed: refused, skipped } : { moved, failed: refused, skipped, heldBack }
}
