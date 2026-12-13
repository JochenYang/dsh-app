/**
 * DSH APP image plugin — client half.
 *
 * Registers the 图像生成 settings section at order 16: the endpoint, model,
 * write-only key (literal or `$ENV:NAME`), and the advanced request template.
 * The controls are the official settings primitives; the page's own module
 * header records the one documented exception.
 *
 * The nav glyph is a DOM patch rather than a slot occupant: the settings shell
 * maps unknown section ids to a generic gear and exposes no per-id hook, so the
 * cell is found by its label text (the same mechanism as the suite's other
 * sections).
 *
 * @module @dsh-app/plugin-image/client
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the settings shell's SlotMap merge ('settings.section'),
// the slots service face (ctx.slots), and the slot utility prop faces into
// this compilation unit.
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the locale runtime's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { adoptImageStyles } from './client/image-styles.ts'
import { mountImageNavIcon } from './client/image-nav-icon.ts'
import { ImageSection } from './client/image-section.tsx'
import { en, NS, zh } from './client/locales.ts'
import type { ImageKey } from './client/locales.ts'

// The locale namespace table lives in ui-slots: this merge is what makes
// `ctx.locale.register`/`bind` key-checked — a key missing from (or extra in)
// either dictionary of the pair fails this package's typecheck.
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy of the image-generation settings page. */
    [NS]: ImageKey
  }
}

/** The client halves this plugin depends on. */
export const inject = ['slots', 'locale']

/** Nav identity of the image-generation settings page. */
const SECTION_ID = 'dsh-app-image'

/**
 * Client apply: adopt styles, paint the nav glyph, and register the section.
 * @param ctx - the client root context.
 */
export function apply(ctx: ClientContext): void {
  // Dictionary first: the section below resolves through this namespace, and
  // the effect disposes the pair with this plugin's fiber.
  ctx.effect(
    () => ctx.locale.register(NS, { zh, en }),
    'dsh-app plugin-image: dictionaries',
  )
  const t = ctx.locale.bind(NS)

  adoptImageStyles()
  ctx.effect(
    () => mountImageNavIcon(() => [t('image.nav')]),
    'dsh-app plugin-image: nav icon',
  )
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: SECTION_ID,
    // 16 = the integration band's next free number (15 is upstream's Plugins
    // page). See the order table in docs/agents/settings-rail-order.md.
    order: 16,
    // `locale:` puts the namespace-bound `t` seat on the component's props.
    locale: NS,
    label: () => t('image.nav'),
  }, ImageSection))
}
