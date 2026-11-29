/**
 * Layout styles for the image-generation settings section.
 *
 * The controls themselves are the official primitives, which ship their own
 * mask, focus and token styling; this file only owns the page's layout — the
 * stack, the key-source row, the suggestion pills, the advanced editor and the
 * two notice blocks that have no primitive. Alias-token colours only (light
 * and dark both legible); the `dshImg-` prefix keeps the global CSS namespace
 * collision-free.
 *
 * @module @dsh-app/plugin-image/client/image-styles
 */

const STYLE_ID = 'dsh-app-plugin-image-style'

const cssText = `
.dshImg-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.dshImg-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dshImg-title {
  margin: 0;
  font-size: 15px;
  line-height: 22px;
  font-weight: 650;
  color: var(--dsw-alias-label-primary);
}
.dshImg-hint {
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.dshImg-warning {
  margin: 0;
  padding: 6px 10px;
  border: 1px solid rgba(234, 179, 8, 0.4);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.dshImg-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.dshImg-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
}
.dshImg-keySource {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.dshImg-suggestions {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dshImg-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.dshImg-jsonField {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.dshImg-code {
  width: 100%;
  box-sizing: border-box;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 18px;
  resize: vertical;
}
.dshImg-code:focus {
  outline: none;
  border-color: var(--dsw-alias-border-l2, var(--dsw-alias-border-l1));
}
.dshImg-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.dshImg-error {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--dsw-alias-state-error-secondary);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-state-error-primary);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-wrap;
  word-break: break-word;
}
.dshImg-ok {
  padding: 8px 12px;
  border: 1px solid var(--dsw-alias-state-success-secondary, rgba(34, 197, 94, 0.35));
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-state-success-primary, #16a34a);
  font-size: 13px;
  line-height: 20px;
}
.dshImg-profiles {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.dshImg-profileLabel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  line-height: inherit;
  vertical-align: middle;
}
.dshImg-defaultDot {
  /* Official StateDot, optically nudged: its 10px slot's center sits 1px above
     the lowercase text's visual center at the settings page's size. */
  transform: translateY(1px);
}
.dshImg-defaultHint {
  margin-top: 0;
}
.dshImg-footer {
  position: sticky;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
  padding-bottom: 4px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-base);
}
.dshImg-test {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.dshImg-preview {
  max-width: 320px;
  width: 100%;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  display: block;
}
`

/** Inject once per document (id-guarded, safe across re-mounts). */
export function adoptImageStyles(): void {
  if (document.getElementById(STYLE_ID) !== null) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = cssText
  document.head.append(style)
}
