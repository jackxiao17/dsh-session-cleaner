// dsh-session-cleaner 0.8.2 独立安全回归台：node scripts/verify-safety.mjs
// 维护者工具，不参与插件运行、不进发行包。所有用例共用唯一临时根目录，
// 每个用例再创建独立子目录；无论通过或失败，最外层 finally 都会递归清理。
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const mod = await import(pathToFileURL(join(ROOT, "lib", "index.js")).href);
const TEMP_ROOT = await mkdtemp(join(tmpdir(), "dsh-session-cleaner-safety-"));

const SID = "session-safety-1111-2222-3333-4444-555555555555";
const CHILD = "session-safety-child-0001";
const PROJECT = "--F-safety-demo--";
const CWD = process.platform === "win32" ? "F:\\safety-demo" : "/tmp/dsh-safety-demo";
const ARTIFACT = "session.v4.jsonl";
const SCHEDULE_ID = "schedule-safety-active";
const SCHEDULE_CONFLICT_ID = "schedule-safety-conflict";
const SCHEDULE_UPDATED_AT = "2026-01-01T00:00:00.000Z";

let passed = 0;
let failed = 0;

const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
const cachePath = (fixture, id) => join(fixture.cacheRoot, `${id}.json`);
const sessionDir = (fixture, id) => join(fixture.sessionsRoot, PROJECT, id);
const artifactPath = (fixture, id) => join(sessionDir(fixture, id), ARTIFACT);
const itemPath = (fixture, id) => join(fixture.home, "dsh-session-cleaner", "trash", "items", id);
const metaPath = (fixture, id) => join(fixture.home, "dsh-session-cleaner", "trash", "meta", `${id}.json`);

async function readIfPresent(path) {
  try { return await readFile(path, "utf8"); }
  catch (error) { if (error?.code === "ENOENT") return undefined; throw error; }
}

function makeHeader(id, extra = {}) {
  return {
    type: "session",
    version: 4,
    id,
    createdAt: 1,
    cwd: CWD,
    isSeeded: false,
    delegationDepth: 0,
    ...extra
  };
}

function makeSnapshot(fixture, id, location) {
  const entry = fixture.sessions.get(id);
  return {
    header: clone(entry.header),
    formatStatus: "current",
    revision: `safety-revision-${id}`,
    sizeBytes: Buffer.byteLength(entry.content),
    ...(location === undefined ? {} : { location: clone(location) })
  };
}

async function createFixture() {
  const home = await mkdtemp(join(TEMP_ROOT, "case-"));
  const sessionsRoot = join(home, "sessions");
  const cacheRoot = join(home, "storages", "session_projcache", "sessions");
  await mkdir(sessionsRoot, { recursive: true });
  await mkdir(cacheRoot, { recursive: true });
  const fixture = {
    home,
    sessionsRoot,
    cacheRoot,
    sessions: new Map(),
    cacheRows: new Map(),
    cacheContent: new Map()
  };

  const createSession = async (id, header = makeHeader(id), { cache = true } = {}) => {
    const dir = sessionDir(fixture, id);
    const artifact = artifactPath(fixture, id);
    const content = JSON.stringify(header) + "\n"
      + JSON.stringify({ type: "turn/start", time: 2, data: { turn: 1 } }) + "\n";
    await mkdir(dir, { recursive: true });
    await writeFile(artifact, content);
    fixture.sessions.set(id, { id, header, dir, artifact, content });
    if (cache) {
      const row = JSON.stringify({
        version: 7,
        record: {
          identity: { formatVersion: 4, createdAt: header.createdAt, cwd: header.cwd, isSeeded: false },
          rows: { title: { ver: 1, seq: 2, val: `安全回归 ${id}` } }
        }
      });
      await writeFile(cachePath(fixture, id), row);
      fixture.cacheRows.set(id, { identity: { formatVersion: 4 } });
      fixture.cacheContent.set(id, row);
    }
    return fixture.sessions.get(id);
  };

  fixture.createSession = createSession;
  await createSession(SID);
  return fixture;
}

function makeHost(fixture, options = {}) {
  const calls = {
    cancel: [],
    scopeDispose: [],
    agentStoreDelete: [],
    sessionFlush: [],
    sessionDetach: [],
    cacheMarkClean: [],
    cacheDelete: [],
    cachePut: [],
    workspaceDetach: [],
    workspaceInsert: [],
    workspaceArchive: [],
    workspaceUnarchive: [],
    persistenceStat: [],
    jobsList: [],
    terminalsHasOwnerActivity: [],
    forceDispose: [],
    subagentList: [],
    subagentDrain: [],
    subagentRoot: [],
    subagentCapacity: [],
    deletionReserve: [],
    deletionRelease: [],
    cacheWrite: [],
    lifecycle: [],
    stopSessionTasks: [],
    scheduleDelete: [],
    scheduleEdit: [],
    events: []
  };
  const liveAgents = new Map();
  const liveSessions = new Map();
  const slots = [SID];
  const globalState = { archivedSessionIds: [], pinnedSessionIds: [] };
  const schedules = clone(options.schedules ?? []);

  const workspace = {
    id: options.workspaceId ?? "ws-safety",
    ...(options.workspaceV3 === true
      ? { defaultEnvironmentId: "env-safety" }
      : { path: options.workspacePath ?? CWD }),
    get sessionIds() { return [...slots]; },
    async attachSession(id) { if (!slots.includes(id)) slots.unshift(id); },
    async detachSession(id) {
      calls.workspaceDetach.push(id);
      const index = slots.indexOf(id);
      if (index !== -1) slots.splice(index, 1);
      if (options.workspaceDetachError) {
        if (options.blockRollbackParent) {
          const projectDir = dirname(sessionDir(fixture, id));
          await rm(projectDir, { recursive: true, force: true });
          await writeFile(projectDir, "blocked-rollback-parent");
        }
        throw Object.assign(new Error("injected workspace detach failure"), { code: "workspace-detach-failed" });
      }
    },
    async insertSessionBefore(id, before) {
      calls.workspaceInsert.push([id, before]);
      const index = slots.indexOf(id);
      if (index !== -1) slots.splice(index, 1);
      if (before === undefined) slots.push(id);
      else {
        const at = slots.indexOf(before);
        if (at === -1) throw new Error("anchor not found");
        slots.splice(at, 0, id);
      }
    }
  };

  const workspaceRegistry = {
    ...(options.workspaceV3 === true
      ? { environments: { mainDirectory: id => id === "env-safety" ? CWD : undefined } }
      : {}),
    list: () => [workspace],
    get: id => options.workspaceLookupMiss === true ? undefined : (id === workspace.id ? workspace : undefined),
    get archivedSessionIds() { return globalState.archivedSessionIds; },
    get pinnedSessionIds() { return globalState.pinnedSessionIds; },
    async pinSession(id) { if (!globalState.pinnedSessionIds.includes(id)) globalState.pinnedSessionIds.unshift(id); },
    async unpinSession(id) { globalState.pinnedSessionIds = globalState.pinnedSessionIds.filter(value => value !== id); },
    async archiveSession(id, options) {
      calls.workspaceArchive.push([id, clone(options ?? {})]);
      if (!globalState.archivedSessionIds.includes(id)) globalState.archivedSessionIds.push(id);
      globalState.pinnedSessionIds = globalState.pinnedSessionIds.filter(value => value !== id);
    },
    async unarchiveSession(id) {
      calls.workspaceUnarchive.push(id);
      globalState.archivedSessionIds = globalState.archivedSessionIds.filter(value => value !== id);
    },
    async enqueueOperation(operation) { return await operation(); },
    requireState: () => clone(globalState),
    async setState(next) {
      if (Array.isArray(next?.archivedSessionIds)) globalState.archivedSessionIds = [...next.archivedSessionIds];
      if (Array.isArray(next?.pinnedSessionIds)) globalState.pinnedSessionIds = [...next.pinnedSessionIds];
    }
  };

  const agents = {
    get: id => liveAgents.get(id),
    list: () => [...liveAgents.values()],
    async create(options) { return createCapturedHandle(options.sessionId); },
    async resume(options) { return createCapturedHandle(options.resumeSessionId); },
    async createFromData(data) { return createCapturedHandle(data.id); },
    store: {
      delete(id) {
        calls.agentStoreDelete.push(id);
        liveAgents.delete(id);
      }
    }
  };

  const sessions = {
    get: id => liveSessions.get(id),
    list: () => [...liveSessions.values()],
    async flush(session) {
      calls.sessionFlush.push(session?.id);
      return true;
    },
    store: {
      get(id) {
        if (!liveSessions.has(id)) return undefined;
        return {
          detach() {
            calls.sessionDetach.push(id);
            liveSessions.delete(id);
          }
        };
      }
    }
  };

  const cacheTable = {
    async delete(id) {
      calls.cacheDelete.push(id);
      fixture.cacheRows.delete(id);
      fixture.cacheContent.delete(id);
      await rm(cachePath(fixture, id), { force: true });
      return true;
    },
    async put(id, value) {
      calls.cachePut.push(id);
      fixture.cacheRows.set(id, clone(value));
    }
  };

  const storageDomain = {
    get: name => name === "session_projcache" ? { table: () => cacheTable } : undefined
  };

  const sessionProjectionCache = {
    markClean(session) { calls.cacheMarkClean.push(session?.id); },
    ...(options.noCacheWrite ? {} : { async write(session) { calls.cacheWrite.push(session?.id); calls.lifecycle.push(`cache:${session?.id}`); } })
  };

  let scheduleClock = 0;
  const nextUpdatedAt = () => new Date(Date.UTC(2026, 0, 1, 0, 0, ++scheduleClock)).toISOString();
  const ownedBy = (entry, id) => entry?.target?.sessionId === id || entry?.sessionId === id;
  const removeSchedule = id => {
    const index = schedules.findIndex(entry => entry.id === id);
    if (index === -1) return false;
    schedules.splice(index, 1);
    return true;
  };
  const schedule = {
    async catalog() {
      if (options.scheduleCatalogError) throw new Error("injected schedule catalog failure");
      return clone(schedules);
    },
    async list({ active, limit = 50, offset = 0 } = {}) {
      const filtered = schedules.filter(entry => active === undefined || (entry.status === "active") === active);
      const items = clone(filtered.slice(offset, offset + limit));
      return { items, shown: items.length, total: filtered.length, limit, offset };
    },
    async stopSessionTasks(id) {
      calls.stopSessionTasks.push(id);
      for (let index = schedules.length - 1; index >= 0; index--) {
        if (ownedBy(schedules[index], id) && schedules[index].status === "active") schedules.splice(index, 1);
      }
    },
    async edit(request, actorSessionId) {
      const recorded = { request: clone(request), actorSessionId };
      calls.scheduleEdit.push(recorded);
      const row = schedules.find(entry => entry.id === request?.id);
      if (!row) return { id: request?.id, code: "schedule_not_found" };
      if (request.action === "update" && request.id === options.scheduleConflictId) {
        return { id: request.id, code: "schedule_conflict" };
      }
      if (request.action === "delete") {
        if (options.scheduleDeleteError) throw new Error("injected schedule delete failure");
        if (options.scheduleDeleteConflict || (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== row.updatedAt)) {
          return { id: row.id, code: "schedule_conflict" };
        }
        removeSchedule(row.id);
        return { id: row.id, deleted: true };
      }
      if (request.action !== "update") throw new Error("safety harness: unsupported schedule action");
      if (request.expectedUpdatedAt !== undefined && request.expectedUpdatedAt !== row.updatedAt) {
        return { id: row.id, code: "schedule_conflict" };
      }
      if (options.scheduleRejectArchived === true && request.patch?.active === true) {
        const targets = [
          row.target?.sessionId,
          ...(Array.isArray(row.involvedSessionIds) ? row.involvedSessionIds : [])
        ].filter(id => typeof id === "string");
        if (targets.some(id => globalState.archivedSessionIds.includes(id))) {
          return { id: row.id, code: "invalid_rule", error: "session is archived" };
        }
      }
      Object.assign(row, clone(request.patch ?? {}));
      if (row.active === false) row.status = "paused";
      else if (row.active === true) row.status = "active";
      delete row.active;
      row.updatedAt = nextUpdatedAt();
      if (request.patch?.active === false && typeof options.afterSchedulePause === "function") {
        await options.afterSchedulePause(request, row, fixture);
      }
      return clone(row);
    },
    async delete({ sessionId, id }) {
      calls.scheduleDelete.push([sessionId, id]);
      const row = schedules.find(entry => entry.id === id);
      if (!row || !ownedBy(row, sessionId)) return { id, deleted: false, code: "schedule_not_found" };
      removeSchedule(id);
      return { id, deleted: true };
    }
  };

  const sessionPersistence = options.noPersistence ? undefined : {
    ...(options.defaultJsonlPersistenceId === true
      ? { persistenceId: JSON.stringify(["jsonl", fixture.sessionsRoot]) }
      : options.persistenceId !== undefined ? { persistenceId: options.persistenceId } : {}),
    capabilities() { return { delete: options.noDeleteCapability === true ? false : true }; },
    ...(options.noReserveDeletion === true ? {} : {
      async reserveDeletion(id) {
        calls.deletionReserve.push(id);
        if (options.reserveDeletionError) throw options.reserveDeletionError;
        // DSH's JSONL backend refuses a deletion reservation while the same
        // Session has a live writer. Model that real ownership conflict so a
        // live Agent/Session cannot be mistaken for a generic lock failure
        // before the force-delete decision is made.
        if (liveAgents.has(id) || liveSessions.has(id)) {
          throw Object.assign(new Error("already owned by a live writer"), { name: "SessionAlreadyOwnedError" });
        }
        return {
          async release() {
            calls.deletionRelease.push(id);
            if (options.releaseDeletionError) throw options.releaseDeletionError;
          }
        };
      }
    }),
    async stat(id) {
      calls.persistenceStat.push(id);
      if (Object.hasOwn(options, "snapshot")) {
        return typeof options.snapshot === "function" ? options.snapshot(id, fixture) : clone(options.snapshot);
      }
      const entry = fixture.sessions.get(id);
      if (!entry) return undefined;
      return makeSnapshot(fixture, id, { kind: "jsonl", path: entry.artifact });
    }
  };

  const jobs = options.noJobs ? undefined : {
    async list(sessionId) {
      calls.jobsList.push(sessionId);
      if (options.jobsError) throw new Error("injected jobs list failure");
      return clone(options.jobs ?? []);
    }
  };

  const terminals = options.noTerminals ? undefined : {
    hasOwnerActivity(owner) {
      calls.terminalsHasOwnerActivity.push(owner);
      if (options.terminalsError) throw new Error("injected terminal activity failure");
      return options.terminalActivity === true
        || (options.terminalActivityAfterDispose === true && calls.forceDispose.includes(owner?.id));
    }
  };

  const createCapturedHandle = (id) => {
    const session = { id, header: makeHeader(id) };
    const agent = {
      id,
      session,
      cancel(cause) { calls.cancel.push({ id, cause: clone(cause) }); },
      scope: { async dispose() { calls.scopeDispose.push(id); } }
    };
    liveAgents.set(id, agent);
    liveSessions.set(id, session);
    return {
      agent,
      async dispose() {
        calls.forceDispose.push(id);
        calls.lifecycle.push(`dispose:${id}`);
        if (options.forceDisposeError) throw new Error("injected official dispose failure");
        if (options.forceDisposeStillLive !== true) {
          liveAgents.delete(id);
          liveSessions.delete(id);
        }
      }
    };
  };
  const agentLoop = options.legacyAgentLoop === false ? {} : {
    async createAgent({ sessionId }) { return createCapturedHandle(sessionId); },
    async resume({ resumeSessionId }) { return createCapturedHandle(resumeSessionId); },
    async createFromData(_ownerCtx, data) { return createCapturedHandle(data.id); }
  };
  const subagents = options.noSubagents ? undefined : {
    async listDescendants(id) {
      calls.subagentList.push(id);
      if (options.subagentListError) throw new Error("injected subagent list failure");
      return clone(options.subagentDescendants ?? []);
    },
    rootOf(agent) {
      calls.subagentRoot.push(agent);
      return options.subagentRoot ?? agent;
    },
    ...(options.noCapacityOf === true ? {} : {
      capacityOf(agent) {
        calls.subagentCapacity.push(agent);
        return options.subagentCapacity ?? { running: 0, limit: 10 };
      }
    }),
    async drainDescendants(parents) {
      calls.subagentDrain.push(parents.map(agent => agent.id));
      calls.lifecycle.push(`drain:${parents.map(agent => agent.id).join(",")}`);
      if (options.subagentDrainError) throw new Error("injected subagent drain failure");
      if (typeof options.afterSubagentDrain === "function") await options.afterSubagentDrain(parents, fixture);
    }
  };

  const routes = [];
  const disposers = [];
  const listeners = new Map();
  const services = {
    dshHomePath: sub => sub === "sessions" ? (options.sessionsRoot ?? fixture.sessionsRoot) : join(fixture.home, sub),
    workspaceRegistry,
    storageDomain,
    sessionProjectionCache,
    schedule,
    sessions,
    agents,
    agentLoop,
    jobs,
    terminals,
    sessionPersistence,
    subagents,
    connection: {
      admit: () => options.connectionRejection === undefined ? { peer: {} } : { rejection: options.connectionRejection }
    }
  };
  const ctx = {
    logger: { info() {}, warn() {}, error() {} },
    get: name => services[name],
    effect(fn) {
      const disposer = fn();
      if (typeof disposer === "function") disposers.push(disposer);
      return disposer;
    },
    on(name, fn) {
      const list = listeners.get(name) ?? new Set();
      list.add(fn);
      listeners.set(name, list);
      return () => list.delete(fn);
    },
    emit(name, payload) {
      calls.events.push({ name, payload });
      for (const fn of [...(listeners.get(name) ?? [])]) fn(payload);
    },
    webServer: {
      register(route) {
        routes.push(route);
        return () => {};
      }
    }
  };

  return {
    ctx,
    routes,
    calls,
    schedules,
    scheduleService: schedule,
    slots,
    globalState,
    liveAgents,
    liveSessions,
    agents,
    agentLoop,
    workspace,
    dispose() { for (const disposer of disposers.reverse()) disposer(); }
  };
}

function addLiveAgent(host, id = SID) {
  const agent = {
    id,
    cancel(cause) { host.calls.cancel.push({ id, cause: clone(cause) }); },
    scope: {
      async dispose() { host.calls.scopeDispose.push(id); }
    }
  };
  host.liveAgents.set(id, agent);
  return agent;
}

function addLiveSession(host, id = SID, header = makeHeader(id)) {
  const session = { id, header };
  host.liveSessions.set(id, session);
  return session;
}

function openCapturedSession(host, id = SID) {
  if (typeof host.agentLoop?.resume === "function") {
    return host.agentLoop.resume({ resumeSessionId: id });
  }
  return host.agents.resume({ resumeSessionId: id });
}

async function call(host, method, path, body) {
  const route = host.routes.find(candidate => candidate?.kind === "prefix" && candidate.path === "/session-cleaner/api");
  assert.ok(route, "插件应注册 /session-cleaner/api HTTP handler");
  const chunks = body === undefined ? [] : [Buffer.from(JSON.stringify(body))];
  const req = {
    method,
    url: "/session-cleaner/api" + path,
    headers: {},
    async *[Symbol.asyncIterator]() { for (const chunk of chunks) yield chunk; }
  };
  const out = { status: 0, body: undefined };
  const res = {
    writeHead(code) { out.status = code; },
    end(text) { try { out.body = JSON.parse(text); } catch { out.body = text; } }
  };
  await route.handler(req, res);
  return out;
}

async function scenario(options, fn) {
  const fixture = await createFixture();
  const host = makeHost(fixture, options);
  mod.apply(host.ctx);
  try { await fn(fixture, host); }
  finally { host.dispose(); }
}

function expectCondition(problems, condition, message) {
  if (!condition) problems.push(message);
}

async function rejectedWithoutMutationProblems(fixture, host, response, expectedCode, expectedStatus = 409) {
  const problems = [];
  const id = SID;
  const entry = fixture.sessions.get(id);
  expectCondition(problems, response.status === expectedStatus, `期望 HTTP ${expectedStatus}，实际 ${response.status}`);
  expectCondition(problems, response.body?.ok === false, "响应应明确 ok=false");
  if (expectedCode !== undefined) {
    expectCondition(problems, response.body?.code === expectedCode, `期望错误码 ${expectedCode}，实际 ${response.body?.code ?? "<missing>"}`);
  }
  expectCondition(problems, existsSync(entry.dir), "原会话目录被移动或删除了");
  expectCondition(problems, await readIfPresent(entry.artifact) === entry.content, "原会话工件内容发生变化");
  expectCondition(problems, await readIfPresent(cachePath(fixture, id)) === fixture.cacheContent.get(id), "投影缓存被清除或改写");
  expectCondition(problems, !host.calls.cacheDelete.includes(id), "调用了存储域 cache.delete");
  expectCondition(problems, !host.calls.workspaceDetach.includes(id), "调用了 workspace.detachSession");
  expectCondition(problems, !existsSync(itemPath(fixture, id)), "回收站出现了会话目录");
  expectCondition(problems, !existsSync(metaPath(fixture, id)), "回收站出现了会话快照");
  return problems;
}

function assertNoProblems(problems) {
  assert.equal(problems.length, 0, problems.join("；"));
}

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.log(`  ✗ ${name}`);
    console.log(`    → ${error instanceof Error ? error.message : String(error)}`);
  }
}

function activeSchedule(id = SCHEDULE_ID) {
  return {
    id,
    target: { kind: "session", sessionId: SID },
    involvedSessionIds: [SID],
    status: "active",
    kind: "at",
    title: "安全回归定时任务",
    prompt: "保留我",
    scheduledAt: "2099-01-01T00:00:00.000Z",
    updatedAt: SCHEDULE_UPDATED_AT
  };
}

console.log(`dsh-session-cleaner 安全回归台（${mod.name}）`);

try {
  console.log("\n[1] live Agent / live Session 必须 fail closed");
  await test("DSH 0.4.0 workspace v3：无 Workspace.path 时从默认环境记录工作区主目录", () => scenario({ workspaceV3: true }, async (fixture, host) => {
    assert.equal(host.workspace?.path, undefined);
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `冷会话应可删除，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    const meta = JSON.parse(await readFile(metaPath(fixture, SID), "utf8"));
    assert.equal(meta.workspaceId, "ws-safety");
    assert.equal(meta.workspacePath, CWD, "应从默认环境主目录记录 workspacePath");
    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `恢复应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(restored.body.result.attached, true, "应按 workspaceId 挂回原工作区");
    assert.equal(restored.body.result.positionRestored, true, "应恢复原工作区槽位");
  }));
  await test("DSH 0.4.0 workspace v3：workspaceId 查不到时按默认环境主目录兜底挂回", () => scenario({ workspaceV3: true, workspaceLookupMiss: true }, async (fixture, host) => {
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `冷会话应可删除，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `恢复应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(restored.body.result.attached, true, "应按主目录兜底挂回原工作区");
  }));
  await test("live Agent：/trash 返回 409 session-active，且无任何拆除或文件副作用", () => scenario({}, async (fixture, host) => {
    addLiveAgent(host);
    addLiveSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
    expectCondition(problems, response.body?.reason === "live-handle-unavailable", "缺少官方句柄时应返回 live-handle-unavailable 原因");
    expectCondition(problems, response.body?.forceAvailable !== true, "缺少官方句柄时不得提供 forceAvailable");
    expectCondition(problems, host.calls.deletionReserve.length === 0, "活动会话应先进入强制删除判断，不应先尝试取得删除锁");
    expectCondition(problems, host.calls.cancel.length === 0, "调用了 agent.cancel");
    expectCondition(problems, host.calls.scopeDispose.length === 0, "调用了 agent.scope.dispose");
    expectCondition(problems, host.calls.agentStoreDelete.length === 0, "调用了 agents.store.delete");
    expectCondition(problems, host.calls.sessionFlush.length === 0, "调用了 sessions.flush");
    expectCondition(problems, host.calls.sessionDetach.length === 0, "调用了 session store detach");
    expectCondition(problems, host.calls.cacheMarkClean.length === 0, "调用了 sessionProjectionCache.markClean");
    assertNoProblems(problems);
  }));

  await test("live Session（无 Agent）：同样返回 409，且不 detach、不移动、不清缓存", () => scenario({}, async (fixture, host) => {
    addLiveSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
    expectCondition(problems, host.calls.sessionFlush.length === 0, "调用了 sessions.flush");
    expectCondition(problems, host.calls.sessionDetach.length === 0, "调用了 session store detach");
    expectCondition(problems, !host.calls.events.some(event => event.name === "session/disposed"), "伪造了 session/disposed");
    assertNoProblems(problems);
  }));

  await test("强制删除通过官方 AgentHandle 关闭 live 会话后进入回收站", () => scenario({}, async (fixture, host) => {
    const handle = await openCapturedSession(host);
    assert.equal(handle.agent, host.liveAgents.get(SID));
    const ordinary = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(ordinary.status, 409);
    assert.equal(ordinary.body.code, "session-active");
    assert.equal(ordinary.body.forceAvailable, true, "有官方 root 句柄时应允许 force 确认");
    assert.deepEqual(host.calls.deletionReserve, [], "普通删除应先判断 live 状态，不能先被写入锁拒绝");
    assert.equal(host.calls.forceDispose.length, 0, "普通删除不应销毁 live Agent");
    const forced = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    assert.equal(forced.status, 200, `force trash 应成功，实际 ${forced.status}: ${JSON.stringify(forced.body)}`);
    assert.equal(forced.body.result.trashed, true);
    assert.deepEqual(host.calls.forceDispose, [SID]);
    assert.deepEqual(host.calls.subagentList, [SID, SID], "应在 drain 前后各读取一次官方子代理目录");
    assert.deepEqual(host.calls.subagentDrain, [[SID]], "应先 drain 根子代理树");
    assert.deepEqual(host.calls.cacheWrite, [SID], "关闭后应等待根会话缓存检查点");
    assert.deepEqual(host.calls.lifecycle, [`drain:${SID}`, `dispose:${SID}`, `cache:${SID}`], "生命周期顺序应为 drain → dispose → cache checkpoint");
    assert.equal(host.liveAgents.has(SID), false);
    assert.equal(host.liveSessions.has(SID), false);
    assert.equal(existsSync(sessionDir(fixture, SID)), false);
    assert.equal(existsSync(itemPath(fixture, SID)), true);
    assert.equal(existsSync(metaPath(fixture, SID)), true);
  }));

  await test("Fork（createFromData）的 live 会话可通过官方句柄强制删除", () => scenario({}, async (fixture, host) => {
    const forkId = "session-safety-fork-0001";
    await fixture.createSession(forkId);
    const handle = await host.agentLoop.createFromData({}, { id: forkId }, { mode: "create" });
    assert.equal(handle.agent, host.liveAgents.get(forkId));
    const ordinary = await call(host, "POST", "/trash", { sessionId: forkId });
    assert.equal(ordinary.status, 409);
    assert.equal(ordinary.body.forceAvailable, true, "Fork 的官方句柄应被捕获并允许确认强制删除");
    const forced = await call(host, "POST", "/trash", { sessionId: forkId, force: true });
    assert.equal(forced.status, 200, `Fork force trash 应成功，实际 ${forced.status}: ${JSON.stringify(forced.body)}`);
    assert.equal(forced.body.result.trashed, true);
    assert.deepEqual(host.calls.forceDispose, [forkId]);
    assert.equal(host.liveAgents.has(forkId), false);
    assert.equal(existsSync(sessionDir(fixture, forkId)), false);
    assert.equal(existsSync(itemPath(fixture, forkId)), true);
  }));

  for (const [method, open] of [
    ["create", host => host.agents.create({ sessionId: SID })],
    ["resume", host => host.agents.resume({ resumeSessionId: SID })]
  ]) {
    await test(`DSH 0.4.0：ctx.agents.${method} 句柄可强制删除 live 会话`, () => scenario({ legacyAgentLoop: false }, async (fixture, host) => {
      assert.equal(host.agentLoop.createAgent, undefined, "0.4.0 的 AgentLoop 不应再有 createAgent");
      assert.equal(host.agentLoop.resume, undefined, "0.4.0 的 AgentLoop 不应再有 resume");
      assert.equal(host.agentLoop.createFromData, undefined, "0.4.0 的 AgentLoop 不应再有 createFromData");
      const handle = await open(host);
      assert.equal(handle.agent, host.liveAgents.get(SID));
      const ordinary = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(ordinary.status, 409);
      assert.equal(ordinary.body.code, "session-active");
      assert.equal(ordinary.body.forceAvailable, true, `ctx.agents.${method} 返回的句柄应被捕获并允许确认强制删除`);
      assert.equal(host.calls.forceDispose.length, 0, "普通删除不应销毁 live Agent");
      const forced = await call(host, "POST", "/trash", { sessionId: SID, force: true });
      assert.equal(forced.status, 200, `force trash 应成功，实际 ${forced.status}: ${JSON.stringify(forced.body)}`);
      assert.equal(forced.body.result.trashed, true);
      assert.deepEqual(host.calls.forceDispose, [SID]);
      assert.equal(host.liveAgents.has(SID), false);
      assert.equal(host.liveSessions.has(SID), false);
      assert.equal(existsSync(sessionDir(fixture, SID)), false);
      assert.equal(existsSync(itemPath(fixture, SID)), true);
      assert.equal(existsSync(metaPath(fixture, SID)), true);
    }));
  }

  await test("DSH 0.4.0：ctx.agents.createFromData（Fork）句柄可强制删除", () => scenario({ legacyAgentLoop: false }, async (fixture, host) => {
    const forkId = "session-safety-fork-registry-0001";
    await fixture.createSession(forkId);
    const handle = await host.agents.createFromData({ id: forkId });
    assert.equal(handle.agent, host.liveAgents.get(forkId));
    const ordinary = await call(host, "POST", "/trash", { sessionId: forkId });
    assert.equal(ordinary.status, 409);
    assert.equal(ordinary.body.code, "session-active");
    assert.equal(ordinary.body.forceAvailable, true, "Fork 的 ctx.agents.createFromData 句柄应被捕获");
    const forced = await call(host, "POST", "/trash", { sessionId: forkId, force: true });
    assert.equal(forced.status, 200, `Fork force trash 应成功，实际 ${forced.status}: ${JSON.stringify(forced.body)}`);
    assert.equal(forced.body.result.trashed, true);
    assert.deepEqual(host.calls.forceDispose, [forkId]);
    assert.equal(host.liveAgents.has(forkId), false);
    assert.equal(existsSync(sessionDir(fixture, forkId)), false);
    assert.equal(existsSync(itemPath(fixture, forkId)), true);
    assert.equal(existsSync(metaPath(fixture, forkId)), true);
  }));

  await test("自然关闭事件会释放已捕获句柄，旧句柄不能用于强制删除", () => scenario({}, async (fixture, host) => {
    const handle = await openCapturedSession(host);
    host.ctx.emit("agent/disposed", { agent: handle.agent });
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "live-handle-unavailable");
    expectCondition(problems, host.calls.forceDispose.length === 0, "自然关闭后不得复用旧句柄");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "旧句柄预检失败时不应 drain");
    assertNoProblems(problems);
  }));

  await test("drain 后才物化的官方子代理会一并进入回收站", () => scenario({
    subagentDescendants: [{ kind: "child", id: CHILD, parentId: SID, depth: 1, mode: "continuable", activity: "inactive", hasChildren: false }],
    afterSubagentDrain: async (_parents, fixture) => {
      await fixture.createSession(CHILD, makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 }));
    }
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    assert.equal(response.status, 200, `force tree trash 应成功，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(existsSync(join(itemPath(fixture, SID), ".children", CHILD)), true, "drain 后物化的子代理应进入父项 .children");
    assert.equal(existsSync(sessionDir(fixture, CHILD)), false);
  }));

  await test("官方子代理深度超过 32 层时拒绝", () => scenario({
    subagentDescendants: [{ kind: "child", id: CHILD, parentId: SID, depth: 33, mode: "continuable", activity: "inactive", hasChildren: false }]
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "descendant-depth-exceeded");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "超深目录不应 drain");
    assertNoProblems(problems);
  }));

  await test("磁盘与官方目录父链冲突时拒绝", () => scenario({
    subagentDescendants: [{ kind: "child", id: CHILD, parentId: "other-parent", depth: 1, mode: "continuable", activity: "inactive", hasChildren: false }]
  }, async (fixture, host) => {
    await fixture.createSession(CHILD, makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 }));
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "descendant-discovery-failed");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "父链冲突时不应 drain");
    expectCondition(problems, host.calls.forceDispose.length === 0, "父链冲突时不应 dispose");
    assertNoProblems(problems);
  }));

  await test("官方子代理目录 diagnostic 时拒绝，且不 drain 不 dispose", () => scenario({
    subagentDescendants: [{ kind: "diagnostic", id: CHILD, reason: "corrupt" }]
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "descendant-discovery-failed");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "diagnostic 时不应 drain");
    expectCondition(problems, host.calls.forceDispose.length === 0, "diagnostic 时不应 dispose root");
    assertNoProblems(problems);
  }));

  await test("drain 后官方目录仍报 running 时拒绝", () => scenario({
    subagentDescendants: [{ kind: "child", id: CHILD, parentId: SID, depth: 1, mode: "external", activity: "running", hasChildren: false }]
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "subagent-drain-failed");
    expectCondition(problems, host.calls.forceDispose.length === 0, "official running 残留时不应 dispose root");
    assertNoProblems(problems);
  }));

  await test("drain 后 capacity 非零时拒绝", () => scenario({
    subagentCapacity: { running: 1, limit: 10 }
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "subagent-drain-failed");
    expectCondition(problems, host.calls.forceDispose.length === 0, "capacity 非零时不应 dispose root");
    assertNoProblems(problems);
  }));

  await test("rc5 无 capacityOf 时，drain 后通过 live 注册表空树检查强制删除", () => scenario({ noCapacityOf: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    assert.equal(response.status, 200, `rc5 force trash 应成功，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.deepEqual(host.calls.forceDispose, [SID]);
    assert.deepEqual(host.calls.subagentDrain, [[SID]]);
    assert.equal(host.calls.subagentCapacity.length, 0, "rc5 不应调用不存在的 capacityOf");
    assert.equal(existsSync(sessionDir(fixture, SID)), false);
    assert.equal(existsSync(itemPath(fixture, SID)), true);
  }));

  await test("rc5 无 capacityOf 且 drain 后仍有 live 子代理时拒绝，不关闭根、不移动文件", () => {
    let host;
    return scenario({
      noCapacityOf: true,
      subagentDescendants: [{ kind: "child", id: CHILD, parentId: SID, depth: 1, mode: "continuable", activity: "inactive", hasChildren: false }],
      afterSubagentDrain: async () => {
        if (host === undefined) return;
        const session = { id: CHILD, header: makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 }) };
        host.liveAgents.set(CHILD, { id: CHILD, session });
        host.liveSessions.set(CHILD, session);
      }
    }, async (fixture, currentHost) => {
      host = currentHost;
      await openCapturedSession(host);
      const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, "subagent-drain-failed");
      expectCondition(problems, host.calls.forceDispose.length === 0, "仍有 live 子代理时不应 dispose root");
      expectCondition(problems, existsSync(sessionDir(fixture, SID)), "失败时根会话目录被移动");
      assertNoProblems(problems);
    });
  });

  await test("rc5 无 capacityOf 且 drain 期间才出现的新 live 子代理时拒绝，不关闭根", () => {
    let host;
    return scenario({
      noCapacityOf: true,
      afterSubagentDrain: async (_parents, fixture) => {
        if (host === undefined) return;
        await fixture.createSession(CHILD, makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 }));
        const session = { id: CHILD, header: makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 }) };
        host.liveAgents.set(CHILD, { id: CHILD, session });
        host.liveSessions.set(CHILD, session);
      }
    }, async (fixture, currentHost) => {
      host = currentHost;
      await openCapturedSession(host);
      const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, "live-handle-unavailable");
      expectCondition(problems, host.calls.forceDispose.length === 0, "新子代理缺少官方句柄时不应 dispose root");
      expectCondition(problems, existsSync(sessionDir(fixture, SID)), "失败时根会话目录被移动");
      assertNoProblems(problems);
    });
  });

  await test("非 root 子代理强制删除拒绝，不提升到树根", () => scenario({
    subagentRoot: { id: "other-root" }
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "subagent-nonroot-unsupported");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "非 root 不应调用 drain");
    expectCondition(problems, host.calls.forceDispose.length === 0, "非 root 不应 dispose target");
    assertNoProblems(problems);
  }));

  await test("缺少官方子代理服务时拒绝，且不 dispose", () => scenario({ noSubagents: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "subagent-drain-unavailable");
    expectCondition(problems, host.calls.forceDispose.length === 0, "缺少子代理服务时不应 dispose");
    assertNoProblems(problems);
  }));

  await test("普通 fork 的 parentSession 不会把独立 live 会话纳入强制删除", () => scenario({}, async (fixture, host) => {
    await openCapturedSession(host);
    const forkId = "session-independent-fork";
    const forkSession = { id: forkId, header: makeHeader(forkId, { parentSession: SID, origin: undefined }) };
    host.liveAgents.set(forkId, { id: forkId, session: forkSession });
    host.liveSessions.set(forkId, forkSession);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    assert.equal(response.status, 200, `独立 fork 不应阻止根会话删除，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(host.liveAgents.has(forkId), true, "独立 fork 应保持 live");
    assert.equal(host.calls.cacheWrite.includes(forkId), false, "不应 checkpoint 无关 fork");
  }));

  await test("后端不支持时强制删除在 drain/dispose 前拒绝", () => scenario({
    snapshot: (_id, fixture) => ({ header: makeHeader(SID), location: { kind: "sqlite", path: artifactPath(fixture, SID) } })
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "unsupported-backend");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "后端拒绝时不应 drain");
    expectCondition(problems, host.calls.forceDispose.length === 0, "后端拒绝时不应 dispose");
    assertNoProblems(problems);
  }));

  await test("缺少缓存检查点能力时在 drain/dispose 前拒绝", () => scenario({ noCacheWrite: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "cache-checkpoint-unavailable");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "缓存能力缺失时不应 drain");
    expectCondition(problems, host.calls.forceDispose.length === 0, "缓存能力缺失时不应 dispose");
    assertNoProblems(problems);
  }));

  await test("没有官方句柄时强制删除拒绝，且不移动文件", () => scenario({}, async (fixture, host) => {
    addLiveAgent(host);
    addLiveSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "live-handle-unavailable");
    expectCondition(problems, host.calls.forceDispose.length === 0, "缺少句柄时不应调用销毁");
    expectCondition(problems, host.calls.subagentDrain.length === 0, "缺少 root 句柄时不应 drain 子代理");
    assertNoProblems(problems);
  }));

  await test("官方 dispose 拒绝时强制删除失败，且不移动文件", () => scenario({ forceDisposeError: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "force-dispose-failed");
    expectCondition(problems, host.calls.forceDispose.length === 1, "应调用一次官方 dispose");
    assertNoProblems(problems);
  }));

  await test("官方 dispose 后仍 live 时拒绝，且不移动文件", () => scenario({ forceDisposeStillLive: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "lifecycle-check-failed");
    assertNoProblems(problems);
  }));

  await test("强制关闭后终端仍活动时拒绝，且不移动文件", () => scenario({ terminalActivityAfterDispose: true }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "terminal-active-after-dispose");
    expectCondition(problems, host.calls.forceDispose.length === 1, "应先调用官方 dispose");
    expectCondition(problems, host.calls.terminalsHasOwnerActivity.some(owner => owner?.id === SID), "关闭后应使用原 Agent 对象复查终端");
    assertNoProblems(problems);
  }));

  await test("强制关闭后仍有活动 job 时拒绝，且不移动文件", () => scenario({
    jobs: [{ id: "job-force-active", kind: "bash", label: "强制删除后仍活动", owner: SID, status: "running", startedAt: 1, output: { total: 0, earliest: 0 } }]
  }, async (fixture, host) => {
    await openCapturedSession(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID, force: true });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
    expectCondition(problems, host.calls.forceDispose.length === 1, "应先调用官方 dispose");
    assertNoProblems(problems);
  }));

  for (const status of ["running", "stopping"]) {
    await test(`jobs.list 返回 ${status}：409 session-active 且无副作用`, () => scenario({
      jobs: [{ id: "job-safety-active", kind: "bash", label: "安全回归任务", owner: SID, status, startedAt: 1, output: { total: 0, earliest: 0 } }]
    }, async (fixture, host) => {
      const response = await call(host, "POST", "/trash", { sessionId: SID });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
      expectCondition(problems, JSON.stringify(host.calls.jobsList) === JSON.stringify([SID]), "未先用 jobs.list(sessionId) 检查后台任务");
      expectCondition(problems, host.calls.persistenceStat.length === 0, "活动 jobs 门禁后仍读取持久化后端");
      expectCondition(problems, host.calls.scheduleEdit.length === 0, "活动 jobs 门禁后仍修改定时任务");
      assertNoProblems(problems);
    }));
  }

  await test("jobs.list 的 unowned running job 不得误拒当前会话", () => scenario({
    jobs: [{ id: "job-safety-unowned", kind: "bash", label: "无主任务", status: "running", startedAt: 1, output: { total: 0, earliest: 0 } }]
  }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(response.status, 200, `unowned job 不应误拒，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(response.body?.result?.trashed, true);
    assert.equal(JSON.stringify(host.calls.jobsList), JSON.stringify([SID, SID]), "应在 capture 后、rename 前各复查一次后台任务");
    assert.equal(existsSync(sessionDir(fixture, SID)), false, "允许后原会话目录应进入回收站");
    assert.equal(existsSync(itemPath(fixture, SID)), true, "允许后回收站应出现会话目录");
  }));

  await test("terminals.hasOwnerActivity=true：409 session-active 且无副作用", () => scenario({
    terminalActivity: true
  }, async (fixture, host) => {
    const agent = addLiveAgent(host);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
    expectCondition(problems, host.calls.terminalsHasOwnerActivity.length === 1 && host.calls.terminalsHasOwnerActivity[0] === agent, "terminals.hasOwnerActivity 必须收到精确 Agent 对象");
    expectCondition(problems, host.calls.persistenceStat.length === 0, "活动终端门禁后仍读取持久化后端");
    expectCondition(problems, host.calls.scheduleEdit.length === 0, "活动终端门禁后仍修改定时任务");
    assertNoProblems(problems);
  }));

  console.log("\n[2] 冷会话事件与定时任务生命周期");
  await test("冷会话 trash 不得 emit session/disposed", () => scenario({}, async (_fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(response.status, 200, `trash 应成功，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(response.body?.result?.trashed, true);
    const disposed = host.calls.events.filter(event => event.name === "session/disposed");
    assert.equal(disposed.length, 0, `冷会话被伪造了 ${disposed.length} 次 session/disposed`);
  }));

  await test("归档状态切换走宿主官方 archiveSession/unarchiveSession 生命周期", () => scenario({}, async (_fixture, host) => {
    host.globalState.archivedSessionIds.push(SID);
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.deepEqual(host.calls.workspaceUnarchive, [SID], "trash 应调用官方 unarchiveSession");
    assert.equal(host.globalState.archivedSessionIds.includes(SID), false, "trash 后应移除归档标记");
    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `restore 应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.deepEqual(host.calls.workspaceArchive, [[SID, {}]], "restore 应调用官方 archiveSession");
    assert.equal(host.globalState.archivedSessionIds.includes(SID), true, "restore 后应恢复归档标记");
  }));

  await test("定时任务：trash 暂停、restore 恢复、purge 才 delete，全程不调用 stopSessionTasks", () => scenario({ schedules: [activeSchedule()] }, async (_fixture, host) => {
    const problems = [];
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    expectCondition(problems, trashed.status === 200, `trash 应成功，实际 ${trashed.status}`);

    const pause = host.calls.scheduleEdit.find(call => call.request?.action === "update" && call.request?.patch?.active === false);
    expectCondition(problems, pause !== undefined, "trash 未调用 edit({action:'update',patch:{active:false}})");
    if (pause) {
      expectCondition(problems, pause.request.id === SCHEDULE_ID, "暂停请求 id 不正确");
      expectCondition(problems, pause.request.expectedUpdatedAt === SCHEDULE_UPDATED_AT, "暂停请求未带原始 expectedUpdatedAt");
      expectCondition(problems, pause.actorSessionId === undefined, "暂停请求伪造了 actorSessionId");
    }
    expectCondition(problems, host.calls.stopSessionTasks.length === 0, "trash 调用了 stopSessionTasks");
    expectCondition(problems, !host.calls.scheduleEdit.some(call => call.request?.action === "delete"), "trash 阶段删除了定时任务");
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "paused", "trash 后任务应仍在且 status=paused");

    const pausedUpdatedAt = host.schedules.find(row => row.id === SCHEDULE_ID)?.updatedAt;
    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    expectCondition(problems, restored.status === 200, `restore 应成功，实际 ${restored.status}`);
    const resume = host.calls.scheduleEdit.find(call => call.request?.action === "update" && call.request?.patch?.active === true);
    expectCondition(problems, resume !== undefined, "restore 未调用 edit({action:'update',patch:{active:true}})");
    if (resume) {
      expectCondition(problems, resume.request.id === SCHEDULE_ID, "恢复请求 id 不正确");
      expectCondition(problems, resume.request.expectedUpdatedAt === pausedUpdatedAt, "恢复请求未带暂停后的 expectedUpdatedAt");
      expectCondition(problems, resume.actorSessionId === undefined, "恢复请求伪造了 actorSessionId");
    }
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "active", "restore 后任务应恢复 active");

    // restore 已移除回收站项；要验证 purge 删除任务，必须先重新 trash 一次。
    const retrashed = await call(host, "POST", "/trash", { sessionId: SID });
    expectCondition(problems, retrashed.status === 200, `purge 前重新 trash 应成功，实际 ${retrashed.status}`);
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "paused", "重新 trash 后任务应再次暂停");

    const purged = await call(host, "POST", "/trash/delete", { sessionIds: [SID] });
    expectCondition(problems, purged.status === 200, `purge 应成功，实际 ${purged.status}`);
    expectCondition(problems, purged.body?.result?.results?.[0]?.deleted === true, "purge 未删除回收站项");
    expectCondition(problems, host.calls.scheduleEdit.some(call => call.request?.action === "delete" && call.request.id === SCHEDULE_ID), "purge 未通过 edit({action:'delete'}) 删除任务");
    expectCondition(problems, !host.schedules.some(row => row.id === SCHEDULE_ID), "purge 后定时任务仍存在");
    expectCondition(problems, host.calls.stopSessionTasks.length === 0, "全程调用了 stopSessionTasks");
    expectCondition(problems, host.calls.scheduleDelete.length === 0, "调用了旧 schedule.delete");
    assertNoProblems(problems);
  }));

  await test("已归档会话的定时任务：先恢复任务再重新归档，任务不能因宿主归档校验而停在 paused", () => scenario({ schedules: [activeSchedule()], scheduleRejectArchived: true }, async (_fixture, host) => {
    host.globalState.archivedSessionIds.push(SID);
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.equal(host.globalState.archivedSessionIds.includes(SID), false, "trash 后应移除归档标记");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "trash 后任务应暂停");

    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `归档会话 restore 应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(host.globalState.archivedSessionIds.includes(SID), true, "restore 后应重新归档");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "active", "归档会话的定时任务应在重新归档前恢复 active");
    assert.equal(restored.body?.result?.schedulesResumeSkipped ?? 0, 0, "归档会话不应有被跳过的定时任务");
  }));

  await test("回收站条目已提交后 schedule.catalog 瞬时失败：请求仍应成功，不能误报 500 让用户重试 404", () => scenario({ schedules: [activeSchedule()] }, async (fixture, host) => {
    const schedule = host.scheduleService;
    const catalog = schedule.catalog;
    let calls = 0;
    schedule.catalog = async (...args) => {
      calls++;
      // 1: captureSession 记录任务快照；2: pauseSessionSchedules 读取并暂停；
      // 3: 提交成功后的回报计数。前两次必须成功，第三次才模拟瞬时故障。
      if (calls > 2) throw new Error("catalog temporarily unavailable");
      return await catalog.apply(schedule, args);
    };

    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `文件与快照已提交后不应返回失败，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.equal(trashed.body?.result?.trashed, true, "响应应确认已移入回收站");
    assert.equal(existsSync(itemPath(fixture, SID)), true, "回收站目录应已提交");
    assert.equal(existsSync(metaPath(fixture, SID)), true, "快照应已提交");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "任务应已暂停");
  }));

  await test("restore 时 schedule.edit 缺失：恢复成功但 schedulesResumeSkipped>0", () => scenario({ schedules: [activeSchedule()] }, async (fixture, host) => {
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused");
    delete host.scheduleService.edit;

    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `restore 应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(restored.body?.result?.filesRestored, true);
    assert.equal(restored.body?.result?.schedulesResumed, 0, "缺少 edit 时不应伪报任务已恢复");
    assert.ok(restored.body?.result?.schedulesResumeSkipped > 0, "缺少 edit 时应回报 schedulesResumeSkipped>0");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "缺少 edit 时任务应保持 paused");
    assert.equal(existsSync(sessionDir(fixture, SID)), true, "restore 后原会话目录应存在");
    assert.equal(existsSync(itemPath(fixture, SID)), false, "restore 后回收站目录应清除");
    assert.equal(existsSync(metaPath(fixture, SID)), false, "restore 后快照应清除");
  }));

  console.log("\n[2b] 失败路径必须完整回滚");
  await test("capture 后会话被宿主重新打开：移动前复查拒绝，不搬文件", () => {
    let host;
    return scenario({
      schedules: [activeSchedule()],
      afterSchedulePause: () => {
        if (host === undefined) return;
        addLiveAgent(host);
        addLiveSession(host);
      }
    }, async (fixture, currentHost) => {
      host = currentHost;
      const response = await call(host, "POST", "/trash", { sessionId: SID });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
      expectCondition(problems, existsSync(sessionDir(fixture, SID)), "复查失败时原会话目录被移动");
      expectCondition(problems, !existsSync(itemPath(fixture, SID)), "复查失败时回收站不应出现会话目录");
      assertNoProblems(problems);
    });
  });

  await test("schedule.catalog 抛错：trash 非 200 且无文件/缓存/workspace 副作用", () => scenario({
    scheduleCatalogError: true
  }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, undefined, 500);
    expectCondition(problems, /schedule catalog failure/i.test(response.body?.error ?? ""), `失败信息未保留 catalog 错误：${response.body?.error ?? "<empty>"}`);
    expectCondition(problems, host.calls.scheduleEdit.length === 0, "catalog 失败后仍调用了 schedule.edit");
    assertNoProblems(problems);
  }));

  await test("purge 时 schedule edit(delete) 抛错：deleted=false，item/meta 保留", () => scenario({
    schedules: [activeSchedule()],
    scheduleDeleteError: true
  }, async (fixture, host) => {
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    const purged = await call(host, "POST", "/trash/delete", { sessionIds: [SID] });
    assert.equal(purged.status, 200, `purge 接口应返回 200，实际 ${purged.status}: ${JSON.stringify(purged.body)}`);
    const result = purged.body?.result?.results?.[0];
    assert.equal(result?.deleted, false, "schedule delete 失败时不得报 deleted=true");
    assert.match(result?.error ?? "", /schedule delete failure/i);
    assert.equal(existsSync(itemPath(fixture, SID)), true, "schedule delete 失败时回收站目录应保留");
    assert.equal(existsSync(metaPath(fixture, SID)), true, "schedule delete 失败时快照应保留");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "删除失败时任务行应保留");
    assert.equal(host.calls.stopSessionTasks.length, 0, "调用了 stopSessionTasks");
  }));

  await test("purge 时 schedule 版本冲突：deleted=false，item/meta 与任务行保留", () => scenario({
    schedules: [activeSchedule()],
    scheduleDeleteConflict: true
  }, async (fixture, host) => {
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    const purged = await call(host, "POST", "/trash/delete", { sessionIds: [SID] });
    assert.equal(purged.status, 200, `purge 接口应返回 200，实际 ${purged.status}: ${JSON.stringify(purged.body)}`);
    const result = purged.body?.result?.results?.[0];
    assert.equal(result?.deleted, false, "schedule 冲突时不得报 deleted=true");
    assert.match(result?.error ?? "", /定时任务已被其他操作修改/);
    assert.equal(existsSync(itemPath(fixture, SID)), true, "冲突时回收站目录应保留");
    assert.equal(existsSync(metaPath(fixture, SID)), true, "冲突时快照应保留");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "冲突时任务行应保留");
    const deletion = host.calls.scheduleEdit.find(call => call.request?.action === "delete");
    assert.equal(typeof deletion?.request?.expectedUpdatedAt, "string", "purge 删除必须带 expectedUpdatedAt");
  }));

  await test("detach 失败且回滚 rename 也失败：trash 失败，bin 目录与 prepared meta 保留", () => scenario({
    schedules: [activeSchedule()],
    workspaceDetachError: true,
    blockRollbackParent: true
  }, async (fixture, host) => {
    const entry = fixture.sessions.get(SID);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(response.status, 500, `trash 应失败，实际 HTTP ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(response.body?.ok, false);
    assert.equal(existsSync(itemPath(fixture, SID)), true, "回滚 rename 失败时 bin 目录应保留");
    assert.equal(await readIfPresent(join(itemPath(fixture, SID), ARTIFACT)), entry.content, "bin 内工件内容应完整保留");
    const meta = JSON.parse(await readFile(metaPath(fixture, SID), "utf8"));
    assert.equal(meta.stage, "prepared", "回滚失败时快照应保持 prepared");
    const projectDir = dirname(entry.dir);
    assert.equal(await readIfPresent(projectDir), "blocked-rollback-parent", "未成功制造回滚目标父路径阻塞");
    assert.equal(await readIfPresent(cachePath(fixture, SID)), fixture.cacheContent.get(SID), "detach 失败后缓存不应丢失");
    assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "文件仍滞留 bin 时任务应保持暂停等待对账");
  }));

  await test("第二个任务暂停冲突：409、第一个任务回滚 active，文件/缓存/workspace 不变", () => scenario({
    schedules: [activeSchedule(), activeSchedule(SCHEDULE_CONFLICT_ID)],
    scheduleConflictId: SCHEDULE_CONFLICT_ID
  }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "schedule-conflict");
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "active", "第一个任务未回滚为 active");
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_CONFLICT_ID)?.status === "active", "冲突任务应保持 active");
    const editSequence = host.calls.scheduleEdit.map(entry => [entry.request.id, entry.request.action, entry.request.patch?.active]);
    expectCondition(problems, JSON.stringify(editSequence) === JSON.stringify([
      [SCHEDULE_ID, "update", false],
      [SCHEDULE_CONFLICT_ID, "update", false],
      [SCHEDULE_ID, "update", true]
    ]), `暂停/回滚调用顺序不正确：${JSON.stringify(editSequence)}`);
    expectCondition(problems, host.calls.stopSessionTasks.length === 0, "调用了 stopSessionTasks");
    expectCondition(problems, !host.calls.scheduleEdit.some(entry => entry.request.action === "delete"), "冲突回滚时删除了任务");
    assertNoProblems(problems);
  }));

  await test("搬移目标父路径被文件阻塞：trash 失败，任务回滚且文件/缓存/workspace 不变", () => scenario({
    schedules: [activeSchedule()],
    afterSchedulePause: async (_request, _row, fixture) => {
      const itemsRoot = join(fixture.home, "dsh-session-cleaner", "trash", "items");
      await rm(itemsRoot, { recursive: true, force: true });
      await writeFile(itemsRoot, "blocked-target-parent");
    }
  }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, undefined, 500);
    const itemsRoot = join(fixture.home, "dsh-session-cleaner", "trash", "items");
    expectCondition(problems, await readIfPresent(itemsRoot) === "blocked-target-parent", "未在暂停后制造目标父路径阻塞");
    expectCondition(problems, /EEXIST|exist|文件/i.test(response.body?.error ?? ""), `失败信息未指向目标路径阻塞：${response.body?.error ?? "<empty>"}`);
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "active", "搬移失败后任务未恢复 active");
    expectCondition(problems, host.calls.scheduleEdit.some(entry => entry.request.action === "update" && entry.request.patch?.active === true), "搬移失败后未调用任务恢复");
    expectCondition(problems, host.calls.stopSessionTasks.length === 0, "调用了 stopSessionTasks");
    assertNoProblems(problems);
  }));

  await test("workspace.detachSession 抛错：已移动文件回滚，任务恢复 active，缓存不丢", () => scenario({
    schedules: [activeSchedule()],
    workspaceDetachError: true
  }, async (fixture, host) => {
    const entry = fixture.sessions.get(SID);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = [];
    expectCondition(problems, response.status === 500, `trash 应失败，实际 HTTP ${response.status}`);
    expectCondition(problems, response.body?.ok === false, "失败响应应 ok=false");
    expectCondition(problems, existsSync(entry.dir), "已移动文件没有回滚到原目录");
    expectCondition(problems, await readIfPresent(entry.artifact) === entry.content, "回滚后工件内容发生变化");
    expectCondition(problems, await readIfPresent(cachePath(fixture, SID)) === fixture.cacheContent.get(SID), "清理失败后投影缓存丢失或被改写");
    expectCondition(problems, !host.calls.cacheDelete.includes(SID), "detach 失败后仍调用了 cache.delete");
    expectCondition(problems, host.slots.includes(SID), "workspace 槽位没有恢复");
    expectCondition(problems, host.calls.workspaceDetach.length === 1, "未按预期触发一次 detachSession");
    expectCondition(problems, host.calls.workspaceInsert.length >= 1, "回滚时没有重新挂回 workspace 槽位");
    expectCondition(problems, host.schedules.find(row => row.id === SCHEDULE_ID)?.status === "active", "清理失败后任务未恢复 active");
    expectCondition(problems, host.calls.scheduleEdit.some(entry => entry.request.action === "update" && entry.request.patch?.active === true), "清理失败后未调用任务恢复");
    expectCondition(problems, !existsSync(itemPath(fixture, SID)), "回滚后回收站仍残留会话目录");
    expectCondition(problems, !existsSync(metaPath(fixture, SID)), "回滚后回收站仍残留快照");
    expectCondition(problems, host.calls.stopSessionTasks.length === 0, "调用了 stopSessionTasks");
    assertNoProblems(problems);
  }));

  console.log("\n[2c] 恢复途中的崩溃窗口必须续恢复元数据");
  await test("主会话文件已搬回但元数据未恢复：启动对账必须补回缓存、槽位、置顶与定时任务", async () => {
    const fixture = await createFixture();
    let host = makeHost(fixture, { schedules: [activeSchedule()] });
    host.globalState.pinnedSessionIds.push(SID);
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      const metaBefore = JSON.parse(await readFile(metaPath(fixture, SID), "utf8"));
      assert.equal(typeof metaBefore.projcacheRow, "string", "测试快照应保留投影缓存原文");
      assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "paused", "trash 后任务应暂停");

      // 模拟 reinstateSession 已把文件搬回，但尚未写缓存/挂槽位/恢复置顶与任务就崩溃。
      await rename(itemPath(fixture, SID), sessionDir(fixture, SID));
      const pausedSchedules = clone(host.schedules);
      host.dispose();

      host = makeHost(fixture, { schedules: pausedSchedules });
      host.slots.splice(host.slots.indexOf(SID), 1);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 120));

      assert.equal(await readIfPresent(cachePath(fixture, SID)), metaBefore.projcacheRow, "启动对账后投影缓存应恢复");
      assert.equal(host.slots.includes(SID), true, "启动对账后工作区槽位应恢复");
      assert.equal(host.globalState.pinnedSessionIds.includes(SID), true, "启动对账后置顶状态应恢复");
      assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "active", "启动对账后定时任务应恢复 active");
      assert.equal(existsSync(metaPath(fixture, SID)), false, "元数据续恢复完成后才应撤掉快照");
    } finally {
      host.dispose();
    }
  });

  await test("子会话已搬回但父会话仍在回收站：重试恢复必须识别已回家的子会话并续恢复", async () => {
    const fixture = await createFixture();
    const childHeader = makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 });
    const child = await fixture.createSession(CHILD, childHeader);
    const childSchedule = {
      ...activeSchedule("schedule-safety-child"),
      target: { kind: "session", sessionId: CHILD },
      involvedSessionIds: [CHILD]
    };
    let host = makeHost(fixture, { schedules: [childSchedule] });
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      const metaBefore = JSON.parse(await readFile(metaPath(fixture, SID), "utf8"));
      const childMeta = metaBefore.descendants.find(row => row.id === CHILD);
      assert.equal(typeof childMeta?.projcacheRow, "string", "子会话快照应保留投影缓存原文");
      assert.equal(host.schedules.find(row => row.id === childSchedule.id)?.status, "paused", "子会话任务应暂停");

      // 模拟子会话已搬回，父会话尚未搬回时崩溃。
      await rename(join(itemPath(fixture, SID), ".children", CHILD), child.dir);
      const pausedSchedules = clone(host.schedules);
      host.dispose();

      host = makeHost(fixture, { schedules: pausedSchedules });
      host.slots.splice(host.slots.indexOf(SID), 1);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 120));

      const emptied = await call(host, "POST", "/trash/empty");
      assert.equal(emptied.status, 200, `empty 接口应返回 200，实际 ${emptied.status}: ${JSON.stringify(emptied.body)}`);
      assert.equal(emptied.body?.result?.results?.[0]?.deleted, false, "部分恢复的家庭不能被清空");
      assert.match(emptied.body?.result?.results?.[0]?.error ?? "", /恢复|restore/i, "应提示检测到未完成的恢复");
      assert.equal(existsSync(itemPath(fixture, SID)), true, "拒绝清空时父会话回收站副本必须保留");
      assert.equal(existsSync(cachePath(fixture, CHILD)), true, "拒绝清空时已回家子会话缓存必须保留");
      assert.equal(host.schedules.find(row => row.id === childSchedule.id)?.status, "active", "拒绝清空时已回家子会话任务必须保留");
      assert.equal(existsSync(metaPath(fixture, SID)), true, "拒绝清空时快照必须保留");

      const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
      assert.equal(restored.status, 200, `部分恢复后重试应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
      assert.equal(existsSync(sessionDir(fixture, SID)), true, "父会话应恢复");
      assert.equal(existsSync(child.dir), true, "子会话应保持已恢复状态");
      assert.equal(await readIfPresent(child.artifact), child.content, "子会话工件内容应完整");
      assert.equal(await readIfPresent(cachePath(fixture, CHILD)), childMeta.projcacheRow, "子会话缓存应续恢复");
      assert.equal(host.schedules.find(row => row.id === childSchedule.id)?.status, "active", "子会话定时任务应续恢复");
      assert.equal(existsSync(metaPath(fixture, SID)), false, "恢复完成后快照应清除");
    } finally {
      host.dispose();
    }
  });

  await test("元数据续恢复失败时保留快照，故障解除后可通过 restore 端点继续", async () => {
    const fixture = await createFixture();
    let host = makeHost(fixture, { schedules: [activeSchedule()] });
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      await rename(itemPath(fixture, SID), sessionDir(fixture, SID));
      const pausedSchedules = clone(host.schedules);
      host.dispose();

      // 让投影缓存目录不可写，制造“文件已回家、元数据续恢复失败”的状态。
      await rm(fixture.cacheRoot, { recursive: true, force: true });
      await writeFile(fixture.cacheRoot, "blocked-cache-root");
      host = makeHost(fixture, { schedules: pausedSchedules });
      host.slots.splice(host.slots.indexOf(SID), 1);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 120));
      assert.equal(existsSync(metaPath(fixture, SID)), true, "元数据未完整恢复时不能删除唯一快照");

      const blockedRetry = await call(host, "POST", "/trash/restore", { sessionId: SID });
      assert.equal(blockedRetry.status, 409, `缓存仍故障时 restore 应返回 409，实际 ${blockedRetry.status}: ${JSON.stringify(blockedRetry.body)}`);
      assert.equal(blockedRetry.body?.code, "restore-incomplete", "部分恢复失败应返回 restore-incomplete");
      assert.equal(existsSync(metaPath(fixture, SID)), true, "restore 重试失败时必须保留快照");
      assert.equal(existsSync(cachePath(fixture, SID)), false, "restore 重试失败时不应伪报缓存已恢复");

      await rm(fixture.cacheRoot, { force: true });
      await mkdir(fixture.cacheRoot, { recursive: true });
      const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
      assert.equal(restored.status, 200, `故障解除后 restore 应继续完成，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
      assert.equal(existsSync(cachePath(fixture, SID)), true, "restore 端点应补回投影缓存");
      assert.equal(host.slots.includes(SID), true, "restore 端点应补回工作区槽位");
      assert.equal(host.schedules.find(row => row.id === SCHEDULE_ID)?.status, "active", "restore 端点应恢复定时任务");
      assert.equal(existsSync(metaPath(fixture, SID)), false, "续恢复完成后才应清除快照");
    } finally {
      host.dispose();
    }
  });

  await test("清空回收站遇到未完成的恢复：必须保留快照，不能当作残留记录删掉", async () => {
    const fixture = await createFixture();
    let host = makeHost(fixture, { schedules: [activeSchedule()] });
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      await rename(itemPath(fixture, SID), sessionDir(fixture, SID));
      const pausedSchedules = clone(host.schedules);
      host.dispose();

      await rm(fixture.cacheRoot, { recursive: true, force: true });
      await writeFile(fixture.cacheRoot, "blocked-cache-root");
      host = makeHost(fixture, { schedules: pausedSchedules });
      host.slots.splice(host.slots.indexOf(SID), 1);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 120));
      assert.equal(existsSync(metaPath(fixture, SID)), true, "启动对账应保留未完成恢复的快照");

      const emptied = await call(host, "POST", "/trash/empty");
      assert.equal(emptied.status, 200, `empty 接口应返回 200，实际 ${emptied.status}: ${JSON.stringify(emptied.body)}`);
      assert.equal(emptied.body?.result?.results?.[0]?.deleted, false, "未完成恢复不能被清空");
      assert.match(emptied.body?.result?.results?.[0]?.error ?? "", /恢复|restore/i, "应明确提示恢复尚未完成");
      assert.equal(existsSync(metaPath(fixture, SID)), true, "清空失败时必须保留唯一快照");
      assert.equal(existsSync(cachePath(fixture, SID)), false, "缓存仍故障时不应伪报已恢复");
    } finally {
      host.dispose();
    }
  });

  await test("原位与回收站同时存在同名会话：必须拒绝覆盖并保留回收站副本", async () => {
    const fixture = await createFixture();
    const host = makeHost(fixture);
    mod.apply(host.ctx);
    try {
      const entry = fixture.sessions.get(SID);
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      await mkdir(entry.dir, { recursive: true });
      await writeFile(entry.artifact, entry.content);

      const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
      assert.equal(restored.status, 409, `重复副本应返回 409，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
      assert.equal(restored.body?.code, "target-exists", "重复副本应返回 target-exists");
      assert.equal(existsSync(itemPath(fixture, SID)), true, "拒绝时回收站副本必须保留");
      assert.equal(await readIfPresent(entry.artifact), entry.content, "拒绝时原位工件必须保留");
      assert.equal(existsSync(metaPath(fixture, SID)), true, "拒绝时快照必须保留");
    } finally {
      host.dispose();
    }
  });

  await test("父子会话均已回家时，启动对账按子→父顺序恢复工作区槽位", async () => {
    const fixture = await createFixture();
    const childHeader = makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 });
    const child = await fixture.createSession(CHILD, childHeader);
    const anchor = "session-order-anchor";
    let host = makeHost(fixture);
    host.slots.splice(0, host.slots.length, SID, CHILD, anchor);
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      await rename(join(itemPath(fixture, SID), ".children", CHILD), child.dir);
      await rename(itemPath(fixture, SID), sessionDir(fixture, SID));
      await rm(join(sessionDir(fixture, SID), ".children"), { recursive: true, force: true });
      host.dispose();

      host = makeHost(fixture);
      host.slots.splice(0, host.slots.length, anchor);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 120));
      assert.equal(JSON.stringify(host.slots), JSON.stringify([SID, CHILD, anchor]), "父子槽位应按删除前顺序恢复");
      assert.equal(existsSync(metaPath(fixture, SID)), false, "顺序恢复完成后快照应清除");
    } finally {
      host.dispose();
    }
  });

  await test("准备态删除中父与一个子已进回收站、另一个子仍在原位：启动对账必须先子后父回滚，不能把子会话埋进父目录", async () => {
    const fixture = await createFixture();
    const childHeader = makeHeader(CHILD, { parentSession: SID, origin: "subagent", delegationDepth: 1 });
    const child = await fixture.createSession(CHILD, childHeader);
    const secondChildId = "session-safety-child-0002";
    const secondChildHeader = makeHeader(secondChildId, { parentSession: SID, origin: "subagent", delegationDepth: 1 });
    const secondChild = await fixture.createSession(secondChildId, secondChildHeader);
    const anchor = "session-order-anchor";
    let host = makeHost(fixture);
    host.slots.splice(0, host.slots.length, SID, CHILD, secondChildId, anchor);
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      const itemDir = itemPath(fixture, SID);
      const metaFile = metaPath(fixture, SID);
      const meta = JSON.parse(await readFile(metaFile, "utf8"));
      assert.equal(meta.descendants?.length, 2, "测试快照应包含两个子会话");
      assert.equal(meta.workspaceId, "ws-safety", "父快照应记录工作区");
      assert.equal(meta.descendants.find(row => row.id === CHILD)?.workspaceId, "ws-safety", "第一个子快照应记录工作区");
      assert.equal(meta.descendants.find(row => row.id === secondChildId)?.workspaceId, "ws-safety", "第二个子快照应记录工作区");

      // 模拟“父会话与第一个子会话已搬进回收站，第二个子会话尚未搬”时崩溃。
      await rename(join(itemDir, ".children", secondChildId), secondChild.dir);
      await writeFile(metaFile, JSON.stringify({ ...meta, stage: "prepared", filesMoved: false }));
      host.dispose();

      host = makeHost(fixture);
      host.slots.splice(0, host.slots.length, anchor);
      mod.apply(host.ctx);
      await new Promise(resolve => setTimeout(resolve, 150));

      assert.equal(existsSync(sessionDir(fixture, SID)), true, "父会话应回滚到原位");
      assert.equal(existsSync(child.dir), true, "已搬走的子会话应回滚到自己的原目录，而不是留在父目录的 .children 下");
      assert.equal(existsSync(join(sessionDir(fixture, SID), ".children", CHILD)), false, "子会话不能埋在父会话目录里");
      assert.equal(await readIfPresent(child.artifact), child.content, "回滚后的子会话工件内容必须完整");
      assert.equal(await readIfPresent(secondChild.artifact), secondChild.content, "未搬走的第二个子会话不能被覆盖或损坏");
      assert.equal(existsSync(join(itemDir, ".children", CHILD)), false, "子会话回收站副本应已搬回");
      assert.equal(existsSync(metaFile), false, "所有成员都确认回家且元数据恢复后才撤掉快照");
      assert.equal(host.slots.includes(SID), true, `父会话工作区槽位应恢复，实际 ${JSON.stringify(host.slots)}`);
      assert.equal(host.slots.includes(CHILD), true, `子会话工作区槽位应恢复，实际 ${JSON.stringify(host.slots)}`);
    } finally {
      host.dispose();
    }
  });

  await test("原工作区已被删除：恢复按降级结果成功并清除快照，不能把已回家的会话永久卡在回收站", async () => {
    const fixture = await createFixture();
    const cacheBefore = fixture.cacheContent.get(SID);
    let host = makeHost(fixture);
    mod.apply(host.ctx);
    try {
      const trashed = await call(host, "POST", "/trash", { sessionId: SID });
      assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
      host.dispose();

      // 原工作区已被删除/重建到别处：id 与主目录都不再匹配快照。
      host = makeHost(fixture, {
        workspaceId: "ws-recreated-elsewhere",
        workspacePath: join(fixture.home, "another-workspace")
      });
      mod.apply(host.ctx);

      const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
      assert.equal(restored.status, 200, `原工作区不存在时恢复应按降级成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
      assert.equal(restored.body?.result?.attached, false, "应如实回报未能挂回侧栏");
      assert.match(restored.body?.result?.warning ?? "", /未能挂回侧栏|原工作区/, "应返回降级 warning");
      assert.equal(existsSync(sessionDir(fixture, SID)), true, "会话文件应已回到原位");
      assert.equal(await readIfPresent(cachePath(fixture, SID)), cacheBefore, "投影缓存应恢复");
      assert.equal(existsSync(metaPath(fixture, SID)), false, "降级恢复完成后快照应清除，不能永久卡住");
    } finally {
      host.dispose();
    }
  });

  console.log("\n[3] sessionPersistence 后端与路径必须 fail closed");
  const backendCases = [
    {
      name: "SQLite location.kind 返回 409 unsupported-backend，且无文件/缓存副作用",
      code: "unsupported-backend",
      snapshot: (_id, fixture) => makeSnapshot(fixture, SID, { kind: "sqlite", path: join(fixture.home, "storages", "sessions.db") })
    },
    {
      name: "未知 location.kind 返回 409 unsupported-backend，且无文件/缓存副作用",
      code: "unsupported-backend",
      snapshot: (_id, fixture) => makeSnapshot(fixture, SID, { kind: "mystery", path: artifactPath(fixture, SID) })
    },
    {
      name: "缺失 location 返回 409 unsupported-backend，且无文件/缓存副作用",
      code: "unsupported-backend",
      snapshot: (_id, fixture) => makeSnapshot(fixture, SID)
    },
    {
      name: "JSONL location.path 与 sessions root 不匹配返回 409 backend-path-mismatch，且无文件/缓存副作用",
      code: "backend-path-mismatch",
      snapshot: (_id, fixture) => makeSnapshot(fixture, SID, { kind: "jsonl", path: join(fixture.home, "custom-sessions", PROJECT, SID, ARTIFACT) })
    }
  ];

  for (const backendCase of backendCases) {
    await test(backendCase.name, () => scenario({ snapshot: backendCase.snapshot }, async (fixture, host) => {
      const response = await call(host, "POST", "/trash", { sessionId: SID });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, backendCase.code);
      expectCondition(problems, host.calls.persistenceStat.includes(SID), "删除前没有调用 sessionPersistence.stat(sessionId)");
      assertNoProblems(problems);
    }));
  }

  await test("默认 JSONL 的 pending 会话（stat 没有 location）返回明确的 session-pending，不误报为不支持的后端", () => scenario({
    snapshot: (_id, fixture) => makeSnapshot(fixture, SID),
    defaultJsonlPersistenceId: true
  }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-pending");
    expectCondition(problems, response.status === 409, `应返回 409，实际 ${response.status}`);
    expectCondition(problems, /尚未写入磁盘|pending|空白会话/i.test(response.body?.error ?? ""), "错误文案应提示空白会话尚未落盘，而不是后端不支持");
    expectCondition(problems, !/仅支持默认 JSONL|unsupported/i.test(response.body?.error ?? ""), "不应把 pending 会话误报为不支持的后端");
    assertNoProblems(problems);
  }));

  await test("缺少公开 reserveDeletion 时返回 409 unsupported-backend，且无副作用", () => scenario({ noReserveDeletion: true }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "unsupported-backend");
    expectCondition(problems, host.calls.deletionReserve.length === 0, "缺少删除锁接口时不应尝试搬移");
    assertNoProblems(problems);
  }));

  await test("存储声明 delete=false 时返回 409 unsupported-backend，且无副作用", () => scenario({ noDeleteCapability: true }, async (fixture, host) => {
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = await rejectedWithoutMutationProblems(fixture, host, response, "unsupported-backend");
    expectCondition(problems, host.calls.deletionReserve.length === 0, "存储不支持删除时不应取得删除锁");
    assertNoProblems(problems);
  }));

  await test("删除锁被活动写句柄占用时返回 409 session-active，且无副作用", () => {
    const busy = Object.assign(new Error("already owned"), { name: "SessionAlreadyOwnedError" });
    return scenario({ reserveDeletionError: busy }, async (fixture, host) => {
      const response = await call(host, "POST", "/trash", { sessionId: SID });
      const problems = await rejectedWithoutMutationProblems(fixture, host, response, "session-active");
      expectCondition(problems, host.calls.deletionReserve.includes(SID), "删除前应尝试取得官方删除锁");
      expectCondition(problems, host.calls.deletionRelease.length === 0, "未取得的锁不应错误释放");
      assertNoProblems(problems);
    });
  });

  console.log("\n[4] 子会话 header 与深度边界");
  await test("只有 origin='subagent' 才级联；缺少 origin 的 parentSession 子会话必须留在原地", () => scenario({}, async (fixture, host) => {
    const childHeader = makeHeader(CHILD, { parentSession: SID, delegationDepth: 1 });
    const child = await fixture.createSession(CHILD, childHeader);
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(response.status, 200, `父会话 trash 应成功，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    const problems = [];
    expectCondition(problems, response.body?.result?.descendantsCount === 0, `缺少 origin 的子会话被级联，descendantsCount=${response.body?.result?.descendantsCount}`);
    expectCondition(problems, existsSync(child.dir), "缺少 origin 的子会话目录被移动");
    expectCondition(problems, await readIfPresent(child.artifact) === child.content, "缺少 origin 的子会话工件发生变化");
    expectCondition(problems, await readIfPresent(cachePath(fixture, CHILD)) === fixture.cacheContent.get(CHILD), "缺少 origin 的子会话缓存被清除");
    expectCondition(problems, !host.calls.cacheDelete.includes(CHILD), "缺少 origin 的子会话调用了 cache.delete");
    expectCondition(problems, !existsSync(join(itemPath(fixture, SID), ".children", CHILD)), "缺少 origin 的子会话进入父项 .children");
    assertNoProblems(problems);
  }));

  await test("origin='side' 会话随父会话进入回收站并可恢复；rewind 不级联", () => scenario({}, async (fixture, host) => {
    const sideId = "session-safety-side-0001";
    const rewindId = "session-safety-rewind-0001";
    const side = await fixture.createSession(sideId, makeHeader(sideId, { parentSession: SID, origin: "side" }));
    const sideCacheBefore = fixture.cacheContent.get(sideId);
    const rewind = await fixture.createSession(rewindId, makeHeader(rewindId, { parentSession: SID, origin: "rewind" }));
    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `父会话 trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.equal(trashed.body?.result?.descendantsCount, 1, "side 应级联，rewind 不应级联");
    assert.equal(existsSync(side.dir), false, "side 会话目录应随父会话进入回收站");
    assert.equal(existsSync(join(itemPath(fixture, SID), ".children", sideId)), true, "side 会话应位于父项 .children 下");
    assert.equal(existsSync(rewind.dir), true, "rewind 会话目录必须留在原位");
    assert.equal(await readIfPresent(rewind.artifact), rewind.content, "rewind 会话工件不能变化");

    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `恢复应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(existsSync(side.dir), true, "side 会话应随父会话恢复到原位");
    assert.equal(await readIfPresent(side.artifact), side.content, "side 会话工件内容应完整");
    assert.equal(await readIfPresent(cachePath(fixture, sideId)), sideCacheBefore, "side 会话缓存应恢复");
  }));

  await test("32 层合法子代理树成功进入回收站", () => scenario({}, async (fixture, host) => {
    const chain = [];
    let parent = SID;
    for (let depth = 1; depth <= 32; depth++) {
      const id = `session-safety-depth32-${String(depth).padStart(2, "0")}`;
      const header = makeHeader(id, { parentSession: parent, origin: "subagent", delegationDepth: depth });
      chain.push(await fixture.createSession(id, header));
      parent = id;
    }
    const response = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(response.status, 200, `32 层树应成功，实际 ${response.status}: ${JSON.stringify(response.body)}`);
    assert.equal(response.body?.result?.descendantsCount, 32);
    assert.equal(existsSync(sessionDir(fixture, SID)), false, "根会话目录应进入回收站");
    for (const entry of chain) {
      assert.equal(existsSync(entry.dir), false, `${entry.id} 原目录应进入回收站`);
      assert.equal(existsSync(join(itemPath(fixture, SID), ".children", entry.id)), true, `${entry.id} 应在父项 .children 下`);
      assert.equal(existsSync(cachePath(fixture, entry.id)), false, `${entry.id} 缓存应清除`);
    }
  }));

  await test("子代理深度超过 32 层必须明确失败，且整棵树不移动、不清缓存", () => scenario({}, async (fixture, host) => {
    const chain = [];
    let parent = SID;
    for (let depth = 1; depth <= 33; depth++) {
      const id = `session-safety-depth-${String(depth).padStart(2, "0")}`;
      const header = makeHeader(id, { parentSession: parent, origin: "subagent", delegationDepth: depth });
      const entry = await fixture.createSession(id, header);
      chain.push(entry);
      parent = id;
    }

    const response = await call(host, "POST", "/trash", { sessionId: SID });
    const problems = [];
    expectCondition(problems, response.status >= 400 && response.status !== 200, `超深树应明确失败，实际 HTTP ${response.status}`);
    expectCondition(problems, response.body?.ok === false, "超深树失败响应应 ok=false");
    const diagnostic = `${response.body?.code ?? ""} ${response.body?.error ?? ""}`;
    expectCondition(problems, /depth|深度|32/i.test(diagnostic), `失败信息未明确指向深度上限：${diagnostic || "<empty>"}`);

    const rootEntry = fixture.sessions.get(SID);
    expectCondition(problems, existsSync(rootEntry.dir), "超深失败时根会话目录被移动");
    expectCondition(problems, await readIfPresent(rootEntry.artifact) === rootEntry.content, "超深失败时根会话工件发生变化");
    expectCondition(problems, await readIfPresent(cachePath(fixture, SID)) === fixture.cacheContent.get(SID), "超深失败时根会话缓存被清除");
    for (const entry of chain) {
      expectCondition(problems, existsSync(entry.dir), `超深失败时 ${entry.id} 目录被移动`);
      expectCondition(problems, await readIfPresent(cachePath(fixture, entry.id)) === fixture.cacheContent.get(entry.id), `超深失败时 ${entry.id} 缓存被清除`);
    }
    expectCondition(problems, host.calls.workspaceDetach.length === 0, "超深失败时仍调用了 workspace.detachSession");
    assertNoProblems(problems);
  }));

  console.log("\n[5] 默认 JSONL v4 冷会话全链路回归");
  await test("默认 JSONL v4 冷会话 trash → restore → delete 成功", () => scenario({}, async (fixture, host) => {
    const entry = fixture.sessions.get(SID);
    const originalArtifact = await readFile(entry.artifact, "utf8");
    const originalCache = await readFile(cachePath(fixture, SID), "utf8");

    const trashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(trashed.status, 200, `trash 应成功，实际 ${trashed.status}: ${JSON.stringify(trashed.body)}`);
    assert.equal(trashed.body?.result?.trashed, true);
    assert.equal(trashed.body?.result?.filesMoved, true);
    assert.equal(existsSync(entry.dir), false, "trash 后原目录仍存在");
    assert.equal(existsSync(itemPath(fixture, SID)), true, "trash 后回收站目录不存在");

    const restored = await call(host, "POST", "/trash/restore", { sessionId: SID });
    assert.equal(restored.status, 200, `restore 应成功，实际 ${restored.status}: ${JSON.stringify(restored.body)}`);
    assert.equal(restored.body?.result?.filesRestored, true);
    assert.equal(await readFile(entry.artifact, "utf8"), originalArtifact, "restore 后工件内容不一致");
    assert.equal(await readFile(cachePath(fixture, SID), "utf8"), originalCache, "restore 后缓存内容不一致");
    assert.equal(existsSync(itemPath(fixture, SID)), false, "restore 后回收站目录仍存在");

    // restore 已清掉回收站项；重新 trash 后才能验证永久 delete。
    const retrashed = await call(host, "POST", "/trash", { sessionId: SID });
    assert.equal(retrashed.status, 200, `purge 前重新 trash 应成功，实际 ${retrashed.status}: ${JSON.stringify(retrashed.body)}`);
    assert.equal(retrashed.body?.result?.trashed, true);

    const purged = await call(host, "POST", "/trash/delete", { sessionIds: [SID] });
    assert.equal(purged.status, 200, `purge 应成功，实际 ${purged.status}: ${JSON.stringify(purged.body)}`);
    assert.equal(purged.body?.result?.results?.[0]?.deleted, true, "purge 结果未 deleted=true");
    assert.equal(existsSync(itemPath(fixture, SID)), false, "purge 后回收站目录仍存在");
    assert.equal(existsSync(metaPath(fixture, SID)), false, "purge 后快照仍存在");
  }));
} finally {
  await rm(TEMP_ROOT, { recursive: true, force: true });
  console.log(`\n临时目录已清理：${TEMP_ROOT}`);
}

console.log(`\n结果：${passed} 通过 / ${failed} 失败`);
process.exitCode = failed === 0 ? 0 : 1;
