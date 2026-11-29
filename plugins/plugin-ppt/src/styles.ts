/**
 * The bundled art-style catalog: five image-first directions a deck can wear
 * on top of ANY layout template.
 *
 * A style is deliberately a separate axis from a template. A template owns the
 * twelve-page skeleton, fonts and ink hierarchy; a style owns the artwork the
 * image model produces for the full-bleed plates plus the palette that artwork
 * implies. Keeping them apart means the catalogue does not duplicate 5 × 12
 * layout pages, and a user can put the same anime direction on an editorial
 * spread or a slate grid.
 *
 * One style is one directory `styles/<id>/style.json`. The loader validates
 * every field it can without guessing: a malformed file is skipped, not
 * repaired, because a half-understood prompt reaches an image model and the
 * failure surfaces only as a deck full of wrong-looking plates.
 *
 * `platePrompt` is the one field with a hard shape rule beyond "non-empty": it
 * must contain `{subject}`, the slot the model replaces with the page's visual
 * subject. The prompt is otherwise injected verbatim, so the style author
 * carries the "no text in the image" rule here instead of hoping the model
 * remembers it.
 *
 * @module @dsh-app/plugin-ppt/styles
 */

import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Palette } from './palette.ts'

/** One validated art direction. */
export interface ArtStyle {
  /** Schema version; only 1 is understood. */
  readonly version: 1
  /** Picker order, ascending. */
  readonly order: number
  readonly id: string
  readonly name: string
  readonly nameEn: string
  readonly description: string
  /** Bullet lines describing medium, colour roles, composition, light, bans. */
  readonly styleDna: readonly string[]
  /** Image prompt with a `{subject}` slot; injected verbatim. */
  readonly platePrompt: string
  /** Optional negative prompt, passed through when a model accepts one. */
  readonly negative?: string
  /** The palette the style's own plates are built around. */
  readonly palette: Palette
  /** Layout templates this direction was authored against. */
  readonly recommendedTemplates: readonly string[]
}

/** The client-facing slice of a style (no prompt prose in the picker payload). */
export interface ArtStyleView {
  readonly id: string
  readonly name: string
  readonly nameEn: string
  readonly description: string
  readonly palette: Palette
  readonly recommendedTemplates: readonly string[]
}

const STYLE_FILE_MAX_BYTES = 32 * 1024
/** Picker cover cap; a larger file is refused rather than shipped as a huge payload. */
const STYLE_COVER_MAX_BYTES = 200 * 1024
const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/u
const HEX_PATTERN = /^#?[0-9a-fA-F]{6}$/u
const CONTROL_PATTERN = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u
const TEMPLATE_ID_PATTERN = /^dsh-[a-z0-9-]{1,63}$/u

/** The directory the plugin ships its styles in (`styles/` beside `lib/`). */
function stylesRoot(): string {
  return fileURLToPath(new URL('../styles/', import.meta.url))
}

function textProblem(value: unknown, field: string, min: number, max: number): string | undefined {
  if (typeof value !== 'string') return `${field} must be a string`
  const trimmed = value.trim()
  if (trimmed.length < min || trimmed.length > max) return `${field} must be ${String(min)}–${String(max)} characters`
  if (CONTROL_PATTERN.test(value)) return `${field} contains control characters`
  return undefined
}

function paletteProblem(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'palette must be an object'
  const palette = value as Record<string, unknown>
  for (const key of ['background', 'text', 'accent', 'surface', 'secondary', 'muted']) {
    const entry = palette[key]
    if (typeof entry !== 'string' || !HEX_PATTERN.test(entry)) return `palette.${key} must be a six-digit hex colour`
  }
  return undefined
}

/** Palette values are `#rrggbb` everywhere else in the plugin; normalize on load. */
function normalizeHex(value: string): string {
  return `#${value.replace(/^#/u, '').toLowerCase()}`
}

/**
 * Validate one parsed style file.
 *
 * @param value - the parsed JSON.
 * @returns the validated style, or the first problem found.
 */
export function validateArtStyle(value: unknown): { style: ArtStyle } | { problem: string } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { problem: 'style must be an object' }
  const raw = value as Record<string, unknown>
  if (raw.version !== 1) return { problem: 'version must be 1' }
  const order = raw.order
  if (typeof order !== 'number' || !Number.isInteger(order) || order < 1 || order > 99) {
    return { problem: 'order must be an integer from 1 to 99' }
  }
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) return { problem: 'id must be kebab-case (2–32 characters)' }
  for (const [field, max] of [['name', 60], ['nameEn', 60], ['description', 200]] as const) {
    const problem = textProblem(raw[field], field, 1, max)
    if (problem !== undefined) return { problem }
  }
  const dna = raw.styleDna
  if (!Array.isArray(dna) || dna.length === 0 || dna.length > 8) return { problem: 'styleDna must hold 1–8 lines' }
  for (const [index, line] of dna.entries()) {
    const problem = textProblem(line, `styleDna[${String(index)}]`, 1, 400)
    if (problem !== undefined) return { problem }
  }
  const promptProblem = textProblem(raw.platePrompt, 'platePrompt', 20, 1500)
  if (promptProblem !== undefined) return { problem: promptProblem }
  if (!(raw.platePrompt as string).includes('{subject}')) return { problem: 'platePrompt must contain the {subject} slot' }
  if (raw.negative !== undefined) {
    const problem = textProblem(raw.negative, 'negative', 1, 500)
    if (problem !== undefined) return { problem }
  }
  const paletteIssue = paletteProblem(raw.palette)
  if (paletteIssue !== undefined) return { problem: paletteIssue }
  const recommended = raw.recommendedTemplates
  if (!Array.isArray(recommended) || recommended.length > 8) {
    return { problem: 'recommendedTemplates must be an array of at most 8 template ids' }
  }
  for (const [index, id] of recommended.entries()) {
    if (typeof id !== 'string' || !TEMPLATE_ID_PATTERN.test(id)) {
      return { problem: `recommendedTemplates[${String(index)}] must be a template id` }
    }
  }
  const palette = raw.palette as Record<string, string>
  return {
    style: {
      version: 1,
      order,
      id: raw.id,
      name: (raw.name as string).trim(),
      nameEn: (raw.nameEn as string).trim(),
      description: (raw.description as string).trim(),
      styleDna: (dna as string[]).map(line => line.trim()),
      platePrompt: (raw.platePrompt as string).trim(),
      ...(raw.negative === undefined ? {} : { negative: (raw.negative as string).trim() }),
      palette: {
        background: normalizeHex(palette.background),
        text: normalizeHex(palette.text),
        accent: normalizeHex(palette.accent),
        surface: normalizeHex(palette.surface),
        secondary: normalizeHex(palette.secondary),
        muted: normalizeHex(palette.muted),
      },
      recommendedTemplates: recommended as string[],
    },
  }
}

let cache: readonly ArtStyle[] | undefined

async function readStyle(dir: string): Promise<ArtStyle | undefined> {
  try {
    const raw = await readFile(join(dir, 'style.json'), 'utf8')
    if (Buffer.byteLength(raw, 'utf8') > STYLE_FILE_MAX_BYTES) return undefined
    const parsed: unknown = JSON.parse(raw)
    const result = validateArtStyle(parsed)
    return 'style' in result ? result.style : undefined
  } catch {
    return undefined
  }
}

async function scanStyles(): Promise<readonly ArtStyle[]> {
  let names: string[]
  try {
    names = (await readdir(stylesRoot(), { withFileTypes: true }))
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
  } catch {
    return []
  }
  const styles: ArtStyle[] = []
  const seen = new Set<string>()
  for (const name of names) {
    const style = await readStyle(join(stylesRoot(), name))
    if (style === undefined || seen.has(style.id)) continue
    seen.add(style.id)
    styles.push(style)
  }
  return styles.sort((left, right) => left.order - right.order || left.id.localeCompare(right.id))
}

/**
 * Every bundled style, scanned once per process.
 *
 * Like the template catalogue, only a non-empty scan is cached: a transient
 * read failure at boot must not be remembered as "this build has no styles".
 */
export async function allStyles(): Promise<readonly ArtStyle[]> {
  if (cache !== undefined) return cache
  const scanned = await scanStyles()
  if (scanned.length > 0) cache = scanned
  return scanned
}

/** One style by id, once {@link allStyles} has run. */
export function styleByIdSync(id: string): ArtStyle | undefined {
  return cache?.find(style => style.id === id)
}

/** One style by id, scanning on demand. */
export async function styleById(id: string): Promise<ArtStyle | undefined> {
  return (await allStyles()).find(style => style.id === id)
}

/** The picker's payload for one style. */
export function styleView(style: ArtStyle): ArtStyleView {
  return {
    id: style.id,
    name: style.name,
    nameEn: style.nameEn,
    description: style.description,
    palette: style.palette,
    recommendedTemplates: style.recommendedTemplates,
  }
}

/**
 * The style card's cover JPEG, when the style ships one.
 *
 * The cover is a palette/typography specimen rendered by
 * `scripts/generate-style-covers.mjs` — not a generated plate. It makes the art
 * direction visible in the template grid without pretending a model produced that
 * exact artwork for this deck.
 */
export async function styleCoverBytes(style: ArtStyle): Promise<Buffer | undefined> {
  try {
    const bytes = await readFile(join(stylesRoot(), style.id, 'cover.jpg'))
    return bytes.byteLength > STYLE_COVER_MAX_BYTES ? undefined : bytes
  } catch {
    return undefined
  }
}
