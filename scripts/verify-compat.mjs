import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createAgentHandleCapture } from '../lib/index.js';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const host = await readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
const readmeZh = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const readmeEn = await readFile(new URL('../README.en.md', import.meta.url), 'utf8');
assert.equal(manifest.version, '0.8.5');
assert.ok(host.includes('dsh-session-cleaner v0.8.5'), 'buildId must match package version');
assert.equal(manifest.engines.dsh, '>=0.2.2-rc.5', 'lower bound only (verified at 0.3.0-rc.1); no upper bound by policy');
assert.equal(manifest.engines.node, '>=24.9.0', 'Node range must include the verified runtime baseline');
for (const field of ['description', 'about']) {
  assert.match(manifest[field], /0\.3\.0-rc\.1/, `${field} must name the 0.3.0-rc.1 compatibility baseline`);
  assert.doesNotMatch(manifest[field], /0\.4\.0/, `${field} must not pin an upper version bound`);
  assert.doesNotMatch(manifest[field], /0\.2\.3-alpha/, `${field} must not advertise a specific alpha version`);
}
assert.match(readmeZh, /兼容基线.*0\.3\.0-rc\.1/, 'Chinese README must state the 0.3.0-rc.1 compatibility baseline');
assert.match(readmeEn, /0\.3\.0-rc\.1.*compatibility baseline/i, 'English README must state the 0.3.0-rc.1 compatibility baseline');
assert.doesNotMatch(readmeZh + readmeEn, /0\.2\.3-alpha/, 'READMEs must not advertise a specific alpha version');

// rc5 calls createAgent(ownerCtx, options) / resume(ownerCtx, options). The
// capture wrapper must preserve both arguments instead of assuming the older
// single-options call shape.
const ownerCtx = { marker: 'owner' };
const created = { agent: { id: 'created' }, dispose: async () => {} };
const resumed = { agent: { id: 'resumed' }, dispose: async () => {} };
const calls = [];
const agentLoop = {
  async createAgent(...args) { calls.push(['create', ...args]); return created; },
  async resume(...args) { calls.push(['resume', ...args]); return resumed; }
};
const originalCreate = agentLoop.createAgent;
const originalResume = agentLoop.resume;
const capture = createAgentHandleCapture();
const restore = capture.install(agentLoop);
assert.equal(await agentLoop.createAgent(ownerCtx, { sessionId: 'created' }), created);
assert.equal(await agentLoop.resume(ownerCtx, { resumeSessionId: 'resumed' }), resumed);
assert.deepEqual(calls, [
  ['create', ownerCtx, { sessionId: 'created' }],
  ['resume', ownerCtx, { resumeSessionId: 'resumed' }]
]);
assert.equal(capture.handles.get('created'), created);
assert.equal(capture.handles.get('resumed'), resumed);
restore();
assert.equal(agentLoop.createAgent, originalCreate);
assert.equal(agentLoop.resume, originalResume);

console.log('compatibility: 21 passed / 0 failed');
