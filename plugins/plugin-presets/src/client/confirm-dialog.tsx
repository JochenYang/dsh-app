/**
 * The page's confirmation: deleting a preset asks first, and the dialog that
 * asks is the host's own — `Modal` + `Button` from
 * `@deepseek-ai/dsh-client-ui-primitives` carry the mask, blur, elevation,
 * Escape and mask-click dismissal, the modal layer and the return of focus
 * (plugins/AGENTS.md §6). Never an OS-native message box. The initial focus is
 * the CANCEL button through the primitive's `data-modal-autofocus` seat, so
 * Enter on a dialog opened from the keyboard never deletes by itself. While a
 * request is in flight both footer buttons are disabled; the primitive's
 * initial focus ran on open, so the next Tab lands on the header's close
 * button — also a cancel.
 *
 * @module @dsh-app/plugin-presets/client/confirm-dialog
 */

import type { ReactNode } from 'react'
import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'

export interface ConfirmDialogProps {
  open: boolean
  title: string
  message: string
  confirmLabel: string
  /** Cancel label; the caller owns the copy (its own locale namespace). */
  cancelLabel: string
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}

/**
 * Render one confirmation over everything else.
 * @returns null when closed.
 */
export function ConfirmDialog({
  open, title, message, confirmLabel, cancelLabel, busy = false, onConfirm, onClose,
}: ConfirmDialogProps): ReactNode {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      tone="warning"
      closeLabel={cancelLabel}
      footer={(
        <>
          <Button variant="outline" disabled={busy} data-modal-autofocus={busy ? undefined : ''} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button variant="primary" disabled={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      )}
    >
      <p className="dshPresets-dialogMessage">{message}</p>
    </Modal>
  )
}
