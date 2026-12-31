/**
 * Compatibility boundary for DSH/Cordis internals that have no public API.
 *
 * These accesses are intentionally isolated here so an upstream rename has one
 * place to audit. Callers keep using the public service when it exists; these
 * helpers only cover the narrow gaps that 0.4.0-rc.2 still requires.
 */

const CORDIS_ORIGINAL = Symbol.for("cordis.original");

/** Unwrap Cordis' traceable Proxy without touching a service's public proxy. */
export function unwrapCordisProxy(target) {
  if (target === null || (typeof target !== "object" && typeof target !== "function")) return target;
  try { return target[CORDIS_ORIGINAL] ?? target; } catch { return target; }
}

/**
 * Read the registry-global pin position. Workspace exposes no public reorder API,
 * so restoring an exact pin position still needs this getter.
 */
export function pinnedSessionIndex(registry, sessionId) {
  try {
    const pinned = registry?.pinnedSessionIds;
    if (pinned === undefined || pinned === null) return undefined;
    const index = Array.from(pinned).indexOf(sessionId);
    return index === -1 ? undefined : index;
  } catch { return undefined; }
}

/** Whether a Session id is in the registry-global archive set. */
export function registryArchivesSession(registry, sessionId) {
  try {
    const archived = registry?.archivedSessionIds;
    if (archived !== undefined && archived !== null) return Array.from(archived).includes(sessionId);
    const state = typeof registry?.requireState === "function" ? registry.requireState() : undefined;
    return Array.isArray(state?.archivedSessionIds) && state.archivedSessionIds.includes(sessionId);
  } catch { return false; }
}

/**
 * Serialize a state mutation on the workspace registry's own write queue.
 * Exact archive/pin restoration on older payloads uses this fallback when the
 * public archive/pin methods cannot preserve ordering.
 */
export async function mutateWorkspaceState(registry, mutator) {
  if (!registry || typeof registry.enqueueOperation !== "function"
    || typeof registry.requireState !== "function" || typeof registry.setState !== "function") return false;
  await registry.enqueueOperation(async () => {
    const state = registry.requireState();
    if (state === null || typeof state !== "object" || Array.isArray(state)) return;
    const next = mutator(state);
    if (next !== undefined && next !== state) await registry.setState(next);
  });
  return true;
}

/**
 * Cancel a pending write-behind checkpoint. Projection-cache has no public
 * markClean method; removal through a storage table may otherwise be undone by
 * the live cache's next flush.
 */
export function markProjectionCacheClean(cache, session) {
  if (session === undefined || session === null || typeof cache?.markClean !== "function") return false;
  try { cache.markClean(session); return true; } catch { return false; }
}

/**
 * Access the cache service's own table when the storage-domain table is not
 * reachable. This is a last-resort bridge; the file write remains authoritative.
 */
export function projectionCacheOwnTable(cache) {
  try { return typeof cache?.requireTable === "function" ? cache.requireTable() : undefined; }
  catch { return undefined; }
}
