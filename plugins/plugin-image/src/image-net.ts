/**
 * Host classification for the image capability's network policy.
 *
 * Two callers need the same answer: the template validator refuses a public
 * `http:` endpoint (the key would cross the network in clear text), and the
 * image downloader refuses a provider-supplied URL that points back at this
 * machine or a private network unless the configured endpoint is private too.
 *
 * Literal addresses only. A public NAME that resolves to a private address
 * (DNS rebinding) is not caught here; `fetch` resolves and connects itself, so
 * closing that needs a custom undici connector and is tracked as residual.
 *
 * IPv4-mapped IPv6 (`::ffff:127.0.0.1`, `::ffff:7f00:1`) and a trailing dot
 * (`localhost.`) are normalised first: both used to slip through the older
 * regex.
 *
 * @module @dsh-app/plugin-image/image-net
 */

import { isIP } from 'node:net'

/** Private, loopback, link-local, CGNAT, benchmarking and multicast IPv4. */
function isPrivateV4(host: string): boolean {
  const parts = host.split('.').map(Number)
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false
  }
  const [a, b] = parts
  if (a === 0 || a === 10 || a === 127) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 192 && b === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  if (a >= 224) return true
  return false
}

/** The IPv4 behind `::ffff:` — dotted or the `a:b` hex form. */
function mappedV4(rest: string): string | undefined {
  if (isIP(rest) === 4) return rest
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/iu.exec(rest)
  if (hex === null) return undefined
  const high = Number.parseInt(hex[1] ?? '0', 16)
  const low = Number.parseInt(hex[2] ?? '0', 16)
  return `${String(high >> 8)}.${String(high & 0xff)}.${String(low >> 8)}.${String(low & 0xff)}`
}

/**
 * True for a hostname that names this machine, a private network or a
 * link-local/metadata address.
 * @param hostname - the URL's host (brackets allowed).
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/gu, '').replace(/\.+$/u, '')
  if (host === '' || host === 'localhost' || host.endsWith('.localhost')) return true
  if (host === 'metadata' || host === 'metadata.google.internal') return true
  const mapped = /^::ffff:(.+)$/u.exec(host)
  if (mapped !== null) {
    const v4 = mappedV4(mapped[1] ?? '')
    if (v4 !== undefined) return isPrivateV4(v4)
  }
  const kind = isIP(host)
  if (kind === 4) return isPrivateV4(host)
  if (kind === 6) {
    if (host === '::' || host === '::1') return true
    if (/^(?:fc|fd)[0-9a-f]{2}:/u.test(host)) return true
    if (/^fe[89ab][0-9a-f]:/u.test(host)) return true
    if (/^ff[0-9a-f]{2}:/u.test(host)) return true
    return false
  }
  return false
}
