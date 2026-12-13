/**
 * A writable, unpublished Session for the suites — the test-side replacement
 * for the `Session.create` static, which the 0.3.0 line removed.
 *
 * A Session is now constructed from writable Session DATA (`Session.fromData`),
 * and data comes from a `sessionData` provider. The kernel's own test support
 * package carries a memory provider for exactly this, but it is one bundle that
 * imports the whole agent loop, so pulling it in would cost a plugin test tree
 * fourteen peers it has no other use for. This is that provider's `create` half,
 * kept to the two packages a Session needs; `open` is refused because no test
 * here ever reads a stored Session.
 *
 * Shape checked against the kernel's
 * `packages/test-support/agent-loop-testkit/src/session-data.ts` at 0.3.0-rc.1.
 *
 * @module @dsh-app/plugin-rewind/tests/session-fixture
 */
import { Context } from '@deepseek-ai/cordis'
import { checkSessionLog, SessionId } from '@deepseek-ai/dsh-session'
import type { SessionHeader, SessionHeaderMeta } from '@deepseek-ai/dsh-session'
import { appendInheritedSeedMarker, ArraySessionData, SessionDataService } from '@deepseek-ai/dsh-session-data'
import type {
  ReadonlySessionData,
  SessionData,
  SessionDataCreateOptions,
  SessionDataReadOptions,
  SessionDataWriteOptions,
} from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'

/** {@link SessionDataService} whose data never leaves this process. */
class MemorySessionDataService extends SessionDataService {
  protected override createData(header: SessionHeader, options: SessionDataCreateOptions): Promise<SessionData> {
    return Promise.resolve().then(() => {
      const log = checkSessionLog(header.id, header, options.seed, options.inheritedEventCount, 'snapshot')
      if (options.parentSource !== undefined) appendInheritedSeedMarker(log)
      return new ArraySessionData(log, this)
    })
  }

  open(_id: SessionId, _options: SessionDataWriteOptions): Promise<SessionData>
  open(_id: SessionId, _options: SessionDataReadOptions): Promise<ReadonlySessionData>
  open(id: SessionId): Promise<ReadonlySessionData> {
    return Promise.reject(new Error(`no stored session in the test provider: ${String(id)}`))
  }
}

/**
 * A fresh Session over its own in-memory log, carrying no turn and no event.
 *
 * Each call mounts a throwaway provider on its own Context, so two sessions
 * never share state and a test needs no setup of its own. Memory data owns no
 * write handle, so the returned Session keeps accepting synchronous appends.
 *
 * @param id - the Session identity.
 * @param meta - storage fields folded into the header (`cwd`, `createdAt`, …).
 * @returns the writable Session, unpublished and never entered into a Store.
 */
export async function createTestSession(id: string, meta: SessionHeaderMeta = {}): Promise<Session> {
  const ctx = new Context('dsh-app-plugin-rewind-test')
  await ctx.plugin(MemorySessionDataService)
  const data = await ctx.sessionData.create(SessionId(id), meta)
  return Session.fromData(data, { mode: 'create' })
}
