import assert from 'node:assert/strict';
import {
  createAgentHandleCapture,
  disposeLiveSessionsForTrash,
  getSharedAgentHandleCapture,
} from '../lib/index.js';

let passed = 0;
let failed = 0;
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

function fakeLifecycle(id, { dispose, status = 'idle' } = {}) {
  const agent = { id, status };
  const session = { id, header: { id } };
  const agents = new Map([[id, agent]]);
  const sessions = new Map([[id, session]]);
  const handle = {
    agent,
    calls: 0,
    async dispose() {
      this.calls++;
      if (dispose) return await dispose({ id, agent, session, agents, sessions });
      agents.delete(id);
      sessions.delete(id);
    }
  };
  return { id, agent, session, agents, sessions, handle };
}

console.log('force delete: official AgentHandle lifecycle');
try {
  await test('captures createAgent and resume handles and restores wrappers without disposing', async () => {
    const created = { agent: { id: 'created' }, dispose: async () => { throw new Error('must not dispose on uninstall'); } };
    const resumed = { agent: { id: 'resumed' }, dispose: async () => { throw new Error('must not dispose on uninstall'); } };
    const originalCreate = async () => created;
    const originalResume = async () => resumed;
    const agentLoop = { createAgent: originalCreate, resume: originalResume };
    const capture = createAgentHandleCapture();
    const restore = capture.install(agentLoop);
    assert.equal(await agentLoop.createAgent({ sessionId: 'created' }), created);
    assert.equal(await agentLoop.resume({ resumeSessionId: 'resumed' }), resumed);
    assert.equal(capture.handles.get('created'), created);
    assert.equal(capture.handles.get('resumed'), resumed);
    restore();
    assert.equal(agentLoop.createAgent, originalCreate);
    assert.equal(agentLoop.resume, originalResume);
    assert.equal(capture.handles.size, 0);
  });

  await test('restore deactivates capture under an outer wrapper and restores prototype descriptors', async () => {
    const handle = { agent: { id: 'outer' }, dispose: async () => {} };
    const original = async function () { return handle; };
    class Loop {}
    Loop.prototype.createAgent = original;
    Loop.prototype.resume = original;
    const agentLoop = new Loop();
    const capture = createAgentHandleCapture();
    const restore = capture.install(agentLoop);
    const innerCreate = agentLoop.createAgent;
    const outerCreate = async function (...args) { return await innerCreate.apply(this, args); };
    agentLoop.createAgent = outerCreate;
    restore();
    assert.equal(agentLoop.createAgent, outerCreate, 'outer wrapper must remain installed');
    await agentLoop.createAgent();
    assert.equal(capture.handles.size, 0, 'inactive inner wrapper must not repopulate handles');
    agentLoop.createAgent = innerCreate;
    restore();
    assert.equal(Object.hasOwn(agentLoop, 'createAgent'), false, 'prototype method must be revealed again');
    assert.equal(agentLoop.createAgent, original);
  });

  await test('captures createFromData handles used by session forks', async () => {
    const forked = { agent: { id: 'forked' }, dispose: async () => {} };
    const originalCreateFromData = async () => forked;
    const agentLoop = {
      createAgent: async () => ({ agent: { id: 'created' }, dispose: async () => {} }),
      resume: async () => ({ agent: { id: 'resumed' }, dispose: async () => {} }),
      createFromData: originalCreateFromData
    };
    const capture = createAgentHandleCapture();
    const restore = capture.install(agentLoop);
    assert.equal(await agentLoop.createFromData({}, { id: 'forked' }, { mode: 'create' }), forked);
    assert.equal(capture.handles.get('forked'), forked);
    restore();
    assert.equal(agentLoop.createFromData, originalCreateFromData);
    assert.equal(capture.handles.size, 0);
  });

  await test('captures ctx.agents create/resume/createFromData handles (DSH 0.4.0)', async () => {
    const created = { agent: { id: 'registry-created' }, dispose: async () => {} };
    const resumed = { agent: { id: 'registry-resumed' }, dispose: async () => {} };
    const forked = { agent: { id: 'registry-forked' }, dispose: async () => {} };
    const calls = [];
    const registry = {
      async create(options) { calls.push(['create', options]); return created; },
      async resume(options) { calls.push(['resume', options]); return resumed; },
      async createFromData(data, options) { calls.push(['createFromData', data, options]); return forked; }
    };
    const originalCreate = registry.create;
    const originalResume = registry.resume;
    const originalFromData = registry.createFromData;
    const capture = createAgentHandleCapture();
    assert.equal(typeof capture.installRegistry, 'function', 'capture must expose installRegistry');
    const restore = capture.installRegistry(registry);
    assert.equal(typeof restore, 'function', 'installRegistry must return a disposer');
    const createOptions = { sessionId: 'registry-created' };
    const resumeOptions = { resumeSessionId: 'registry-resumed' };
    const forkData = { id: 'registry-forked' };
    const forkOptions = { agentOptions: { provider: 'x' } };
    assert.equal(await registry.create(createOptions), created);
    assert.equal(await registry.resume(resumeOptions), resumed);
    assert.equal(await registry.createFromData(forkData, forkOptions), forked);
    assert.deepEqual(calls, [
      ['create', createOptions],
      ['resume', resumeOptions],
      ['createFromData', forkData, forkOptions]
    ]);
    assert.equal(capture.handles.get('registry-created'), created);
    assert.equal(capture.handles.get('registry-resumed'), resumed);
    assert.equal(capture.handles.get('registry-forked'), forked);
    restore();
    assert.equal(registry.create, originalCreate);
    assert.equal(registry.resume, originalResume);
    assert.equal(registry.createFromData, originalFromData);
    assert.equal(capture.handles.size, 0);
  });

  await test('registry capture restores prototype descriptors and ignores outer wrappers', async () => {
    const handle = { agent: { id: 'registry-outer' }, dispose: async () => {} };
    const original = async function () { return handle; };
    class Registry {}
    Registry.prototype.create = original;
    Registry.prototype.resume = original;
    Registry.prototype.createFromData = original;
    const registry = new Registry();
    const capture = createAgentHandleCapture();
    const restore = capture.installRegistry(registry);
    assert.equal(Object.hasOwn(registry, 'create'), true);
    const innerCreate = registry.create;
    const outerCreate = async function (...args) { return await innerCreate.apply(this, args); };
    registry.create = outerCreate;
    restore();
    assert.equal(registry.create, outerCreate, 'outer wrapper must remain installed');
    await registry.create();
    assert.equal(capture.handles.size, 0, 'inactive wrapper must not capture handles');
    registry.create = innerCreate;
    restore();
    assert.equal(Object.hasOwn(registry, 'create'), false, 'prototype method must be revealed again');
    assert.equal(registry.create, original);
    assert.equal(Object.hasOwn(registry, 'resume'), false);
    assert.equal(Object.hasOwn(registry, 'createFromData'), false);
  });

  await test('traceable service proxy capture patches and fully restores the raw service instance', async () => {
    const handle = { agent: { id: 'registry-proxy' }, dispose: async () => {} };
    const original = async function () { return handle; };
    class Registry {}
    Registry.prototype.create = original;
    Registry.prototype.resume = original;
    Registry.prototype.createFromData = original;
    const raw = new Registry();
    const originalSymbol = Symbol.for('cordis.original');
    const proxy = new Proxy(raw, {
      get(target, prop, receiver) {
        if (prop === originalSymbol) return target;
        const value = Reflect.get(target, prop, target);
        if (typeof value !== 'function') return value;
        // Cordis wraps method reads in a shadow-call proxy, so proxy.create !== raw.create.
        return function (...args) { return Reflect.apply(value, receiver, args); };
      }
    });
    const capture = createAgentHandleCapture();
    const restore = capture.installRegistry(proxy);
    assert.equal(typeof restore, 'function');
    assert.equal(Object.hasOwn(raw, 'create'), true, 'wrapper must be installed on the raw service');
    assert.equal(await proxy.create({ sessionId: 'registry-proxy' }), handle);
    assert.equal(capture.handles.get('registry-proxy'), handle);
    restore();
    assert.equal(Object.hasOwn(raw, 'create'), false, 'wrapper must be removed from the raw service');
    assert.equal(Object.hasOwn(raw, 'resume'), false);
    assert.equal(Object.hasOwn(raw, 'createFromData'), false);
    assert.equal(raw.create, original);
    assert.equal(capture.handles.size, 0);
  });

  await test('cold sessions need no handle and are skipped', async () => {
    const capture = createAgentHandleCapture();
    const result = await disposeLiveSessionsForTrash(['cold'], {
      agents: new Map(), sessions: new Map(), capture,
    });
    assert.deepEqual(result, []);
  });

  await test('disposes child before parent through official handles', async () => {
    const child = fakeLifecycle('child');
    const parent = fakeLifecycle('parent');
    const agents = new Map([...child.agents, ...parent.agents]);
    const sessions = new Map([...child.sessions, ...parent.sessions]);
    const capture = createAgentHandleCapture();
    capture.handles.set('child', child.handle);
    capture.handles.set('parent', parent.handle);
    const order = [];
    for (const [item, id] of [[child, 'child'], [parent, 'parent']]) {
      item.handle.dispose = async () => {
        order.push(id);
        agents.delete(id);
        sessions.delete(id);
      };
    }
    const result = await disposeLiveSessionsForTrash(['child', 'parent'], { agents, sessions, capture });
    assert.deepEqual(order, ['child', 'parent']);
    assert.deepEqual(result.map(row => row.sessionId), ['child', 'parent']);
    assert.equal(result[0].session, child.session);
    assert.equal(result[1].session, parent.session);
    assert.equal(capture.handles.size, 0);
  });

  await test('missing child handle rejects before disposing parent', async () => {
    const child = fakeLifecycle('child');
    const parent = fakeLifecycle('parent');
    const agents = new Map([...child.agents, ...parent.agents]);
    const sessions = new Map([...child.sessions, ...parent.sessions]);
    const capture = createAgentHandleCapture();
    capture.handles.set('parent', parent.handle);
    await assert.rejects(
      disposeLiveSessionsForTrash(['child', 'parent'], { agents, sessions, capture }),
      error => error.code === 'live-handle-unavailable' && /child/.test(error.message)
    );
    assert.equal(parent.handle.calls, 0);
    assert.equal(agents.size, 2);
  });

  await test('identity mismatch is rejected before any disposal', async () => {
    const item = fakeLifecycle('target');
    const capture = createAgentHandleCapture();
    capture.handles.set('target', { agent: { id: 'other' }, dispose: async () => {} });
    await assert.rejects(
      disposeLiveSessionsForTrash(['target'], { agents: item.agents, sessions: item.sessions, capture }),
      error => error.code === 'live-handle-unavailable'
    );
    assert.equal(item.agents.size, 1);
  });

  await test('official dispose rejection keeps the handle and stops the family', async () => {
    const child = fakeLifecycle('child', { dispose: async () => { throw new Error('injected dispose failure'); } });
    const parent = fakeLifecycle('parent');
    const agents = new Map([...child.agents, ...parent.agents]);
    const sessions = new Map([...child.sessions, ...parent.sessions]);
    const capture = createAgentHandleCapture();
    capture.handles.set('child', child.handle);
    capture.handles.set('parent', parent.handle);
    await assert.rejects(
      disposeLiveSessionsForTrash(['child', 'parent'], { agents, sessions, capture }),
      error => error.code === 'force-dispose-failed' && /injected dispose failure/.test(error.message)
    );
    assert.equal(parent.handle.calls, 0);
    assert.equal(capture.handles.get('child'), child.handle);
  });

  await test('timeout fails closed and retains the handle', async () => {
    const item = fakeLifecycle('slow', { dispose: () => new Promise(() => {}) });
    const capture = createAgentHandleCapture();
    capture.handles.set('slow', item.handle);
    await assert.rejects(
      disposeLiveSessionsForTrash(['slow'], { agents: item.agents, sessions: item.sessions, capture, timeoutMs: 5 }),
      error => error.code === 'lifecycle-check-failed' && /超时/.test(error.message)
    );
    assert.equal(capture.handles.get('slow'), item.handle);
  });

  await test('retry after timeout joins the same in-flight official dispose', async () => {
    const item = fakeLifecycle('slow-retry', {
      dispose: ({ agents, sessions }) => new Promise(resolve => setTimeout(() => { agents.delete('slow-retry'); sessions.delete('slow-retry'); resolve(); }, 20))
    });
    const capture = createAgentHandleCapture();
    capture.handles.set('slow-retry', item.handle);
    await assert.rejects(
      disposeLiveSessionsForTrash(['slow-retry'], { agents: item.agents, sessions: item.sessions, capture, timeoutMs: 5 }),
      error => error.code === 'lifecycle-check-failed'
    );
    const result = await disposeLiveSessionsForTrash(['slow-retry'], { agents: item.agents, sessions: item.sessions, capture, timeoutMs: 100 });
    assert.deepEqual(result.map(row => row.sessionId), ['slow-retry']);
    assert.equal(item.handle.calls, 1, 'retry must reuse the same official dispose promise');
  });

  await test('registry still live after dispose is rejected', async () => {
    const item = fakeLifecycle('zombie', { dispose: async () => {} });
    const capture = createAgentHandleCapture();
    capture.handles.set('zombie', item.handle);
    await assert.rejects(
      disposeLiveSessionsForTrash(['zombie'], { agents: item.agents, sessions: item.sessions, capture }),
      error => error.code === 'lifecycle-check-failed' && /仍为 live/.test(error.message)
    );
    assert.equal(capture.handles.get('zombie'), item.handle);
  });

  await test('official handles survive an in-process plugin reload and remain disposable', async () => {
    const item = fakeLifecycle('hot-reload');
    const registry = {
      async create() { return item.handle; },
      async resume() { return item.handle; },
      async createFromData() { return item.handle; },
    };
    const first = getSharedAgentHandleCapture(registry);
    const restoreFirst = first.installRegistry(registry);
    assert.equal(await registry.create(), item.handle);
    assert.equal(first.handles.get('hot-reload'), item.handle);
    restoreFirst();
    assert.equal(first.handles.get('hot-reload'), item.handle, 'disposing the old plugin instance must not clear the official handle');

    const second = getSharedAgentHandleCapture(registry);
    assert.equal(second, first, 'the live registry must yield the same capture after reload');

    // Simulate DSH HMR evicting and re-evaluating lib/index.js in the same
    // process: a fresh module instance must still find the pre-reload handle.
    const reloadedUrl = new URL('../lib/index.js', import.meta.url);
    reloadedUrl.searchParams.set('hmr', String(Date.now()));
    const reloaded = await import(reloadedUrl.href);
    const afterModuleReload = reloaded.getSharedAgentHandleCapture(registry);
    assert.equal(afterModuleReload, first, 'a re-evaluated module instance must share the process-global capture by registry identity');
    assert.equal(afterModuleReload.handles.get('hot-reload'), item.handle, 'the pre-reload official handle must survive module eviction');
    const restoreSecond = afterModuleReload.installRegistry(registry);
    assert.equal(afterModuleReload.handles.get('hot-reload'), item.handle, 'installing the new capture wrapper must keep the old live handle');
    const disposed = await disposeLiveSessionsForTrash(['hot-reload'], {
      agents: item.agents, sessions: item.sessions, capture: afterModuleReload,
    });
    assert.deepEqual(disposed.map(row => row.sessionId), ['hot-reload']);
    assert.equal(item.handle.calls, 1);
    assert.equal(item.agents.has('hot-reload'), false);
    restoreSecond();
    assert.notEqual(getSharedAgentHandleCapture({}), first, 'an isolated host registry must get its own capture map');
  });
} finally {
  console.log(`\n结果：${passed} 通过 / ${failed} 失败`);
  if (failed > 0) process.exitCode = 1;
}
