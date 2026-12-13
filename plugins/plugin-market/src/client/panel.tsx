/**
 * The market panel: a sidebar footer entry ("插件市场") that opens a
 * right-side drawer over the host's market routes.
 *
 * Three tabs keep each concern scannable: 目录 (browse + install/update, with
 * per-source failure reporting), 已安装 (profile dependencies + mount state +
 * updates + uninstall), 软件源 (the https URL list the catalog is fetched
 * from). The installed tab separates its two counts: the label carries the
 * installed total (what the user owns), while pending updates live in a
 * corner badge and a dismissible in-tab banner (one day per dismissal) — a
 * backlog of 2 inside a library of 15 never reads as "only 2 installed".
 * Opening renders from the host's TTL cache when it answers
 * (`cached`), and the payload's `stale`/`snapshot` flags drive an explicit
 * rescue banner instead of silent background work — a failed fetch already
 * burned its timeout once, so retrying stays a visible user decision. The
 * catalog and the installed list are independent requests, and the installed
 * list itself loads in two phases: the local facts first (no registry
 * round-trip, so it paints at once), then a `?updates=1` probe whose fields
 * merge onto the rows already on screen. All
 * state is local to the open panel — closing it drops the view, reopening
 * refetches, so the panel never shows stale mount state.
 *
 * @module @dsh-app/plugin-market/client/panel
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { Spinner } from './spinner.tsx'
import { conversationRoot, useConversationBox, type ConversationBox } from './conversation-box.ts'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import { normalizeNpmName } from '../identity.ts'
import { marketApi, MarketApiError, PAGED_SOURCE_HOST } from './api.ts'
import type { CatalogEntry, CatalogValue, InstallIntentValue, InstalledPackage, SourcesValue, UpdateValue } from './api.ts'
import { categoryOptionsOf, searchEntries } from '../catalog-filter.ts'
import { CategoryStrip } from './category-strip.tsx'
import { SkillsTab } from './skills-tab.tsx'
import { ConfirmDialog } from './confirm-dialog.tsx'
import { installFromRow } from './install-flow.ts'
import { blockedRetryTarget, installedOwnerBadge, installedRepoIndex, sameNameStateOf, updatablePackages, mergeUpdateFacts } from './installed-projection.ts'
import { type HostText } from '../errors.ts'
import { NS } from './locales.ts'
import { hostMessage, sourceReasonOf, type Translate } from './messages.ts'

/** Props delivered by the sidebar slot: column state + this panel's `t` seat. */
export type MarketFooterActionProps = { wide: boolean } & PropsLocale<typeof NS>

type Tab = 'catalog' | 'skills' | 'installed' | 'sources'

/** One line of the dismissible status strip (error or success notice). */
interface Strip {
  readonly kind: 'error' | 'ok'
  readonly text: string
  /** CLI output tail attachable to a success notice. */
  readonly output?: string
  /**
   * Package names pnpm skipped build scripts for — the strip grows a warning
   * bar with the allow-and-retry action (present = signal detected; possibly
   * empty when no name could be extracted from the message).
   */
  readonly blockedBuilds?: readonly string[]
  /** The package a blocked-builds retry would reinstall. */
  readonly retryPackage?: string
}

/** How the served catalog payload was produced (drives the hint banners). */
interface ServedCatalogInfo {
  readonly cachedAt?: number
  readonly cached?: boolean
  readonly stale?: boolean
  readonly snapshot?: boolean
  readonly snapshotAt?: string
}

/** Age beyond which the cache hint calls the snapshot old. */
const CATALOG_CACHE_STALE_MS = 24 * 60 * 60 * 1000

/** Success notices self-clear; errors stay until dismissed (they need reading time). */
const STRIP_AUTO_CLEAR_MS = 8000

/** Beyond these sizes the CLI output tail starts collapsed behind a toggle. */
const LOG_COLLAPSE_LINES = 6
const LOG_COLLAPSE_CHARS = 400

/** localStorage key remembering the day the updates banner was dismissed. */
const UPDATES_BANNER_KEY = 'dshMkt.updatesBannerDismissedOn'

/** Local-calendar date stamp (YYYY-MM-DD) — "same day" follows the user's clock. */
function localDateStamp(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function isUpdatesBannerDismissed(): boolean {
  try {
    return localStorage.getItem(UPDATES_BANNER_KEY) === localDateStamp()
  } catch {
    // Storage unavailable (private mode etc.): the banner simply stays askable.
    return false
  }
}

function isLongOutput(output: string): boolean {
  return output.split(/\r?\n/).length > LOG_COLLAPSE_LINES || output.length > LOG_COLLAPSE_CHARS
}

/**
 * A small deterministic hash for the avatar colour pick: the same owner always
 * lands on the same colour across renders and sessions, and different owners
 * spread across the six palettes. FNV-1a — tiny, stable, no dependencies.
 */
function hashCodeOf(text: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/**
 * The card avatar: the author's real GitHub avatar when the entry carries a
 * github repo page (every entry of the npm-mirror catalog does), falling back
 * to the first letter of the OWNER on load error, then to the plugin name.
 * The letter fallback reads the owner, not the (possibly rewritten) title, so
 * the mark and the byline always name the same author.
 *
 * The URL hits `avatars.githubusercontent.com` DIRECTLY, never the
 * `github.com/<owner>.png` redirect (measured 2026-10-11 on a proxyless
 * mainland link: the avatars host answers in ~0.3 s while github.com — the
 * redirect's first hop — times out at 10-21 s, so every avatar's first load
 * spent its whole budget on a hop that carries no image). The owner-name form
 * of the avatars host serves the same picture; `size=96` renders well above
 * the 20px the card draws.
 */
function MarketAvatar({ entry }: { entry: CatalogEntry }): ReactNode {
  const [failed, setFailed] = useState(false)
  const owner = entry.owner ?? entry.name
  const repoUrl = entry.homepage ?? ''
  const repoMatch = /^https:\/\/github\.com\/([A-Za-z0-9-]{1,39})(?:\/|$)/.exec(repoUrl)
  const avatarUrl = repoMatch !== null
    ? `https://avatars.githubusercontent.com/${encodeURIComponent(repoMatch[1])}?size=96`
    : ''
  const src = !failed && avatarUrl !== '' ? avatarUrl : ''
  if (src !== '') {
    return (
      <img
        className="dshMkt-avatar dshMkt-avatarImg"
        src={src}
        alt=""
        loading="lazy"
        onError={() => { setFailed(true) }}
      />
    )
  }
  return (
    <span className={`dshMkt-avatar dshMkt-avatar${hashCodeOf(owner) % 6}`} aria-hidden="true">
      {owner.slice(0, 1).toUpperCase()}
    </span>
  )
}

/** Humanized cache age for the hint ("3 分钟前"); sub-minute reads as fresh. */
function cacheAgeText(cachedAt: number, t: Translate): string {
  const minutes = Math.max(0, Math.floor((Date.now() - cachedAt) / 60_000))
  if (minutes < 1) return t('mkt.age.now')
  if (minutes < 60) return t('mkt.age.minutes', { minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('mkt.age.hours', { hours })
  return t('mkt.age.days', { days: Math.floor(hours / 24) })
}

/**
 * One message's text: an API failure carries the host's coded message, which
 * this panel renders in its own language (an unknown code falls back to the
 * host's English diagnostic), while the unknown-error fallback is a key of this
 * panel's dictionary.
 */
function messageOf(error: unknown, t: Translate): string {
  if (error instanceof MarketApiError) return hostMessage(error.host, t, error.message)
  return error instanceof Error ? error.message : t('mkt.error.request')
}

/**
 * The CLI output tail of a status strip: short tails render directly, long
 * ones start collapsed behind a "查看日志" toggle so a full pnpm log cannot
 * flood the panel.
 */
function StripOutput({ output, t }: { output: string, t: Translate }): ReactNode {
  const [expanded, setExpanded] = useState(false)
  const long = isLongOutput(output)
  return (
    <>
      {long ? (
        <button type="button" className="dshMkt-logToggle" onClick={() => setExpanded(flag => !flag)}>
          {expanded ? t('mkt.log.collapse') : t('mkt.log.expand')}
        </button>
      ) : null}
      {!long || expanded ? <pre className="dshMkt-log">{output}</pre> : null}
    </>
  )
}

/**
 * The blocked-builds warning inside a status strip: names the packages whose
 * build scripts pnpm skipped and offers the allow-and-retry action. When no
 * name could be extracted from the pnpm message the button stays hidden —
 * retrying with an empty whitelist could not change anything — and the copy
 * points at the manual fix instead. The same hidden-button state covers a git
 * install (retryPackage undefined): the retry re-installs from the registry,
 * which that plugin never came from, so the strip explains the manual route
 * rather than offering a button that must fail.
 */
function BlockedBuildBar({
  names, retryPackage, busyPackage, onRetry, t,
}: {
  names: readonly string[]
  retryPackage: string | undefined
  busyPackage: string | null
  onRetry: (pkg: string, names: readonly string[]) => void
  t: Translate
}): ReactNode {
  return (
    <div className="dshMkt-blockedBar">
      <span className="dshMkt-stripText">
        {names.length > 0
          ? t('mkt.blocked.names', { names: names.join(t('mkt.names.separator')) })
          : t('mkt.blocked.unknown')}
      </span>
      {names.length > 0 && retryPackage !== undefined ? (
        <button
          type="button"
          className="dshMkt-button dshMkt-buttonPrimary"
          disabled={busyPackage !== null}
          onClick={() => { onRetry(retryPackage, names) }}
        >
          {busyPackage === retryPackage ? <Spinner /> : null}
          {busyPackage === retryPackage ? t('mkt.blocked.busy') : t('mkt.blocked.retry')}
        </button>
      ) : null}
      {names.length > 0 && retryPackage === undefined ? (
        <span className="dshMkt-stripText">{t('mkt.blocked.gitManual')}</span>
      ) : null}
    </div>
  )
}

/**
 * Market glyph: a 2×2 grid of rounded plugin tiles in the host's linear icon
 * language; the bottom-right tile carries an inset outline — the "active"
 * tile in the collection.
 */
function MarketGlyph({ size }: { size: number }): ReactNode {
  return (
    <svg className="dshMkt-glyph" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.25" y="3.25" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="12.75" y="3.25" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="3.25" y="12.75" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="12.75" y="12.75" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <rect x="14.95" y="14.95" width="3.6" height="3.6" rx="1" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * The sidebar footer action: a labeled row when the sidebar is wide, a plain
 * icon button on the 56px rail. Geometry mirrors the host's settings trigger
 * (42px row / 36px rail circle, 16px wide icon / 18px rail icon) so both foot
 * rows read as one control set.
 */
export function MarketFooterAction(props: MarketFooterActionProps): ReactNode {
  const { wide, t } = props
  const [open, setOpen] = useState(false)
  const [hint, setHint] = useState('')
  const box = useConversationBox(open)
  const close = useCallback((): void => { setOpen(false) }, [])

  // The page covers the conversation area, so it needs one: a footer press
  // with no conversation on screen (settings open, no session) says so
  // instead of opening a page over nothing.
  useEffect(() => {
    if (!open) return
    if (conversationRoot() !== null) return
    setOpen(false)
    setHint(t('mkt.noSession'))
  }, [open, t])

  const requestClose = useCallback((): void => { close() }, [close])

  // The conversation anchor disappearing MID-OPEN (session closed, settings
  // opened over it) is a navigation: the page closes instead of hovering over
  // nothing and reappearing over whatever renders there next. The FIRST null
  // is not this — the box is measured a frame after open — so only a box we
  // have already held triggers the close (seenBoxRef below).
  const seenBoxRef = useRef(false)
  useEffect(() => {
    if (!open) {
      seenBoxRef.current = false
      return
    }
    if (box !== null) {
      seenBoxRef.current = true
      return
    }
    if (seenBoxRef.current) close()
  }, [open, box, close])

  // Escape closes the page (the effect only lives while the page is open).
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        requestClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey) }
  }, [open, requestClose])

  return (
    <>
      <Tooltip label={t('mkt.nav')} side="right">
        <button
          type="button"
          className={wide ? 'dshMkt-rowBtn' : 'dshMkt-iconBtn'}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={t('mkt.nav')}
          onClick={() => {
            if (open) { close(); return }
            if (conversationRoot() === null) { setHint(t('mkt.noSession')); return }
            setOpen(true)
          }}
        >
          <MarketGlyph size={wide ? 16 : 18} />
          {wide ? <span>{t('mkt.nav')}</span> : null}
        </button>
      </Tooltip>
      {hint !== '' ? <div className="dshMkt-hint" role="status">{hint}</div> : null}
      {open ? createPortal(
        box === null
          ? null
          : <MarketPanel onClose={requestClose} t={t} box={box} />,
        document.body,
      ) : null}
    </>
  )
}

/**
 * The drawer body. Mounts only while open (the entry above unmounts it), so
 * every open starts from fresh data.
 */
function MarketPanel({ onClose, t, box }: { onClose: () => void, t: Translate, box: ConversationBox }): ReactNode {
  const [tab, setTab] = useState<Tab>('catalog')
  const [strip, setStrip] = useState<Strip | null>(null)
  const [loading, setLoading] = useState(true)
  const [installedLoading, setInstalledLoading] = useState(true)
  /** True while the follow-up `?updates=1` probe runs (list already visible). */
  const [checkingUpdates, setCheckingUpdates] = useState(false)
  const [cacheInfo, setCacheInfo] = useState<ServedCatalogInfo | null>(null)
  const [entries, setEntries] = useState<readonly CatalogEntry[]>([])
  const [failedSources, setFailedSources] = useState<ReadonlyArray<{ url: string, reason: HostText }>>([])
  /** The catalog request itself failed (kept apart from per-source failures). */
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [installed, setInstalled] = useState<readonly InstalledPackage[]>([])
  const [sources, setSources] = useState<readonly string[]>([])
  const [sourceInput, setSourceInput] = useState('')
  const [busyPackage, setBusyPackage] = useState<string | null>(null)
  const [togglingPackage, setTogglingPackage] = useState<string | null>(null)
  const [savingSources, setSavingSources] = useState(false)
  const [confirmTarget, setConfirmTarget] = useState<InstalledPackage | null>(null)
  /**
   * The entry an install confirm is open for, with the cross-origin flag the
   * card computed (it upgrades the confirm copy and asks the host for the
   * force-confirmed replacement) and the intent minted when the dialog opened.
   * The token inside is what the confirm submits: the install acts on the row
   * this dialog is about, not on anything the renderer names at click time.
   */
  const [installTarget, setInstallTarget] = useState<{
    readonly entry: CatalogEntry
    readonly crossOrigin: boolean
    readonly intent: Promise<InstallIntentValue>
  } | null>(null)
  // Read once per panel mount: a same-day dismissal survives closing and
  // reopening the panel, a new day asks again.
  const [updatesDismissed, setUpdatesDismissed] = useState(isUpdatesBannerDismissed)
  // Enter/exit are one CSS transition: the drawer mounts off-screen and is
  // flipped on the next frame, and a close request flips it back before the
  // unmount lands, so the panel slides both ways instead of vanishing.
  const [shown, setShown] = useState(false)
  const [closing, setClosing] = useState(false)
  const closingRef = useRef(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => { setShown(true) })
    return () => { cancelAnimationFrame(id) }
  }, [])

  const requestClose = useCallback((): void => {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    window.setTimeout(onClose, CLOSE_ANIMATION_MS)
  }, [onClose])

  // Escape is handled by the entry component (MarketFooterAction) while the
  // page is open; nothing extra to register here.
  // Success strips self-clear so a settled action never lingers; each new
  // strip (object identity) restarts the timer, unmount cancels it. A strip
  // carrying a blocked-builds warning stays up: it carries the pending
  // allow-and-retry decision, and a self-clearing action button would vanish
  // before the user reaches it.
  useEffect(() => {
    if (strip === null || strip.kind !== 'ok' || strip.blockedBuilds !== undefined) return
    const timer = setTimeout(() => { setStrip(null) }, STRIP_AUTO_CLEAR_MS)
    return () => { clearTimeout(timer) }
  }, [strip])

  const applyCatalogValue = useCallback((value: CatalogValue): void => {
    setEntries(value.plugins)
    setFailedSources(value.failed)
    setSources(value.sources)
    setCacheInfo({
      cachedAt: value.cachedAt,
      cached: value.cached,
      stale: value.stale,
      snapshot: value.snapshot,
      snapshotAt: value.snapshotAt,
    })
    setCatalogError(null)
  }, [])

  /**
   * Second paint: ask for the registry update facts and merge them onto the
   * rows already on screen. Runs only after the local read has rendered, so
   * the registry round-trips can never gate the list; a failure leaves the
   * local rows untouched (the tab's refresh retries).
   */
  const loadInstalledUpdates = useCallback(async (): Promise<void> => {
    setCheckingUpdates(true)
    try {
      const probed = await marketApi.installed(true)
      // mergeUpdateFacts keeps the array identity when nothing changed, so a
      // "no updates" answer re-renders nothing and the list never jumps.
      setInstalled(current => mergeUpdateFacts(current, probed.packages))
    } catch {
      // Supplement only: the probe timing out or failing must not disturb the
      // local facts already shown.
    } finally {
      setCheckingUpdates(false)
    }
  }, [])

  const loadInstalled = useCallback(async (): Promise<void> => {
    setInstalledLoading(true)
    try {
      // Local facts only: no `updates`, so the host answers from disk and the
      // list paints without waiting on any registry request.
      const value = await marketApi.installed()
      setInstalled(value.packages)
    } catch (error) {
      setStrip({ kind: 'error', text: t('mkt.installed.loadFailed', { message: messageOf(error, t) }) })
      return
    } finally {
      setInstalledLoading(false)
    }
    void loadInstalledUpdates()
  }, [loadInstalledUpdates, t])

  /**
   * Force reload: skips the host cache and pays the live fetch. The spinner
   * blocks the tab honestly — the user pressed "reload", not "browse cache".
   */
  const refreshCatalog = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      applyCatalogValue(await marketApi.catalog(true))
    } catch (error) {
      // The request (not a source) failed: the catalog tab shows the reason
      // with a prominent reload, not the top strip alone.
      setCatalogError(messageOf(error, t))
    } finally {
      setLoading(false)
    }
  }, [applyCatalogValue, t])

  useEffect(() => {
    let cancelled = false
    // Two independent requests. On a cold open the catalog may pay a live
    // source fetch (no cache, 30 s per source), so the installed list must
    // never queue behind it — it starts now and paints from the local read.
    void (async (): Promise<void> => {
      setLoading(true)
      try {
        const served = await marketApi.catalog()
        if (cancelled) return
        applyCatalogValue(served)
      } catch (error) {
        if (!cancelled) setCatalogError(messageOf(error, t))
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    void loadInstalled()
    return () => { cancelled = true }
  }, [applyCatalogValue, loadInstalled, t])

  // Keys are normalized npm names: a catalog source's casing must never hide
  // a same-name collision.
  const installedByName = new Map(installed.map(pkg => [normalizeNpmName(pkg.name), pkg]))
  // A second index by repository identity (dependency spec first, the
  // package's own manifest second): a GIT catalog entry has no npm name to
  // look up, so this is the only way its card learns it is already installed.
  const installedByRepo = installedRepoIndex(installed)
  const updatable = updatablePackages(installed)
  const updateCount = updatable.length

  /** Dismiss the updates banner for the rest of the day. */
  const dismissUpdatesBanner = (): void => {
    try {
      localStorage.setItem(UPDATES_BANNER_KEY, localDateStamp())
    } catch {
      // Same degradation as the read: the panel-local state still hides it.
    }
    setUpdatesDismissed(true)
  }

  const saveSources = async (urls: readonly string[]): Promise<boolean> => {
    setSavingSources(true)
    try {
      const value: SourcesValue = await marketApi.saveSources(urls)
      setSources(value.sources)
      setStrip(null)
      return true
    } catch (error) {
      setStrip({ kind: 'error', text: t('mkt.sources.saveFailed', { message: messageOf(error, t) }) })
      return false
    } finally {
      setSavingSources(false)
    }
  }

  const addSource = async (): Promise<void> => {
    const candidate = sourceInput.trim()
    if (candidate === '') return
    // Keep the optimistic append; a rejected save restores the previous list.
    const previous = sources
    setSourceInput('')
    setSources([...sources, candidate])
    const saved = await saveSources([...sources, candidate])
    if (!saved) setSources(previous)
  }

  const removeSource = async (url: string): Promise<void> => {
    const next = sources.filter(item => item !== url)
    const previous = sources
    setSources(next)
    const saved = await saveSources(next)
    if (!saved) setSources(previous)
  }

  /**
   * Blocked-builds fields of a result/error, for the strip's warning bar. A
   * git install passes an undefined retry target: the retry re-installs from
   * the registry, which that plugin never came from, so the button would only
   * ever fail (see blockedRetryTarget).
   */
  const blockedStripFields = (blockedBuilds: readonly string[] | undefined, retryPackage: string | undefined) =>
    (blockedBuilds !== undefined ? { blockedBuilds, retryPackage } : {})

  /**
   * Open the install confirmation for one catalog row, minting its intent NOW.
   *
   * Minting at open (rather than at the confirm click) is what makes the token
   * a binding rather than a formality: the host resolves the row while the user
   * is reading the dialog, and the confirm consumes exactly that — the row on
   * screen and the row the install acts on are one object. The confirm copy
   * below still derives from the entry, so a token that dies with the dialog
   * open costs one re-mint of the same row and nothing else (see
   * `installFromRow`, which owns that retry).
   *
   * A mint failure is deliberately NOT shown here. The confirm retries the mint,
   * so a refusal (a row the host's catalog no longer carries, a row with no
   * install target, a name the install chain would reject) reaches the user
   * through the same error strip an install failure always used.
   */
  const openInstallConfirm = (entry: CatalogEntry, crossOrigin: boolean): void => {
    const intent = marketApi.installIntent(entry.id, crossOrigin ? true : undefined)
    // Claim the rejection now: the confirm handler may await this promise long
    // after it settles, and an unobserved rejection would surface in the
    // console while the dialog is still open.
    void intent.catch(() => undefined)
    setInstallTarget({ entry, crossOrigin, intent })
  }

  const install = async (target: {
    readonly entry: CatalogEntry
    readonly crossOrigin: boolean
    readonly intent: Promise<InstallIntentValue>
  }): Promise<void> => {
    const { entry, crossOrigin, intent } = target
    const gitTarget = entry.gitTarget
    setBusyPackage(entry.package)
    setInstallTarget(null)
    setStrip(null)
    try {
      // The token minted when this dialog opened is what this call submits; a
      // mint that failed then, or a token that died while the dialog stood open
      // (the TTL, a later mint's eviction), is re-minted once for the same row
      // id — the host re-resolves it, so nothing about the install target comes
      // from the renderer (see install-flow.ts).
      const result = await installFromRow(intent, entry.id, crossOrigin ? true : undefined)
      void loadInstalled()
      const replacedNote = result.replacedLocal === true
        ? t('mkt.install.replacedLocal')
        : (crossOrigin ? t('mkt.install.replacedCrossOrigin') : '')
      setStrip({
        kind: 'ok',
        text: t('mkt.install.done', {
          // A git row's `package` is its directory page, so the entry NAME is
          // the label a user should read; its "version" is the spec
          // (`github:owner/repo`), which the install log below already shows.
          package: gitTarget === undefined ? entry.package : entry.name,
          version: gitTarget === undefined && result.version !== undefined ? `@${result.version}` : '',
          note: replacedNote,
        }),
        output: result.output,
        ...blockedStripFields(result.blockedBuilds, blockedRetryTarget(entry)),
      })
    } catch (error) {
      const blocked = error instanceof MarketApiError ? error.blockedBuilds : undefined
      setStrip({
        kind: 'error',
        text: t('mkt.install.failed', { message: messageOf(error, t) }),
        ...blockedStripFields(blocked, blockedRetryTarget(entry)),
      })
    } finally {
      setBusyPackage(null)
    }
  }

  /**
   * Retry path after a blocked-builds result: whitelist the packages, then
   * re-run the install. The retry may still report blocked builds (e.g. more
   * than one package needed approving across runs), so the strip keeps its
   * warning bar in that case.
   */
  const allowAndRetry = async (pkgName: string, names: readonly string[]): Promise<void> => {
    setBusyPackage(pkgName)
    try {
      const result = await marketApi.allowBuild(pkgName, names)
      void loadInstalled()
      setStrip({
        kind: 'ok',
        text: t('mkt.allowBuild.done', {
          package: pkgName,
          version: result.version === undefined ? '' : `@${result.version}`,
        }),
        output: result.output,
        ...blockedStripFields(result.blockedBuilds, pkgName),
      })
    } catch (error) {
      const blocked = error instanceof MarketApiError ? error.blockedBuilds : undefined
      setStrip({
        kind: 'error',
        text: t('mkt.allowBuild.failed', { message: messageOf(error, t) }),
        ...blockedStripFields(blocked, pkgName),
      })
    } finally {
      setBusyPackage(null)
    }
  }

  /**
   * One installed package to the registry's latest, server-gated via /update.
   * Returns whether it succeeded so the batch loop can count failures.
   */
  const updatePackage = async (pkg: InstalledPackage): Promise<boolean> => {
    setBusyPackage(pkg.name)
    setStrip(null)
    try {
      const result: UpdateValue = await marketApi.update(pkg.name)
      void loadInstalled()
      setStrip({
        kind: 'ok',
        text: t('mkt.update.done', {
          package: pkg.name,
          version: result.version === undefined ? '' : `@${result.version}`,
        }),
        output: result.output,
        ...blockedStripFields(result.blockedBuilds, pkg.name),
      })
      return true
    } catch (error) {
      const blocked = error instanceof MarketApiError ? error.blockedBuilds : undefined
      setStrip({
        kind: 'error',
        text: t('mkt.update.failed', { message: messageOf(error, t) }),
        ...blockedStripFields(blocked, pkg.name),
      })
      return false
    } finally {
      setBusyPackage(null)
    }
  }

  /**
   * Batch update over exactly the packages the tab badge counts. One at a
   * time — the installer queue serializes server-side and the panel is honest
   * about a single mutation — and over a list snapshotted at click: each
   * per-package refresh re-renders `installed`, and the loop must not
   * re-derive its targets mid-run.
   */
  const updateAll = async (): Promise<void> => {
    const targets = updatablePackages(installed)
    let failed = 0
    for (const pkg of targets) {
      const ok = await updatePackage(pkg)
      if (!ok) failed += 1
    }
    setStrip(failed === 0
      ? { kind: 'ok', text: t('mkt.updateAll.done', { count: targets.length }) }
      : {
        kind: 'error',
        text: t('mkt.updateAll.partial', { ok: targets.length - failed, failed }),
      })
  }

  const uninstall = async (pkg: InstalledPackage): Promise<void> => {
    setBusyPackage(pkg.name)
    setConfirmTarget(null)
    setStrip(null)
    try {
      const result = await marketApi.uninstall(pkg.name)
      void loadInstalled()
      setStrip({ kind: 'ok', text: t('mkt.uninstall.done', { package: pkg.name }), output: result.output })
    } catch (error) {
      setStrip({ kind: 'error', text: t('mkt.uninstall.failed', { message: messageOf(error, t) }) })
    } finally {
      setBusyPackage(null)
    }
  }

  const togglePackage = async (pkg: InstalledPackage): Promise<void> => {
    setTogglingPackage(pkg.name)
    setStrip(null)
    try {
      const value = await marketApi.toggle(pkg.name, pkg.entryId, !pkg.enabled)
      void loadInstalled()
      setStrip({
        kind: 'ok',
        text: value.enabled
          ? t('mkt.toggle.enabled', { package: value.package })
          : t('mkt.toggle.disabled', { package: value.package }),
      })
    } catch (error) {
      setStrip({
        kind: 'error',
        text: pkg.enabled
          ? t('mkt.toggle.disableFailed', { message: messageOf(error, t) })
          : t('mkt.toggle.enableFailed', { message: messageOf(error, t) }),
      })
    } finally {
      setTogglingPackage(null)
    }
  }

  /**
   * Install confirm copy. A cross-origin install leads with the replacement
   * warning — the locally installed repo when provable, 未知来源 when not —
   * so the confirm button reads as an informed replacement decision, never
   * a plain install. A git install adds its supply-chain note: the source is
   * a GitHub repository (no npm registry behind it), and the version is the
   * commit the host pins at install time.
   */
  const installConfirmMessage = (): string => {
    if (installTarget === null) return ''
    const installed = installedByName.get(normalizeNpmName(installTarget.entry.package))
    const warning = installTarget.crossOrigin && installed !== undefined
      ? t('mkt.install.crossOrigin', { repo: installed.repoKey ?? t('mkt.unknownRepo') })
      : ''
    const gitNote = installTarget.entry.gitTarget !== undefined
      ? t('mkt.install.gitNote', { repo: installTarget.entry.gitTarget })
      : ''
    return `${warning}${gitNote}${t('mkt.install.confirm', {
      package: installTarget.entry.package,
      name: installTarget.entry.name,
    })}`
  }

  return (
    <div
      className={shown && !closing ? 'dshMkt-drawer dshMkt-drawerOn' : 'dshMkt-drawer'}
      role="dialog"
      aria-modal="false"
      aria-label={t('mkt.nav')}
      style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
    >
      {/* The page covers the conversation area exactly (the box above); the
          close control lives in the panel header, Escape also closes. */}
      <div className="dshMkt-panel" role="presentation">
        <div className="dshMkt-head">
          <h2 className="dshMkt-title">{t('mkt.nav')}</h2>
          <button
            type="button"
            className="dshMkt-pageClose"
            onClick={requestClose}
            aria-label={t('mkt.close.aria')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="dshMkt-tabs" role="tablist">
          {([['catalog', 'mkt.tab.catalog'], ['skills', 'mkt.tab.skills'], ['installed', 'mkt.tab.installed'], ['sources', 'mkt.tab.sources']] as const).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? 'dshMkt-tab dshMkt-tabOn' : 'dshMkt-tab'}
              onClick={() => { setTab(key) }}
            >
              {key === 'installed' ? t('mkt.tab.installedCount', { count: installed.length }) : t(labelKey)}
              {key === 'installed' && updateCount > 0 ? (
                <Tooltip label={t('mkt.updates.title', { count: updateCount })} side="bottom">
                  <span className="dshMkt-tabBadge">
                    {updateCount > 99 ? '99+' : updateCount}
                  </span>
                </Tooltip>
              ) : null}
            </button>
          ))}
        </div>
        <div className="dshMkt-body">
          {strip !== null ? (
            <div className={strip.kind === 'error' ? 'dshMkt-banner' : 'dshMkt-noticeOk'} role={strip.kind === 'error' ? 'alert' : 'status'}>
              <div className="dshMkt-stripBody">
                <span className="dshMkt-stripText">{strip.text}</span>
                <button type="button" className="dshMkt-stripClose" aria-label={t('mkt.strip.close')} onClick={() => { setStrip(null) }}>
                  ×
                </button>
              </div>
              {strip.output !== undefined && strip.output !== ''
                ? <StripOutput key={strip.output} output={strip.output} t={t} />
                : null}
              {strip.blockedBuilds !== undefined ? (
                <BlockedBuildBar
                  names={strip.blockedBuilds}
                  retryPackage={strip.retryPackage}
                  busyPackage={busyPackage}
                  onRetry={(pkgName, names) => { void allowAndRetry(pkgName, names) }}
                  t={t}
                />
              ) : null}
            </div>
          ) : null}

          {tab === 'skills' ? (
            <SkillsTab t={t} />
          ) : null}

          {tab === 'catalog' ? (
            <CatalogTab
              loading={loading}
              loadError={catalogError}
              entries={entries}
              failedSources={failedSources}
              installedByName={installedByName}
              installedByRepo={installedByRepo}
              busyPackage={busyPackage}
              cacheInfo={cacheInfo}
              onRefresh={() => { void refreshCatalog() }}
              onGoSources={() => { setTab('sources') }}
              onInstall={openInstallConfirm}
              onUpdate={(pkg) => { void updatePackage(pkg) }}
              t={t}
            />
          ) : null}

          {tab === 'installed' ? (
            <>
              {updateCount > 0 && !updatesDismissed ? (
                <div className="dshMkt-noticeOk" role="status">
                  <div className="dshMkt-stripBody">
                    <span className="dshMkt-stripText">{t('mkt.updates.title', { count: updateCount })}</span>
                    <button
                      type="button"
                      className="dshMkt-button dshMkt-buttonPrimary"
                      disabled={busyPackage !== null || togglingPackage !== null}
                      onClick={() => { void updateAll() }}
                    >
                      {t('mkt.updates.all')}
                    </button>
                    <button type="button" className="dshMkt-stripClose" aria-label={t('mkt.updates.dismiss')} onClick={dismissUpdatesBanner}>
                      ×
                    </button>
                  </div>
                </div>
              ) : null}
              <InstalledTab
                loading={installedLoading}
                checkingUpdates={checkingUpdates}
                packages={installed}
                busyPackage={busyPackage}
                togglingPackage={togglingPackage}
                onRefresh={() => { void loadInstalled() }}
                onToggle={(pkg) => { void togglePackage(pkg) }}
                onUninstall={(pkg) => { setConfirmTarget(pkg) }}
                onUpdate={(pkg) => { void updatePackage(pkg) }}
                t={t}
              />
            </>
          ) : null}

          {tab === 'sources' ? (
            <SourcesTab
              loading={loading}
              sources={sources}
              saving={savingSources}
              input={sourceInput}
              onInput={setSourceInput}
              onAdd={() => { void addSource() }}
              onRemove={(url) => { void removeSource(url) }}
              onRefresh={() => { void refreshCatalog() }}
              t={t}
            />
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmTarget !== null}
        title={t('mkt.uninstall.title')}
        message={confirmTarget === null ? '' : t('mkt.uninstall.confirm', { package: confirmTarget.name })}
        confirmLabel={t('mkt.uninstall.action')}
        cancelLabel={t('mkt.dialog.cancel')}
        tone="dark"
        busy={busyPackage !== null}
        onConfirm={() => { if (confirmTarget !== null) void uninstall(confirmTarget) }}
        onClose={() => { setConfirmTarget(null) }}
      />

      <ConfirmDialog
        open={installTarget !== null}
        title={t('mkt.install.title')}
        message={installConfirmMessage()}
        confirmLabel={t('mkt.install.action')}
        cancelLabel={t('mkt.dialog.cancel')}
        busy={busyPackage !== null}
        onConfirm={() => { if (installTarget !== null) void install(installTarget) }}
        onClose={() => { setInstallTarget(null) }}
      />
    </div>
  )
}

interface CatalogTabProps {
  loading: boolean
  /** Non-null = the catalog request itself failed (distinct from per-source failures). */
  loadError: string | null
  entries: readonly CatalogEntry[]
  failedSources: ReadonlyArray<{ url: string, reason: HostText }>
  installedByName: ReadonlyMap<string, InstalledPackage>
  /** Repo-key index of the installed view: a git entry's only shared identity. */
  installedByRepo: ReadonlyMap<string, InstalledPackage>
  busyPackage: string | null
  cacheInfo: ServedCatalogInfo | null
  onRefresh: () => void
  onGoSources: () => void
  /** `crossOrigin` marks the same-name-different-repo install (upgraded confirm + force). */
  onInstall: (entry: CatalogEntry, crossOrigin: boolean) => void
  onUpdate: (pkg: InstalledPackage) => void
  t: Translate
}

/** Rows rendered per page: large directories stay past 3000 entries. */
/** Must match the drawer's CSS transition duration. */
const CLOSE_ANIMATION_MS = 220
const CATALOG_PAGE_SIZE = 100

function CatalogTab({
  loading, loadError, entries, failedSources, installedByName, installedByRepo, busyPackage, cacheInfo, onRefresh, onGoSources, onInstall, onUpdate, t,
}: CatalogTabProps): ReactNode {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [visible, setVisible] = useState(CATALOG_PAGE_SIZE)

  // Distinct options in first-seen order, keyed on the stable categoryId (the
  // label is the fallback key for rows persisted before ids were resolved);
  // "全部" stays the implicit first choice.
  const categories = categoryOptionsOf(entries)

  // Client-side narrowing only — the host already merged and capped the rows.
  // The needle ranks (weighted, multi-term AND); the category filter narrows
  // afterwards, so a category pick never resurrects a non-matching row.
  // Browse mode (no needle) sorts by the source's own popularity signal —
  // stars first, then npm downloads — so the default view leads with what the
  // community already uses, matching every mainstream marketplace.
  const needle = query.trim().toLowerCase()
  const ranked = needle === ''
    ? [...entries].sort((left, right) => (right.stars ?? 0) - (left.stars ?? 0) || (right.downloads ?? 0) - (left.downloads ?? 0))
    : searchEntries(entries, needle)
  const filtered = ranked.filter((entry) => {
    if (category !== '' && (entry.categoryId ?? entry.category) !== category) return false
    return true
  })

  // A new filter resets the page window, so a fresh search starts at the top.
  useEffect(() => { setVisible(CATALOG_PAGE_SIZE) }, [query, category])

  if (loading) {
    return (
      <div className="dshMkt-empty">
        <Spinner /> {t('mkt.catalog.loading')}
      </div>
    )
  }
  // Request-level failure with nothing to show: the reload must be the
  // prominent action on the catalog page, not a line in the top strip.
  // (The snapshot fallback always brings entries, so it never lands here.)
  if (loadError !== null || (entries.length === 0 && failedSources.length > 0)) {
    return (
      <div className="dshMkt-failBox" role="alert">
        <p className="dshMkt-failTitle">{t('mkt.catalog.failTitle')}</p>
        {loadError !== null ? <p className="dshMkt-failReason">{loadError}</p> : null}
        {failedSources.map(item => (
          <p key={item.url} className="dshMkt-failReason">{item.url} — {sourceReasonOf(item.reason, t)}</p>
        ))}
        <button type="button" className="dshMkt-button dshMkt-buttonPrimary" onClick={onRefresh}>{t('mkt.reload')}</button>
      </div>
    )
  }
  return (
    <>
      {cacheInfo?.snapshot === true ? (
        <div className="dshMkt-noticeOk" role="status">
          <div className="dshMkt-stripBody">
            <span className="dshMkt-stripText">{t('mkt.catalog.snapshot', { count: entries.length })}</span>
          </div>
          <div className="dshMkt-bannerActions">
            <button type="button" className="dshMkt-button" onClick={onRefresh}>{t('mkt.reload')}</button>
          </div>
        </div>
      ) : cacheInfo?.stale === true ? (
        <div className="dshMkt-banner" role="status">
          {t('mkt.catalog.stale', { age: cacheAgeText(cacheInfo.cachedAt ?? Date.now(), t) })}
        </div>
      ) : cacheInfo?.cached === true ? (
        <div className="dshMkt-rowBetween">
          <span className="dshMkt-hint">
            {t('mkt.catalog.cached', { age: cacheAgeText(cacheInfo.cachedAt ?? Date.now(), t) })}
            {cacheInfo.cachedAt !== undefined && Date.now() - cacheInfo.cachedAt > CATALOG_CACHE_STALE_MS
              ? t('mkt.catalog.older')
              : ''}
          </span>
          <button type="button" className="dshMkt-button" onClick={onRefresh}>{t('mkt.reload')}</button>
        </div>
      ) : null}
      {failedSources.length > 0 && cacheInfo?.snapshot !== true ? (
        <div className="dshMkt-banner" role="alert">
          {t('mkt.catalog.sourcesFailed', { count: failedSources.length })}
          {failedSources.map(item => (
            <div key={item.url}>{item.url} — {sourceReasonOf(item.reason, t)}</div>
          ))}
          <div className="dshMkt-bannerActions">
            <button type="button" className="dshMkt-button" onClick={onRefresh}>{t('mkt.reload')}</button>
          </div>
        </div>
      ) : null}
      <div className="dshMkt-filters">
        <input
          className="dshMkt-input"
          type="search"
          placeholder={t('mkt.search.placeholder')}
          aria-label={t('mkt.search.aria')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      {/* The same sliding-strip filter the skills tab uses, over the catalog's
          own category options (each label carries its row count). */}
      <CategoryStrip
        items={[{ key: '', label: t('mkt.category.all') },
          ...categories.map(option => ({ key: option.key, label: t('mkt.category.option', { label: option.label, count: option.count }) }))]}
        value={category}
        label={t('mkt.category.aria')}
        onChange={setCategory}
      />
      <div className="dshMkt-rowBetween">
        <span className="dshMkt-hint">
          {filtered.length === entries.length
            ? t('mkt.catalog.total', { count: entries.length })
            : t('mkt.catalog.filtered', { shown: filtered.length, total: entries.length })}
        </span>
        <button type="button" className="dshMkt-button" onClick={onRefresh}>{t('mkt.refresh')}</button>
      </div>
      {entries.length === 0 ? (
        <div className="dshMkt-empty">
          {t('mkt.catalog.empty')}
          <button type="button" className="dshMkt-button" onClick={onGoSources}>{t('mkt.catalog.goSources')}</button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="dshMkt-empty">{t('mkt.catalog.noMatch')}</div>
      ) : (
        <div className="dshMkt-grid">
        {filtered.slice(0, visible).map(entry => {
        // A git entry has no npm name to key on: its `package` is the
        // directory page. The repo key is the identity it shares with the
        // installed view, so git rows look there first and fall back to the
        // name index (which also catches a git row whose plugin later
        // published to npm under the same name).
        const pkg = entry.gitTarget !== undefined
          ? (entry.repoKey !== undefined ? installedByRepo.get(entry.repoKey) : undefined)
            ?? installedByName.get(normalizeNpmName(entry.package))
          : installedByName.get(normalizeNpmName(entry.package))
        const busy = busyPackage === entry.package
        const sourceOnly = entry.installable === false
        // Same-name verdict: the npm name alone never proves identity — the
        // normalized repo keys decide between "the same plugin", "a different
        // plugin sharing the name", and the local/git dev install the market
        // must not touch.
        const state = sameNameStateOf(entry, pkg)
        const localPkg = state.kind === 'local-git' ? pkg : undefined
        const localBadge = localPkg === undefined
          ? undefined
          : (localPkg.source === 'git' ? t('mkt.card.gitInstalled') : t('mkt.card.localInstalled'))
        const localTitle = localPkg === undefined
          ? undefined
          : (localPkg.source === 'git' ? t('mkt.card.gitTitle') : t('mkt.card.localTitle'))
        // Updates ride the same-origin path alone: a cross-origin or
        // local/git "update" would replace a different plugin's install.
        const updatable = state.kind === 'same-origin'
          && pkg !== undefined
          && pkg.updateAvailable === true
          && !pkg.suite
          && !sourceOnly
        // The desktop shell routes cross-origin window.open targets to the
        // system browser, so the title jumps straight to the entry's page.
        const openHomepage = (): void => { if (entry.homepage !== undefined) window.open(entry.homepage, '_blank', 'noopener') }
        return (
          <div key={entry.package} className="dshMkt-card">
            <div className="dshMkt-cardHead">
              <MarketAvatar entry={entry} />
              <span className="dshMkt-cardId">
                {entry.owner !== undefined && <span className="dshMkt-cardOwner">{entry.owner}</span>}
                {entry.homepage !== undefined ? (
                  <Tooltip label={t('mkt.card.homepage')} side="bottom">
                    <button
                      type="button"
                      className="dshMkt-pkgName dshMkt-linkName"
                      onClick={openHomepage}
                    >
                      {entry.name}
                    </button>
                  </Tooltip>
                ) : (
                  <span className="dshMkt-pkgName">{entry.name}</span>
                )}
              </span>
              <span className="dshMkt-cardAction">
                {sourceOnly ? null : localPkg !== undefined ? (
                  <Tooltip label={localTitle ?? ''} side="bottom">
                    <span className="dshMkt-badge dshMkt-badgeOn">{localBadge}</span>
                  </Tooltip>
                ) : state.kind === 'cross-origin' ? (
                  <button
                    type="button"
                    className="dshMkt-button dshMkt-buttonPrimary"
                    disabled={busyPackage !== null}
                    onClick={() => onInstall(entry, true)}
                  >
                    {busy ? <Spinner /> : null}
                    {busy ? t('mkt.install.busy') : t('mkt.install.action')}
                  </button>
                ) : pkg === undefined ? (
                  <button
                    type="button"
                    className="dshMkt-button dshMkt-buttonPrimary"
                    disabled={busyPackage !== null}
                    onClick={() => onInstall(entry, false)}
                  >
                    {busy ? <Spinner /> : null}
                    {busy ? t('mkt.install.busy') : t('mkt.install.action')}
                  </button>
                ) : updatable ? (
                  <Tooltip label={pkg.latest !== undefined
                    ? t('mkt.update.toLatest', { version: pkg.latest })
                    : t('mkt.update.toNpmLatest')} side="bottom">
                    <button
                      type="button"
                      className="dshMkt-button dshMkt-buttonPrimary"
                      disabled={busyPackage !== null}
                      onClick={() => onUpdate(pkg)}
                    >
                      {busy ? <Spinner /> : null}
                      {busy ? t('mkt.update.busy') : t('mkt.update.action')}
                    </button>
                  </Tooltip>
                ) : (
                  <span className="dshMkt-badge dshMkt-badgeOn">{t('mkt.installed.badge')}</span>
                )}
              </span>
            </div>
            <p className="dshMkt-desc">{entry.description === '' ? t('mkt.card.noDescription') : entry.description}</p>
            <div className="dshMkt-cardFoot">
              <span className="dshMkt-cardTags">
                {entry.category !== undefined ? <span className="dshMkt-badge">{entry.category}</span> : null}
                {sourceOnly ? (
                  <Tooltip label={entry.homepage !== undefined
                    ? t('mkt.card.sourceOnlyHome', { homepage: entry.homepage })
                    : t('mkt.card.sourceOnlyNoHome')} side="bottom">
                    <span className="dshMkt-badge dshMkt-badgeOff">
                      {t('mkt.card.sourceOnly')}
                    </span>
                  </Tooltip>
                ) : entry.gitTarget !== undefined ? (
                  <Tooltip label={t('mkt.card.gitSourceTitle', { repo: entry.gitTarget })} side="bottom">
                    <span className="dshMkt-badge">{t('mkt.card.gitSource')}</span>
                  </Tooltip>
                ) : null}
                {entry.version !== undefined ? (
                  <Tooltip label={t('mkt.card.versionTitle')} side="bottom">
                    <span className="dshMkt-badge">v{entry.version}</span>
                  </Tooltip>
                ) : null}
                {state.kind === 'local-git' && state.sameRepo ? (
                  <Tooltip label={t('mkt.card.sameRepoTitle')} side="bottom">
                    <span className="dshMkt-badge">{t('mkt.card.sameRepo')}</span>
                  </Tooltip>
                ) : null}
              </span>
              <span className="dshMkt-cardStars">
                ★ {entry.stars ?? 0}
              </span>
            </div>
          </div>
        )
      })
      }
      </div>
      )}
      {filtered.length > visible ? (
        <button type="button" className="dshMkt-button" onClick={() => setVisible(count => count + CATALOG_PAGE_SIZE)}>
          {t('mkt.catalog.showMore', { count: filtered.length - visible })}
        </button>
      ) : null}
    </>
  )
}

interface InstalledTabProps {
  loading: boolean
  /** True while the follow-up registry probe runs; the list is already visible. */
  checkingUpdates: boolean
  packages: readonly InstalledPackage[]
  busyPackage: string | null
  togglingPackage: string | null
  onRefresh: () => void
  onToggle: (pkg: InstalledPackage) => void
  onUninstall: (pkg: InstalledPackage) => void
  onUpdate: (pkg: InstalledPackage) => void
  t: Translate
}

function InstalledTab({
  loading, checkingUpdates, packages, busyPackage, togglingPackage,
  onRefresh, onToggle, onUninstall, onUpdate, t,
}: InstalledTabProps): ReactNode {
  if (loading) {
    return (
      <div className="dshMkt-empty">
        <Spinner /> {t('mkt.installed.loading')}
      </div>
    )
  }
  // One mutation at a time across the panel: the installer queue serializes
  // server-side, these flags keep the UI honest about it.
  const actionsBusy = busyPackage !== null || togglingPackage !== null
  return (
    <>
      <div className="dshMkt-rowBetween">
        <span className="dshMkt-hint">
          {t('mkt.installed.hint')}
          {checkingUpdates ? t('mkt.installed.checking') : ''}
        </span>
        <button type="button" className="dshMkt-button" disabled={actionsBusy} onClick={onRefresh}>{t('mkt.refresh')}</button>
      </div>
      {packages.length === 0 ? (
        <div className="dshMkt-empty">{t('mkt.installed.empty')}</div>
      ) : packages.map(pkg => {
        const busy = busyPackage === pkg.name
        const toggling = togglingPackage === pkg.name
        // Local/git installs are user-managed development copies: the badge in
        // the update slot explains why no update is offered, while toggle and
        // uninstall stay fully usable.
        const local = pkg.source !== 'registry'
        const updatable = pkg.updateAvailable === true && !pkg.suite && !local
        return (
          <div key={pkg.name} className="dshMkt-card">
            <div className="dshMkt-cardHead">
              <span className="dshMkt-pkgName">{pkg.name}</span>
              <Tooltip label={t('mkt.installed.declared', { version: pkg.version })} side="bottom">
                <span className="dshMkt-badge">
                  {pkg.installedVersion ?? pkg.version}
                </span>
              </Tooltip>
              {updatable && pkg.latest !== undefined && pkg.installedVersion !== undefined ? (
                <Tooltip label={t('mkt.installed.updateTitle')} side="bottom">
                  <span className="dshMkt-badge dshMkt-badgeUpdate">
                    {t('mkt.installed.updateBadge', { from: pkg.installedVersion, to: pkg.latest })}
                  </span>
                </Tooltip>
              ) : local ? (
                <Tooltip label={pkg.source === 'git' ? t('mkt.installed.gitTitle') : t('mkt.installed.localTitle')} side="bottom">
                  <span className="dshMkt-badge dshMkt-badgeOn">
                    {pkg.source === 'git' ? t('mkt.installed.git') : t('mkt.installed.local')}
                  </span>
                </Tooltip>
              ) : null}
              <span className={pkg.bundled ? 'dshMkt-badge dshMkt-badgeOn' : 'dshMkt-badge dshMkt-badgeOff'}>
                {pkg.bundled ? t('mkt.installed.mounted') : t('mkt.installed.unmounted')}
              </span>
              {/* Ownership: the row's own answer to "is this ours to fix?" — a
                  suite plugin ships with the shell, everything else is the
                  author's (see installedOwnerBadge). */}
              {installedOwnerBadge(pkg) === 'suite' ? (
                <span className="dshMkt-badge">{t('mkt.installed.suite')}</span>
              ) : (
                <Tooltip label={t('mkt.installed.thirdPartyTitle')} side="bottom">
                  <span className="dshMkt-badge">{t('mkt.installed.thirdParty')}</span>
                </Tooltip>
              )}
            </div>
            <div className="dshMkt-cardFoot">
              <Tooltip label={pkg.suite
                ? t('mkt.installed.suiteTitle')
                : (pkg.enabled ? t('mkt.toggle.disableTitle') : t('mkt.toggle.enableTitle'))} side="bottom">
                <button
                  type="button"
                  role="switch"
                  aria-checked={pkg.enabled}
                  className={pkg.enabled ? 'dshMkt-switch dshMkt-switchOn' : 'dshMkt-switch'}
                  disabled={pkg.suite || actionsBusy}
                  onClick={() => onToggle(pkg)}
                >
                  {toggling ? <Spinner /> : (
                    <span className="dshMkt-switchTrack" aria-hidden="true"><span className="dshMkt-switchThumb" /></span>
                  )}
                  {pkg.enabled ? t('mkt.installed.enabled') : t('mkt.installed.disabled')}
                </button>
              </Tooltip>
              {updatable ? (
                <Tooltip label={pkg.latest !== undefined
                  ? t('mkt.update.toLatest', { version: pkg.latest })
                  : t('mkt.update.toNpmLatest')} side="bottom">
                  <button
                    type="button"
                    className="dshMkt-button dshMkt-buttonPrimary"
                    disabled={actionsBusy}
                    onClick={() => onUpdate(pkg)}
                  >
                    {busy ? <Spinner /> : null}
                    {busy ? t('mkt.update.busy') : t('mkt.update.action')}
                  </button>
                </Tooltip>
              ) : null}
              <button
                type="button"
                className="dshMkt-button dshMkt-buttonDanger"
                disabled={actionsBusy}
                onClick={() => onUninstall(pkg)}
              >
                {busy ? <Spinner /> : null}
                {busy ? t('mkt.uninstall.busy') : t('mkt.uninstall.action')}
              </button>
            </div>
          </div>
        )
      })}
    </>
  )
}

interface SourcesTabProps {
  loading: boolean
  sources: readonly string[]
  saving: boolean
  input: string
  onInput: (value: string) => void
  onAdd: () => void
  onRemove: (url: string) => void
  onRefresh: () => void
  t: Translate
}

function SourcesTab({ loading, sources, saving, input, onInput, onAdd, onRemove, onRefresh, t }: SourcesTabProps): ReactNode {
  if (loading) {
    return (
      <div className="dshMkt-empty">
        <Spinner /> {t('mkt.sources.loading')}
      </div>
    )
  }
  return (
    <>
      <p className="dshMkt-hint">
        {t('mkt.sources.intro')}
      </p>
      <div className="dshMkt-row">
        <input
          className="dshMkt-input"
          type="url"
          placeholder="https://example.com/plugins.json"
          value={input}
          aria-label={t('mkt.sources.aria')}
          onChange={(event) => onInput(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter') onAdd() }}
        />
        <button type="button" className="dshMkt-button dshMkt-buttonPrimary" disabled={saving || input.trim() === ''} onClick={onAdd}>
          {t('mkt.sources.add')}
        </button>
      </div>
      {sources.length === 0 ? (
        <div className="dshMkt-empty">{t('mkt.sources.empty')}</div>
      ) : sources.map(url => (
        <div key={url} className="dshMkt-card">
          <div className="dshMkt-rowBetween">
            <span className="dshMkt-sourceUrl">{url}</span>
            <button type="button" className="dshMkt-button dshMkt-buttonDanger" disabled={saving} onClick={() => onRemove(url)}>
              {t('mkt.sources.remove')}
            </button>
          </div>
          {url.includes(PAGED_SOURCE_HOST) ? (
            <p className="dshMkt-hint">{t('mkt.sources.paged')}</p>
          ) : null}
        </div>
      ))}
      <div className="dshMkt-rowBetween">
        <span className="dshMkt-hint">{t('mkt.sources.hint')}</span>
        <button type="button" className="dshMkt-button" onClick={onRefresh}>{t('mkt.refresh')}</button>
      </div>
    </>
  )
}
