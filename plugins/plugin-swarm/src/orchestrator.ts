/**
 * Batch orchestration for the swarm tool: expands one prompt template over an
 * item list, runs the resulting child-agent tasks through a bounded worker
 * pool with launch pacing, and aggregates per-item terminal outcomes into a
 * single result.
 *
 * Two execution backends behind one scheduling and aggregation core, both
 * started through `ctx.subagents.startActivation()` (kernel 0.2.1, which
 * replaced the separate `start()` and `startContinuable()` calls with one
 * activation that always carries a child id, a result and a disposal):
 *
 *  - Continuable children (preferred, when the configured provider declares
 *    `continuable: true` — a flag since the 0.2.3 line, where the subagent
 *    manager creates the children itself; before that it was the presence of
 *    a `prepareContinuable` method): each task starts a durable continuable child with
 *    `delivery: 'parent'` — the shape this tool had before the seam was
 *    unified — or resumes a prior child through `sendMessage()`, which
 *    cold-loads its persisted session so a failed item continues with its
 *    prior context instead of restarting from scratch. A DETACHED batch
 *    additionally passes `delivery: 'caller'`, so the FRESH children's own
 *    notices give way to the batch's aggregate report; a resumed child keeps
 *    the delivery it was created with, because `sendMessage` carries no policy.
 *    A follow-up has no activation of its own, so settlement is observed for
 *    BOTH backends through the runtime's `subagent/end` lifecycle event, which
 *    carries the terminal stop reason and the epoch's final assistant output.
 *  - One-shot runs (fallback for providers without continuable support):
 *    `startActivation({ delivery: 'caller' })` + `activation.result`, the
 *    classic delegation path, disposed per item. One-shot children are not
 *    resumable.
 *
 * Children run through the host's `ctx.subagents` seam either way, so
 * workspace, permissions, and session lineage all follow the platform's own
 * delegation semantics. This module owns only scheduling and aggregation:
 * a per-item failure never cancels its siblings, while the caller's abort
 * signal cancels everything still in flight.
 *
 * @module @dsh-app/plugin-swarm/orchestrator
 */

import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentOptions } from '@deepseek-ai/dsh-agent'
import type { ContentBlock, TokenUsage } from '@deepseek-ai/dsh-llm'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { SubagentActivation, SubagentResult, SubagentRunEndInfo } from '@deepseek-ai/dsh-subagent'

/** Terminal state of one swarm item, mirroring the batch-level vocabulary. */
export type SwarmItemStatus = 'completed' | 'failed' | 'aborted'

/**
 * Why a failed item failed. `transport` names provider/network conditions the
 * batch can outlast and `capacity` names the kernel's own live-child limit —
 * both feed adaptive scheduling, because in both cases the batch is asking for
 * more concurrency than the deployment currently grants. They differ on retry:
 * a transport failure is worth an automatic follow-up, while a capacity
 * rejection must NOT be retried on its own (the slot is still taken; the same
 * launch fails identically) — the item goes back to the queue instead.
 * `content` names the task itself (refusal, token ceiling, model-side error) —
 * throttling the pool for it would punish healthy children. `structural` names
 * an unsound call (capability violation, malformed request) — retrying the same
 * call fails identically.
 */
export type SwarmFailureKind = 'transport' | 'content' | 'structural' | 'capacity'

/**
 * Provider-neutral failure codes that name transient transport conditions
 * (from dsh-llm's canonical taxonomy; `EMPTY_RESPONSE` is included because the
 * kernel's own retry policy treats a degenerate completion as safe to repeat).
 * QUOTA throttles like transport (the account is the bottleneck, not any
 * single child) but is excluded from auto-retry: the kernel's own retry
 * policy treats it as terminal, so a follow-up would fail identically.
 */
const TRANSPORT_FAILURE_CODES: ReadonlySet<string> = new Set([
  'RATE_LIMIT',
  'TRANSPORT',
  'TIMEOUT',
  'SERVER',
  'EMPTY_RESPONSE',
  'QUOTA',
  // Node/undici errno. Without these, a launch that failed with `ECONNRESET` was
  // classified `structural` — the TERMINAL state — so one flaky connection stopped
  // the batch from retrying and from shrinking its pool, for a condition a later
  // attempt routinely survives.
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'EPIPE',
  'ENETUNREACH',
  'EHOSTUNREACH',
  // The kernel flattens a non-`HarnessError` (a raw undici `TypeError: fetch
  // failed`, whose `cause` is the errno above) into `code:'UNKNOWN'` on the settle
  // path, so the errno itself never reaches it. Same shape as QUOTA: unavailable for
  // a reason outside this item, so the pool gives way — but not worth an automatic
  // replay, which is why it stays out of RETRYABLE_FAILURE_CODES.
  'UNKNOWN',
])

/**
 * Transport codes whose failure is worth an automatic retry.
 *
 * DERIVED from the set above, not copied. The two lists drifted apart once, and a
 * code present in the first but not the second is classified transport, shrinks the
 * pool, and then never retries — a silent behaviour change no test would explain.
 * `QUOTA` and `UNKNOWN` both name a condition outside the item's control (the
 * account, a connection the kernel could not name), so they give way without a
 * replay.
 */
const RETRYABLE_FAILURE_CODES: ReadonlySet<string> = new Set(
  [...TRANSPORT_FAILURE_CODES].filter(code => code !== 'QUOTA' && code !== 'UNKNOWN'),
)

/**
 * The kernel's live-child limit rejection (`dsh-subagent`'s `ActivationPool`).
 * A batch that asks for more children than the pool grants gets this code; the
 * slot is still held by a resident child, so the correct response is to shrink
 * the pool and re-queue, never to retry the same launch immediately.
 */
const ACTIVATION_LIMIT_CODE = 'ACTIVATION_LIMIT_REACHED'

/** One item's aggregated outcome. */
export interface SwarmItemOutcome {
  readonly index: number
  readonly item: string
  readonly status: SwarmItemStatus
  /** Final child text (already truncated to the configured limit). */
  readonly output?: string
  /** Failure detail for a non-completed, non-aborted item. */
  readonly error?: string
  /** Failure class for a failed item; decides throttle and retry handling. */
  readonly failureKind?: SwarmFailureKind
  /**
   * The child turn's provider-neutral failure code (dsh-llm taxonomy, e.g.
   * RATE_LIMIT), when recoverable from the child session's `turn/end` event.
   */
  readonly failureCode?: string
  /** Wall time of the item's final attempt in ms, launch pacing included. */
  readonly durationMs?: number
  /**
   * Token accounting summed from the child session's `assistant/message`
   * usage records for this batch's epoch(s); absent when the child's session
   * was not readable or the adapter reported none.
   */
  readonly usage?: TokenUsage
  /**
   * Durable child session id. Present on the continuable backend: pass it
   * back through a later batch's resume entry to continue that child with
   * its full prior context.
   */
  readonly childId?: string
  /**
   * The child's model-facing name as the kernel assigned it (`agent-1`,
   * `lead/agent-2`, …). This is the identity the kernel's own delegation and
   * team tools use, so a batch report and a `list_agents` listing agree; a
   * resumed child omits it, because `sendMessage` returns no name.
   */
  readonly name?: string
  /** Automatic retries the item consumed before settling (absent when 0). */
  readonly retries?: number
}

/** The whole batch's aggregated outcome. */
export interface SwarmBatchOutcome {
  readonly label: string
  readonly concurrency: number
  /**
   * Highest simultaneous live children actually observed. Present only on
   * adaptive batches, where the live pool may differ from the requested
   * steady-state size.
   */
  readonly peakConcurrency?: number
  /**
   * The ceiling the adaptive pool grew toward at batch end (transport
   * failures pull it down from the configured cap; it never exceeds it).
   * Present only on adaptive batches. Headroom discovered by exploration is
   * carried by `peakConcurrency`, not this field.
   */
  readonly learnedCeiling?: number
  readonly total: number
  readonly completed: number
  readonly failed: number
  readonly aborted: number
  /** Whole-batch wall time in ms. */
  readonly durationMs: number
  /**
   * True when the batch stopped launching work because the token budget ran
   * out; unstarted items and pending retries are reported aborted.
   */
  readonly budgetExhausted?: boolean
  /** Batch-wide token accounting summed over item-level usage. */
  readonly usage?: TokenUsage
  readonly items: readonly SwarmItemOutcome[]
}

/** One expanded task: the display item and the child prompt to run it. */
export interface SwarmTask {
  readonly index: number
  /** Display text for the outcome row (fresh: the item; resume: prompt preview). */
  readonly item: string
  /** Child prompt (fresh: expanded template; resume: the follow-up message). */
  readonly prompt: string
  /** Present when this task continues a prior child instead of starting a fresh one. */
  readonly resumeChildId?: string
  /**
   * The child's kernel name, when an earlier attempt of THIS item learned it.
   * A retry re-enters as a resume (which returns no name), so without this the
   * retried item would settle with `childId` but no `name`.
   */
  readonly knownName?: string
}

/** Scheduling and delegation parameters for one batch. */
export interface SwarmBatchOptions {
  /** `ctx.subagents` provider name (e.g. `spawn`). */
  readonly provider: string
  /** The delegating parent agent. */
  readonly parent: Agent
  /** Cancellation signal owned by the tool execution. */
  readonly signal: AbortSignal
  /** Short batch label reused as each child's display label prefix. */
  readonly label: string
  /** Expanded tasks, ordered by their original item index. */
  readonly tasks: readonly SwarmTask[]
  /** Requested steady-state worker-pool size (already clamped by the caller). */
  readonly concurrency: number
  /**
   * Adaptive-scheduling ceiling: when `adaptive` is on and the model did not
   * pin a pool size, the live pool may grow back toward this limit after
   * failures. Defaults to `concurrency` (no growth room).
   */
  readonly maxConcurrency?: number
  /**
   * Hard bound for pool EXPLORATION beyond `maxConcurrency` (adaptive batches
   * only): clean-completion streaks at the learned ceiling probe one level
   * higher, up to this value, letting the batch discover gateway headroom
   * above the configured cap. Defaults to `maxConcurrency` (no exploration).
   * A batch the model pinned via max_concurrency passes its pinned value —
   * an explicit pin is never explored past.
   */
  readonly exploreCeiling?: number
  /** Whether the live pool adapts to observed item failures/completions. */
  readonly adaptive?: boolean
  /** Per-item output truncation limit in UTF-16 code units. */
  readonly outputLimit: number
  /** Minimum delay between consecutive child STARTS in ms (0 disables pacing). */
  readonly startStaggerMs: number
  /**
   * Automatic per-item retries after an error settle (continuable backend
   * only: the child is followed up with a recovery instruction, so the retry
   * continues from its preserved context). 0 disables; default 0.
   */
  readonly itemMaxRetries?: number
  /** Base backoff before the first item retry, doubling per attempt (ms). */
  readonly itemRetryDelayMs?: number
  /**
   * Base backoff before a capacity-rejected item is offered to the pool again,
   * growing linearly per requeue up to `capacityRequeueDelayCapMs`. Defaults to
   * `CAPACITY_REQUEUE_DELAY_MS`; injectable so a test does not wait out the
   * real schedule.
   */
  readonly capacityRequeueDelayMs?: number
  /** Ceiling the capacity requeue backoff grows to (ms). */
  readonly capacityRequeueDelayCapMs?: number
  /**
   * How many times one item may be re-queued against the kernel's live-child
   * limit before the batch reports it as a capacity failure. Defaults to
   * `MAX_CAPACITY_REQUEUES`.
   */
  readonly maxCapacityRequeues?: number
  /** Optional child model routing. */
  readonly agentOptions?: AgentOptions
  /**
   * Optional independent Agent Preset for every child. Kernel 0.2.1 replaced
   * the per-call tool filter with presets: a preset names the child's role and
   * its tool composition together. Read-only batches (analysis, review,
   * lookups) should pass a preset whose composition is scoped to read/search —
   * a batch of full-tool children can otherwise write files the parent never
   * audits. Requires a provider with the `agentPreset` capability.
   */
  readonly agentPreset?: string
  /** Optional delegation-depth cap for each child. */
  readonly maxDepth?: number
  /**
   * Batch token budget: once the summed usage of settled children reaches
   * this, no further work is launched (in-flight children settle normally;
   * unstarted items and pending retries report aborted). Undefined or 0
   * disables. Usage is absent when a child's session is unreadable, so the
   * budget is best-effort, never an exact accounting.
   */
  readonly tokenBudget?: number
  /**
   * Who a continuable child reports settlement to. `parent` (default) keeps
   * the kernel's per-child completion notice, which a synchronous batch
   * tolerates because the tool result is the aggregate. A detached batch uses
   * `caller`: settlement observation is unchanged (the `subagent/end` edge
   * does not depend on delivery) while the fresh children's notices are
   * suppressed, leaving the job's aggregate report as the delivery. Resumed
   * items are unaffected — `sendMessage` carries no delivery policy, so a
   * resumed child keeps the one it was created with (a cold resume
   * materializes with the kernel default `parent`).
   */
  readonly delivery?: 'parent' | 'caller'
  /**
   * Live batch progress, for a caller that renders it somewhere other than the
   * tool result (a background job's progress line and observer stream).
   * Optional and advisory: a throwing consumer must never break the batch, so
   * events are emitted inside a guard.
   */
  readonly onProgress?: (event: SwarmProgressEvent) => void
}

/** One observable batch step. Items settle once; `item-started` may precede a retry. */
export type SwarmProgressEvent =
  | { readonly type: 'item-started', readonly index: number, readonly item: string }
  | { readonly type: 'item-settled', readonly outcome: SwarmItemOutcome }

/** Join a child result's text blocks into one string. */
function textOf(blocks: readonly ContentBlock[]): string {
  return blocks
    .filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text)
    .join('')
}

/** The structured failure record recovered from a child session's `turn/end`. */
interface ChildTurnFailure {
  readonly message: string
  readonly code?: string
}

/**
 * Minimal structural slice of a live child session.
 *
 * `snapshotEvents` is the kernel's own synchronous history reader, and it is
 * DEPRECATED: arbitrary position/range reads are off the storage direction
 * (`.agents/notes/implemented/architecture/2026-09-09-deprecate-synchronous-session-event-reads.md`),
 * and new calls are prohibited. The single call left in this file predates that
 * note and survives for a reason the official surfaces do not cover: the seam
 * reports a failure TEXT (`SubagentResult.diagnostic`, preferred below) but no
 * failure CODE, and the code is what separates a retryable transport failure
 * from a content failure. Declared optional on purpose — a kernel that drops
 * the reader degrades to "no detail" instead of throwing inside a settle path.
 */
interface ChildSessionSlice {
  snapshotEvents?: () => ReadonlyArray<{ type: string, data: unknown }>
}

/** One child's event log, or undefined when that reader is not available. */
function childEvents(session: ChildSessionSlice | undefined): ReadonlyArray<{ type: string, data: unknown }> | undefined {
  return typeof session?.snapshotEvents === 'function' ? session.snapshotEvents() : undefined
}

/**
 * Recover the child's own failure record from its session log. A child whose
 * turn ended in `error` carries the full provider failure in its `turn/end`
 * event, while the seam's result surface only says `stopReason: 'error'`
 * with no diagnostic — surfacing the real message is what makes a failed
 * batch actionable instead of a bare "run failed".
 */
function childTurnFailure(session: ChildSessionSlice | undefined): ChildTurnFailure | undefined {
  const events = childEvents(session)
  if (events === undefined) return undefined
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (event.type !== 'turn/end') continue
    const reason = (event.data as { reason?: { kind?: string; error?: { message?: string; code?: string } } }).reason
    if (reason?.kind === 'error' && reason.error !== undefined) {
      return { message: reason.error.message ?? 'unknown error', ...(reason.error.code === undefined ? {} : { code: reason.error.code }) }
    }
    return undefined
  }
  return undefined
}

/** Provider-reported token buckets, as the kernel's `tokenUsage` unit folds them. */
interface UsageTotals {
  readonly uncachedInputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
}

/** The slice of `ctx.sessionProjections` this file reads. */
interface SessionProjectionsService {
  stateOf(session: unknown, key: 'tokenUsage'): { readonly totals?: Partial<UsageTotals> } | undefined
}

const ZERO_USAGE: UsageTotals = { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }

/**
 * Read one child's cumulative provider usage from the kernel's own `tokenUsage`
 * projection rather than re-scanning its event log.
 *
 * The projection is registered by the `token-meter` row of the base bundle
 * (`@deepseek-ai/dsh-base/cordis.patch.yml`), so it exists in every base-backed
 * profile. A profile that omits the row answers `undefined` — `stateOf` reports
 * an unregistered key, it does not throw — and the batch then reports no
 * numbers instead of reading history for them. Folding is also what makes the
 * number right under retries: a superseded attempt's sample is replaced, where
 * summing `assistant/message` events counted it twice.
 */
function childUsageTotals(ctx: Context, session: ChildSessionSlice | undefined): UsageTotals | undefined {
  if (session === undefined) return undefined
  // `ctx.get` is typed `any` (the context map carries no `sessionProjections`
  // row for this plugin), so the slice is stated here rather than blind-cast.
  const projections = ctx.get('sessionProjections') as SessionProjectionsService | undefined
  const totals = projections?.stateOf(session, 'tokenUsage')?.totals
  if (totals === undefined) return undefined
  return {
    uncachedInputTokens: totals.uncachedInputTokens ?? 0,
    outputTokens: totals.outputTokens ?? 0,
    cacheReadTokens: totals.cacheReadTokens ?? 0,
    cacheWriteTokens: totals.cacheWriteTokens ?? 0,
  }
}

/**
 * This batch's usage: the child's totals minus the epochs an earlier batch
 * already accounted. `baseline` is captured when a resumed child's follow-up is
 * accepted, and is undefined for a fresh child, whose session starts empty.
 * Undefined when the projection is unavailable or the delta is all zero — "no
 * numbers" rather than a row of zeroes the caller would read as an answer.
 */
function childUsage(ctx: Context, session: ChildSessionSlice | undefined, baseline: UsageTotals | undefined): TokenUsage | undefined {
  const totals = childUsageTotals(ctx, session)
  if (totals === undefined) return undefined
  const base = baseline ?? ZERO_USAGE
  const inputTokens = totals.uncachedInputTokens - base.uncachedInputTokens
  const outputTokens = totals.outputTokens - base.outputTokens
  const cacheReadTokens = totals.cacheReadTokens - base.cacheReadTokens
  const cacheWriteTokens = totals.cacheWriteTokens - base.cacheWriteTokens
  if (inputTokens === 0 && outputTokens === 0 && cacheReadTokens === 0 && cacheWriteTokens === 0) return undefined
  return {
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
    ...cacheReadTokens === 0 ? {} : { cacheReadTokens },
    ...cacheWriteTokens === 0 ? {} : { cacheWriteTokens },
  }
}

/** Total token count of one usage record (provider total preferred). */
function usageTotal(usage: TokenUsage): number {
  return usage.totalTokens ?? usage.inputTokens + usage.outputTokens
}

/**
 * Resolve a live child agent's session slice. Returns undefined when the
 * child already cold-unloaded (a settled continuable child may leave the
 * in-process registry) or the read cannot be served at all (service
 * resolution failure); callers degrade to "no detail, no accounting".
 */
function liveChildSession(ctx: Context, childId: string): ChildSessionSlice | undefined {
  try {
    const agent = ctx.agents.get(SessionId(childId))
    if (agent === undefined) return undefined
    return agent.session as unknown as ChildSessionSlice | undefined
  } catch {
    // Metrics only — a resolve failure here must never flip a settled item
    // to failed; the terminal outcome rides the `subagent/end` event.
    return undefined
  }
}

/** Classify a settled failure: transport and capacity both feed throttling. */
function classifySettle(stopReason: SubagentResult['stopReason'], code: string | undefined): SwarmFailureKind {
  if (code !== undefined) {
    if (code === ACTIVATION_LIMIT_CODE) return 'capacity'
    return TRANSPORT_FAILURE_CODES.has(code) ? 'transport' : 'content'
  }
  // No code recoverable: `max-tokens`/`refusal` are content by definition; a
  // bare `error` keeps the legacy assumption (treat as transient transport)
  // so a session we cannot read degrades to the pre-classification behavior.
  return stopReason === 'error' ? 'transport' : 'content'
}

/** Classify a launch-phase rejection (start/sendMessage threw). */
function classifyLaunchError(error: unknown): SwarmFailureKind {
  const code = (error as { code?: unknown }).code
  if (typeof code !== 'string') return 'structural'
  if (code === ACTIVATION_LIMIT_CODE) return 'capacity'
  return TRANSPORT_FAILURE_CODES.has(code) ? 'transport' : 'structural'
}

/** Whether a failed outcome qualifies for the automatic retry lane. */
function isRetryable(outcome: SwarmItemOutcome): boolean {
  return outcome.failureKind === 'transport'
    && (outcome.failureCode === undefined || RETRYABLE_FAILURE_CODES.has(outcome.failureCode))
}

/** Render a non-completed one-shot stop reason with every failure detail available. */
function failureDetail(result: SubagentResult, session: ChildSessionSlice | undefined): string {
  const parts = [`stop reason: ${String(result.stopReason)}`]
  if (result.diagnostic !== undefined) parts.push(`diagnostic: ${result.diagnostic}`)
  const failure = childTurnFailure(session)
  if (failure !== undefined) {
    parts.push(`error: ${failure.message}${failure.code === undefined ? '' : ` [${failure.code}]`}`)
  }
  const partial = textOf(result.output)
  if (partial.length > 0) parts.push(`partial output: ${partial.slice(0, 400)}`)
  return parts.join('; ')
}

/** Render a non-completed continuable terminal with every failure detail available. */
function continuableFailure(stopReason: SubagentResult['stopReason'], output: readonly ContentBlock[] | undefined, failure: ChildTurnFailure | undefined): string {
  const parts = [`stop reason: ${String(stopReason)}`]
  if (failure !== undefined) {
    parts.push(`error: ${failure.message}${failure.code === undefined ? '' : ` [${failure.code}]`}`)
  }
  const partial = output === undefined ? '' : textOf(output)
  if (partial.length > 0) parts.push(`partial output: ${partial.slice(0, 400)}`)
  return parts.join('; ')
}

/**
 * Truncate one item's output to the configured limit, marking the cut so the
 * model knows the text was shortened rather than silently losing the tail.
 */
function truncate(text: string, limit: number): string {
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}\n...[truncated ${text.length - limit} characters]`
}

/** A child label: batch label plus a bounded item preview, for display surfaces. */
function childLabel(label: string, item: string): string {
  const preview = item.length > 60 ? `${item.slice(0, 57)}...` : item
  return `${label}: ${preview}`
}

/** Sleep that an aborted signal cuts short. */
function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || ms <= 0) { resolve(); return }
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve() }, ms)
    const onAbort = (): void => { clearTimeout(timer); resolve() }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Launch pacing: consecutive child starts are spaced at least `staggerMs`
 * apart no matter which worker starts them. Unlike an absolute index-based
 * offset, a worker that becomes free early waits only for the next open
 * slot — a late task is never penalized by its position in the batch.
 *
 * The interval is adjustable at runtime: adaptive scheduling stretches it
 * after item failures and eases it back as the pool recovers.
 */
class LaunchClock {
  private nextAt = 0
  private staggerMs: number

  constructor(readonly baseStaggerMs: number) {
    this.staggerMs = baseStaggerMs
  }

  get stagger(): number {
    return this.staggerMs
  }

  setStagger(ms: number): void {
    this.staggerMs = ms
  }

  /**
   * Reserve the next launch slot and wait until it opens. The slot is
   * claimed synchronously, so concurrent workers always get distinct slots.
   * @returns whether the launch may proceed (false when the batch aborted).
   */
  async waitTurn(signal: AbortSignal): Promise<boolean> {
    if (this.staggerMs <= 0) return !signal.aborted
    const now = Date.now()
    const at = Math.max(now, this.nextAt)
    this.nextAt = at + this.staggerMs
    if (at > now) await delay(at - now, signal)
    return !signal.aborted
  }
}

/** Completed items between adaptive pool growth steps. */
const ADAPTIVE_GROW_STREAK = 4

/** Ceiling for the adaptive launch-stretch backoff. */
const ADAPTIVE_STAGGER_CAP_MS = 30_000

/**
 * Delay before a capacity-rejected item is offered to the pool again, and the
 * ceiling that delay grows to. The rejection means every slot was taken, so the
 * batch waits for a resident child to settle instead of spinning. Kept well
 * under the item-retry delay: this waits for a slot to free, not for an outage
 * to pass.
 */
const CAPACITY_REQUEUE_DELAY_MS = 500
const CAPACITY_REQUEUE_DELAY_CAP_MS = 5_000

/**
 * How many times one item may be re-queued against the kernel's live-child
 * limit before the batch reports it. The limit is shared with the model's own
 * delegations, so an item can legitimately outlast several waves while the
 * gate shrinks toward the capacity actually available; the bound exists so a
 * permanently saturated pool degrades to an honest per-item capacity failure
 * instead of an unbounded wait.
 */
const MAX_CAPACITY_REQUEUES = 20

/**
 * Follow-up message that revives an error-settled child for an automatic
 * retry. The child's session is intact, so this tells it to resume from the
 * interruption point instead of redoing finished work.
 */
const RETRY_PROMPT
  = 'Your previous turn ended with a transient error (most likely a network or provider interruption). '
  + 'Continue the task from where you left off and complete it. Do not restart from scratch.'

/** How often an idle worker re-checks for due retries or batch drain. */
const WORKER_IDLE_POLL_MS = 250

/**
 * Live-concurrency throttle for adaptive batches. Workers block in
 * `acquire()` while the number of in-flight children is at the current
 * limit; every item settlement feeds back:
 *
 *   - failed  → the limit halves (floor 1) immediately, and the learned
 *     ceiling drops just below the level that failed, so one gateway
 *     meltdown neither takes down the whole pool nor gets retried at the
 *     same level;
 *   - completed → after a streak of clean completions the limit grows by
 *     one toward the learned ceiling; once there, further streaks PROBE one
 *     level beyond it (up to `exploreCeiling`), so a batch can discover
 *     headroom above the configured steady-state instead of trusting the
 *     deployment default forever.
 *
 * Disabled (static batches) the limit is pinned to the requested size and
 * feedback is a no-op, which is exactly the legacy behavior.
 */
export class AdaptiveGate {
  private active = 0
  private streak = 0
  private limit: number
  /** Learned ceiling: init to the configured cap, lowered by transport failures. */
  private cap: number
  private peakActive = 0
  private readonly waiters = new Set<() => void>()
  /** Mutable: a probe failure lowers the exploration bound for this batch. */
  private exploreBound: number
  /** The configured cap, remembered so probe failures are distinguishable. */
  private readonly configuredCeiling: number

  constructor(
    requestedLimit: number,
    ceiling: number,
    private readonly enabled: boolean,
    /** Hard growth bound for exploration beyond the learned ceiling. */
    exploreCeiling: number = ceiling,
  ) {
    this.configuredCeiling = Math.max(1, ceiling)
    this.cap = this.configuredCeiling
    this.exploreBound = Math.max(this.cap, exploreCeiling)
    this.limit = Math.max(1, Math.min(requestedLimit, this.cap))
  }

  /** Highest simultaneous in-flight children observed so far. */
  get peak(): number {
    return this.peakActive
  }

  /** Children currently in flight (claimed but not yet settled). */
  get activeCount(): number {
    return this.active
  }

  /** The ceiling the pool currently grows toward (learned, may move down). */
  get learnedCeiling(): number {
    return this.cap
  }

  /**
   * Wait for a launch slot under the current limit.
   * @returns whether the launch may proceed (false when the batch aborted).
   */
  async acquire(signal: AbortSignal): Promise<boolean> {
    while (this.active >= this.limit) {
      if (signal.aborted) return false
      await new Promise<void>((resolve) => {
        const done = (): void => {
          this.waiters.delete(done)
          signal.removeEventListener('abort', done)
          resolve()
        }
        this.waiters.add(done)
        signal.addEventListener('abort', done, { once: true })
      })
      if (signal.aborted) return false
    }
    this.active += 1
    this.peakActive = Math.max(this.peakActive, this.active)
    return true
  }

  /** Free one launch slot and wake a waiting worker, if any. */
  release(): void {
    this.active = Math.max(0, this.active - 1)
    const next = this.waiters.values().next()
    if (!next.done) next.value()
  }

  /**
   * Feed one capacity rejection back into the limit.
   *
   * Unlike a transport failure, this says nothing about the deployment's
   * sustainable rate: the kernel's live-child pool is shared with the model's
   * own delegations, so the wall moves as unrelated children settle. Shrink
   * the live limit now — the batch must stop asking for more than it can get —
   * but leave the learned ceiling and the exploration bound alone, so the
   * clean-streak growth can re-probe once slots free.
   * @returns whether the limit actually shrank, for launch pacing.
   */
  noteCapacity(): 'shrunk' | undefined {
    if (!this.enabled) return undefined
    this.streak = 0
    const shrunken = Math.max(1, Math.floor(this.limit / 2))
    if (shrunken < this.limit) {
      this.limit = shrunken
      return 'shrunk'
    }
    return undefined
  }

  /**
   * Feed one item settlement back into the limit.
   * @returns the adjustment made (`shrunk`/`grew`) so the caller can steer
   *   launch pacing in step, or undefined when nothing changed.
   */
  noteSettled(status: SwarmItemStatus): 'shrunk' | 'grew' | undefined {
    if (!this.enabled) return undefined
    if (status === 'failed') {
      this.streak = 0
      // Learn: the level that just failed is above the sustainable rate. A
      // failure while PROBING above the configured cap also lowers the
      // exploration bound, so the batch stops rediscovering the same wall.
      if (this.limit > this.configuredCeiling) {
        this.exploreBound = Math.max(this.cap, Math.min(this.exploreBound, this.limit - 1))
      }
      this.cap = Math.max(1, Math.min(this.cap, this.limit - 1))
      const shrunken = Math.max(1, Math.floor(this.limit / 2))
      if (shrunken < this.limit) {
        this.limit = shrunken
        return 'shrunk'
      }
      return undefined
    }
    if (status === 'completed') {
      this.streak += 1
      if (this.streak >= ADAPTIVE_GROW_STREAK) {
        this.streak = 0
        // Grow toward the learned ceiling; at the ceiling, probe one level
        // beyond it up to the exploration bound (a probe failure pulls that
        // bound down, so the wall is remembered for the rest of the batch).
        if (this.limit < this.cap || this.limit < this.exploreBound) {
          this.limit += 1
          return 'grew'
        }
      }
    }
    return undefined
  }
}

/** Terminal record reconstructed from one `subagent/end` lifecycle event. */
interface ContinuableTerminal {
  readonly stopReason: SubagentResult['stopReason']
  readonly output?: readonly ContentBlock[]
}

/** Batch-scoped settlement observation over the `subagent/end` lifecycle event. */
interface SettlementWatch {
  /** Await one child's next settlement (resolves immediately if already settled). */
  wait(childId: string): Promise<ContinuableTerminal>
  /** Release the listener and the abort hook once the batch drained. */
  dispose(): void
}

/**
 * Observe continuable children settling through `subagent/end`. One listener
 * feeds the whole batch: a settle with no registered waiter is recorded
 * (keyed by child id) so a child that settles in the gap between its launch
 * resolving and the caller registering the wait is still found; a settle with
 * a waiter resolves it directly. Each terminal is consumed exactly once —
 * a retried child's second epoch waits for its own `subagent/end`, never
 * observes the first epoch's terminal.
 *
 * On batch abort every tracked child is interrupted (best-effort stop) and
 * every pending waiter is released immediately — the batch terminates on its
 * own signal, never on interrupt timing.
 */
function watchSettlements(ctx: Context, parent: Agent, signal: AbortSignal): SettlementWatch {
  const terminals = new Map<string, ContinuableTerminal>()
  const waiters = new Map<string, ((terminal: ContinuableTerminal) => void)>()
  const tracked = new Set<string>()
  const offListener = ctx.on('subagent/end', (info: SubagentRunEndInfo) => {
    const terminal: ContinuableTerminal = {
      stopReason: info.stopReason,
      ...info.lastAssistantMessage === undefined ? {} : { output: info.lastAssistantMessage },
    }
    const resolve = waiters.get(String(info.id))
    if (resolve !== undefined) {
      // A waiter takes the terminal directly; storing it too would hand this
      // epoch's settle to the NEXT wait on the same child (a retry epoch must
      // never observe its predecessor's terminal).
      waiters.delete(String(info.id))
      resolve(terminal)
    } else {
      // No waiter yet (the settle raced ahead of the launch resolution):
      // record it so the first wait on this child finds it.
      terminals.set(String(info.id), terminal)
    }
  })
  const onAbort = (): void => {
    for (const childId of tracked) {
      // Best-effort stop of the child's current turn; settled or absent
      // targets are an accepted no-op.
      ctx.subagents.interrupt(SessionId(childId), { kind: 'ancestor', agent: parent })
    }
    const aborted: ContinuableTerminal = { stopReason: 'aborted' }
    for (const resolve of waiters.values()) resolve(aborted)
    waiters.clear()
  }
  signal.addEventListener('abort', onAbort, { once: true })
  return {
    wait(childId: string): Promise<ContinuableTerminal> {
      tracked.add(childId)
      const prior = terminals.get(childId)
      if (prior !== undefined) {
        // Consume-on-read: each terminal belongs to exactly one epoch's wait,
        // so a retry epoch on the same child never sees its predecessor's.
        terminals.delete(childId)
        return Promise.resolve(prior)
      }
      return new Promise((resolve) => { waiters.set(childId, resolve) })
    },
    dispose(): void {
      offListener()
      signal.removeEventListener('abort', onAbort)
    },
  }
}

/**
 * Run one task as a continuable child and settle it into an outcome. Fresh
 * tasks start a new durable child; resume tasks deliver a follow-up to an
 * existing one (cold-resuming its persisted session). Never throws: every
 * failure path lands in the item's status.
 *
 * Metrics: the attempt's wall time always lands on the outcome. Token usage
 * comes from the child's `tokenUsage` projection and the failure record from
 * its event log — both only while the child is still live (a settled child may
 * cold-unload, and the outcome then carries neither).
 */
async function runContinuableTask(
  ctx: Context,
  options: SwarmBatchOptions,
  watch: SettlementWatch,
  clock: LaunchClock,
  task: SwarmTask,
): Promise<SwarmItemOutcome> {
  const startedAt = Date.now()
  try {
    // Pace child starts so a batch does not hit a rate-limited account as
    // one instantaneous burst.
    if (!(await clock.waitTurn(options.signal))) {
      return { index: task.index, item: task.item, status: 'aborted' }
    }
    let childId: string
    // Usage baseline: the child's cumulative totals BEFORE this batch's
    // follow-up carry the epochs a previous batch already accounted. Read AFTER
    // sendMessage resolves — cold-resuming loads the persisted session, so the
    // projection cell is live by then (the accepted follow-up reports no usage
    // of its own yet). A projection that is not registered leaves the baseline
    // undefined, which reads as "no previous epochs" and overcounts them —
    // documented best-effort, unchanged from the event-index watermark this
    // replaced. Fresh children start from zero either way.
    let usageBaseline: UsageTotals | undefined
    let childName: string | undefined
    if (task.resumeChildId !== undefined) {
      // rc.1 renamed followup → sendMessage (and dropped the explicit source
      // option: the coordinator-relay provenance is now implicit to the seam).
      await ctx.subagents.sendMessage(
        options.parent,
        SessionId(task.resumeChildId),
        [{ type: 'text', text: task.prompt }],
        { signal: options.signal },
      )
      childId = task.resumeChildId
      childName = task.knownName
      usageBaseline = childUsageTotals(ctx, liveChildSession(ctx, childId))
    } else {
      const started = await ctx.subagents.startActivation({
        provider: options.provider,
        label: childLabel(options.label, task.item),
        prompt: [{ type: 'text', text: task.prompt }],
        parent: options.parent,
        ...options.agentOptions !== undefined ? { agentOptions: options.agentOptions } : {},
        ...options.agentPreset !== undefined ? { agentPreset: options.agentPreset } : {},
        ...options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {},
        signal: options.signal,
        // Parent delivery, unchanged from the pre-0.2.1 continuable shape: the
        // kernel injects each child's settlement message into the delegating
        // turn, and the batch's own aggregate is the tool's result. A detached
        // batch passes `caller` instead: those per-child notices would arrive
        // long after the tool call returned, and the job's aggregate report is
        // what arrives there instead. Resumed children keep their own delivery
        // (`sendMessage` carries no policy), so only fresh ones are silenced.
        delivery: options.delivery ?? 'parent',
      })
      childId = String(started.childId)
      // The kernel returns the child's model-facing name with the activation;
      // the batch report carries it so a report and `list_agents` agree.
      childName = started.name
    }
    if (options.signal.aborted) {
      // The launch raced the batch abort and won: the abort sweep only knows
      // children it had already tracked, so stop this one directly.
      ctx.subagents.interrupt(SessionId(childId), { kind: 'ancestor', agent: options.parent })
      return {
        index: task.index,
        item: task.item,
        status: 'aborted',
        childId,
        ...childName === undefined ? {} : { name: childName },
        durationMs: Date.now() - startedAt,
      }
    }
    const terminal = await watch.wait(childId)
    const session = liveChildSession(ctx, childId)
    const usage = childUsage(ctx, session, usageBaseline)
    const durationMs = Date.now() - startedAt
    const metrics = {
      childId,
      durationMs,
      ...childName === undefined ? {} : { name: childName },
      ...usage === undefined ? {} : { usage },
    }
    if (terminal.stopReason === 'completed') {
      return {
        index: task.index,
        item: task.item,
        status: 'completed',
        ...metrics,
        output: truncate(textOf(terminal.output ?? []), options.outputLimit),
      }
    }
    if (terminal.stopReason === 'aborted') {
      return { index: task.index, item: task.item, status: 'aborted', ...metrics }
    }
    const failure = childTurnFailure(session)
    return {
      index: task.index,
      item: task.item,
      status: 'failed',
      ...metrics,
      failureKind: classifySettle(terminal.stopReason, failure?.code),
      ...failure?.code === undefined ? {} : { failureCode: failure.code },
      error: continuableFailure(terminal.stopReason, terminal.output, failure),
    }
  } catch (error: unknown) {
    // A launch rejection under an aborted signal is batch cancellation, not an
    // item failure; everything else is attributed to this item alone.
    const aborted = options.signal.aborted
    const code = (error as { code?: unknown }).code
    return {
      index: task.index,
      item: task.item,
      status: aborted ? 'aborted' : 'failed',
      durationMs: Date.now() - startedAt,
      ...aborted ? {} : {
        error: error instanceof Error ? error.message : String(error),
        failureKind: classifyLaunchError(error),
        ...typeof code === 'string' ? { failureCode: code } : {},
      },
      ...task.resumeChildId !== undefined ? { childId: task.resumeChildId } : {},
      // A retried item learned its name before it resumed; keep reporting it
      // rather than losing the identity on the failure path.
      ...task.knownName === undefined ? {} : { name: task.knownName },
    }
  }
}

/**
 * Run one expanded task as a one-shot child and settle it into an outcome.
 * Never throws: every failure path — start rejection, infrastructure fault,
 * non-completed stop reason, disposal failure — lands in the item's status.
 */
async function runOneShotTask(
  ctx: Context,
  options: SwarmBatchOptions,
  clock: LaunchClock,
  task: SwarmTask,
): Promise<SwarmItemOutcome> {
  const startedAt = Date.now()
  let activation: SubagentActivation | undefined
  try {
    if (task.resumeChildId !== undefined) {
      // Only reachable when the provider lost continuable support between the
      // tool's preflight and the batch: refuse rather than silently restart.
      return {
        index: task.index,
        item: task.item,
        status: 'failed',
        failureKind: 'structural',
        error: 'resume entry cannot run: the provider no longer supports continuable children',
      }
    }
    if (!(await clock.waitTurn(options.signal))) {
      return { index: task.index, item: task.item, status: 'aborted' }
    }
    activation = await ctx.subagents.startActivation({
      provider: options.provider,
      label: childLabel(options.label, task.item),
      prompt: [{ type: 'text', text: task.prompt }],
      parent: options.parent,
      ...options.agentOptions !== undefined ? { agentOptions: options.agentOptions } : {},
      ...options.agentPreset !== undefined ? { agentPreset: options.agentPreset } : {},
      ...options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {},
      signal: options.signal,
      // One-shot children report to this tool only: their text is the item's
      // output, and the batch aggregate is the one result the model receives.
      delivery: 'caller',
    })
    const result = await activation.result
    // The activation carries no Agent handle; the child session is resolved by
    // id for the usage and failure detail, exactly as the continuable path does.
    const session = liveChildSession(ctx, String(activation.childId))
    const usage = childUsage(ctx, session, undefined)
    const durationMs = Date.now() - startedAt
    // Guarded: a provider that answers no name must not put `undefined` into the
    // tool value — the kernel's lossless snapshot rejects the whole batch for it.
    const metrics = {
      durationMs,
      childId: String(activation.childId),
      ...activation.name === undefined ? {} : { name: activation.name },
      ...usage === undefined ? {} : { usage },
    }
    if (result.stopReason === 'completed') {
      return { index: task.index, item: task.item, status: 'completed', ...metrics, output: truncate(textOf(result.output), options.outputLimit) }
    }
    if (result.stopReason === 'aborted') {
      return { index: task.index, item: task.item, status: 'aborted', ...metrics }
    }
    const failure = childTurnFailure(session)
    return {
      index: task.index,
      item: task.item,
      status: 'failed',
      ...metrics,
      failureKind: classifySettle(result.stopReason, failure?.code),
      ...failure?.code === undefined ? {} : { failureCode: failure.code },
      error: failureDetail(result, session),
    }
  } catch (error: unknown) {
    // A start rejection under an aborted signal is batch cancellation, not an
    // item failure; everything else is attributed to this item alone.
    const aborted = options.signal.aborted
    const code = (error as { code?: unknown }).code
    return {
      index: task.index,
      item: task.item,
      status: aborted ? 'aborted' : 'failed',
      durationMs: Date.now() - startedAt,
      ...aborted ? {} : {
        error: error instanceof Error ? error.message : String(error),
        failureKind: classifyLaunchError(error),
        ...typeof code === 'string' ? { failureCode: code } : {},
      },
      // The activation may have been created before the failure surfaced.
      ...activation === undefined ? {} : { childId: String(activation.childId) },
      ...activation === undefined ? {} : { name: activation.name },
    }
  } finally {
    if (activation !== undefined) {
      try {
        await activation.dispose()
      } catch (error: unknown) {
        // Disposal failure must not flip an already-settled item outcome; the
        // child's terminal result stays authoritative for the batch report.
        ctx.logger.warn(`swarm item ${task.index} (${task.item}): dispose failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
}

/** How much of each item's output the tool result carries back to the parent. */
export type SwarmOutputMode = 'full' | 'summary' | 'status_only'

/** Per-item output cap under the `summary` mode. */
const SUMMARY_OUTPUT_LIMIT = 500

/**
 * Project item outcomes to the requested verbosity. `status_only` drops the
 * output text entirely — large batches stay readable in the parent context,
 * and the parent drills into a specific child via resume_entries (the
 * childId survives in every mode). `summary` keeps a short head of each
 * output for orientation.
 */
export function projectOutputItems(
  items: readonly SwarmItemOutcome[],
  mode: SwarmOutputMode,
): SwarmItemOutcome[] {
  if (mode === 'full') return [...items]
  return items.map((item) => {
    if (mode === 'status_only') {
      const { output: _output, ...rest } = item
      return rest
    }
    // 'summary' — the schema enum keeps other values from reaching here.
    return item.output === undefined ? item : { ...item, output: truncate(item.output, SUMMARY_OUTPUT_LIMIT) }
  })
}

/**
 * Execute the whole batch through a bounded worker pool. Workers pull task
 * indices from a shared cursor, so a slow child delays only its own worker;
 * the pool drains without head-of-line blocking. Items never started before
 * an abort are reported as `aborted` so the result array is always complete.
 *
 * Adaptive batches run `exploreCeiling` workers behind the gate (the gate,
 * not the worker count, bounds live children), so pool growth after failures
 * — including exploratory growth past the configured ceiling — needs no new
 * workers: a waiting one is woken immediately. Static batches
 * keep the legacy shape: worker count equals the requested pool size and the
 * gate never blocks.
 *
 * On the continuable backend, error-settled items enter a retry queue
 * instead of failing the batch outright: after an exponential backoff the
 * child is followed up with a recovery instruction, continuing from its
 * preserved session context. Provider-level request retries absorb sub-minute
 * gateway hiccups; this turn-level lane absorbs the longer outages that
 * exhaust them, so a flaky provider degrades throughput instead of eating
 * items. A worker only exits when fresh tasks, due retries, and in-flight
 * children are all exhausted.
 */
export async function runSwarmBatch(ctx: Context, options: SwarmBatchOptions): Promise<SwarmBatchOutcome> {
  const batchStartedAt = Date.now()
  const provider = ctx.subagents.getProvider(options.provider)
  const continuable = provider?.continuable === true
  const watch = continuable ? watchSettlements(ctx, options.parent, options.signal) : undefined
  const outcomes: (SwarmItemOutcome | undefined)[] = new Array(options.tasks.length)

  /** Publish one progress event without letting a consumer break the batch. */
  const notify = (event: SwarmProgressEvent): void => {
    try {
      options.onProgress?.(event)
    } catch {
      // A progress sink is an observer, never a participant.
    }
  }

  /**
   * Record one item's terminal outcome and announce it. Every terminal
   * assignment goes through here so the stream and the result cannot disagree
   * about what settled.
   */
  const record = (outcome: SwarmItemOutcome): void => {
    outcomes[outcome.index] = outcome
    notify({ type: 'item-settled', outcome })
  }

  const clock = new LaunchClock(options.startStaggerMs)
  const adaptive = options.adaptive === true
  const ceiling = adaptive
    ? Math.max(options.concurrency, options.maxConcurrency ?? options.concurrency)
    : options.concurrency
  const exploreCeiling = adaptive
    ? Math.max(ceiling, options.exploreCeiling ?? ceiling)
    : ceiling
  const gate = new AdaptiveGate(options.concurrency, ceiling, adaptive, exploreCeiling)
  const maxRetries = Math.max(0, options.itemMaxRetries ?? 0)
  const retryDelayMs = Math.max(0, options.itemRetryDelayMs ?? 15_000)
  const capacityRequeueBaseMs = Math.max(0, options.capacityRequeueDelayMs ?? CAPACITY_REQUEUE_DELAY_MS)
  const capacityRequeueCapMs = Math.max(0, options.capacityRequeueDelayCapMs ?? CAPACITY_REQUEUE_DELAY_CAP_MS)
  const maxCapacityRequeues = Math.max(0, options.maxCapacityRequeues ?? MAX_CAPACITY_REQUEUES)
  const tokenBudget = Math.max(0, options.tokenBudget ?? 0)
  let budgetStop = false
  let usageSeen = false
  let batchInput = 0
  let batchOutput = 0
  let batchTotal = 0
  let cursor = 0
  /** Per-item capacity requeues, so one item cannot spin against the wall forever. */
  const capacityAttempts = new Map<number, number>()
  interface RetryEntry {
    readonly task: SwarmTask
    readonly retries: number
    readonly notBefore: number
  }
  const retryQueue: RetryEntry[] = []

  /**
   * Fold one settled item's accounting into the batch totals and trip the
   * budget stop when the configured token budget is exhausted.
   */
  const accountUsage = (outcome: SwarmItemOutcome): void => {
    if (outcome.usage === undefined) return
    usageSeen = true
    batchInput += outcome.usage.inputTokens
    batchOutput += outcome.usage.outputTokens
    batchTotal += usageTotal(outcome.usage)
    if (tokenBudget > 0 && batchTotal >= tokenBudget && !budgetStop) {
      budgetStop = true
      // Pending retries would spend further tokens on items the budget can no
      // longer finish; their items report aborted with the budget note.
      for (const entry of retryQueue.splice(0)) {
        record({
          index: entry.task.index,
          item: entry.task.item,
          status: 'aborted',
          error: 'batch token budget exhausted during retry backoff',
          // Keep the resume handle: the child session survives, so a later
          // resume_entries call can finish the item once budget allows.
          ...entry.task.resumeChildId === undefined ? {} : { childId: entry.task.resumeChildId },
        })
      }
    }
  }

  /**
   * Claim the next runnable unit. Due retries outrank fresh tasks (they hold
   * batch slots open); a fresh task is taken only when no retry is due, so a
   * long backoff never blocks new work. A tripped token budget stops both
   * lanes: launching more work would spend tokens the budget no longer has.
   */
  const claim = (): { task: SwarmTask, retries: number } | 'wait' | 'done' => {
    if (!budgetStop) {
      const now = Date.now()
      const dueIndex = retryQueue.findIndex(entry => entry.notBefore <= now)
      if (dueIndex >= 0) {
        const [entry] = retryQueue.splice(dueIndex, 1)
        return { task: entry.task, retries: entry.retries }
      }
      if (cursor < options.tasks.length) {
        const task = options.tasks[cursor]
        cursor += 1
        return { task, retries: 0 }
      }
    }
    // No fresh work and nothing due: drain only when nothing can produce more.
    if (retryQueue.length === 0 && gate.activeCount === 0) return 'done'
    return 'wait'
  }

  const worker = async (): Promise<void> => {
    while (!options.signal.aborted) {
      const claimed = claim()
      if (claimed === 'done') return
      if (claimed === 'wait') {
        await delay(WORKER_IDLE_POLL_MS, options.signal)
        continue
      }
      const { task, retries } = claimed
      if (!(await gate.acquire(options.signal))) {
        // Aborted while queued for a slot: the task never started.
        record({ index: task.index, item: task.item, status: 'aborted' })
        return
      }
      if (budgetStop) {
        // The budget tripped while this task waited for a gate slot: it was
        // claimed before the trip but must not launch. Covers fresh claims
        // AND retries already dequeued before accountUsage reaped the queue.
        gate.release()
        record({
          index: task.index,
          item: task.item,
          status: 'aborted',
          error: 'batch token budget exhausted before this item started',
          ...task.resumeChildId === undefined ? {} : { childId: task.resumeChildId },
        })
        continue
      }
      notify({ type: 'item-started', index: task.index, item: task.item })
      let outcome: SwarmItemOutcome
      try {
        outcome = watch !== undefined
          ? await runContinuableTask(ctx, options, watch, clock, task)
          : await runOneShotTask(ctx, options, clock, task)
      } finally {
        gate.release()
      }
      accountUsage(outcome)
      // Capacity backpressure is not the item's failure: the kernel refused the
      // reservation because every live-child slot was already taken (its pool is
      // shared with the model's own delegations, not owned by this batch). Shrink
      // the pool so the batch stops asking for more than the deployment grants,
      // then put the item back in the queue for a later wave. Retrying it
      // immediately would hit the same wall, and charging it to the item retry
      // budget would blame the item for a limit it does not control.
      if (outcome.status === 'failed' && outcome.failureKind === 'capacity' && !budgetStop) {
        const attempts = (capacityAttempts.get(task.index) ?? 0) + 1
        capacityAttempts.set(task.index, attempts)
        if (attempts <= maxCapacityRequeues) {
          retryQueue.push({
            task,
            retries,
            notBefore: Date.now() + Math.min(capacityRequeueBaseMs * attempts, capacityRequeueCapMs),
          })
          // The rejection is real concurrency feedback: shrink the live limit
          // now and let the clean-streak growth re-probe as slots free. The
          // learned ceiling is deliberately left intact (see noteCapacity).
          const adjustment = gate.noteCapacity()
          if (adjustment === 'shrunk') {
            clock.setStagger(Math.min(clock.stagger * 2, ADAPTIVE_STAGGER_CAP_MS))
          }
          continue
        }
        // Patience exhausted: record it as the capacity failure it is, with the
        // bound named so the model can decide to resume later rather than
        // reading it as a task-level defect.
        record({
          ...outcome,
          error: `${outcome.error ?? 'launch rejected'}; still at the kernel's live-child limit after ${maxCapacityRequeues} requeues — resume this item once other children finish`,
        })
        continue
      }
      // An error-settled continuable child is a retry candidate: its session
      // survives the error, so a follow-up continues from where it stopped.
      // Only retryable transport failures qualify — retrying a content
      // failure (refusal, token ceiling, model-side error) or a terminal
      // QUOTA failure replays the same deterministic loss, and retrying into
      // an exhausted budget just burns the retry lane.
      const retryable = outcome.status === 'failed'
        && isRetryable(outcome)
        && watch !== undefined
        && outcome.childId !== undefined
        && retries < maxRetries
        && !budgetStop
      if (retryable) {
        retryQueue.push({
          task: { ...task, resumeChildId: outcome.childId!, knownName: outcome.name, prompt: RETRY_PROMPT },
          retries: retries + 1,
          notBefore: Date.now() + retryDelayMs * 2 ** retries,
        })
        // The transport failure still throttles the batch even though the item
        // will be retried: whatever killed the turn was real load feedback.
        const adjustment = gate.noteSettled('failed')
        if (adjustment === 'shrunk') {
          clock.setStagger(Math.min(clock.stagger * 2, ADAPTIVE_STAGGER_CAP_MS))
        }
        continue
      }
      record(retries > 0 ? { ...outcome, retries } : outcome)
      // Steer launch pacing in step with any pool adjustment: TRANSPORT
      // failures stretch the start interval (eased back on growth), so a
      // struggling gateway gets proportionally gentler traffic, not just fewer
      // streams. Content and structural failures say nothing about gateway
      // health and feed back as plain settlements.
      const adjustment = outcome.status === 'failed' && outcome.failureKind !== 'transport'
        ? undefined
        : gate.noteSettled(outcome.status)
      if (adjustment === 'shrunk') {
        clock.setStagger(Math.min(clock.stagger * 2, ADAPTIVE_STAGGER_CAP_MS))
      } else if (adjustment === 'grew') {
        clock.setStagger(Math.max(clock.baseStaggerMs, Math.floor(clock.stagger / 2)))
      }
    }
  }
  const workers = Array.from(
    // Adaptive batches need workers up to the exploration bound, not the
    // configured ceiling — a probed-open gate slot is useless without a
    // waiting worker to fill it.
    { length: Math.max(1, Math.min(adaptive ? exploreCeiling : ceiling, options.tasks.length)) },
    () => worker(),
  )
  try {
    await Promise.all(workers)
  } finally {
    watch?.dispose()
  }

  const items: SwarmItemOutcome[] = options.tasks.map((task) => {
    const outcome = outcomes[task.index]
    // An absent entry means the pool exited (abort or budget stop) before this
    // task started or while a retry was still pending.
    if (outcome !== undefined) return outcome
    return budgetStop && !options.signal.aborted
      ? { index: task.index, item: task.item, status: 'aborted', error: 'batch token budget exhausted before this item started' }
      : { index: task.index, item: task.item, status: 'aborted' }
  })
  return {
    label: options.label,
    concurrency: options.concurrency,
    ...adaptive ? { peakConcurrency: gate.peak, learnedCeiling: gate.learnedCeiling } : {},
    total: items.length,
    completed: items.filter(item => item.status === 'completed').length,
    failed: items.filter(item => item.status === 'failed').length,
    aborted: items.filter(item => item.status === 'aborted').length,
    durationMs: Date.now() - batchStartedAt,
    ...budgetStop ? { budgetExhausted: true } : {},
    ...usageSeen ? { usage: { inputTokens: batchInput, outputTokens: batchOutput, totalTokens: batchTotal } } : {},
    items,
  }
}
