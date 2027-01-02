/**
 * Entry validation: the one validator the legacy `servers.json` import and the
 * row migration share rejects with a stable code, never a sentence.
 *
 * @module plugin-mcp/tests/wire
 */

import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { McpValidationError, validateEntry } from '../src/wire.ts'

/** A valid stdio entry body, as the old settings form stored it. */
const VALID_STDIO = {
  serverName: 'github',
  transport: 'stdio',
  command: 'npx',
  args: ['-y', '@modelcontextprotocol/server-github'],
  env: { GITHUB_TOKEN: 'literal' },
}

/**
 * The stable code a rejection carries.
 * @param run - the call expected to throw.
 * @returns the thrown code, or a marker describing what happened instead.
 */
function codeOf(run: () => unknown): string {
  try {
    run()
  } catch (error) {
    return error instanceof McpValidationError ? error.code : `not-a-validation-error:${String(error)}`
  }
  return 'no-error'
}

describe('entry validation', () => {
  it('throws a code plus its params instead of a sentence', () => {
    assert.equal(codeOf(() => validateEntry(null, new Set())), 'entry.notObject')
    assert.equal(codeOf(() => validateEntry({ serverName: 'a', transport: 'stdio', command: 'x' }, new Set())), 'entry.badId')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', serverName: 'x'.repeat(33) }, new Set())), 'serverName.pattern')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', transport: 'sse' }, new Set())), 'transport.invalid')
    assert.equal(codeOf(() => validateEntry({ id: 'a', serverName: 'a', transport: 'stdio' }, new Set())), 'stdio.commandRequired')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', args: [1] }, new Set())), 'stdio.argsNotArray')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', cwd: '' }, new Set())), 'stdio.cwdRequired')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', env: { A: 1 } }, new Set())), 'field.stringValue')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', env: 'nope' }, new Set())), 'field.keyValue')
    assert.equal(codeOf(() => validateEntry({ id: 'a', serverName: 'a', transport: 'streamable-http', url: 'ftp://x' }, new Set())), 'http.urlInvalid')
    assert.equal(codeOf(() => validateEntry({ ...VALID_STDIO, id: 'github', toolCallTimeoutMs: 0 }, new Set())), 'timeout.notPositive')
    assert.equal(
      new McpValidationError('serverName.pattern', { name: 'x' }).code,
      'serverName.pattern',
    )
  })

  it('accepts a well-formed stdio entry and defaults enabled to true', () => {
    const entry = validateEntry({ ...VALID_STDIO, id: 'github' }, new Set())
    assert.equal(entry.enabled, true)
    assert.equal(entry.command, 'npx')
    assert.deepEqual(entry.env, { GITHUB_TOKEN: 'literal' })
    assert.equal(validateEntry({ ...VALID_STDIO, id: 'github', enabled: false }, new Set()).enabled, false)
  })
})
