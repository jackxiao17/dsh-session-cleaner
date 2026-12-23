import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAgentHandleCapture } from '../lib/index.js';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const host = await readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
const readmeZh = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const readmeEn = await readFile(new URL('../README.en.md', import.meta.url), 'utf8');
assert.equal(manifest.version, '0.8.7');
assert.ok(host.includes('dsh-session-cleaner v0.8.7'), 'buildId must match package version');
assert.equal(manifest.engines.dsh, '>=0.2.2-rc.5', 'lower bound only (verified at 0.3.0-rc.5); no upper bound by policy');
assert.equal(manifest.engines.node, '>=24.9.0', 'Node range must include the verified runtime baseline');
for (const field of ['description', 'about']) {
  assert.match(manifest[field], /0\.3\.0-rc\.5/, `${field} must name the 0.3.0-rc.5 verification baseline`);
  assert.doesNotMatch(manifest[field], /0\.4\.0/, `${field} must not pin an upper version bound`);
  assert.doesNotMatch(manifest[field], /0\.2\.3-alpha/, `${field} must not advertise a specific alpha version`);
}
assert.match(readmeZh, /验证基线.*0\.3\.0-rc\.5/, 'Chinese README must state the 0.3.0-rc.5 verification baseline');
assert.match(readmeEn, /verification baseline.*0\.3\.0-rc\.5/i, 'English README must state the 0.3.0-rc.5 verification baseline');
assert.doesNotMatch(readmeZh + readmeEn, /0\.2\.3-alpha/, 'READMEs must not advertise a specific alpha version');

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

console.log('compatibility: 24 passed / 0 failed');
