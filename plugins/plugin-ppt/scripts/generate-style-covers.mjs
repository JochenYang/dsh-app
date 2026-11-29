#!/usr/bin/env node
/**
 * Render the five art-style cards' covers.
 *
 * These covers are SPECIMENS, not generated plates: a palette/typography card with
 * an abstract motif that evokes the direction. Shipping a model-generated plate as
 * the card would promise artwork the next deck may not reproduce, and the picker's
 * job here is to make the five directions visible and comparable, not to mock up a
 * deck. The real plates are generated per deck through the configured endpoint.
 *
 * Run from anywhere:
 *   node plugins/plugin-ppt/scripts/generate-style-covers.mjs
 *   node plugins/plugin-ppt/scripts/generate-style-covers.mjs --only anime-cel
 *
 * Writes `styles/<id>/cover.jpg` at the picker's 560px width. The covers are drawn
 * from the style's own palette and a per-direction motif, so a corrected palette or
 * name reaches the card by re-running this script — no hand-edited binaries.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderPreviews } from './preview-scenes.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const stylesRoot = join(here, '..', 'styles')
const args = process.argv.slice(2)
const onlyIndex = args.indexOf('--only')
const only = onlyIndex >= 0 ? args[onlyIndex + 1] : undefined

const SANS_ZH = 'Microsoft YaHei'
const SERIF_ZH = 'SimSun'
const SANS_EN = 'Arial'
const SERIF_EN = 'Georgia'
const MONO_EN = 'Consolas'

const W = 960
const H = 540

function text(x, y, w, h, value, options = {}) {
  return {
    t: 'text',
    x, y, w, h,
    text: value,
    font: options.font ?? SANS_ZH,
    size: options.size ?? 18,
    color: options.color ?? '#111111',
    bold: options.bold === true,
    lineHeight: options.lineHeight ?? 1.15,
    align: options.align ?? 'left',
    valign: options.valign ?? 'top',
  }
}

function rect(x, y, w, h, fill, stroke = fill, sw = 0) {
  return { t: 'rect', x, y, w, h, fill, stroke, sw }
}

function ellipse(x, y, w, h, fill, stroke = fill, sw = 0) {
  return { t: 'ellipse', x, y, w, h, fill, stroke, sw }
}

function roundRect(x, y, w, h, fill, stroke = fill, sw = 0) {
  return { t: 'roundRect', x, y, w, h, fill, stroke, sw }
}

function line(points, color, width = 1) {
  return { t: 'line', x: 0, y: 0, w: W, h: H, pts: points.map(([x, y]) => ({ x, y })), color, w: width }
}

/** The five motif painters: abstract, palette-first, no fake artwork. */
const MOTIFS = {
  'anime-cel': (p) => [
    roundRect(620, 90, 284, 300, p.surface, p.surface, 0),
    ellipse(742, 132, 104, 104, p.accent),
    roundRect(660, 160, 58, 100, p.text),
    rect(660, 282, 180, 12, p.accent),
    rect(660, 304, 132, 8, p.text),
    rect(660, 320, 96, 8, p.secondary),
  ],
  'cinematic-still': (p) => [
    roundRect(620, 90, 284, 300, '#0B0D10', '#0B0D10', 0),
    rect(620, 90, 284, 28, p.background),
    rect(620, 362, 284, 28, p.background),
    ellipse(682, 170, 168, 104, p.accent),
    rect(660, 318, 208, 5, p.secondary),
    rect(700, 118, 4, 210, p.surface),
  ],
  'clay-render': (p) => [
    roundRect(620, 90, 284, 300, p.surface, p.surface, 0),
    ellipse(662, 162, 116, 116, p.secondary),
    roundRect(700, 186, 96, 104, p.accent),
    ellipse(790, 234, 86, 86, p.background),
    roundRect(684, 292, 124, 54, p.secondary, p.secondary, 0),
    ellipse(842, 154, 34, 34, p.accent),
  ],
  'collage-editorial': (p) => [
    rect(620, 90, 284, 300, p.background),
    rect(650, 118, 122, 152, p.accent),
    rect(786, 146, 96, 174, p.secondary),
    rect(700, 236, 136, 104, p.surface),
    rect(826, 274, 44, 44, p.text),
    ...Array.from({ length: 12 }, (_, index) => {
      const column = index % 4
      const row = Math.floor(index / 4)
      return ellipse(668 + column * 18, 318 + row * 14, 5, 5, p.text)
    }),
  ],
  'blueprint-dark': (p) => [
    rect(620, 90, 284, 300, '#0B1A2A'),
    ...Array.from({ length: 6 }, (_, index) => rect(632 + index * 44, 100, 1, 280, '#1D3A50')),
    ...Array.from({ length: 5 }, (_, index) => rect(630, 106 + index * 58, 264, 1, '#1D3A50')),
    line([[720, 240], [780, 204], [840, 240], [780, 276], [720, 240]], p.accent, 2),
    line([[720, 240], [720, 310], [780, 346], [780, 276]], p.accent, 2),
    line([[780, 276], [840, 240], [840, 310], [780, 346]], p.accent, 2),
    line([[700, 340], [860, 340]], p.secondary, 1),
    line([[700, 340], [700, 334]], p.secondary, 1),
    line([[860, 340], [860, 334]], p.secondary, 1),
  ],
}

function coverScene(style) {
  const palette = Object.fromEntries(
    Object.entries(style.palette).map(([key, value]) => [key, `#${String(value).replace(/^#/u, '')}`]),
  )
  const motif = (MOTIFS[style.id] ?? MOTIFS['anime-cel'])(palette)
  const items = [
    rect(0, 0, W, H, palette.background),
    text(56, 44, 500, 20, 'ART STYLE / 生图风格', {
      font: SANS_ZH, size: 13, color: palette.secondary, bold: true,
    }),
    text(56, 116, 540, 78, style.name, {
      font: SANS_ZH, size: 58, color: palette.text, bold: true,
    }),
    text(56, 198, 540, 30, style.nameEn, {
      font: SANS_EN, size: 20, color: palette.secondary,
    }),
    text(56, 262, 520, 26, '模板定版式 · 风格定画风', {
      font: SANS_ZH, size: 16, color: palette.text,
    }),
    text(56, 292, 520, 24, '净板画风示意，实际画面按每页主体生成', {
      font: SANS_ZH, size: 13, color: palette.secondary,
    }),
    roundRect(820, 42, 74, 26, palette.surface, palette.surface, 0),
    text(820, 45, 74, 20, '示意', {
      font: SANS_ZH, size: 12, color: palette.secondary, align: 'center',
    }),
    ...motif,
    // Palette bars: ink, accent, surface. The ground is already the page.
    rect(56, 454, 72, 10, palette.text),
    rect(136, 454, 72, 10, palette.accent),
    rect(216, 454, 72, 10, palette.surface),
    text(300, 448, 240, 20, '文字 / 强调 / 面板', {
      font: SANS_ZH, size: 11, color: palette.secondary,
    }),
  ]
  return { name: 'cover', bg: palette.background, items }
}

const names = readdirSync(stylesRoot, { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => entry.name)
  .filter(name => only === undefined || name === only)
  .sort()

if (names.length === 0) {
  console.error(`no style matches --only ${only ?? '(none)'}`)
  process.exit(1)
}

for (const name of names) {
  const style = JSON.parse(readFileSync(join(stylesRoot, name, 'style.json'), 'utf8'))
  const outDir = join(stylesRoot, name)
  renderPreviews([coverScene(style)], outDir)
  console.log(`style cover: ${style.id} -> ${join('styles', name, 'cover.jpg')}`)
}
