/**
 * The memory settings section: the two master toggles, the project count, the
 * deleted-memory archive and the per-project topic-card lists — rows show a
 * card's summary and expand to its full body on click; destructive actions go
 * through a confirm dialog, and a per-project "curate now" button runs one
 * maintenance pass whose HTTP response IS its report. All data flows through
 * the host half's routes; a toggle flip takes effect on the next prompt
 * assembly without a restart.
 *
 * The retired global scope has no block here, and no archive row of its own:
 * the boot migration moves its cards AND their archived copies into
 * `projects/legacy-global`, so both are an ordinary project row — listed,
 * restorable and deletable like any other.
 *
 * That row is a DEAD END by construction: `projectSlug` is derived from a real
 * cwd, so no session can ever resolve `legacy-global` and its cards are never
 * injected. The page therefore (a) warns above the project list while cards
 * are still in there, and (b) gives the row a "move to project…" control per
 * card, because "visible but forever unreadable" is not a state a user can act
 * on from Delete alone.
 *
 * The section also shows the P0-2 injection ledger: last assembly + the mean of
 * the ring, in characters. The body budget bounds only the bodies, so the fixed
 * costs (guidelines + index) have to be visible for the budget to mean anything.
 * Beside it sit the measurements the plan added — what an assembly left out
 * (dropped cards, cut index lines, shielded cards), each project's rot / stale /
 * domain counts and warning bands, the cumulative tool counters, and the
 * deletes that were refused because their undo copy could not be written. All
 * of them are COUNTS the host already computed: the page renders a number or
 * nothing, and never re-reads a card for them. A field the host half does not
 * send yet is left out rather than shown as a zero.
 *
 * Destructive actions go through the host's own `Modal` (see confirm-dialog).
 *
 * Every string comes from the `dsh-app.memory` namespace through the `t`
 * standard seat: the section registers with `locale: NS`, so the renderer
 * hands the component a namespace-bound translate that reads the active UI
 * locale at call time and re-renders on a language switch. State carries
 * dictionary keys rather than rendered sentences, so banners and notices
 * follow the language too.
 *
 * @module @dsh-app/plugin-memory/client/memory-section
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { ConfirmDialog } from './confirm-dialog.tsx'
import { NS } from './locales.ts'
import type { MemoryKey } from './locales.ts'
import { ROUTE_PREFIX, ARCHIVE_MAX_FILES, ARCHIVE_RETENTION_DAYS, LEGACY_GLOBAL_SLUG, type HostText, type MemoryArchiveResponse, type MemoryArchiveRow, type MemoryCardRow, type MemoryCurateResult, type MemoryEntriesResponse, type MemoryInjectionSample, type MemoryMoveResponse, type MemoryProjectSummary, type MemoryStatus, type MemoryToolStats } from '../types.ts'

/** Props delivered by the slot outlet: the `t` seat of this page's namespace. */
export type MemorySectionProps = PropsLocale<typeof NS>

/**
 * One message the page shows: a key of this page's dictionary, or a coded
 * message from the host (see {@link HostText}) this page renders itself.
 */
type Notice =
  | { readonly source: 'key'; readonly key: MemoryKey; readonly params?: Record<string, unknown> }
  | { readonly source: 'host'; readonly host: HostText | undefined; readonly fallback: string }

/** A failure carrying the host's coded message, when one came with it. */
class HostError extends Error {
  constructor(readonly host: HostText | undefined, fallback: string) {
    super(fallback)
  }
}

/**
 * Render a coded host message.
 *
 * The host never sends prose for anything the user reads (see `HostText` in
 * types.ts): it sends a code plus the values the sentence interpolates, and the
 * copy lives in this page's dictionary. `text` is the host's own English
 * diagnostic, used only for a code this build does not know — a newer kernel
 * must degrade to a readable banner, never to a blank one.
 *
 * @param value - the host message, if it sent one.
 * @param copy - this build's copy for the codes it knows.
 * @param fallback - line to show when the host sent nothing at all.
 * @returns the copy of the active locale.
 */
function hostMessage(
  value: HostText | undefined,
  copy: Readonly<Record<string, string>>,
  fallback: string,
): string {
  if (value === undefined) return fallback
  return copy[value.code] ?? value.text ?? fallback
}

/**
 * Route-failure copy: every code this page can render. An unknown code falls
 * back to the host's English diagnostic, so a newer kernel beside an older page
 * still says something actionable.
 */
function routeErrorCopy(t: TranslateNS<typeof NS>, host: HostText | undefined, fallback: string): string {
  const params = host?.params ?? {}
  return hostMessage(host, {
    'route.scopeRequired': t('memory.host.scopeRequired'),
    'route.slugRequired': t('memory.host.slugRequired'),
    'route.slugInvalid': t('memory.host.slugInvalid'),
    'route.projectUnknown': t('memory.host.projectUnknown'),
    'route.topicInvalid': t('memory.host.topicInvalid'),
    'route.pinnedNotBoolean': t('memory.host.pinnedNotBoolean'),
    'route.configUnreadable': t('memory.host.configUnreadable'),
    'route.topicUnknown': t('memory.host.topicUnknown'),
    'route.matchRequired': t('memory.host.matchRequired'),
    'route.enabledNotBoolean': t('memory.host.enabledNotBoolean'),
    'route.distillNotBoolean': t('memory.host.distillNotBoolean'),
    'route.bodyTooLarge': t('memory.host.bodyTooLarge'),
    'route.invalidBody': t('memory.host.invalidBody', { detail: String(params.detail ?? '') }),
    'route.clearProjectFailed': t('memory.host.clearProjectFailed'),
    'route.restoreOccupied': t('memory.host.restoreOccupied'),
    'route.restoreMissing': t('memory.host.restoreMissing'),
    'route.restoreInvalid': t('memory.host.restoreInvalid'),
    'route.restoreArgsRequired': t('memory.host.restoreArgsRequired'),
    'route.archiveDeleteArgsRequired': t('memory.host.archiveDeleteArgsRequired'),
    'route.archiveDeleteMissing': t('memory.host.archiveDeleteMissing'),
    'route.moveTargetLegacy': t('memory.host.moveTargetLegacy'),
    'route.moveSameProject': t('memory.host.moveSameProject'),
    'route.moveOccupied': t('memory.host.moveOccupied'),
    'route.moveFailed': t('memory.host.moveFailed', { detail: String(params.detail ?? '') }),
    'route.forgetFailed': t('memory.host.forgetFailed', { detail: String(params.detail ?? '') }),
    'route.movePartial': t('memory.host.movePartial'),
    'route.archiveClearPartial': t('memory.host.archiveClearPartial', {
      cleared: String(params.cleared ?? ''),
      count: String(params.count ?? ''),
      slugs: String(params.slugs ?? ''),
    }),
    'route.overwriteNotBoolean': t('memory.host.overwriteNotBoolean'),
  }, fallback)
}

/** Classify a failed request: the host's coded message when it sent one. */
function wireNotice(failure: unknown): Notice {
  if (failure instanceof HostError) return { source: 'host', host: failure.host, fallback: failure.message }
  return { source: 'host', host: undefined, fallback: failure instanceof Error ? failure.message : String(failure) }
}

/**
 * Render a notice in the active locale.
 * @param notice - the classified message.
 * @param t - the page's namespace-bound translate seat.
 * @returns the display text.
 */
function noticeText(notice: Notice, t: TranslateNS<typeof NS>): string {
  if (notice.source === 'key') return t(notice.key, notice.params)
  return routeErrorCopy(t, notice.host, notice.fallback)
}

/**
 * Notice key of one maintenance-pass outcome. Exhaustive by TYPE: a status
 * added to {@link MemoryCurateResult} fails this module's typecheck until it
 * has copy, so the page can never silently report the wrong thing.
 */
const CURATE_NOTICE: Record<MemoryCurateResult['status'], MemoryKey> = {
  completed: 'memory.notice.curateCompleted',
  nothing: 'memory.notice.curateNothing',
  busy: 'memory.notice.curateBusy',
  'no-route': 'memory.notice.curateNoRoute',
  disabled: 'memory.notice.curateDisabled',
  'unknown-project': 'memory.notice.curateUnknownProject',
  unavailable: 'memory.notice.curateUnavailable',
  failed: 'memory.notice.curateFailed',
}

/**
 * The notice a finished pass reports. `completed` and the refused-only answer
 * interpolate counts — they are the sentences that say what the pass actually
 * did (or why it changed nothing), which is why the host returns the counts
 * beside the status.
 * @param result - the pass report.
 * @returns the notice to show.
 */
function curateNotice(result: MemoryCurateResult): Notice {
  if (result.status === 'completed') {
    return {
      source: 'key',
      key: CURATE_NOTICE.completed,
      params: { merged: result.merged, deleted: result.deleted, rewritten: result.rewritten },
    }
  }
  // "Nothing needed changing" and "the model proposed edits and every one was
  // refused" are different news: the second means the store DOES need work the
  // guards would not let through, and the ledger is where that shows. Reporting
  // the second as the first would tell the user the memory is tidy when the
  // model said otherwise.
  if (result.status === 'nothing' && result.refused > 0) {
    return { source: 'key', key: 'memory.notice.curateRefused', params: { refused: result.refused } }
  }
  // The response is a cast, not a checked parse: a status this build does not
  // know (a host newer than the page) must land on a sentence rather than a
  // `t()` on a missing key that would take the whole section down.
  const key: MemoryKey | undefined = CURATE_NOTICE[result.status]
  return { source: 'key', key: key ?? CURATE_NOTICE.failed }
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(2)} MB`
}

/** Display name for a project: basename of the cwd, falling back to slug. */
/** The fallback row for an archive entry whose project is no longer in the
 *  status list (a directory deleted while the panel was open). Only `slug` and
 *  `cwd` are ever READ here, so the fallback carries exactly those and the
 *  metrics the payload grew do not have to be invented at a call site.
 */
function projectTitle(project: Pick<MemoryProjectSummary, 'slug' | 'cwd'>): string {
  if (project.cwd === '') return project.slug
  const parts = project.cwd.replace(/[\\/]+$/u, '').split(/[\\/]/u)
  return parts[parts.length - 1] ?? project.slug
}

/** Display name for a scope as the host names it ('global', a project slug,
 *  the legacy holding pen): the project's title, or the slug itself when no
 *  listed project answers to it. */
function scopeTitle(scope: string, projects: readonly MemoryProjectSummary[] | undefined): string {
  return projectTitle(projects?.find(project => project.slug === scope) ?? { slug: scope, cwd: '' })
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init })
  const body = (await response.json()) as { ok: boolean, value?: T, error?: { message?: string, host?: HostText } }
  if (!response.ok || body.ok !== true) {
    throw new HostError(body.error?.host, body.error?.message ?? `HTTP ${response.status}`)
  }
  return body.value as T
}

/** Archived entries shown before the "show all" control. */
const ARCHIVE_PREVIEW = 5

/** Refused deletes listed under the archive panel (the host keeps a bounded
 *  FIFO, newest last; the page shows the newest of them). */
const ARCHIVE_FAILURE_PREVIEW = 5

/** Refusal reason codes listed before the rest fold into one "more" count. */
const REFUSAL_PREVIEW = 8

/** How long a confirmation stays on screen before it clears itself. */
const NOTICE_DISMISS_MS = 6_000

/** Main-line summary cap (the store already limits summaries to 40 chars;
 *  this only guards against a hand-edited card file). */
const SUMMARY_PREVIEW_CHARS = 80

/** What the confirm dialog is armed to destroy: a whole project store, a single
 *  card, or one archived copy. Every target names a project — that is the only
 *  scope there is. */
type ConfirmState =
  | { kind: 'clear', slug: string, title: string, cards: number }
  | { kind: 'forget', slug: string, topic: string, summary: string, pinned: boolean }
  | { kind: 'archive-one', slug: string, day: string, file: string, topic: string }
  | { kind: 'archive-all', count: number }
  /** The target already holds this topic: the move ran, answered 409, and its
   *  consent to overwrite is what this dialog collects. */
  | { kind: 'move-overwrite', slug: string, topic: string, targetSlug: string, targetTitle: string }

/** Display line for a card summary, capped for the row. */
function summaryLine(summary: string): string {
  return summary.length <= SUMMARY_PREVIEW_CHARS ? summary : `${summary.slice(0, SUMMARY_PREVIEW_CHARS)}…`
}

/** Category labels in the user's language (the wire stores English keys). */
const CATEGORY_LABELS: Record<string, MemoryKey | undefined> = {
  preference: 'memory.category.preference',
  convention: 'memory.category.convention',
  decision: 'memory.category.decision',
  lesson: 'memory.category.lesson',
  fact: 'memory.category.fact',
}

/** A card's category name, falling back to the raw wire value. */
function categoryLabel(category: string, t: TranslateNS<typeof NS>): string {
  const key = CATEGORY_LABELS[category]
  return key === undefined ? category : t(key)
}

/** Dialog heading for the armed action. */
function confirmTitle(state: ConfirmState | null, t: TranslateNS<typeof NS>): string {
  if (state === null) return ''
  if (state.kind === 'clear') return t('memory.confirm.clearProjectTitle')
  if (state.kind === 'archive-one') return t('memory.confirm.archiveOneTitle')
  if (state.kind === 'archive-all') return t('memory.confirm.archiveAllTitle')
  if (state.kind === 'move-overwrite') return t('memory.confirm.moveOverwriteTitle')
  return state.pinned ? t('memory.confirm.forgetPinnedTitle') : t('memory.confirm.forgetTitle')
}

/** Dialog body for the armed action. */
function confirmMessage(state: ConfirmState | null, t: TranslateNS<typeof NS>): string {
  if (state === null) return ''
  if (state.kind === 'clear') {
    const target = t('memory.scope.projectNamed', { title: state.title })
    return t('memory.confirm.clearMessage', { target, cards: String(state.cards) })
  }
  if (state.kind === 'archive-one') return t('memory.confirm.archiveOneMessage', { topic: state.topic, day: state.day })
  if (state.kind === 'archive-all') return t('memory.confirm.archiveAllMessage', { count: String(state.count) })
  if (state.kind === 'move-overwrite') return t('memory.confirm.moveOverwriteMessage', { to: state.targetTitle, topic: state.topic })
  return t('memory.confirm.forgetMessage', {
    where: t('memory.scope.project.inline'),
    summary: state.summary,
    topic: state.topic,
    // A card delete archives a copy first (and a delete whose copy cannot be
    // written is refused), so the sentence names the restore, not a loss.
    days: ARCHIVE_RETENTION_DAYS,
    max: ARCHIVE_MAX_FILES,
  })
}

/** Expansion-set key for one card row. */
function rowKey(slug: string, topic: string): string {
  return `${slug}:${topic}`
}

/** The character ledger as one line. Takes the subset both the latest sample
 *  and the mean carry, so one formatter serves both. */
function injectionText(
  sample: Pick<MemoryInjectionSample, 'guidelinesChars' | 'indexChars' | 'indexLines' | 'bodyChars' | 'totalChars'>,
  t: TranslateNS<typeof NS>,
): string {
  return t('memory.injection.row', {
    guidelines: String(sample.guidelinesChars),
    index: String(sample.indexChars),
    lines: String(sample.indexLines),
    body: String(sample.bodyChars),
    total: String(sample.totalChars),
  })
}

/** Whether a wire value is a usable count. The payloads arrive as an unchecked
 *  cast, and a missing field must render as nothing, never as "undefined". */
function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** The part of the ledger that says what an assembly LEFT OUT. Undefined when
 *  the host sent no such field, so the line is then not drawn. */
function injectionLossText(
  sample: Pick<MemoryInjectionSample, 'droppedCards' | 'indexOverflowLines' | 'shieldedCards'>,
  t: TranslateNS<typeof NS>,
): string | undefined {
  if (!isCount(sample.droppedCards) || !isCount(sample.indexOverflowLines) || !isCount(sample.shieldedCards)) {
    return undefined
  }
  return t('memory.injection.loss', {
    dropped: String(sample.droppedCards),
    overflow: String(sample.indexOverflowLines),
    shielded: String(sample.shieldedCards),
  })
}

/** The two optional parts of the LATEST assembly's ledger: the card bodies
 *  attached to the step as relevant to the request (outside the section, so
 *  outside the total) and the other tool's memory index (inside it). Each is
 *  drawn only when the host sent it — most assemblies have neither, and a
 *  "0 cards attached" line next to the totals would be noise. Latest only: an
 *  average over assemblies that mostly did without them says nothing. */
function injectionExtraText(
  sample: Pick<MemoryInjectionSample, 'relevantCards' | 'relevantChars' | 'externalLines' | 'externalChars'>,
  t: TranslateNS<typeof NS>,
): string[] {
  const parts: string[] = []
  if (isCount(sample.relevantCards) && isCount(sample.relevantChars)) {
    parts.push(t('memory.injection.relevant', { count: String(sample.relevantCards), chars: String(sample.relevantChars) }))
  }
  if (isCount(sample.externalLines) && isCount(sample.externalChars)) {
    parts.push(t('memory.injection.external', { lines: String(sample.externalLines), chars: String(sample.externalChars) }))
  }
  return parts
}

/** Local date-time of an epoch-ms stamp, to the minute ('' when unusable). */
function formatStamp(epochMs: unknown): string {
  if (!isCount(epochMs)) return ''
  const date = new Date(epochMs)
  if (!Number.isFinite(date.getTime())) return ''
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * One project's measured state, under its row: domain spread, how many cards
 * name decay-prone state, how long cards have gone unedited, and the two
 * warning bands. Counts only — never a card's text — and each metric the host
 * did not send is left out rather than shown as a zero.
 */
function ProjectMetrics(props: { project: MemoryProjectSummary; t: TranslateNS<typeof NS> }): ReactNode {
  const { project, t } = props
  const parts: string[] = []
  if (isCount(project.domains) && isCount(project.maxDomainCards)) {
    parts.push(t('memory.projects.metric.domains', { domains: project.domains, max: project.maxDomainCards }))
  }
  if (isCount(project.rotCards)) parts.push(t('memory.projects.metric.rot', { rot: project.rotCards }))
  if (isCount(project.staleCards)) parts.push(t('memory.projects.metric.stale', { stale: project.staleCards }))
  const warnings: string[] = []
  // The bands are flags, not counts: a store that is nowhere near a ceiling
  // says nothing, so the marker stays a signal rather than a row of "fine".
  if (project.cardWarn === true) warnings.push(t('memory.projects.cardWarn'))
  if (project.indexWarn === true) warnings.push(t('memory.projects.indexWarn'))
  // A store whose own config.json cannot be parsed reads as "nothing pinned"
  // and refuses a pin write. Said here, because the button beside it looks
  // like it works.
  if (project.configUnreadable === true) warnings.push(t('memory.projects.configUnreadable'))
  if (parts.length === 0 && warnings.length === 0) return null
  return (
    <div className="dshm_projectMetrics">
      {warnings.map(warning => <span key={warning} className="dshm_metricWarn">{warning}</span>)}
      {parts.length === 0 ? null : <span>{parts.join(' · ')}</span>}
    </div>
  )
}

/**
 * The refusal reasons of `memory_save` as one line: the total the save row
 * shows, and `code ×count` items, largest count first (code order breaks a
 * tie, so the line does not reshuffle between renders of one payload).
 * @param refused - the host's reason-code histogram.
 * @param t - the page's translate seat.
 * @returns the total and the line (undefined when there is no reason to list).
 */
function refusalReasons(
  refused: Readonly<Record<string, number>>,
  t: TranslateNS<typeof NS>,
): { total: number, text: string | undefined } {
  const entries = Object.entries(refused).filter((entry): entry is [string, number] => isCount(entry[1]))
  const total = entries.reduce((sum, [, count]) => sum + count, 0)
  if (entries.length === 0) return { total, text: undefined }
  entries.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  const shown = entries.slice(0, REFUSAL_PREVIEW).map(([code, count]) => `${code} ×${String(count)}`)
  const hidden = entries.length - shown.length
  const more = hidden > 0 ? ` · ${t('memory.tools.more', { count: hidden })}` : ''
  return { total, text: `${shown.join(' · ')}${more}` }
}

/**
 * The cumulative tool counters, one row per group. The host names no card in
 * them, so the page shows them as they are; a group the host did not send is
 * not rendered. Refusal reasons are the host's stable codes, shown verbatim.
 */
function ToolStats(props: { stats: MemoryToolStats; t: TranslateNS<typeof NS> }): ReactNode {
  const { stats, t } = props
  const { save, recall, forget, gate } = stats
  const reasons = save === undefined ? undefined : refusalReasons(save.refused, t)
  // No group at all is no block: a title over an empty list reads as a page
  // that failed to load.
  if (save === undefined && recall === undefined && forget === undefined && gate === undefined) return null
  return (
    <div className="dshm_projects">
      <div className="dshm_projectsTitle">{t('memory.tools.title')}</div>
      <div className="dshm_hint">{t('memory.tools.hint')}</div>
      {save === undefined
        ? null
        : (
          <>
            <div className="dshm_activityRow">
              <span className="dshm_activityTime">{t('memory.tools.save')}</span>
              <span className="dshm_metricLine">{t('memory.tools.save.row', {
                created: String(save.created),
                updated: String(save.updated),
                unchanged: String(save.unchanged),
                refused: String(reasons?.total ?? 0),
              })}</span>
            </div>
            {reasons === undefined || reasons.total === 0 || reasons.text === undefined
              ? null
              : <div className="dshm_hint dshm_toolReasons">{t('memory.tools.save.reasons', { reasons: reasons.text })}</div>}
          </>
        )}
      {recall === undefined
        ? null
        : (
          <>
            <div className="dshm_activityRow">
              <span className="dshm_activityTime">{t('memory.tools.recall')}</span>
              <span className="dshm_metricLine">{t('memory.tools.recall.row', {
                topic: String(recall.topic),
                query: String(recall.query),
                list: String(recall.list),
                empty: String(recall.empty),
                fallback: String(recall.fallback),
                relaxed: String(recall.relaxed),
                refused: String(recall.refused ?? 0),
              })}</span>
            </div>
            {/* Counts only a topic-key or keyword answer; a state file written
                before the buckets existed reads as three zeroes, which is
                "not measured" and is not worth a line. */}
            {recall.hits === undefined || (recall.hits.one ?? 0) + (recall.hits.few ?? 0) + (recall.hits.many ?? 0) === 0
              ? null
              : <div className="dshm_hint dshm_toolReasons">{t('memory.tools.recall.hits', {
                one: String(recall.hits.one ?? 0),
                few: String(recall.hits.few ?? 0),
                many: String(recall.hits.many ?? 0),
              })}</div>}
          </>
        )}
      {forget === undefined
        ? null
        : (
          <div className="dshm_activityRow">
            <span className="dshm_activityTime">{t('memory.tools.forget')}</span>
            <span className="dshm_metricLine">{t('memory.tools.forget.row', {
              byTopic: String(forget.byTopic),
              byText: String(forget.byText),
              removed: String(forget.removed),
            })}</span>
          </div>
        )}
      {gate === undefined
        ? null
        : (
          <div className="dshm_activityRow">
            <span className="dshm_activityTime">{t('memory.tools.gate')}</span>
            <span className="dshm_metricLine">{t('memory.tools.gate.row', {
              duplicate: String(gate.duplicate),
              related: String(gate.related),
            })}</span>
          </div>
        )}
    </div>
  )
}

/** Relocate one card into another project (the legacy-global drain). */
async function postMove(from: string, topic: string, targetSlug: string, overwrite: boolean): Promise<MemoryMoveResponse> {
  return fetchJson<MemoryMoveResponse>(`${ROUTE_PREFIX}/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'project', slug: from, topic, targetSlug, overwrite }),
  })
}

/** One card row: summary + meta line, click the main area to expand the body. */
function CardRow(props: {
  card: MemoryCardRow
  /** Full body text; undefined while the body-carrying list is still loading. */
  body: string | undefined
  expanded: boolean
  busy: boolean
  t: TranslateNS<typeof NS>
  onToggle: () => void
  onPin: () => void
  onForget: () => void
  /** Destination projects, present only on the legacy-global row: the one row
   *  whose cards nothing injects until they are assigned somewhere real. */
  moveTargets?: MemoryProjectSummary[]
  onMove?: (targetSlug: string) => void
}): ReactNode {
  const { card, body, expanded, busy, t, onToggle, onPin, onForget, moveTargets, onMove } = props
  // Local to the row: the picker is a choice ABOUT this card, and keeping it
  // here means one card's selection never moves another's.
  const [moveTo, setMoveTo] = useState('')
  return (
    <div className="dshm_entryRow">
      <Tooltip label={expanded ? t('memory.card.collapse') : t('memory.card.expand')} side="top">
        <button
          type="button"
          className="dshm_entryMain"
          aria-expanded={expanded}
          onClick={onToggle}
        >
        <span className="dshm_entryText">{card.pinned ? '📌 ' : ''}{summaryLine(card.summary)}</span>
        <span className="dshm_entryMeta">{t('memory.card.meta', { category: categoryLabel(card.category, t), topic: card.topic, updated: card.updated })}</span>
        {card.withheld === true
          ? <span className="dshm_entryMeta dshm_metricWarn">{t('memory.card.withheld')}</span>
          : null}
        {expanded
          ? <span className="dshm_entryBody">{body ?? t('memory.card.bodyLoading')}</span>
          : null}
        </button>
      </Tooltip>
      <button
        type="button"
        className={card.pinned ? 'dshm_pinBtn dshm_pinBtnOn' : 'dshm_pinBtn'}
        aria-pressed={card.pinned}
        aria-label={card.pinned ? t('memory.card.unpin.aria') : t('memory.card.pin.aria')}
        disabled={busy}
        onClick={onPin}
      >{card.pinned ? t('memory.card.pinned') : t('memory.card.pin')}</button>
      {moveTargets === undefined
        ? null
        : (
          <>
            <select
              className="dshm_select"
              aria-label={t('memory.action.moveTo')}
              disabled={busy || moveTargets.length === 0}
              value={moveTo}
              onChange={event => { setMoveTo(event.target.value) }}
            >
              <option value="">{moveTargets.length === 0 ? t('memory.move.noTargets') : t('memory.move.pick')}</option>
              {moveTargets.map(project => (
                <option key={project.slug} value={project.slug}>{projectTitle(project)}</option>
              ))}
            </select>
            <button
              type="button"
              className="dshm_button"
              disabled={busy || moveTo === ''}
              onClick={() => { onMove?.(moveTo) }}
            >{t('memory.action.move')}</button>
          </>
        )}
      <button
        type="button"
        className="dshm_button dshm_buttonDanger"
        aria-label={t('memory.card.delete.aria')}
        disabled={busy}
        onClick={onForget}
      >{t('memory.action.delete')}</button>
    </div>
  )
}

export function MemorySection({ t }: MemorySectionProps): ReactNode {
  const [status, setStatus] = useState<MemoryStatus | null>(null)
  const [error, setError] = useState<Notice | undefined>(undefined)
  const [notice, setNotice] = useState<Notice | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<ConfirmState | null>(null)
  const [openSlug, setOpenSlug] = useState<string | null>(null)
  const [projectRows, setProjectRows] = useState<{ slug: string, cards: MemoryCardRow[] } | null>(null)
  const [expandedCards, setExpandedCards] = useState<ReadonlySet<string>>(new Set())
  const [archive, setArchive] = useState<MemoryArchiveRow[] | null>(null)
  /** Why the newest refused deletion of a listed store was refused, when one
   *  was: the host answers the latest persisted refusal of the stores this list
   *  covers. A refusal means the card is STILL in the memory list — its undo
   *  copy could not be written, so the delete was cancelled. */
  const [archiveError, setArchiveError] = useState<string | undefined>(undefined)
  const [archiveExpanded, setArchiveExpanded] = useState(false)
  // The project whose maintenance pass is in flight, if any: the pass can run
  // for a minute on one model call, and its row has to say so.
  const [curatingSlug, setCuratingSlug] = useState<string | null>(null)
  const inFlight = useRef(false)

  const load = useCallback(async () => {
    try {
      setStatus(await fetchJson<MemoryStatus>(`${ROUTE_PREFIX}/status`))
      setError(undefined)
    } catch (failure) {
      setError(wireNotice(failure))
    }
  }, [])

  const loadProjectRows = useCallback(async (slug: string) => {
    const data = await fetchJson<MemoryEntriesResponse>(`${ROUTE_PREFIX}/entries?slug=${encodeURIComponent(slug)}`)
    setProjectRows({ slug, cards: data.cards })
  }, [])

  const loadArchive = useCallback(async () => {
    try {
      const data = await fetchJson<MemoryArchiveResponse>(`${ROUTE_PREFIX}/archive`)
      setArchive(data.cards)
      setArchiveError(data.archiveError)
    } catch (failure) {
      setError(wireNotice(failure))
    }
  }, [])

  useEffect(() => { void load() }, [load])
  // The archive is the one secondary panel: loaded alongside the status so
  // the count is right on first paint, and again after every delete or
  // restore (see runForget / onConfirm / onRestore).
  useEffect(() => { void loadArchive() }, [loadArchive])

  // A confirmation is a transient acknowledgement, not state: leaving it on
  // screen until the next action made "已删除 1 条记忆" read like a permanent
  // label. Cleared on a timer, restarted whenever a new one is set.
  useEffect(() => {
    if (notice === undefined) return
    const timer = setTimeout(() => { setNotice(undefined) }, NOTICE_DISMISS_MS)
    return () => { clearTimeout(timer) }
  }, [notice])

  const onRestore = useCallback(async (entry: MemoryArchiveRow) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      await fetchJson<{ restored: boolean }>(`${ROUTE_PREFIX}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          day: entry.day,
          file: entry.file,
          topic: entry.topic,
          // The copy lives in the project it was deleted FROM, so the restore
          // addresses that store with the same scope + slug vocabulary the
          // other routes use.
          scope: 'project',
          slug: entry.slug,
        }),
      })
      setNotice({ source: 'key', key: 'memory.archive.restored', params: { topic: entry.topic } })
      await Promise.all([load(), loadArchive()])
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }, [load, loadArchive])

  const onToggle = useCallback(async () => {
    if (status === null || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      const next = !status.enabled
      await fetchJson<{ enabled: boolean }>(`${ROUTE_PREFIX}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: next }),
      })
      setNotice({ source: 'key', key: next ? 'memory.notice.enabled' : 'memory.notice.disabled' })
      await load()
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }, [status, load])

  const onToggleDistill = useCallback(async () => {
    if (status === null || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      const next = !status.distill
      await fetchJson(`${ROUTE_PREFIX}/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ distill: next }),
      })
      setNotice({ source: 'key', key: next ? 'memory.notice.distillOn' : 'memory.notice.distillOff' })
      await load()
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }, [status, load])

  const onPin = useCallback(async (slug: string, topic: string, pinned: boolean) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      await fetchJson(`${ROUTE_PREFIX}/pin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic, pinned, scope: 'project', slug }),
      })
      setNotice({ source: 'key', key: pinned ? 'memory.notice.pinned' : 'memory.notice.unpinned' })
      await loadProjectRows(slug)
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }, [loadProjectRows])

  /**
   * Relocate one card into another project — the legacy-global drain.
   *
   * A same-topic target is not an error to report and swallow: the host answers
   * 409 `route.moveOccupied`, nothing was overwritten, and the page turns that
   * into the consent dialog. The overwrite itself only runs from onConfirm.
   */
  const onMove = useCallback(async (from: string, topic: string, targetSlug: string, targetTitle: string) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(undefined)
    try {
      const result = await postMove(from, topic, targetSlug, false)
      setNotice({ source: 'key', key: 'memory.notice.moved', params: { topic: result.topic, to: targetTitle } })
      await load()
      if (openSlug === from) await loadProjectRows(from)
      // A move archives the source copy, so the undo panel changes too.
      await loadArchive()
    } catch (failure) {
      if (failure instanceof HostError && failure.host?.code === 'route.moveOccupied') {
        setConfirming({ kind: 'move-overwrite', slug: from, topic, targetSlug, targetTitle })
        return
      }
      setError(wireNotice(failure))
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }, [load, loadArchive, loadProjectRows, openSlug])

  /**
   * Run one maintenance pass for a project — the row's "curate now" button.
   *
   * The request IS the report: there is no push channel, so the button holds
   * its busy label until the response lands, and the outcome (including the
   * honest "busy" and "no-route" answers, which are not failures) becomes the
   * notice. Every gate belongs to the host; this handler only reports it.
   */
  const onCurate = useCallback(async (project: MemoryProjectSummary) => {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setCuratingSlug(project.slug)
    setNotice(undefined)
    try {
      const result = await fetchJson<MemoryCurateResult>(`${ROUTE_PREFIX}/curate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope: 'project', slug: project.slug }),
      })
      setNotice(curateNotice(result))
      // A pass rewrites cards, deletes copies into the archive and records the
      // ledger, so it reloads what the manual delete path reloads — including
      // this project's card list while it is open, which would otherwise keep
      // showing a card the pass just merged away.
      await load()
      if (openSlug === project.slug) await loadProjectRows(project.slug)
      await loadArchive()
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      setCuratingSlug(null)
      setBusy(false)
      inFlight.current = false
    }
  }, [load, loadArchive, loadProjectRows, openSlug])

  /** Drop one card by its topic key. Every caller goes through the confirm dialog. */
  const runForget = useCallback(async (slug: string, topic: string) => {
    const result = await fetchJson<{ forgotten: number, removed: string[] }>(`${ROUTE_PREFIX}/forget`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ match: topic, scope: 'project', slug }),
    })
    setNotice({
      source: 'key',
      key: result.forgotten > 0 ? 'memory.notice.forgotten' : 'memory.notice.noMatch',
      params: { count: result.forgotten },
    })
    await loadProjectRows(slug)
    await load()
    // The archive panel is the undo surface: refresh it right after a delete,
    // which is exactly when the user would want to reach for it. The ledger
    // explains what just happened, so it refreshes with it.
    await loadArchive()
  }, [load, loadArchive, loadProjectRows])

  const onToggleProject = useCallback(async (project: MemoryProjectSummary) => {
    if (openSlug === project.slug) {
      setOpenSlug(null)
      return
    }
    setOpenSlug(project.slug)
    setProjectRows(null)
    setNotice(undefined)
    try {
      await loadProjectRows(project.slug)
    } catch (failure) {
      setError(wireNotice(failure))
      setOpenSlug(null)
    }
  }, [openSlug, loadProjectRows])

  /** Expand/collapse one card row (the project rows carry their bodies). */
  const onToggleCard = useCallback((slug: string, topic: string) => {
    const key = rowKey(slug, topic)
    setExpandedCards(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  /** Run whatever the confirm dialog was armed for: clear a store, or drop one card. */
  const onConfirm = useCallback(async () => {
    const target = confirming
    if (target === null || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setConfirming(null)
    setNotice(undefined)
    try {
      if (target.kind === 'clear') {
        await fetchJson(`${ROUTE_PREFIX}/clear`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scope: 'project', slug: target.slug }),
        })
        setNotice({
          source: 'key',
          key: 'memory.notice.clearedProject',
          params: { title: target.title },
        })
        await load()
        // A clear wipes the archive too, so the panel must drop its entries —
        // otherwise it offers restores for copies that no longer exist.
        await loadArchive()
      } else if (target.kind === 'archive-one') {
        await fetchJson(`${ROUTE_PREFIX}/archive-delete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            day: target.day,
            file: target.file,
            scope: 'project',
            slug: target.slug,
          }),
        })
        setNotice({ source: 'key', key: 'memory.notice.archiveDropped', params: { topic: target.topic } })
        await loadArchive()
      } else if (target.kind === 'archive-all') {
        try {
          await fetchJson(`${ROUTE_PREFIX}/archive-clear`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scope: 'all' }),
          })
        } catch (failure) {
          // The host may have cleared the readable stores and refused the rest
          // (`route.archiveClearPartial`, a 500). What it did clear is gone
          // from disk, so the panel must not keep offering to restore it.
          await loadArchive()
          await load()
          throw failure
        }
        setNotice({ source: 'key', key: 'memory.notice.archiveCleared', params: { count: target.count } })
        await loadArchive()
      } else if (target.kind === 'move-overwrite') {
        // The user said yes to replacing the target's same-topic card: the same
        // request, now carrying the consent the 409 asked for.
        const result = await postMove(target.slug, target.topic, target.targetSlug, true)
        setNotice({ source: 'key', key: 'memory.notice.moved', params: { topic: result.topic, to: target.targetTitle } })
        await load()
        if (openSlug === target.slug) await loadProjectRows(target.slug)
        await loadArchive()
      } else {
        await runForget(target.slug, target.topic)
      }
    } catch (failure) {
      setError(wireNotice(failure))
    } finally {
      setBusy(false)
      inFlight.current = false
    }
  }, [confirming, load, loadArchive, loadProjectRows, openSlug, runForget])

  /** `{state}` for the toggle labels; the unknown state reads as pending. */
  const pending = t('memory.state.pending')
  // The holding pen's card count: what the banner above the project list reports,
  // and the one number that says "this much memory is on disk and unreadable".
  const legacyCards = status?.projects.find(project => project.slug === LEGACY_GLOBAL_SLUG)?.cards ?? 0
  // Destinations the page offers for a legacy card. `legacy-global` is excluded:
  // the host refuses it as a target, so offering it would only produce a refusal.
  // A directory whose stamp cannot round-trip is excluded as well: the host
  // refuses it too, and showing it would invite the user into the dead end.
  const moveTargets = status === null
    ? []
    : status.projects.filter(project => project.slug !== LEGACY_GLOBAL_SLUG && project.movable !== false)
  // The ledger's "what was left out" lines, computed once per render: each is
  // undefined when the host sent no such field, and the line is then not drawn.
  const latestLoss = status?.injection === undefined ? undefined : injectionLossText(status.injection.latest, t)
  const latestExtra = status?.injection === undefined ? [] : injectionExtraText(status.injection.latest, t)
  const meanLoss = status?.injection === undefined ? undefined : injectionLossText(status.injection.mean, t)
  // The refused deletes, newest first. The host already answers them newest
  // first (`MemoryRoot.archiveFailures` reverses its FIFO), so the most
  // recent few are the head — slicing the tail and reversing would show the
  // OLDEST refusals as if they were the latest.
  const archiveFailures = (status?.archiveFailures ?? []).slice(0, ARCHIVE_FAILURE_PREVIEW)

  return (
    <div className="dshm_section">
      <p className="dshm_title">{t('memory.title')}</p>
      <p className="dshm_hint">
        {t('memory.intro')}
      </p>

      {error !== undefined ? <div className="dshm_banner" role="alert">{noticeText(error, t)}</div> : null}
      {/* A config the host cannot parse is read as defaults and never written
          back over: the switches below would LOOK writable and not persist. */}
      {status?.configUnreadable === true
        ? <div className="dshm_banner" role="alert">{t('memory.config.unreadable')}</div>
        : null}
      {notice !== undefined ? <div className="dshm_noticeOk">{noticeText(notice, t)}</div> : null}
      {/* A destructive confirmation is a body-portal modal, not a banner at the
          top of the section: the button that armed it sits far down the list,
          so a top-anchored banner would make the user hunt for it. */}
      <ConfirmDialog
        open={confirming !== null}
        title={confirmTitle(confirming, t)}
        message={confirmMessage(confirming, t)}
        confirmLabel={confirming?.kind === 'move-overwrite' ? t('memory.action.overwrite') : t('memory.action.delete')}
        cancelLabel={t('memory.action.cancel')}
        busy={busy}
        onConfirm={() => { void onConfirm() }}
        onClose={() => { setConfirming(null) }}
      />

      <div className="dshm_toggleRow">
        <span className="dshm_toggleLabel">{t('memory.toggle.enabled', { state: status === null ? pending : status.enabled ? t('memory.state.enabled') : t('memory.state.disabled') })}</span>
        <button
          type="button"
          className="dshm_toggle"
          role="switch"
          aria-checked={status?.enabled ?? false}
          aria-label={t('memory.toggle.enabled.aria')}
          disabled={busy || status === null}
          onClick={() => { void onToggle() }}
        />
      </div>

      <div className="dshm_toggleRow">
        <span className="dshm_toggleLabel">
          {t('memory.toggle.distill', { state: status === null ? pending : status.distill ? t('memory.state.on') : t('memory.state.off') })}
          <span className="dshm_toggleHint">{t('memory.toggle.distill.hint')}</span>
        </span>
        <button
          type="button"
          className="dshm_toggle"
          role="switch"
          aria-checked={status?.distill ?? false}
          aria-label={t('memory.toggle.distill.aria')}
          disabled={busy || status === null || (status !== null && !status.enabled)}
          onClick={() => { void onToggleDistill() }}
        />
      </div>

      <div className="dshm_cards">
        <div className="dshm_card">
          <div className="dshm_cardLabel">{t('memory.stats.projects')}</div>
          <div className="dshm_cardValue">{status === null ? pending : String(status.projects.length)}</div>
        </div>
      </div>

      {/* P0-2: the character ledger of the last assembly. The body budget only
          bounds the bodies; the guidelines and the index are fixed cost paid
          every turn, and they are the larger half in practice — so they are on
          the page, not just in /status. */}
      {status?.injection === undefined
        ? null
        : (
          <div className="dshm_projects">
            <div className="dshm_projectsTitle">{t('memory.injection.title')}</div>
            <div className="dshm_hint">{t('memory.injection.hint')}</div>
            {/* Which store the last assembly read: every number below is about
                THAT project, and a mean over several projects says nothing
                about any one of them. */}
            {typeof status.injection.latest.project !== 'string' || status.injection.latest.project === ''
              ? null
              : <div className="dshm_hint">{t('memory.injection.project', { title: scopeTitle(status.injection.latest.project, status.projects) })}</div>}
            <div className="dshm_activityRow">
              <div className="dshm_metricStack">
                <span className="dshm_metricLine">{t('memory.injection.latest')} · {injectionText(status.injection.latest, t)}</span>
                {latestLoss === undefined ? null : <span className="dshm_metricLine">{latestLoss}</span>}
                {latestExtra.map(line => <span key={line} className="dshm_metricLine">{line}</span>)}
              </div>
            </div>
            <div className="dshm_activityRow">
              <div className="dshm_metricStack">
                <span className="dshm_metricLine">
                  {t('memory.injection.mean', { samples: String(status.injection.samples) })} · {injectionText(status.injection.mean, t)}
                </span>
                {meanLoss === undefined ? null : <span className="dshm_metricLine">{meanLoss}</span>}
              </div>
            </div>
            <div className="dshm_hint">
              {t('memory.injection.cards', {
                count: String(status.injection.latest.cardCount),
                truncated: status.injection.latest.truncated ? t('memory.injection.truncated') : '',
              })}
            </div>
          </div>
        )}

      {/* The tool counters: how often each memory tool ran, and how its calls
          ended. The rate questions ("how often is a save refused?") need a
          denominator the event ledger cannot keep, which is what these are. */}
      {status?.toolStats === undefined ? null : <ToolStats stats={status.toolStats} t={t} />}

      {/* The change ledger (D) has no panel here on purpose: a panel that
          cannot be acted on competed with 已删除的记忆 below, which is the one
          surface a deletion should appear on. The DATA is still recorded
          (distill-state.json) and served by GET /ledger for diagnostics. */}

      {archive !== null
        ? (
          <div className="dshm_projects">
            <div className="dshm_projectsTitle">{t('memory.archive.title', { count: archive.length })}</div>
            <div className="dshm_hint">{t('memory.archive.hint', { days: ARCHIVE_RETENTION_DAYS, max: ARCHIVE_MAX_FILES })}</div>
            {archiveError === undefined
              ? null
              : <div className="dshm_hint">{t('memory.archive.failed', { detail: archiveError })}</div>}
            {/* Deletes the host REFUSED because their undo copy could not be
                written: the card is still in its memory list, so this is the
                one archive panel that lists cards that are not archived. */}
            {archiveFailures.length === 0
              ? null
              : (
                <>
                  <div className="dshm_bannerWarn">
                    {t('memory.archive.failures', {
                      count: status?.archiveFailures?.length ?? archiveFailures.length,
                      shown: archiveFailures.length,
                    })}
                  </div>
                  {archiveFailures.map(failure => (
                    <div key={`${String(failure.at)}-${failure.scope}-${failure.topic}`} className="dshm_activityRow">
                      <span className="dshm_activityTime">
                        {t('memory.archive.failureRow', {
                          time: formatStamp(failure.at),
                          scope: scopeTitle(failure.scope, status?.projects),
                          topic: failure.topic,
                        })}
                      </span>
                    </div>
                  ))}
                </>
              )}
            {archive.length === 0
              ? <div className="dshm_hint">{t('memory.archive.empty')}</div>
              : null}
            {archive.slice(0, archiveExpanded ? archive.length : ARCHIVE_PREVIEW).map(entry => (
              <div key={`${entry.scope}-${entry.slug ?? ''}-${entry.day}-${entry.file}`} className="dshm_activityRow">
                <span className="dshm_activityTime">{t('memory.archive.row', {
                  topic: entry.topic,
                  day: entry.day,
                  scope: scopeTitle(entry.slug, status?.projects),
                })}</span>
                <button
                  type="button"
                  className="dshm_button"
                  disabled={busy}
                  aria-label={t('memory.archive.restore.aria')}
                  onClick={() => { void onRestore(entry) }}
                >
                  {t('memory.archive.restore')}
                </button>
                <button
                  type="button"
                  className="dshm_button"
                  disabled={busy}
                  aria-label={t('memory.archive.drop.aria', { topic: entry.topic })}
                  onClick={() => {
                    setConfirming({
                      kind: 'archive-one',
                      slug: entry.slug,
                      day: entry.day,
                      file: entry.file,
                      topic: entry.topic,
                    })
                  }}
                >
                  {t('memory.archive.drop')}
                </button>
              </div>
            ))}
            {archive.length > ARCHIVE_PREVIEW
              ? (
                <button
                  type="button"
                  className="dshm_button dshm_activityMore"
                  aria-expanded={archiveExpanded}
                  onClick={() => { setArchiveExpanded(expanded => !expanded) }}
                >
                  {archiveExpanded ? t('memory.action.collapse') : t('memory.action.showAll', { count: archive.length })}
                </button>
              )
              : null}
            {archive.length > 0
              ? (
                <button
                  type="button"
                  className="dshm_button dshm_activityMore"
                  disabled={busy}
                  onClick={() => { setConfirming({ kind: 'archive-all', count: archive.length }) }}
                >
                  {t('memory.archive.dropAll', { count: archive.length })}
                </button>
              )
              : null}
          </div>
        )
        : null}

      {status !== null && status.projects.length > 0
        ? (
          <div className="dshm_projects">
            <div className="dshm_projectsTitle">{t('memory.scope.project')}</div>
            <div className="dshm_hint">{t('memory.projects.hint')}</div>
            {/* The dead end, said out loud: cards that exist, are listed, and
                that no session can ever read until they are assigned. */}
            {legacyCards > 0
              ? <div className="dshm_bannerWarn">{t('memory.legacy.banner', { count: String(legacyCards) })}</div>
              : null}
            {status.projects.map(project => project.error !== undefined
              // A store nobody could read (plan P10): the row says so instead
              // of showing "0 entries · 0 B" over a directory that may hold
              // cards. No action is offered — entries, curate and delete would
              // all fail on that directory, and a dead control teaches nothing.
              ? (
                <div key={project.slug} className="dshm_projectBlock">
                  <div className="dshm_projectRow">
                    <Tooltip label={project.cwd === '' ? project.slug : project.cwd} side="top" maxWidth={640}>
                      <span className="dshm_projectName">{projectTitle(project)}</span>
                    </Tooltip>
                  </div>
                  <div className="dshm_bannerWarn">{t('memory.projects.unreadable', { reason: project.error })}</div>
                </div>
              )
              : (
                <div key={project.slug} className="dshm_projectBlock">
                  <div className="dshm_projectRow">
                    <Tooltip label={project.cwd === '' ? project.slug : project.cwd} side="top" maxWidth={640}>
                      <span className="dshm_projectName">{projectTitle(project)}</span>
                    </Tooltip>
                    <span className="dshm_projectMeta">{t('memory.projects.meta', { cards: String(project.cards), size: fmtBytes(project.sizeBytes) })}</span>
                    <button
                      type="button"
                      className="dshm_button"
                      aria-expanded={openSlug === project.slug}
                      disabled={busy}
                      onClick={() => { void onToggleProject(project) }}
                    >{openSlug === project.slug ? t('memory.action.collapse') : t('memory.action.items')}</button>
                    <button
                      type="button"
                      className="dshm_button"
                      disabled={busy}
                      onClick={() => { void onCurate(project) }}
                    >{curatingSlug === project.slug ? t('memory.action.curating') : t('memory.action.curate')}</button>
                    <button
                      type="button"
                      className="dshm_button dshm_buttonDanger"
                      disabled={busy}
                      onClick={() => { setConfirming({ kind: 'clear', slug: project.slug, title: projectTitle(project), cards: project.cards }) }}
                    >{t('memory.action.delete')}</button>
                  </div>
                  <ProjectMetrics project={project} t={t} />
                  {openSlug === project.slug
                    ? (
                      projectRows === null || projectRows.slug !== project.slug
                        ? <div className="dshm_hint">{t('memory.projects.loading')}</div>
                        : projectRows.cards.length === 0
                          ? <div className="dshm_hint">{t('memory.projects.empty')}</div>
                          : projectRows.cards.map(card => (
                            <CardRow
                              key={card.topic}
                              card={card}
                              body={card.body}
                              expanded={expandedCards.has(rowKey(project.slug, card.topic))}
                              busy={busy}
                              t={t}
                              onToggle={() => { onToggleCard(project.slug, card.topic) }}
                              onPin={() => { void onPin(project.slug, card.topic, !card.pinned) }}
                              onForget={() => { setConfirming({ kind: 'forget', slug: project.slug, topic: card.topic, summary: card.summary, pinned: card.pinned }) }}
                              moveTargets={project.slug === LEGACY_GLOBAL_SLUG ? moveTargets : undefined}
                              onMove={target => {
                                const title = moveTargets.find(entry => entry.slug === target)
                                void onMove(
                                  project.slug,
                                  card.topic,
                                  target,
                                  title === undefined ? target : projectTitle(title),
                                )
                              }}
                            />
                          ))
                    )
                    : null}
                </div>
              ))}
          </div>
        )
        : null}
    </div>
  )
}
