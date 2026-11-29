/**
 * Settings-nav icon patch for the image-generation section.
 *
 * The settings shell maps unknown section ids to a generic gear icon, and the
 * nav has no per-id DOM hook (CSS-module class names are stable in name only)
 * — so the cell is found by its label text (the same stable-copy contract the
 * shell itself renders) and tagged with a plain class a style rule targets.
 * Same mechanism as plugin-websearch's and plugin-mcp's nav icons.
 *
 * The label is read through a provider because the section's copy is
 * localized: the caller passes the namespace-bound translate, so the match
 * follows the active language, and the observer watches text updates too — a
 * language switch rewrites the label node in place.
 *
 * The glyph is a picture frame with a sparkle: a frame for the generated
 * background, the sparkle for generation. Stroke style matches the shell's
 * 16-grid set (1.4 stroke, round joins, ~84% fill).
 *
 * @module @dsh-app/plugin-image/client/image-nav-icon
 */

/** 16-grid stroke icon, painted via CSS mask over currentColor. */
const NAV_ICON_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">',
  '<rect x="1.7" y="3.7" width="12.6" height="9.1" rx="1.7"',
  ' fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/>',
  '<circle cx="5.3" cy="6.7" r="1"',
  ' fill="none" stroke="#000" stroke-width="1.4"/>',
  '<path d="M2.5 11.5 5.9 8.4 8.3 10.5 10.5 8.7 13.5 11.5"',
  ' fill="none" stroke="#000" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  '<path d="M12.7 1.2 13.1 2.4 14.3 2.8 13.1 3.2 12.7 4.4 12.3 3.2 11.1 2.8 12.3 2.4Z" fill="#000"/>',
  '</svg>',
].join('')

/** Class tagged onto the nav cell this patch owns. */
const NAV_CELL_CLASS = 'dshImgNav'

/**
 * Tag the image-generation nav cell and paint the picture glyph.
 * @param labels - the section label as currently rendered (read per pass, so
 *   the match follows a language switch).
 * @returns disposer removing the style, the observer, and the tag.
 */
export function mountImageNavIcon(labels: () => readonly string[]): () => void {
  const style = document.createElement('style')
  const maskUrl = `url("data:image/svg+xml,${encodeURIComponent(NAV_ICON_SVG)}")`
  style.textContent = [
    // The shell's glyph sits in a `.navIcon` cell whose class carries a build
    // hash; without this rule the default gear shows beside our painted glyph.
    `button.${NAV_CELL_CLASS} [class*="navIcon"], button.${NAV_CELL_CLASS} svg { display: none; }`,
    `button.${NAV_CELL_CLASS}::before {`,
    '  content: ""; width: 16px; height: 16px; flex: none;',
    `  background-color: currentColor; -webkit-mask-image: ${maskUrl}; mask-image: ${maskUrl};`,
    '  mask-size: contain; mask-repeat: no-repeat; mask-position: center;',
    '}',
  ].join('\n')
  document.head.append(style)

  const patch = (): void => {
    if (document.querySelector('[class*="navList"]') === null) return
    const wanted = new Set(labels())
    for (const label of document.querySelectorAll('span[class*="navLabel"]')) {
      const text = label.textContent
      if (text === null || !wanted.has(text)) continue
      const cell = label.closest('button')
      if (cell !== null) cell.classList.add(NAV_CELL_CLASS)
    }
  }
  patch()
  const observer = new MutationObserver(patch)
  observer.observe(document.body, { childList: true, subtree: true, characterData: true })

  return () => {
    observer.disconnect()
    style.remove()
    for (const cell of document.querySelectorAll(`button.${NAV_CELL_CLASS}`)) {
      cell.classList.remove(NAV_CELL_CLASS)
    }
  }
}
