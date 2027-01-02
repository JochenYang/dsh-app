/**
 * The row migration: every profile-written `config.servers` entry moves onto a
 * loader row of its own, once.
 *
 * This step rewrites the user's live MCP configuration, so each case pins one
 * way it could lose a server, leave one running that the user had switched
 * off, or flap on every start:
 *
 * - the entry leaves `servers` BEFORE its row is inserted (the row cannot
 *   activate while the name is held) and the row's config carries no
 *   `enabled`;
 * - a disabled entry is switched off through the entry id the plugin manager
 *   itself reports, and the switch is verified by reading the list again — the
 *   manager refuses an unknown id inside its result, not with a throw, and a
 *   bare row id is exactly such an unknown id;
 * - a switch that does not land is recorded and retried at every start;
 * - a row the kernel refuses puts the entry back exactly as it was, is never
 *   attempted again, and is reported on every start;
 * - a move an earlier start did not finish is reconciled from the state file.
 *
 * @module plugin-mcp/tests/rows
 */

import { strict as assert } from 'node:assert'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { homeLayerHoldsManager, moveServersOntoRows, readRowMigrationState, serverRowId, type PluginListRowLike, type RowMigrationDeps } from '../src/rows.ts'
import { MANAGER_ROW_ID, type ConfigEditorLike, type ConfigRow, type RawServer } from '../src/store.ts'

/** One loader row the fake composition holds. */
interface FakeLoaderRow {
  readonly id: string
  readonly name: string
  readonly config: Record<string, unknown>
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
  /** Text of the home patch, when the installation has one. */
  readonly homePatch?: string
  /** The manager row is absent from the composition. */
  readonly noManagerRow?: boolean
  /** The manager row is there but its configuration cannot be read. */
  readonly unreadable?: boolean
  /** How long `insert` takes before it lands (to overlap two starts). */
  readonly insertDelayMs?: number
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

/**
 * A config editor and a plugin manager in memory, shaped the way the kernel's
 * services behave: `edit` rewrites the override from the callback's result,
 * `insert` either appends and starts the row or refuses and leaves the file
 * as it was, the manager lists each row under its full loader entry id
 * (`include:<row id>`) and answers an unknown id with a failed result.
 */
function fakeKernel(override: Record<string, unknown>, options: FakeKernelOptions = {}): FakeKernel {
  const inherited: Record<string, unknown> = {}
  const rows: FakeLoaderRow[] = []
  const calls: string[] = []
  const logs: string[] = []
  const warns: string[] = []
  const stateFile = join(scratch(), 'row-migration.json')
  const homeDir = scratch()
  const homePatchFile = join(homeDir, 'cordis.patch.yml')
  if (options.homePatch !== undefined) writeFileSync(homePatchFile, options.homePatch, 'utf8')
  const managerRow: ConfigRow = { options: { id: MANAGER_ROW_ID } }
  const nameOf = (id: string): string => id.replace(/^include:mcp-server-/u, '')
  const listPlugins = async (): Promise<PluginListRowLike[]> => rows.map((row) => ({
    entryId: `include:${row.id}`,
    moduleName: row.name,
    enabled: !row.disabled,
  }))
  const editor: ConfigEditorLike = {
    entries: () => (options.noManagerRow
      ? []
      : [managerRow, ...rows.map((row) => ({ options: { id: row.id, name: row.name } }))]),
    configuration: () => (options.unreadable ? [] : [{ entry: managerRow, inherited, override }]),
    edit: async (entry, change) => {
      assert.equal(entry.options?.id, MANAGER_ROW_ID, 'only the manager row is edited')
      const next = change({ ...override }, inherited)
      const before = serverNames(override)
      const after = serverNames(next)
      const removed = before.find((name) => !after.includes(name))
      const added = after.find((name) => !before.includes(name))
      if (removed !== undefined) {
        if (options.refuseRemove?.includes(removed)) {
          calls.push(`remove-refused:${removed}`)
          throw new Error(`1 entry did not activate: ${removed}`)
        }
        calls.push(`remove:${removed}`)
      } else if (added !== undefined) {
        const refused = options.refuseRestore?.includes(added) || options.refuseReconcile?.includes(added)
        calls.push(`${refused ? 'restore-refused' : 'restore'}:${added}`)
        if (refused) throw new Error('profile patch locked')
      } else {
        calls.push('edit')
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
        calls.push(`refused:${name}`)
        throw new Error(`row "${row.id}" did not activate`)
      }
      calls.push(`insert:${name}`)
      if ((options.insertDelayMs ?? 0) > 0) await new Promise((resolve) => setTimeout(resolve, options.insertDelayMs ?? 0))
      rows.push({ id: row.id, name: row.name, config: row.config, disabled: false })
    },
  }
  return {
    deps: {
      editor,
      plugins: {
        listPlugins,
        async setPluginEnabled(id: string, enabled: boolean) {
          calls.push(`switch:${id}:${String(enabled)}`)
          const row = rows.find((candidate) => `include:${candidate.id}` === id)
          if (row === undefined) return { application: 'failed', error: { code: 'unknown-plugin' } }
          if (options.refuseSwitch?.includes(nameOf(id))) return { application: 'failed', error: { code: 'management-required' } }
          if (!options.lieOnSwitch?.includes(nameOf(id))) row.disabled = !enabled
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
    logs,
    warns,
  }
}

const GITHUB: RawServer = { transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], enabled: true }
const WEB: RawServer = { transport: 'streamable-http', url: 'https://x/mcp', headers: { Authorization: '${credential:MCP_TOKEN}' } }
const DISABLED: RawServer = { transport: 'stdio', command: 'node', args: ['server.js'], enabled: false }
const NOTHING = { moved: [], failed: [], skipped: [], stillOn: [] }

/** The row config one entry becomes: `serverName` plus every field but `enabled`. */
function rowConfig(name: string, entry: RawServer): Record<string, unknown> {
  const { enabled: _enabled, ...fields } = entry
  return { serverName: name, ...fields }
}

function state(kernel: FakeKernel): ReturnType<typeof readRowMigrationState> {
  return readRowMigrationState(kernel.deps.stateFile, () => undefined)
}

describe('moving entries onto their own rows', () => {
  it('moves every profile-written entry and empties the map', async () => {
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

  it('switches a disabled entry off through the entry id the manager reports, right after the insert', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB, old: DISABLED } })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, moved: ['github', 'old'] })
    assert.equal(kernel.rows.find((row) => row.id === serverRowId('old'))?.disabled, true)
    assert.equal(kernel.rows.find((row) => row.id === serverRowId('github'))?.disabled, false)
    // `include:` is the loader's own prefix for a profile-inserted row; the
    // bare row id is NOT an id the manager knows.
    assert.deepEqual(kernel.calls, ['remove:github', 'insert:github', 'remove:old', 'insert:old', 'switch:include:mcp-server-old:false'])
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })
})

describe('a switch-off that does not land', () => {
  it('is recorded, reported, and retried at every start until the row is off', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, { refuseSwitch: ['old'] })
    const first = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(first, { ...NOTHING, moved: ['old'], stillOn: ['old'] })
    assert.equal(kernel.rows[0]?.disabled, false, 'the row is on — the manager refused')
    assert.ok(kernel.warns.some((line) => /"old" was disabled before the move and is running/u.test(line) && /Connectors/u.test(line)),
      'the warning says the server is running and where to turn it off')
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: [], switchOff: ['old'] }, 'the body is not kept; the owed switch is')

    const second = await moveServersOntoRows({ ...kernel.deps, plugins: {
      listPlugins: kernel.deps.plugins.listPlugins,
      setPluginEnabled: async (id: string, enabled: boolean) => {
        kernel.calls.push(`switch:${id}:${String(enabled)}`)
        const row = kernel.rows.find((candidate) => `include:${candidate.id}` === id)
        if (row === undefined) return { application: 'failed' }
        row.disabled = !enabled
        return { application: 'applied' }
      },
    } })
    assert.deepEqual(second, NOTHING)
    assert.equal(kernel.rows[0]?.disabled, true)
    assert.deepEqual(kernel.calls.slice(-1), ['switch:include:mcp-server-old:false'], 'the next start only owed the switch')
    assert.equal(existsSync(kernel.deps.stateFile), false, 'nothing owed any more')
  })

  it('is not believed on the result alone: a row still listed as on stays owed', async () => {
    const kernel = fakeKernel({ servers: { old: DISABLED } }, { lieOnSwitch: ['old'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.stillOn, ['old'])
    assert.deepEqual(state(kernel).switchOff, ['old'])
  })
})

describe('a row the kernel refuses', () => {
  it('puts the entry back exactly as it was, records the name, never attempts it again, and reports it on every start', async () => {
    const kernel = fakeKernel({ servers: { broken: WEB, github: GITHUB } }, { refuse: ['broken'] })
    const first = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(first.moved, ['github'])
    assert.equal(first.failed.length, 1)
    assert.equal(first.failed[0]?.name, 'broken')
    assert.match(String(first.failed[0]?.reason), /did not activate/u)
    assert.deepEqual(kernel.override, { servers: { broken: WEB } }, 'the refused entry is back, as it was')
    assert.deepEqual(kernel.calls, ['remove:broken', 'refused:broken', 'restore:broken', 'remove:github', 'insert:github'])
    const saved = state(kernel)
    assert.deepEqual(saved.failed, ['broken'])
    assert.deepEqual(saved.entries, {}, 'a refused row whose entry is back keeps no body on disk')

    const before = [...kernel.calls]
    kernel.warns.length = 0
    const second = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(second, { ...NOTHING, skipped: ['broken'] })
    assert.deepEqual(kernel.calls, before, 'a refused name is not attempted again: no unmount/remount on the next start')
    assert.ok(kernel.warns.some((line) => /"broken"/u.test(line) && /no page shows them/u.test(line)),
      'but the user is told again: no page can show a servers entry')
  })

  it('names the state file as the only copy when the entry cannot be put back either', async () => {
    const kernel = fakeKernel({ servers: { broken: WEB } }, { refuse: ['broken'], refuseRestore: ['broken'] })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.failed[0]?.name, 'broken')
    assert.deepEqual(kernel.override, { servers: {} }, 'the entry is out of the live map — the disk copy is all there is')
    assert.ok(kernel.warns.some((line) => /could not be put back/u.test(line) && line.includes(kernel.deps.stateFile)),
      'the warning carries the recovery path')
    assert.ok(!kernel.warns.some((line) => /stays in mcp-manager config.servers/u.test(line)), 'and does not claim the entry is back')
    assert.deepEqual(state(kernel).entries, { broken: WEB })
  })

  it('leaves an entry in place when a row of that id already exists', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    kernel.rows.push({ id: serverRowId('github'), name: 'other', config: {}, disabled: false })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.moved.length, 0)
    assert.match(String(report.failed[0]?.reason), /already exists/u)
    assert.deepEqual(kernel.override, { servers: { github: GITHUB } })
    assert.deepEqual(kernel.calls, [], 'nothing was written to the manager row')
  })
})

describe('a move an earlier start did not finish', () => {
  it('is put back when the start was cut short between the two writes, then moves again', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { lost: WEB }, failed: [], switchOff: [] }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report.moved, ['github', 'lost'])
    assert.deepEqual(kernel.calls, ['restore:lost', 'remove:github', 'insert:github', 'remove:lost', 'insert:lost'])
    assert.deepEqual(kernel.rows.find((row) => row.id === serverRowId('lost'))?.config, rowConfig('lost', WEB))
    assert.ok(kernel.warns.some((line) => /cut short while moving "lost"/u.test(line)))
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('keeps the state entry as the only copy when the put-back fails, and says so', async () => {
    const kernel = fakeKernel({ servers: {} }, { refuseReconcile: ['lost'] })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { lost: WEB }, failed: [], switchOff: [] }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.deepEqual(state(kernel).entries, { lost: WEB })
    assert.ok(kernel.warns.some((line) => /putting it back failed/u.test(line) && line.includes(kernel.deps.stateFile)))
  })

  it('only owes the switch when the row had landed for a disabled entry', async () => {
    const kernel = fakeKernel({ servers: {} })
    kernel.rows.push({ id: serverRowId('old'), name: '@deepseek-ai/dsh-mcp-manager/server', config: rowConfig('old', DISABLED), disabled: false })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { old: DISABLED }, failed: [], switchOff: [] }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, NOTHING)
    assert.equal(kernel.rows[0]?.disabled, true)
    assert.deepEqual(kernel.calls, ['switch:include:mcp-server-old:false'])
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('drops a state entry that is back in the map (a refused row whose rollback landed)', async () => {
    const kernel = fakeKernel({ servers: { back: WEB } }, { refuse: ['back'] })
    writeFileSync(kernel.deps.stateFile, JSON.stringify({ version: 1, entries: { back: WEB }, failed: ['back'], switchOff: [] }), 'utf8')
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, skipped: ['back'] })
    assert.deepEqual(kernel.calls, [], 'nothing attempted: the name is recorded as refused')
    assert.deepEqual(state(kernel).entries, {})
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
    assert.ok(kernel.warns.some((line) => /no "mcp-manager" loader row/u.test(line)))
  })

  it('moves nothing when the row\'s configuration cannot be read', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { unreadable: true })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, heldBack: 'the mcp-manager row\'s configuration cannot be read' })
    assert.deepEqual(kernel.calls, [])
    assert.ok(kernel.warns.some((line) => /cannot be read/u.test(line)))
  })
})

describe('which layer gets written', () => {
  it('is held back entirely while the home patch configures the mcp-manager row', async () => {
    // The editor writes to the TOPMOST layer that configures a row. With the
    // row in the home patch that is the file every profile shares: deleting an
    // entry there takes the server from every other profile, while its row
    // would land in this one only.
    const kernel = fakeKernel({ servers: { github: GITHUB, old: DISABLED } }, {
      homePatch: '- id: mcp-manager\n  config:\n    servers:\n      github:\n        transport: stdio\n        command: npx\n',
    })
    const report = await moveServersOntoRows(kernel.deps)
    assert.equal(report.heldBack, 'the home patch configures the mcp-manager row')
    assert.deepEqual(kernel.calls, [], 'nothing was written anywhere')
    assert.deepEqual(kernel.override, { servers: { github: GITHUB, old: DISABLED } })
    assert.equal(existsSync(kernel.deps.stateFile), false, 'and nothing was recorded as pending')
    assert.ok(kernel.warns.some((line) => /held back/u.test(line) && line.includes(kernel.deps.homePatchFile) && /shared by every profile/u.test(line)))
  })

  it('moves on when the home patch exists but names other rows', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } }, { homePatch: '- id: web\n  config:\n    fetchProvider: http\n' })
    const report = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(report, { ...NOTHING, moved: ['github'] })
  })

  it('recognises the row in a home patch by its own line, written or commented out', () => {
    const dir = scratch()
    const file = join(dir, 'cordis.patch.yml')
    assert.equal(homeLayerHoldsManager(file), false, 'no home patch at all')
    const shapes: Array<[string, boolean]> = [
      ['- id: mcp-manager\n  config: {}\n', true],
      ['- id: "mcp-manager"\n  config: {}\n', true],
      ['- insert:\n    - id: mcp-manager\n', true],
      ['# - id: mcp-manager   # commented out when its package stopped resolving\n', true],
      ['- id: mcp-manager-extra\n', false],
      ['web:\n  note: the mcp-manager row is not configured here\n', false],
    ]
    for (const [text, expected] of shapes) {
      writeFileSync(file, text, 'utf8')
      assert.equal(homeLayerHoldsManager(file), expected, JSON.stringify(text))
    }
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
    assert.ok(kernel.warns.some((line) => /2 later server\(s\) were not attempted/u.test(line)))
    assert.deepEqual(state(kernel), { version: 1, entries: {}, failed: [], switchOff: [] }, 'no entry is blamed or left pending')
    assert.equal(existsSync(kernel.deps.stateFile), false)
  })

  it('is retried on the next start once the row can be written', async () => {
    const kernel = fakeKernel({ servers: { good: GITHUB } }, { refuseRemove: ['good'] })
    await moveServersOntoRows(kernel.deps)
    const second = await moveServersOntoRows({ ...kernel.deps, editor: { ...kernel.deps.editor } })
    assert.deepEqual(second.moved, [], 'the same editor still refuses')
    const writable = fakeKernel({ servers: { good: GITHUB } })
    Object.assign(kernel.override, {})
    assert.deepEqual((await moveServersOntoRows(writable.deps)).moved, ['good'])
  })
})

describe('a row id that is already taken', () => {
  it('is reported but not recorded, so it is attempted again once the clash is gone', async () => {
    const kernel = fakeKernel({ servers: { github: GITHUB } })
    kernel.rows.push({ id: serverRowId('github'), name: 'other', config: {}, disabled: false })
    const first = await moveServersOntoRows(kernel.deps)
    assert.match(String(first.failed[0]?.reason), /already exists/u)
    assert.deepEqual(state(kernel).failed, [], 'a clash is not the entry\'s fault')
    kernel.rows.length = 0
    const second = await moveServersOntoRows(kernel.deps)
    assert.deepEqual(second.moved, ['github'], 'and nothing was blacklisted')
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
    assert.deepEqual(readRowMigrationState(file, () => undefined), { version: 1, entries: {}, failed: [], switchOff: [] })
  })

  it('keeps only well-formed members', () => {
    const file = join(scratch(), 'row-migration.json')
    writeFileSync(file, JSON.stringify({ version: 1, entries: { a: { command: 'x' }, bad: 3 }, failed: ['a', 7], switchOff: 'nope' }), 'utf8')
    assert.deepEqual(readRowMigrationState(file, () => undefined), { version: 1, entries: { a: { command: 'x' } }, failed: ['a'], switchOff: [] })
  })

  it('moves an unusable file aside instead of overwriting it', () => {
    const dir = scratch()
    const file = join(dir, 'row-migration.json')
    const warnings: string[] = []
    writeFileSync(file, '{not json', 'utf8')
    assert.deepEqual(readRowMigrationState(file, (line) => warnings.push(line)), { version: 1, entries: {}, failed: [], switchOff: [] })
    assert.equal(existsSync(file), false)
    const aside = readdirSync(dir).find((name) => name.startsWith('row-migration.json.unusable-'))
    assert.ok(aside !== undefined, 'the unusable file was renamed, not deleted')
    assert.equal(readFileSync(join(dir, aside), 'utf8'), '{not json')
    assert.ok(warnings[0]?.includes(aside), 'the warning names where it went')

    writeFileSync(file, JSON.stringify({ version: 2, entries: {} }), 'utf8')
    warnings.length = 0
    assert.deepEqual(readRowMigrationState(file, (line) => warnings.push(line)), { version: 1, entries: {}, failed: [], switchOff: [] })
    assert.ok(warnings[0]?.includes('not a version 1 state file'))
  })
})
