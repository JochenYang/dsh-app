/**
 * Split/merge helpers for the settings form.
 *
 * The stored template carries `url` beside the protocol-specific parts, but the
 * form edits the URL as its own field: the base URL is the thing people change
 * when they switch providers, and it must not be buried inside a JSON example.
 * Keeping the split here (rather than inline in the component) makes the
 * round-trip testable without a DOM.
 *
 * @module @dsh-app/plugin-image/client/image-template-view
 */

import type { ImageTemplateView } from './image-api.ts'

/** The two form halves: the URL field and the advanced JSON. */
export interface TemplateDraftParts {
  readonly url: string
  readonly rest: string
}

/**
 * Split a stored template into the URL and the advanced JSON.
 * @param template - the host's template view.
 */
export function splitTemplate(template: ImageTemplateView): TemplateDraftParts {
  const { url, ...rest } = template
  return { url, rest: JSON.stringify(rest, null, 2) }
}

/**
 * Merge the URL field with the parsed advanced JSON.
 * @param url - the endpoint field (already trimmed and non-empty).
 * @param rest - the parsed advanced object.
 */
export function mergeTemplate(url: string, rest: unknown): Record<string, unknown> {
  // The URL field wins over a stray `url` typed into the advanced JSON: the
  // visible field is the one the user believes they are editing.
  return { ...rest as Record<string, unknown>, url }
}
