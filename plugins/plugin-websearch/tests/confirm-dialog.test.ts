// The confirmation dialog composes the host's Modal and Button instead of
// redrawing a mask and card (plugins/AGENTS.md §6). An earlier version drew its
// own frame and put `autoFocus` on the destructive button, so Enter on a dialog
// opened from the keyboard confirmed by itself. `check:primitives` only counts
// raw <input>/<select>/<textarea>/<dialog>, so a hand-rolled frame can come back
// without it noticing; these source rules are the guard.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

/** A module of the client half, as text. */
function source(relative: string): string {
  return readFileSync(fileURLToPath(new URL(`../src/client/${relative}`, import.meta.url)), 'utf8')
}

describe('the confirmation dialog', () => {
  const dialog = source('confirm-dialog.tsx')
  const styles = source('styles.ts')

  it('composes the host primitives instead of redrawing them', () => {
    assert.match(dialog, /import \{ Button, Modal \} from '@deepseek-ai\/dsh-client-ui-primitives\/client'/u)
    assert.match(dialog, /<Modal\b/u)
    assert.match(dialog, /<Button\b/u)
    assert.match(dialog, /data-modal-autofocus/u, 'the initial focus is the CANCEL button')
    assert.doesNotMatch(dialog, /createPortal/u)
    assert.doesNotMatch(dialog, /aria-modal/u)
    assert.doesNotMatch(dialog, /\bautoFocus\b/u)
    assert.doesNotMatch(styles, /\.dshWs-(mask|dialogCard|dialogTitle|dialogActions)\b/u, 'the stylesheet carries no frame rules')
  })
})
