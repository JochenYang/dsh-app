/**
 * The row migration: every profile-written `config.servers` entry moves onto a
 * loader row of its own, once.
 *
 * This step rewrites the user's live MCP configuration, so each case pins one
 * way it could lose a server, start one the user had switched off, rewrite a
 * file every profile shares, or flap on every start:
 *
 * - the entry leaves `servers` BEFORE its row is inserted (the row cannot
 *   activate while the name is held) and the row's config carries no
 *   `enabled`;
 * - a DISABLED server is never started: its row is created as a placeholder,
 *   switched off through the entry id the plugin manager reports (verified by
 *   reading the list again), and only then given the real configuration; when
 *   that cannot be settled the move is undone and the entry stays off where it
 *   was. The fake records every start, so "never" is an assertion, not a
 *   reading of the code;
 * - the home patch is PARSED, with the kernel's YAML dialect, to decide whether
 *   the shared file is the editor's write target — key order, flow style,
 *   anchors, quoting and an empty `name` are all the same row to the kernel,
 *   and a text pattern that misses one of them rewrites that file. The same
 *   test runs again inside every write's callback, where a home patch that
 *   changed under the move is caught before the write;
 * - the Connectors page must be mounted: a row on no page is worse than an
 *   entry in `servers`;
 * - a row the kernel refuses puts the entry back, is not attempted again until
 *   the entry is edited, and is reported on every start;
 * - a move an earlier start did not finish is reconciled from the state file —
 *   by the configuration its row RUNS with, never by the row id alone: a row
 *   the user rewrote since is not switched off or overwritten, and its original
 *   is kept OUTSIDE the queue a later start restores from, so that deleting
 *   that server later does not bring the old configuration back.
 *
 * @module plugin-mcp/tests/rows
 */

import { strict as assert } from 'node:assert'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import {
  CONNECTORS_ROW_ID,
  homeLayerOverridesManager,
  moveServersOntoRows,
  PLACEHOLDER_URL,
  readRowMigrationState,
  serverRowId,
  type PluginListRowLike,
  type RowMigrationDeps,
} from '../src/rows.ts'
import { MANAGER_ROW_ID, type ConfigEditorLike, type ConfigRow, type RawServer } from '../src/store.ts'

/** One loader row the fake composition holds. */
interface FakeLoaderRow {
  readonly id: string
  readonly name: string
  /** The composed configuration the row RUNS with: the insert's own, then what a later write stored over it. */
  config: Record<string, unknown>
  /** What a later write (`editRow`) stored as a separate override item; until then the kernel's `override` is EMPTY for an inserted row. */
  override?: Record<string, unknown>
  disabled: boolean
}

interface FakeKernel {
  readonly deps: RowMigrationDeps
  /** The manager row's profile override (what `editor.edit` rewrites). */
  readonly override: Record<string, unknown>
  /** The composed layer the manager row inherits from. */
  readonly inherited: Record<string, unknown>
  /** Every loader row the composition holds, the manager row excluded. */
  readonly rows: FakeLoaderRow[]
  /** Every write the kernel was asked for, in order. */
  readonly calls: string[]
  /** Every server the fake composition STARTED, in order — a disabled server never appears here. */
  readonly starts: string[]
  readonly logs: string[]
  readonly warns: string[]
}

interface FakeKernelOptions {
  /** Names whose row the kernel refuses to activate. */
  readonly refuse?: readonly string[]
  /** Names whose entry cannot be put back after a refused row. */
  readonly refuseRestore?: readonly string[]
  /** Names whose entry cannot be put back by the interrupted-move reconcile. */
  readonly refuseReconcile?: readonly string[]
  /** Names whose switch-off the plugin manager refuses. */
  readonly refuseSwitch?: readonly string[]
  /** Names whose switch-off is reported applied while the row stays on. */
  readonly lieOnSwitch?: readonly string[]
  /** Names whose removal from `servers` the editor refuses (the manager row is not writable). */
  readonly refuseRemove?: readonly string[]
  /** Names whose row config cannot be rewritten while switched off. */
  readonly refuseEditRow?: readonly string[]
  /** Names whose placeholder row cannot be removed (the rollback's first step). */
  readonly refuseRemoveRow?: readonly string[]
  /** Text of the home patch, when the installation has one. */
  readonly homePatch?: string
  /** The manager row is absent from the composition. */
  readonly noManagerRow?: boolean
  /** The manager row is there but its configuration cannot be read. */
  readonly unreadable?: boolean
  /** The shell's overlay does not mount the Connectors page (an older shell). */
  readonly noConnectors?: boolean
  /** How long `insert` takes before it lands (to overlap two starts). */
  readonly insertDelayMs?: number
  /** Loader rows the composition already holds before this start (another module's row under a server's id, a row the user rewrote, a placeholder an earlier start left). */
  readonly existingRows?: readonly Omit<FakeLoaderRow, 'override'>[]
  /** Write the home patch the moment after the kernel records the call that starts with `call`: the file changes between the migration's check and a later write. */
  readonly homeTurnsAfter?: { readonly call: string, readonly patch: string }
}

const dirs: string[] = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-rows-'))
  dirs.push(dir)
  return dir
}

function serverNames(document: Record<string, unknown>): string[] {
  const servers = document.servers
  return typeof servers === 'object' && servers !== null ? Object.keys(servers) : []
}

function isPlaceholder(config: Record<string, unknown>): boolean {
  return config.url === PLACEHOLDER_URL
}

/**
 * A config editor and a plugin manager in memory, shaped the way the kernel's
 * services behave: `edit` rewrites the override from the callback's result,
 * `insert` either appends and starts the row or refuses and leaves the file as
 * it was, `editRow` stores a switched-off row's config without starting it, the
 * manager lists each row under its full loader entry id (`include:<row id>`)
 * and answers an unknown id with a failed result.
 */
function fakeKernel(override: Record<string, unknown>, options: FakeKernelOptions = {}): FakeKernel {
  const inherited: Record<string, unknown> = {}
  const rows: FakeLoaderRow[] = [...(options.existingRows ?? [])]
  const calls: string[] = []
  const starts: string[] = []
  const logs: string[] = []
  const warns: string[] = []
  const stateFile = join(scratch(), 'row-migration.json')
  const homeDir = scratch()
  const homePatchFile = join(homeDir, 'cordis.patch.yml')
  if (options.homePatch !== undefined) writeFileSync(homePatchFile, options.homePatch, 'utf8')
  const managerRow: ConfigRow = { options: { id: MANAGER_ROW_ID } }
  const connectorsRow: ConfigRow = { options: { id: CONNECTORS_ROW_ID } }
  const rowOf = (id: string): FakeLoaderRow | undefined => rows.find((row) => row.id === id)
  const nameOf = (id: string): string => id.replace(/^include:mcp-server-/u, '').replace(/^mcp-server-/u, '')
  // What the loader hands the editor: the composed config the row RUNS with.
  const asEntry = (row: FakeLoaderRow): ConfigRow => ({ options: { id: row.id, name: row.name, config: row.config } })
  const record = (call: string): void => {
    calls.push(call)
    const turns = options.homeTurnsAfter
    if (turns !== undefined && call.startsWith(turns.call) && !existsSync(homePatchFile)) writeFileSync(homePatchFile, turns.patch, 'utf8')
  }
  const listPlugins = async (): Promise<PluginListRowLike[]> => rows.map((row) => ({
    entryId: `include:${row.id}`,
    moduleName: row.name,
    enabled: !row.disabled,
  }))
  const editor: ConfigEditorLike = {
    entries: () => [
      ...(options.noManagerRow ? [] : [managerRow]),
      ...(options.noConnectors ? [] : [connectorsRow]),
      ...rows.map(asEntry),
    ],
    // The kernel's `override` is the layer's own override ITEM: empty for a
    // row only an `insert` item lists, which is every row mid-move.
    configuration: () => (options.unreadable ? [] : [
      { entry: managerRow, inherited, override },
      ...rows.map((row) => ({ entry: asEntry(row), inherited: {}, override: row.override ?? {} })),
    ]),
    edit: async (entry, change) => {
      assert.equal(entry.options?.id, MANAGER_ROW_ID, 'only the manager row is edited')
      const next = change({ ...override }, inherited)
      const before = serverNames(override)
      const after = serverNames(next)
      const removed = before.find((name) => !after.includes(name))
      const added = after.find((name) => !before.includes(name))
      if (removed !== undefined) {
        if (options.refuseRemove?.includes(removed)) {
          record(`remove-refused:${removed}`)
          throw new Error(`1 entry did not activate: ${removed}`)
        }
        record(`remove:${removed}`)
      } else if (added !== undefined) {
        const refused = options.refuseRestore?.includes(added) || options.refuseReconcile?.includes(added)
        record(`${refused ? 'restore-refused' : 'restore'}:${added}`)
        if (refused) throw new Error('profile patch locked')
      } else {
        record('edit')
      }
      for (const key of Object.keys(override)) Reflect.deleteProperty(override, key)
      Object.assign(override, next)
    },
    insert: async (row) => {
      const name = row.id.replace(/^mcp-server-/u, '')
      // What the kernel sees at this moment: the entry must already be gone.
      if (serverNames(override).includes(name)) {
        throw new Error(`server "${name}" is already configured on the manager`)
      }
      if (options.refuse?.includes(name)) {
        record(`refused:${name}`)
        throw new Error(`row "${row.id}" did not activate`)
      }
      record(`insert:${name}`)
      if ((options.insertDelayMs ?? 0) > 0) await new Promise((resolve) => setTimeout(resolve, options.insertDelayMs ?? 0))
      // `insert` starts the row it inserts — unless there is nothing to start.
      if (!isPlaceholder(row.config)) starts.push(name)
      rows.push({ id: row.id, name: row.name, config: row.config, disabled: false })
    },
    editRow: async (entry, change) => {
      const name = nameOf(entry.options?.id ?? '')
      record(`editRow:${name}`)
      if (options.refuseEditRow?.includes(name)) throw new Error('the row rejected its configuration')
      const row = rowOf(entry.options?.id ?? '')
      if (row === undefined) throw new Error('unknown row')
      const next = change({ ...row.config }, {})
      // The kernel stores it as a separate override item; the composed config is then that.
      row.config = next
      row.override = next
      // A switched-off row stores its config for its next start; a row that is
      // on starts the server the moment a real configuration lands.
      if (!row.disabled && !isPlaceholder(next)) starts.push(name)
    },
    remove: async (entry) => {
      const id = entry.options?.id ?? ''
      const name = nameOf(id)
      record(`removeRow:${name}`)
      if (options.refuseRemoveRow?.includes(name)) throw new Error('reconciliation refused the removal')
      const at = rows.findIndex((row) => row.id === id)
      if (at < 0) throw new Error('not a row this profile adds')
      rows.splice(at, 1)
    },
  }
  return {
    deps: {
      editor,
      plugins: {
        listPlugins,
        async setPluginEnabled(id: string, enabled: boolean) {
          record(`switch:${id}:${String(enabled)}`)
          const row = rows.find((candidate) => `include:${candidate.id}` === id)
          if (row === undefined) return { application: 'failed', error: { code: 'unknown-plugin' } }
          if (options.refuseSwitch?.includes(nameOf(id))) return { application: 'failed', error: { code: 'management-required' } }
          if (!options.lieOnSwitch?.includes(nameOf(id))) row.disabled = !enabled
          if (enabled && !isPlaceholder(row.config)) starts.push(nameOf(id))
          return { application: 'applied', changed: true }
        },
      },
      stateFile,
      homePatchFile,
      log: (message) => { logs.push(message) },
      warn: (message) => { warns.push(message) },
    },
    override,
    inherited,
    rows,
    calls,
    starts,
    logs,
    warns,
  }
}

const GITHUB: RawServer = { transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], enabled: true }
const WEB: RawServer = { transport: 'streamable-http', url: 'https://x/mcp', headers: { Authorization: '${credential:MCP_TOKEN}' } }
const DISABLED: RawServer = { transport: 'stdio', command: 'node', args: ['server.js'], enabled: false }
const NOTHING = { moved: [], failed: [], skipped: [] }

/** The row config one entry becomes: `serverName` plus every field but `enabled`. */
function rowConfig(name: string, entry: RawServer): Record<string, unknown> {
  const { enabled: _enabled, ...fields } = entry
  return { serverName: name, ...fields }
}

function state(kernel: FakeKernel): ReturnType<typeof readRowMigrationState> {
  return readRowMigrationState(kernel.deps.stateFile, () => undefined)
}

function rowOf(kernel: FakeKernel, name: string): FakeLoaderRow | undefined {
  return kernel.rows.find((row) => row.id === serverRowId(name))
}

describe('moving entries onto their own rows', () => {
  it('moves every enabled entry and empties the map', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB, web: WEB } })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, moved: ['github', 'web'] })
    assert.deepEqual(kernel.override, { servers: {} })
    assert.deepEqual(
      kernel.rows.map((row) => [row.id, row.name, row.config]),
      [
        ['mcp-server-github', '@deepseek-ai/dsh-mcp-manager/server', rowConfig('github', GITHUB)],
        ['mcp-server-web', '@deepseek-ai/dsh-mcp-manager/server', rowConfig('web', WEB)],
      ],
    )
    // A row takes no `enabled`: its switch is the loader row's own.
    assert.equal('enabled' in (kernel.rows[0]?.config ?? {}), false)
    assert.equal(existsSync(kernel.deps.stateFile), false, 'nothing is pending, so no state file is left behind')
  })

  it('deletes the entry before inserting its row, and touches no switch for an enabled server', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    await moveServersOntoRows(kernel.deps)
    // The fake insert refuses an entry still held by `servers`, so a landed row
    // already proves the order; the call list pins it explicitly.
    assert.deepEqual(kernel.calls, ['remove:github', 'insert:github'])
  })

  it('has the original on disk before the first write, and clears it once nothing is pending', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    const seen: boolean[] = []
    const insert = kernel.deps.editor.insert.bind(kernel.deps.editor)
    kernel.deps.editor.insert = async (row) => {
      seen.push(existsSync(kernel.deps.stateFile) && state(kernel).entries.github?.command === 'npx')
      await insert(row)
    }
    await moveServersOntoRows(kernel.deps)
    assert.deepEqual(seen, [true], 'the insert ran with the original already on disk')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })
})

describe('a server that was switched off', () => {
  it('is never started: its row is created as a placeholder, switched off, and only then configured', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB, old: DISABLED } })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, moved: ['github', 'old'] })
    assert.deepEqual(rowOf(kernel, 'old')?.config, rowConfig('old', DISABLED), 'the row ends with the real configuration')
    assert.equal(rowOf(kernel, 'old')?.disabled, true, 'and switched off')
    assert.deepEqual(kernel.starts, ['github'], 'the disabled server was not started — not once')
    // `include:` is the loader's own prefix for a profile-inserted row; the
    // bare row id is NOT an id the manager knows.
    assert.deepEqual(kernel.calls, [
      'remove:github', 'insert:github',
      'remove:old', 'insert:old', 'switch:include:mcp-server-old:false', 'editRow:old',
    ])
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('is undone when the switch-off is refused: the entry goes back, off, and nothing was started', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED, github: GITHUB } }, { refuseSwitch: ['old'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, ['github'])
    assert.equal(report.failed[0]?.name, 'old')
    assert.match(String(report.failed[0]?.reason), /refused/u)
    assert.equal(rowOf(kernel, 'old'), undefined, 'the placeholder row did not stay')
    assert.deepEqual(kernel.override, { servers: { old: DISABLED } }, 'the entry is back exactly as it was — still off')
    assert.deepEqual(kernel.starts, ['github'])
    assert.ok(!kernel.calls.includes('editRow:old'), 'the real configuration never reached a row that was on')
    assert.deepEqual(state(kernel).failed, {}, 'a failed switch is not the entry\'s fault: nothing is blacklisted')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('is not believed on the switch result alone: a row still listed as on is undone too', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, { lieOnSwitch: ['old'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.moved.length, 0)
    assert.equal(rowOf(kernel, 'old'), undefined)
    assert.deepEqual(kernel.override, { servers: { old: DISABLED } })
    assert.deepEqual(kernel.starts, [])
  })

  it('is undone when its configuration cannot be written onto the switched-off row', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, { refuseEditRow: ['old'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.moved.length, 0)
    assert.equal(rowOf(kernel, 'old'), undefined)
    assert.deepEqual(kernel.override, { servers: { old: DISABLED } })
    assert.deepEqual(kernel.starts, [])
  })

  it('whose undo fails is kept on disk, and the next start finishes the row without starting it', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, { refuseSwitch: ['old'], refuseRemoveRow: ['old'] })
    const first = await moveServersOntoRows(kernel.deps)
    assert.equal(first.moved.length, 0)
    assert.equal(rowOf(kernel, 'old')?.disabled, false, 'the placeholder is still there — and still only a placeholder')
    assert.deepEqual(kernel.override, { servers: {} }, 'the entry is out of the live map')
    assert.deepEqual(state(kernel).entries, { old: DISABLED }, 'so its only copy is the state file')
    assert.ok(kernel.warns.some((line) => /putting it back failed/u.test(line) && line.includes(kernel.deps.stateFile)))
    assert.deepEqual(kernel.starts, [])

    // The manager answers the switch now.
    const second = await moveServersOntoRows({ ...kernel.deps, plugins: {
      listPlugins: kernel.deps.plugins.listPlugins,
      setPluginEnabled: async (id: string, enabled: boolean) => {
        const row = kernel.rows.find((candidate) => `include:${candidate.id}` === id)
        if (row === undefined) return { application: 'failed' }
        row.disabled = !enabled
        return { application: 'applied' }
      },
    } })
    assert.deepEqual(second, { ...NOTHING, moved: [] })
    assert.deepEqual(rowOf(kernel, 'old')?.config, rowConfig('old', DISABLED))
    assert.equal(rowOf(kernel, 'old')?.disabled, true)
    assert.deepEqual(kernel.starts, [], 'still never started')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })
})

describe('a row the kernel refuses', () => {
  it('puts the entry back exactly as it was, records its digest, and reports it on every start', async () => {
    const kernel = fakeKernel({ servers: { broken: WEB, github: GITHUB } }, { refuse: ['broken'] })
    const first = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(first.moved, ['github'])
    assert.equal(first.failed.length, 1)
    assert.match(String(first.failed[0]?.reason), /did not activate/u)
    assert.deepEqual(kernel.override, { servers: { broken: WEB } }, 'the refused entry is back, as it was')
    assert.deepEqual(kernel.calls, ['remove:broken', 'refused:broken', 'restore:broken', 'remove:github', 'insert:github'])
    const saved = state(kernel)
    assert.equal(typeof saved.failed.broken, 'string', 'the refusal is recorded against the entry\'s digest')
    assert.deepEqual(saved.entries, {}, 'a refused row whose entry is back keeps no body on disk')

    const before = [...kernel.calls]
    kernel.warns.length = 0
    const second = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(second, { ...NOTHING, skipped: ['broken'] })
    assert.deepEqual(kernel.calls, before, 'the same entry is not attempted again: no unmount/remount on the next start')
    assert.ok(kernel.warns.some((line) => /"broken"/u.test(line) && /no page shows them/u.test(line)),
      'but the user is told again: no page can show a servers entry')
    assert.ok(kernel.warns.some((line) => /Do not add a second copy/u.test(line)), 'and is not sent to add a duplicate')
  })

  it('is tried once more when the entry has been edited since', async () => {
    const kernel = fakeKernel({ servers: { broken: WEB } }, { refuse: ['broken'] })
    await moveServersOntoRows(kernel.deps)
    // The user fixes the entry by hand in the profile patch.
    const fixed: RawServer = { ...WEB, url: 'https://fixed.example/mcp' }
    kernel.override.servers = { broken: fixed }
    kernel.deps.editor.insert = async (row) => {
      kernel.calls.push(`insert:${row.id.replace(/^mcp-server-/u, '')}`)
      kernel.starts.push(row.id.replace(/^mcp-server-/u, ''))
      kernel.rows.push({ id: row.id, name: row.name, config: row.config, disabled: false })
    }
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, ['broken'], 'an edited entry is a different entry')
    assert.deepEqual(state(kernel).failed, {})
  })

  it('names the state file as the only copy when the entry cannot be put back either', async () => {
    const kernel = fakeKernel({ servers: { broken: WEB } }, { refuse: ['broken'], refuseRestore: ['broken'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.failed[0]?.name, 'broken')
    assert.deepEqual(kernel.override, { servers: {} }, 'the entry is out of the live map — the disk copy is all there is')
    assert.ok(kernel.warns.some((line) => /could not be put back/u.test(line) && line.includes(kernel.deps.stateFile)),
      'the warning carries the recovery path')
    assert.ok(!kernel.warns.some((line) => /stays in mcp-manager config\.servers/u.test(line)),
      'and does not claim the entry is back')
    assert.deepEqual(state(kernel).entries, { broken: WEB })
  })

  it('is left in place when a row of that id already exists, and that is not held against the entry', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    kernel.rows.push({ id: serverRowId('github'), name: 'other', config: {}, disabled: false })
    const first = await moveServersOntoRows(kernel.deps)
    assert.match(String(first.failed[0]?.reason), /already exists/u)
    assert.deepEqual(state(kernel).failed, {}, 'a clash is not the entry\'s fault')
    kernel.rows.length = 0
    const second = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(second.moved, ['github'], 'and nothing was blacklisted')
  })
})

describe('a move an earlier start did not finish', () => {
  it('is put back when the start was cut short between the two writes, then moves again', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { lost: WEB }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, ['github', 'lost'])
    assert.deepEqual(kernel.calls, ['restore:lost', 'remove:github', 'insert:github', 'remove:lost', 'insert:lost'])
    assert.deepEqual(rowOf(kernel, 'lost')?.config, rowConfig('lost', WEB))
    assert.ok(kernel.warns.some((line) => /cut short while moving "lost"/u.test(line)))
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('keeps the state entry as the only copy when the put-back fails, and says so', async () => {
    const kernel = fakeKernel({ servers: {} }, { refuseReconcile: ['lost'] })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { lost: WEB }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(state(kernel).entries, { lost: WEB })
    assert.ok(kernel.warns.some((line) => /putting it back failed/u.test(line) && line.includes(kernel.deps.stateFile)))
  })

  it('finishes a disabled server whose placeholder landed before the cut: off, then configured, never started', async () => {
    const kernel = fakeKernel({ servers: {} })
    kernel.rows.push({ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: { serverName: 'old', transport: 'streamable-http', url: PLACEHOLDER_URL }, disabled: false })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(rowOf(kernel, 'old')?.config, rowConfig('old', DISABLED))
    assert.equal(rowOf(kernel, 'old')?.disabled, true)
    assert.deepEqual(kernel.calls, ['switch:include:mcp-server-old:false', 'editRow:old'])
    assert.deepEqual(kernel.starts, [])
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('only owes the configuration when the placeholder was already switched off', async () => {
    const kernel = fakeKernel({ servers: {} })
    kernel.rows.push({ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: { serverName: 'old', transport: 'streamable-http', url: PLACEHOLDER_URL }, disabled: true })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(kernel.calls, ['editRow:old'])
    assert.deepEqual(kernel.starts, [])
  })

  it('owes nothing when the cut came after the configuration landed', async () => {
    const kernel = fakeKernel({ servers: {} })
    kernel.rows.push({ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: rowConfig('old', DISABLED), disabled: true })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(kernel.calls, [], 'nothing written')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('keeps trying when the owed switch is refused, without touching the configuration', async () => {
    const kernel = fakeKernel({ servers: {} }, { refuseSwitch: ['old'] })
    kernel.rows.push({ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: { serverName: 'old', transport: 'streamable-http', url: PLACEHOLDER_URL }, disabled: false })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.ok(!kernel.calls.includes('editRow:old'), 'the real configuration never lands on a row that is on')
    assert.deepEqual(state(kernel).entries, { old: DISABLED }, 'and the original stays on disk')
  })

  it('leaves a row the user rewrote after the cut alone — switch and configuration both — keeps the original OUTSIDE the restore queue, and does not resurrect it once the user deletes the server', async () => {
    // Between the cut-short start and this one the user edited the row on the
    // Connectors page (or deleted it and made their own under the name). The
    // id alone says "the insert landed"; the configuration says whose row it is.
    const rewritten = { serverName: 'old', transport: 'stdio', command: 'theirs', args: ['--user'] }
    const kernel = fakeKernel({ servers: {} }, { existingRows: [{ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: rewritten, disabled: false }] })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(kernel.calls, [], 'the user\'s row was neither switched off nor rewritten')
    assert.deepEqual(rowOf(kernel, 'old')?.config, rewritten)
    assert.equal(rowOf(kernel, 'old')?.disabled, false, 'a server the user switched on stays on')
    // The original may be the only copy of what the user had, so it is kept —
    // in `conflicts`, which no start restores from, not in `entries`.
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: {}, conflicts: { old: DISABLED } })
    assert.ok(kernel.warns.some((line) => /"old" was on its way to a row that now carries another configuration/u.test(line)
      && /"conflicts"/u.test(line) && /hand recovery only/u.test(line)))

    // The user then deletes the server on the Connectors page. Had the original
    // stayed in `entries`, this start would take it for an interrupted move,
    // put it back and start it.
    kernel.rows.splice(0, kernel.rows.length)
    kernel.calls.length = 0
    const again = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(again, NOTHING)
    assert.deepEqual(kernel.calls, [], 'nothing restored, nothing inserted')
    assert.deepEqual(kernel.override, { servers: {} })
    assert.deepEqual(kernel.starts, [])
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: {}, conflicts: { old: DISABLED } }, 'the hand-recovery record stays, and is all that is left')
  })

  it('carries a conflict record through a start that is held back for another reason', async () => {
    // The Connectors page is missing, so nothing moves — the record must
    // still be written back, or the hold-back would be what loses it.
    const kernel = fakeKernel({ servers: {} }, { noConnectors: true })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: {}, failed: {}, conflicts: { old: DISABLED } }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.heldBack, 'the Connectors page is not mounted')
    assert.deepEqual(kernel.calls, [])
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: {}, conflicts: { old: DISABLED } })
  })

  it('is not taken for its own row by the id alone: another module\'s row under that id gets the original back into the map', async () => {
    // The id says a row exists; the module says it is no server row. For this
    // server that is "no row", so the cut-short move is rolled back the way
    // every other one is — the entry goes back into `servers`, where it runs —
    // and the move is then refused by the clash and reported, not recorded.
    const kernel = fakeKernel({ servers: {} }, { existingRows: [{ id: serverRowId('theirs'), name: '@some/other-plugin', config: { its: 'own' }, disabled: false }] })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { theirs: GITHUB }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(rowOf(kernel, 'theirs')?.config, { its: 'own' }, 'the other module\'s row is untouched')
    assert.deepEqual(kernel.calls, ['restore:theirs'])
    assert.deepEqual(kernel.override, { servers: { theirs: GITHUB } }, 'the original is back where it runs — neither dropped nor forced onto a row')
    assert.deepEqual(report.failed.map((item) => item.name), ['theirs'])
    assert.match(String(report.failed[0]?.reason), /already exists/u)
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: {}, conflicts: {} }, 'nothing pending, nothing held against the entry')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('drops a state entry that is back in the map (a refused row whose rollback landed)', async () => {
    // A first start records the refusal against the entry's digest; a later
    // one finds a state entry for it too (the process died between the
    // rollback's write and the state write).
    const kernel = fakeKernel({ servers: { back: WEB } }, { refuse: ['back'] })
    await moveServersOntoRows(kernel.deps)
    const recorded = state(kernel)
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ ...recorded, entries: { back: WEB } }), 'utf8')
    kernel.calls.length = 0
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, skipped: ['back'] })
    assert.deepEqual(kernel.calls, [], 'nothing attempted: the same entry is recorded as refused')
    assert.deepEqual(state(kernel).entries, {})
  })
})

describe('a manager row that cannot be written', () => {
  it('stops the batch at the first entry without blaming any entry, and the healthy ones stay put', async () => {
    // One invalid entry anywhere in `servers` fails the WHOLE mcp-manager row,
    // and the editor then refuses every write to it — so a user who carries one
    // bad entry must not lose the healthy ones from the report or from reach.
    const kernel = fakeKernel({ servers: { bad: WEB, good: GITHUB, later: DISABLED } }, { refuseRemove: ['bad'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, [])
    assert.equal(report.failed.length, 1, 'only the entry that was attempted is reported')
    assert.match(String(report.failed[0]?.reason), /mcp-manager row could not be written/u)
    assert.deepEqual(kernel.override, { servers: { bad: WEB, good: GITHUB, later: DISABLED } }, 'nothing was removed')
    assert.deepEqual(kernel.calls, ['remove-refused:bad'], 'the later entries were not attempted at all')
    assert.ok(kernel.warns.some((line) => /it and 2 later server\(s\) stay in mcp-manager config\.servers/u.test(line)))
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: {}, conflicts: {} }, 'no entry is blamed or left pending')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('is retried on the next start once the row can be written', async () => {
    const kernel = fakeKernel({ servers: { good: GITHUB } }, { refuseRemove: ['good'] })
    await moveServersOntoRows(kernel.deps)
    const writable = fakeKernel({ servers: { good: GITHUB } })
    assert.deepEqual((await moveServersOntoRows(writable.deps)).moved, ['good'])
  })
})

describe('which layer gets written', () => {
  it('is held back entirely while the home patch overrides the mcp-manager row', async () => {
    // The editor writes to the TOPMOST layer that configures a row. With the
    // row in the home patch that is the file every profile shares: deleting an
    // entry there takes the server from every other profile, while its row
    // would land in this one only.
    const kernel = fakeKernel({ servers: { github: GITHUB, old: DISABLED } }, {
      homePatch: '- name: "@deepseek-ai/dsh-mcp-manager"\n  id: mcp-manager\n  config:\n    servers:\n      github:\n        transport: stdio\n        command: npx\n',
    })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.heldBack, 'the home patch configures the mcp-manager row')
    assert.deepEqual(kernel.calls, [], 'nothing was written anywhere')
    assert.deepEqual(kernel.override, { servers: { github: GITHUB, old: DISABLED } })
    assert.equal(existsSync(kernel.deps.stateFile), false, 'and nothing was recorded as pending')
    assert.ok(kernel.warns.some((line) => /held back/u.test(line) && line.includes(kernel.deps.homePatchFile) && /shared by every profile/u.test(line)))
  })

  it('moves on when the home patch exists but does not configure the row', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { homePatch: '- id: mcp-manager\n  disabled: false\n- id: web\n  config:\n    fetchProvider: http\n' })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, moved: ['github'] })
  })

  it('reads the home patch the way the kernel does: every spelling of the row is the row', () => {
    const yes: string[] = [
      '- id: mcp-manager\n  config: {}\n',
      '- id: mcp-manager\n  config:\n    servers: {}\n',
      // key order
      '- name: "@deepseek-ai/dsh-mcp-manager"\n  id: mcp-manager\n  config: {}\n',
      // flow mapping, with and without quotes
      '- {id: mcp-manager, config: {servers: {}}}\n',
      '- { id: "mcp-manager", config: { servers: {} } }\n',
      // an anchor on the value
      '- id: &mgr mcp-manager\n  config: {}\n',
      // quoted keys
      '- "id": mcp-manager\n  config: {}\n',
      "- 'id': mcp-manager\n  config: {}\n",
      // the dash on its own line
      '-\n  id: mcp-manager\n  config: {}\n',
      // CRLF
      '- id: mcp-manager\r\n  config: {}\r\n',
      // a comment above the item
      '# the manager\n- id: mcp-manager\n  config: {}\n',
      // an alias to an anchored item
      '- &mgr {id: mcp-manager, config: {}}\n- id: web\n  config: {}\n- *mgr\n',
      // merge keys carrying the id, or the config
      '- &mgr {id: mcp-manager}\n- <<: *mgr\n  config: {}\n',
      '- &cfg {config: {servers: {}}}\n- id: mcp-manager\n  <<: *cfg\n',
      // an EMPTY name is no name to the kernel (`!patch.name`): the row's own
      // module either way, and the override counts
      '- id: mcp-manager\n  name: ""\n  config: {}\n',
      '- id: mcp-manager\n  name:\n  config: {}\n',
      '- id: mcp-manager\n  name: null\n  config: {}\n',
      '- {id: mcp-manager, name: ~, config: {}}\n',
      '- {id: mcp-manager, name: false, config: {}}\n',
    ]
    for (const text of yes) {
      assert.equal(homeLayerOverridesManager(text), true, JSON.stringify(text))
    }

    const no: string[] = [
      '',
      '# nothing but a comment mentioning - id: mcp-manager\n',
      '- id: web\n  config:\n    fetchProvider: http\n',
      '- id: mcp-manager\n', // the row is named, its config is not overridden
      '- id: mcp-manager\n  disabled: false\n',
      '- id: mcp-manager\n  name: "@some/other-module"\n  config: {}\n', // another plugin's row
      '- id: mcp-manager\n  name: 123\n  config: {}\n', // a truthy name that is not the module's
      '- id: mcp-server-github\n  name: "@deepseek-ai/dsh-mcp-manager/server"\n  config: {}\n',
      '- insert:\n    - id: mcp-manager\n  config: {}\n', // an insert item, not an override
      '- id: mcp-manager-extra\n  config: {}\n',
    ]
    for (const text of no) {
      assert.equal(homeLayerOverridesManager(text), false, JSON.stringify(text))
    }
  })

  it('holds back when the home patch cannot be parsed: not proven safe is not safe', () => {
    assert.equal(homeLayerOverridesManager('- [unclosed\n'), true)
    assert.equal(homeLayerOverridesManager('- id: mcp-manager\n  config: !!js "process.env"\n'), true, 'a tag this plugin does not know')
    assert.equal(homeLayerOverridesManager('id: mcp-manager\nconfig: {}\n'), true, 'not the list the kernel reads')
    assert.equal(homeLayerOverridesManager('null\n'), false, 'an empty document overrides nothing')
  })
})

describe('the home patch changing under the move', () => {
  const MANAGER_IN_HOME = '- id: mcp-manager\n  config:\n    servers: {}\n'

  it('refuses the next removal when the home patch comes to configure the row after this start\'s check: nothing later is written', async () => {
    // The check before the batch saw no override. The editor re-chooses its
    // target for every write, so the write's own callback checks again — a
    // removal that landed now would delete from the file every profile shares.
    const kernel = fakeKernel({ servers: { github: GITHUB, web: WEB } }, { homeTurnsAfter: { call: 'remove:github', patch: MANAGER_IN_HOME } })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(kernel.calls, ['remove:github', 'insert:github'], 'the second removal was refused inside the editor\'s callback, before any write')
    assert.deepEqual(kernel.override, { servers: { web: WEB } }, 'web is exactly where it was')
    assert.deepEqual(report.moved, ['github'])
    assert.match(String(report.failed[0]?.reason), /home patch came to configure the mcp-manager row/u)
    assert.equal(report.heldBack, 'the home patch came to configure the mcp-manager row during the move')
    const advice = kernel.warns.find((line) => /it stays in mcp-manager config\.servers/u.test(line))
    assert.match(advice ?? '', /shared by every profile/u)
    assert.doesNotMatch(advice ?? '', /fix the mcp-manager row/u, 'the advice for a broken row would mislead')
    assert.equal(existsSync(kernel.deps.stateFile), false, 'web was never touched, so nothing is pending')
  })

  it('refuses a disabled server\'s configuration when the home patch comes to override its row, and undoes the move without starting anything', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, {
      homeTurnsAfter: { call: 'switch:include:mcp-server-old:false', patch: '- id: mcp-server-old\n  name: "@deepseek-ai/dsh-mcp-manager/server"\n  config: {}\n' },
    })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, [])
    assert.equal(report.failed.length, 1)
    // `editRow` is asked — the fake records the ask before the callback runs —
    // and the callback is where the write is refused.
    assert.deepEqual(kernel.calls, ['remove:old', 'insert:old', 'switch:include:mcp-server-old:false', 'editRow:old', 'removeRow:old', 'restore:old'])
    assert.deepEqual(kernel.starts, [])
    assert.deepEqual(kernel.override, { servers: { old: DISABLED } }, 'back where it was, off as it was')
    assert.equal(rowOf(kernel, 'old'), undefined)
    assert.equal(existsSync(kernel.deps.stateFile), false)
    assert.ok(kernel.warns.some((line) => /stays disabled in mcp-manager config\.servers/u.test(line) && /home patch came to configure the mcp-server-old row/u.test(line)))
  })

  it('leaves the entry only in the state file when the home patch is the put-back\'s target too', async () => {
    // Row refused AND the home patch configures the manager by the time the
    // entry is put back: the state file keeps the only copy, and the log says so.
    const kernel = fakeKernel({ servers: { old: DISABLED, later: WEB } }, {
      refuse: ['old'],
      homeTurnsAfter: { call: 'refused:old', patch: MANAGER_IN_HOME },
    })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(kernel.calls, ['remove:old', 'refused:old'], 'nothing was written after the home patch appeared')
    assert.deepEqual(kernel.override, { servers: { later: WEB } })
    assert.deepEqual(state(kernel).entries, { old: DISABLED })
    assert.ok(kernel.warns.some((line) => /could not be put back \(the home patch came to configure the mcp-manager row/u.test(line) && line.includes(kernel.deps.stateFile)))
    assert.deepEqual(report.failed.map((item) => item.name), ['old', 'later'], 'both are reported, and neither is blamed for the home patch')
  })
})

describe('the destination', () => {
  it('holds the moves while the Connectors page is not mounted, and still finishes what an earlier start left open', async () => {
    // An older shell ships an overlay without the row; a server moved onto a
    // row then is on no page at all. Pending entries are not its concern:
    // leaving them mid-move is what loses a server — `lost` was cut short
    // between the two writes and is in no live configuration.
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { noConnectors: true })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { lost: WEB }, failed: {} }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.heldBack, 'the Connectors page is not mounted')
    assert.deepEqual(report.moved, [], 'nothing new was moved')
    assert.deepEqual(kernel.override, { servers: { github: GITHUB, lost: WEB } }, 'the interrupted entry was put back first')
    assert.deepEqual(kernel.calls, ['restore:lost'])
    assert.equal(existsSync(kernel.deps.stateFile), false)
    assert.ok(kernel.warns.some((line) => /Connectors page is not mounted/u.test(line) && /desktop app is updated/u.test(line)))
  })
})

describe('what is not this plugin\'s to move', () => {
  it('leaves servers a composed layer contributes, and names them', async () => {
    // No `servers` on the profile row at all: the override only wins while it
    // holds the key, so here the inherited map is what the manager mounts.
    const kernel = fakeKernel({})
    kernel.inherited.servers = { shipped: { transport: 'stdio', command: 'shipped' } }
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(kernel.calls, [])
    assert.equal(existsSync(kernel.deps.stateFile), false)
    assert.ok(kernel.logs.some((line) => /"shipped"/u.test(line) && /stay where they are/u.test(line)))
  })

  it('does nothing when the profile holds no servers', async () => {
    const kernel = fakeKernel({})
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(kernel.calls, [])
  })

  it('leaves a non-object entry in place and says so', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB, odd: 'not-a-server' } })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, ['github'])
    assert.deepEqual((kernel.override.servers as Record<string, unknown>).odd, 'not-a-server')
    assert.ok(kernel.warns.some((line) => /"odd"/u.test(line)))
  })

  it('moves nothing without the manager row, and says so', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { noManagerRow: true })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, heldBack: 'no mcp-manager row' })
    assert.deepEqual(kernel.calls, [])
    assert.ok(kernel.warns.some((line) => /no mcp-manager row/u.test(line)))
  })

  it('moves nothing when the row\'s configuration cannot be read', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { unreadable: true })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, heldBack: 'the mcp-manager row\'s configuration cannot be read' })
    assert.deepEqual(kernel.calls, [])
  })
})

describe('two starts at once', () => {
  it('join the run in flight instead of interleaving with it', async () => {
    // The scoped inject that runs the migration re-fires when an injected
    // service is rebuilt; a second run reading the state file mid-move would
    // take the first run's in-progress entry for an interrupted one.
    const kernel = fakeKernel({ servers: { a: GITHUB } }, { insertDelayMs: 60 })
    const [first, second] = await Promise.all([moveServersOntoRows(kernel.deps), moveServersOntoRows(kernel.deps)])
    assert.strictEqual(first, second, 'one report object: the second call joined the first')
    assert.deepEqual(first.moved, ['a'])
    assert.deepEqual(kernel.calls, ['remove:a', 'insert:a'], 'one move, not two')
    assert.ok(!kernel.warns.some((line) => /cut short/u.test(line)))
  })
})

describe('the state file', () => {
  it('reads as empty when absent', () => {
    const file = join(scratch(), 'row-migration.json')
    assert.deepEqual(readRowMigrationState(file, () => undefined), { version: 1, entries: {}, failed: {}, conflicts: {} })
  })

  it('keeps only well-formed members', () => {
    const file = join(scratch(), 'row-migration.json')
    writeFileSync(file, JSON.stringify({ version: 1, entries: { a: { command: 'x' }, bad: 3 }, failed: { a: 'd1', b: 7 }, conflicts: { c: { command: 'y' }, bad: 'no' } }), 'utf8')
    assert.deepEqual(readRowMigrationState(file, () => undefined), { version: 1, entries: { a: { command: 'x' } }, failed: { a: 'd1' }, conflicts: { c: { command: 'y' } } })
  })

  it('reads a state file written before the conflicts map existed', () => {
    const file = join(scratch(), 'row-migration.json')
    writeFileSync(file, JSON.stringify({ version: 1, entries: { a: { command: 'x' } }, failed: {} }), 'utf8')
    assert.deepEqual(readRowMigrationState(file, () => undefined), { version: 1, entries: { a: { command: 'x' } }, failed: {}, conflicts: {} })
  })

  it('moves an unusable file aside instead of overwriting it', () => {
    const dir = scratch()
    const file = join(dir, 'row-migration.json')
    const warnings: string[] = []
    writeFileSync(file, '{not json', 'utf8')
    assert.deepEqual(readRowMigrationState(file, (line) => warnings.push(line)), { version: 1, entries: {}, failed: {}, conflicts: {} })
    assert.equal(existsSync(file), false)
    const aside = readdirSync(dir).find((name) => name.startsWith('row-migration.json.unusable-'))
    assert.ok(aside !== undefined, 'the unusable file was renamed, not deleted')
    assert.equal(readFileSync(join(dir, aside), 'utf8'), '{not json')
    assert.ok(warnings[0]?.includes(aside), 'the warning names where it went')

    writeFileSync(file, JSON.stringify({ version: 2, entries: {} }), 'utf8')
    warnings.length = 0
    assert.deepEqual(readRowMigrationState(file, (line) => warnings.push(line)), { version: 1, entries: {}, failed: {}, conflicts: {} })
    assert.ok(warnings[0]?.includes('not a version 1 state file'))
  })
})
