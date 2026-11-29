/**
 * Endpoint completion, shared by the host validator and the settings form.
 *
 * Users paste what their provider calls a "base URL" (`https://host/v1`), while
 * the request needs `https://host/v1/images/generations`. Only a path that is
 * empty or ends at a version root (`/v1`, `/api/v3`, `/paas/v4`) is completed;
 * anything longer is treated as a deliberate full path. The settings form shows
 * the completed URL before saving, so nothing happens invisibly.
 *
 * This module is deliberately free of Node globals: the browser half imports it
 * to render that preview.
 *
 * @module @dsh-app/plugin-image/image-endpoint
 */

/**
 * Complete a bare or version-root endpoint with the conventional image path.
 * @param raw - a syntactically valid http(s) URL.
 * @returns the completed URL.
 */
export function normalizeImageEndpoint(raw: string): string {
  const url = new URL(raw.trim())
  const path = url.pathname.replace(/\/+$/u, '')
  if (path === '' || /(?:^|\/)(?:api\/)?v\d+(?:\.\d+)*$/u.test(path)) {
    url.pathname = `${path}/images/generations`
  }
  return url.toString()
}
