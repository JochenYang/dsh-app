/**
 * The fleet store: today the legacy import's batch merge into the `mcp-manager`
 * row's `config.servers`.
 *
 * What these pin, and why each one matters:
 *
 * - the batch lands as ONE edit, so a half-migrated fleet never lands in the
 *   document;
 * - a key the row already knows is left alone — the row is what the kernel
 *   reads, and a user may have edited it since.
 *
 * @module plugin-mcp/tests/store
 */

import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { MANAGER_ROW_ID, McpStore, type ConfigEditorLike, type ConfigRow } from '../src/store.ts'
import { McpValidationError } from '../src/wire.ts'

/**
 * A config document in memory, shaped the way the kernel's editor reports it.
 * @param initial - the `servers` map the row starts with.
 * @param inherited - a composed layer the row inherits from, when testing that.
 * @param rowHasNoServers - true when the row itself declares no `servers` key.
 */
function fakeEditor(
  initial: Record<string, unknown> = {},
  inherited?: Record<string, unknown>,
  rowHasNoServers = false,
): { editor: ConfigEditorLike, document: Record<string, unknown>, writes: () => number } {
  const document: Record<string, unknown> = rowHasNoServers ? {} : { servers: initial }
  const row: ConfigRow = { options: { id: MANAGER_ROW_ID } }
  const state = { writes: 0 }
  const editor: ConfigEditorLike = {
    entries: () => [row],
    configuration: () => [{ entry: row, inherited: inherited ?? {}, override: document }],
    edit: async (_entry, change) => {
      state.writes += 1
      const next = change({ ...document }, inherited ?? {})
      for (const key of Object.keys(document)) Reflect.deleteProperty(document, key)
      Object.assign(document, next)
    },
    insert: async () => {
      throw new Error('not used by the batch import')
    },
    editRow: async () => {
      throw new Error('not used by the batch import')
    },
    remove: async () => {
      throw new Error('not used by the batch import')
    },
  }
  return {
    editor,
    document,
    get writes() { return state.writes },
  }
}

describe('batch import', () => {
  it('writes the whole batch in one edit and skips keys already configured', async () => {
    const fake = fakeEditor({ kept: { transport: 'stdio', command: 'kept' } })
    const store = new McpStore(() => fake.editor)
    const written = await store.importAll([
      { id: 'kept', serverName: 'kept', transport: 'stdio', enabled: true, command: 'other' },
      { id: 'fresh', serverName: 'fresh', transport: 'stdio', enabled: true, command: 'fresh' },
    ])
    assert.equal(written, 1)
    assert.equal(fake.writes, 1, 'one write for the batch, not one per entry')
    const servers = fake.document.servers as Record<string, { command?: string }>
    assert.equal(servers.kept?.command, 'kept', 'the configured entry was not overwritten')
    assert.equal(servers.fresh?.command, 'fresh')
  })

  it('writes nothing when every key is already there', async () => {
    const fake = fakeEditor({ kept: { transport: 'stdio', command: 'kept' } })
    const store = new McpStore(() => fake.editor)
    assert.equal(await store.importAll([{ id: 'kept', serverName: 'kept', transport: 'stdio', enabled: true, command: 'kept' }]), 0)
    assert.equal(fake.writes, 0)
  })

  it('retains servers a composed layer contributes when the row itself has none', async () => {
    const fake = fakeEditor({}, { servers: { shipped: { transport: 'stdio', command: 'shipped' } } }, true)
    const store = new McpStore(() => fake.editor)
    assert.equal(await store.importAll([{ id: 'fresh', serverName: 'fresh', transport: 'stdio', enabled: true, command: 'fresh' }]), 1)
    const servers = fake.document.servers as Record<string, { command?: string }>
    assert.equal(servers.shipped?.command, 'shipped', 'the inherited server is still configured')
    assert.equal(servers.fresh?.command, 'fresh')
  })

  it('refuses the write when the kernel mounts no editor', async () => {
    const store = new McpStore(() => undefined)
    await assert.rejects(
      () => store.importAll([{ id: 'fresh', serverName: 'fresh', transport: 'stdio', enabled: true, command: 'fresh' }]),
      (error: unknown) => error instanceof McpValidationError && error.code === 'store.unavailable',
    )
  })

  it('runs the beforeWrite hook inside the editor\'s callback: a throw leaves the document untouched', async () => {
    // The legacy import writes the same row the row migration does, and the
    // editor may have chosen the home patch — the file every profile shares —
    // as its target since the caller's check. The hook is where that is caught.
    const fake = fakeEditor({ kept: { transport: 'stdio', command: 'kept' } })
    let hookRuns = 0
    const store = new McpStore(() => fake.editor, () => {
      hookRuns += 1
      throw new Error('the home patch came to configure the mcp-manager row (/home/cordis.patch.yml)')
    })
    await assert.rejects(
      () => store.importAll([{ id: 'fresh', serverName: 'fresh', transport: 'stdio', enabled: true, command: 'fresh' }]),
      /home patch came to configure the mcp-manager row/u,
    )
    assert.equal(hookRuns, 1, 'the write got as far as the callback, and no further')
    assert.deepEqual(fake.document, { servers: { kept: { transport: 'stdio', command: 'kept' } } }, 'nothing was merged')
  })
})
