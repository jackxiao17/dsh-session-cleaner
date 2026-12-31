import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAgentHandleCapture } from '../lib/index.js';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const host = await readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
const readmeZh = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const readmeEn = await readFile(new URL('../README.en.md', import.meta.url), 'utf8');
assert.equal(manifest.version, '0.8.9');
assert.ok(host.includes('dsh-session-cleaner v0.8.9'), 'buildId must match package version');
assert.equal(manifest.engines.dsh, '>=0.4.0-rc.2', 'DSH range must state the verified lower bound only, with no upper bound');
assert.equal(manifest.engines.node, '^24.22.3 || >=26.13.1', 'Node range must match the verified DSH 0.4.0-rc.2 host baseline');
for (const field of ['description', 'about']) {
  assert.match(manifest[field], /0\.4\.0-rc\.2/, `${field} must name the 0.4.0-rc.2 verification baseline`);
  assert.match(manifest[field], /不设上限/, `${field} must state that engines.dsh has no upper bound`);
  assert.doesNotMatch(manifest[field], /0\.3\.0-rc\.5/, `${field} must not retain the old verification baseline`);
  assert.doesNotMatch(manifest[field], /0\.2\.3-alpha/, `${field} must not advertise a specific alpha version`);
}
assert.match(manifest.about, /no upper bound/i, 'the English About half must also state the no-upper-bound policy');
assert.doesNotMatch(manifest.about, /\^0\.4\.0|only loads on DSH/, 'About must not claim an upper-bounded load range');
assert.match(readmeZh, /验证基线.*0\.4\.0-rc\.2/, 'Chinese README must state the 0.4.0-rc.2 verification baseline');
assert.match(readmeEn, /verification baseline.*0\.4\.0-rc\.2/i, 'English README must state the 0.4.0-rc.2 verification baseline');
assert.match(readmeZh, /不设上限/, 'Chinese README must state that engines.dsh has no upper bound');
assert.match(readmeEn, /no upper bound/i, 'English README must state that engines.dsh has no upper bound');
assert.doesNotMatch(readmeZh + readmeEn, /0\.9\.[0-9]/, 'release docs must use the next GitHub version 0.8.9, not unpublished 0.9.x numbers');
assert.doesNotMatch(readmeZh + readmeEn, /0\.2\.3-alpha/, 'READMEs must not advertise a specific alpha version');
assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-context-menu'), 'Client activation must wait for the official context-menu module');
assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-theme'), 'Client activation must wait for the official theme module');
for (const file of ['lib/client.js', 'lib/index.js', 'lib/host-compat.js', 'lib/deletion-lock.js']) {
  const text = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  assert.ok(!text.includes('@deepseek-ai/dsh-client-ui-primitives'), `${file} must not import DSH Client internals`);
}

// Current DSH calls createAgent(ownerCtx, options), resume(ownerCtx, options)
// and, for a Session Fork, createFromData(ownerCtx, data, options). The capture
// wrapper must preserve every argument and record all returned official handles.
const ownerCtx = { marker: 'owner' };
const created = { agent: { id: 'created' }, dispose: async () => {} };
const resumed = { agent: { id: 'resumed' }, dispose: async () => {} };
const forked = { agent: { id: 'forked' }, dispose: async () => {} };
const forkData = { id: 'forked' };
const forkOptions = { mode: 'create' };
const calls = [];
const agentLoop = {
  async createAgent(...args) { calls.push(['create', ...args]); return created; },
  async resume(...args) { calls.push(['resume', ...args]); return resumed; },
  async createFromData(...args) { calls.push(['createFromData', ...args]); return forked; }
};
const originalCreate = agentLoop.createAgent;
const originalResume = agentLoop.resume;
const originalFromData = agentLoop.createFromData;
const capture = createAgentHandleCapture();
const restore = capture.install(agentLoop);
assert.equal(await agentLoop.createAgent(ownerCtx, { sessionId: 'created' }), created);
assert.equal(await agentLoop.resume(ownerCtx, { resumeSessionId: 'resumed' }), resumed);
assert.equal(await agentLoop.createFromData(ownerCtx, forkData, forkOptions), forked);
assert.deepEqual(calls, [
  ['create', ownerCtx, { sessionId: 'created' }],
  ['resume', ownerCtx, { resumeSessionId: 'resumed' }],
  ['createFromData', ownerCtx, forkData, forkOptions]
]);
assert.equal(capture.handles.get('created'), created);
assert.equal(capture.handles.get('resumed'), resumed);
assert.equal(capture.handles.get('forked'), forked);
restore();
assert.equal(agentLoop.createAgent, originalCreate);
assert.equal(agentLoop.resume, originalResume);
assert.equal(agentLoop.createFromData, originalFromData);

// DSH 0.4.0 removes the creation methods from AgentLoop. The registry
// (ctx.agents) now owns create/resume/createFromData and returns AgentHandle.
// Registration capture must wrap those methods, preserve arguments/results,
// and restore the original methods on uninstall.
const registry = {
  async create(...args) { registryCalls.push(['create', ...args]); return registryCreated; },
  async resume(...args) { registryCalls.push(['resume', ...args]); return registryResumed; },
  async createFromData(...args) { registryCalls.push(['createFromData', ...args]); return registryForked; }
};
const registryCalls = [];
const registryCreated = { agent: { id: 'registry-created' }, dispose: async () => {} };
const registryResumed = { agent: { id: 'registry-resumed' }, dispose: async () => {} };
const registryForked = { agent: { id: 'registry-forked' }, dispose: async () => {} };
const originalRegistryCreate = registry.create;
const originalRegistryResume = registry.resume;
const originalRegistryFromData = registry.createFromData;
const registryCapture = createAgentHandleCapture();
assert.equal(typeof registryCapture.installRegistry, 'function', 'capture must support the 0.4.0 AgentRegistry API');
const restoreRegistry = registryCapture.installRegistry(registry);
assert.equal(typeof restoreRegistry, 'function', 'registry capture must return a disposer');
assert.equal(await registry.create({ sessionId: 'registry-created' }), registryCreated);
assert.equal(await registry.resume({ resumeSessionId: 'registry-resumed' }), registryResumed);
assert.equal(await registry.createFromData({ id: 'registry-forked' }, { agentOptions: {} }), registryForked);
assert.deepEqual(registryCalls, [
  ['create', { sessionId: 'registry-created' }],
  ['resume', { resumeSessionId: 'registry-resumed' }],
  ['createFromData', { id: 'registry-forked' }, { agentOptions: {} }]
]);
assert.equal(registryCapture.handles.get('registry-created'), registryCreated);
assert.equal(registryCapture.handles.get('registry-resumed'), registryResumed);
assert.equal(registryCapture.handles.get('registry-forked'), registryForked);
restoreRegistry();
assert.equal(registry.create, originalRegistryCreate);
assert.equal(registry.resume, originalRegistryResume);
assert.equal(registry.createFromData, originalRegistryFromData);
assert.equal(registryCapture.handles.size, 0);
assert.equal(createAgentHandleCapture().installRegistry({ create: async () => {}, list() {} }), undefined,
  'a registry without resume/createFromData must not be treated as the 0.4.0 creation surface');

console.log('compatibility: passed');
