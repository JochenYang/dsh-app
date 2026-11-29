# Art styles

An **art style** is the image-first half of a deck's look: the prompt an image model
receives for each full-bleed plate, the palette that artwork implies, and the rules
that keep native text legible on top of it. It is deliberately a separate axis from a
**template**, which owns the twelve-page layout skeleton, fonts and ink hierarchy.

That separation is why this directory holds five small JSON files rather than five
copies of every layout: any style can wear any template, and a correction to a style
reaches every deck that chose it.

## One directory = one style

```
styles/<id>/style.json   the direction
styles/<id>/cover.jpg    the picker's specimen card (rendered, not model-generated)
```

`id` is kebab-case and must match the directory name. The loader skips a file it cannot
validate; it never repairs one, because a half-understood prompt reaches an image model
and the failure surfaces only as a deck full of wrong-looking plates.

| Field | Rule |
|---|---|
| `version` | `1` only |
| `order` | 1–99, ascending in the picker |
| `id` | `^[a-z][a-z0-9-]{1,31}$` |
| `name`, `nameEn` | 1–60 characters; both are required |
| `description` | 1–200 characters, shown as the chip tooltip |
| `styleDna` | 1–8 bullets, each ≤400 characters: medium, colour roles, composition, light, bans |
| `platePrompt` | 20–1500 characters, **must contain `{subject}`**, and should end with the no-text clause |
| `negative` | optional ≤500 characters, passed through when the model accepts one |
| `palette` | six `#RRGGBB` (or bare `RRGGBB`) values: `background`, `text`, `accent`, `surface`, `secondary`, `muted` |
| `recommendedTemplates` | up to 8 existing `dsh-*` template ids; advisory only |

Control characters and bidi overrides are refused in every text field.

## What the model receives

The host injects the style into the system-prompt section **verbatim**:

- the description and the `styleDna` bullets;
- the `platePrompt` with its `{subject}` slot intact, so the model replaces only the
  subject and cannot drift into a different art direction;
- the negative prompt, when present;
- a reminder that the style applies to the plate only — titles, body, numbers and
  charts stay native PPTD elements, and the plate must contain no text.

The prompt is not paraphrased. A style author who writes "no text, no letters, no
logos" is relying on those exact words reaching the model.

## Palette and the colour ladder

Each style carries its own palette, used for `theme.colors` unless the session has a
stronger colour choice. Precedence is:

```
brand colour  >  colourway (配色 row)  >  art style palette  >  template palette
```

The picker's hint states this. A style palette is held to the same readability floor
as a derived one: `text`/`background` ≥ 7:1, `secondary` and `muted`/`background` ≥ 4.5:1.
`accent` may sit lower when the style uses it as a block; the prompt's DNA should say so.

The picker ships a **specimen cover**, not a model-generated plate: a palette /
typography card with an abstract motif, labelled `示意`, rendered from the style's own
palette by `scripts/generate-style-covers.mjs`. The real artwork is generated per deck
through the configured image endpoint. A mockup that shipped a plate we did not
generate would promise a look the model may not reproduce.

In the template panel the five directions appear as cards in the **艺术风格** tab (and
at the top of **全部**, under their own group label). Picking one selects the style and,
when no layout is chosen yet, its first recommended layout; the style row below the grid
stays available for mixing a direction with any other layout.

## Adding a style

1. Create `styles/<id>/style.json` following the table.
2. Render its cover: `npm run generate:style-covers -- --only <id>` (or with no `--only`
   for all five); commit `styles/<id>/cover.jpg`.
3. Check the palette's contrast before committing (text ≥ 7:1, secondary/muted ≥ 4.5:1).
4. Add the id and its name to `STYLE_LABEL_KEYS` in `src/client/ppt-entry.tsx` and the
   `style.*` keys to both dictionaries in `src/client/locales.ts`; a style without a
   label falls back to its host `name`, which is Chinese even in the English UI.
5. Add a case to `tests/styles.test.ts` if the new direction introduces a rule the
   current validation does not cover.
6. The style is host data, not a settings section: no rail `order` and no client build
   change beyond the label keys and cover.
