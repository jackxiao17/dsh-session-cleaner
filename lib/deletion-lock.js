/**
 * Hold DSH's public session-deletion reservation across the complete move.
 *
 * `SessionPersistence.reserveDeletion()` claims the in-process writer and the
 * cross-process file lock. It is the host's own request: no other writer can
 * open one of these Sessions until the reservation is released. The plugin
 * releases every reservation in reverse order, including on rollback paths.
 */

function errorWithCode(message, code, cause) {
  return Object.assign(new Error(message), { code, ...(cause === undefined ? {} : { cause }) });
}

function releaseMethodOf(reservation) {
  if (reservation !== null && typeof reservation === "object") {
    if (typeof reservation.release === "function") return () => reservation.release();
    if (typeof reservation[Symbol.asyncDispose] === "function") return () => reservation[Symbol.asyncDispose]();
  }
  return undefined;
}

/**
 * Reserve every member before running `operation`, then release all of them.
 *
 * @param persistence the Host `sessionPersistence` service.
 * @param sessionIds root and descendants that may be moved.
 * @param operation the guarded mutation.
 * @param options optional release-failure observer.
 */
export async function withSessionDeletionReservations(persistence, sessionIds, operation, options = {}) {
  if (!persistence || typeof persistence.reserveDeletion !== "function") {
    throw errorWithCode("当前 DSH 没有公开的会话删除锁接口，已停止移动会话文件", "unsupported-backend");
  }
  const held = [];
  const releaseAll = async () => {
    for (const item of held.reverse()) {
      try { await item.release(); }
      catch (error) {
        if (typeof options.onReleaseError === "function") options.onReleaseError(item.id, error);
      }
    }
    held.length = 0;
  };
  try {
    for (const id of [...new Set(sessionIds)]) {
      let reservation;
      try {
        reservation = await persistence.reserveDeletion(id);
      } catch (error) {
        if (error?.name === "SessionAlreadyOwnedError") {
          throw errorWithCode("会话正被打开或写入，无法取得删除锁；请关闭会话后重试", "session-active", error);
        }
        if (error?.code === "SESSION_DELETE_UNSUPPORTED") {
          throw errorWithCode("当前会话存储不支持安全删除，已停止移动会话文件", "unsupported-backend", error);
        }
        throw errorWithCode("无法取得会话删除锁，已停止移动会话文件: " + (error?.message ?? String(error)), "lifecycle-check-failed", error);
      }
      const release = releaseMethodOf(reservation);
      if (release === undefined) {
        await releaseAll();
        throw errorWithCode("DSH 返回了无法释放的会话删除锁，已停止操作: " + id, "lifecycle-check-failed");
      }
      held.push({ id, release });
    }
    return await operation([...held].map(item => item.id));
  } finally {
    await releaseAll();
  }
}
