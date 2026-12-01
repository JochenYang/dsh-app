// The child's stdout/stderr line assembly, and the two bounds it carries.
//
// A dsh child's output is arbitrary: a plugin can print a document with no
// newline in it, and every byte of it would sit in the shell until one arrived.
// The shell's memory must follow the LOG's cap, not the child's output, so an
// unterminated run is cut into forwarded lines at MAX_PENDING_LINE_CHARS. The
// stderr tail has the same shape of problem one level down: `slice(-N)` is a
// view over what it sliced, so a tail cut from a long line kept that line's
// whole buffer alive for the child's lifetime.
// Run after the build: node --test test/   (or: npm test)
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const require = createRequire(import.meta.url)
const {
  MAX_PENDING_LINE_CHARS,
  MAX_STDERR_TAIL,
  childOutputLines,
  stderrTailAfter,
} = require('../dist/main/desktop-host.js')

test('childOutputLines splits on \\n and \\r\\n and carries the remainder', () => {
  assert.deepEqual(childOutputLines('', 'alpha\nbeta\r\ngamma'), {
    lines: ['alpha', 'beta'],
    rest: 'gamma',
  })
})

test('childOutputLines joins a line the chunk boundary cut in half', () => {
  assert.deepEqual(childOutputLines('par', 'tial\nnext\n'), {
    lines: ['partial', 'next'],
    rest: '',
  })
})

test('childOutputLines ends a line at a trailing \\r\\n without keeping the \\r', () => {
  assert.deepEqual(childOutputLines('', 'line\r\n'), { lines: ['line'], rest: '' })
})

test('childOutputLines cuts an unterminated line at the cap, in order', () => {
  const cut = childOutputLines('', 'x'.repeat(MAX_PENDING_LINE_CHARS + 3))
  assert.equal(cut.lines.length, 1)
  assert.equal(cut.lines[0].length, MAX_PENDING_LINE_CHARS)
  assert.equal(cut.rest, 'xxx')

  const continued = childOutputLines(cut.rest, 'tail\n')
  assert.deepEqual(continued, { lines: ['xxxtail'], rest: '' })
})

test('childOutputLines loses no byte across a cut: fragments plus the rest are the input', () => {
  const body = 'a'.repeat(MAX_PENDING_LINE_CHARS * 2 + 5)
  const cut = childOutputLines('', body)
  assert.equal(cut.lines.length, 2)
  assert.equal(cut.lines.join('') + cut.rest, body)
})

test('childOutputLines keeps a long line that FITS the cap whole', () => {
  const line = 'y'.repeat(MAX_PENDING_LINE_CHARS)
  assert.deepEqual(childOutputLines('', `${line}\n`), { lines: [line], rest: '' })
})

test('stderrTailAfter keeps the last lines and never exceeds the cap', () => {
  assert.equal(stderrTailAfter('', 'boom'), 'boom\n')
  assert.equal(stderrTailAfter('boom\n', 'again'), 'boom\nagain\n')
  assert.equal(stderrTailAfter('', 'z'.repeat(MAX_STDERR_TAIL * 2)).length, MAX_STDERR_TAIL)
})

test('stderrTailAfter caps a line before joining, so the tail holds only the tail', () => {
  const tail = stderrTailAfter('head\n', 'w'.repeat(MAX_PENDING_LINE_CHARS))
  assert.equal(tail.length, MAX_STDERR_TAIL)
  assert.ok(tail.startsWith('w'))
  assert.ok(tail.endsWith('\n'))
})
