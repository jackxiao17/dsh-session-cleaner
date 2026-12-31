import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8');
const instrumented = source.replace(
  'exports.apply = apply;',
  'exports.__purgeFailureOf = purgeFailureOf;\n    exports.__shouldOfferForceDelete = shouldOfferForceDelete;\n    exports.__forceDeletePayload = forceDeletePayload;\n    exports.__selectedVisibleIds = selectedVisibleIds;\n    exports.__trashEmptyState = trashEmptyState;\n    exports.__normalizeWorkspaceFilter = normalizeWorkspaceFilter;\n    exports.__shortWorkspaceLabel = shortWorkspaceLabel;\n    exports.__restoreFailureText = restoreFailureText;\n    exports.__callApi = callApi;\n    exports.__performTrash = performTrash;\n    exports.__createLatestRequest = createLatestRequest;\n    exports.apply = apply;'
);
assert.notEqual(instrumented, source, 'client bundle must expose the test injection point');

let captured;
class StubComponent {
  constructor(props) { this.props = props ?? {}; }
  setState() {}
  render() { return null; }
}
const react = new Proxy({
  createElement: (type, props, ...children) => ({ type, props, children }),
  Component: StubComponent,
  PureComponent: StubComponent,
  Fragment: 'Fragment',
  useState: value => [value, () => {}],
  useEffect: () => {},
  useLayoutEffect: () => {},
  useMemo: fn => fn(),
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
  useReducer: (reducer, initial) => [initial, () => {}],
  useSyncExternalStore: (_subscribe, get) => get(),
  createContext: () => ({ Provider: null, Consumer: null }),
  forwardRef: fn => fn,
  memo: fn => fn
}, { get: (target, key) => key in target ? target[key] : () => null });
const fakeRequire = id => {
  if (id === 'react') return react;
  throw new Error(`unexpected require: ${id}`);
};

globalThis.window = { __ModuleLoader__: { load: module => { captured = module; } } };
try {
  new Function('require', instrumented)(fakeRequire);
} finally {
  delete globalThis.window;
}
assert.ok(captured, 'client bundle must register with the module loader');
const exportsObj = captured.factory(fakeRequire);
const summarize = exportsObj.__purgeFailureOf;
const shouldOfferForceDelete = exportsObj.__shouldOfferForceDelete;
const forceDeletePayload = exportsObj.__forceDeletePayload;
const selectedVisibleIds = exportsObj.__selectedVisibleIds;
const trashEmptyState = exportsObj.__trashEmptyState;
const normalizeWorkspaceFilter = exportsObj.__normalizeWorkspaceFilter;
const shortWorkspaceLabel = exportsObj.__shortWorkspaceLabel;
const restoreFailureText = exportsObj.__restoreFailureText;
const callApi = exportsObj.__callApi;
const performTrash = exportsObj.__performTrash;
const createLatestRequest = exportsObj.__createLatestRequest;
assert.equal(typeof summarize, 'function', 'purge result summarizer must exist');
assert.equal(typeof shouldOfferForceDelete, 'function', 'force-delete decision helper must exist');
assert.equal(typeof forceDeletePayload, 'function', 'force-delete payload helper must exist');
assert.equal(typeof selectedVisibleIds, 'function', 'visible-selection helper must exist');
assert.equal(typeof trashEmptyState, 'function', 'empty-state helper must exist');
assert.equal(typeof normalizeWorkspaceFilter, 'function', 'workspace-filter normalization helper must exist');
assert.equal(typeof shortWorkspaceLabel, 'function', 'long workspace labels must have a compact display helper');
assert.equal(typeof restoreFailureText, 'function', 'restore failure summarizer must exist');
assert.equal(typeof callApi, 'function', 'API helper must be exposed for HTTP-error regression coverage');
assert.equal(typeof performTrash, 'function', 'trash flow must be exposed for the refresh regression test');
assert.equal(typeof createLatestRequest, 'function', 'detail request gate must be exposed for the race regression test');

// Regression: clicking Back while a conversation-log request is still in flight
// must invalidate the old response; otherwise the old detail pops back open.
const detailGate = createLatestRequest();
const firstDetailRequest = detailGate.begin();
assert.equal(detailGate.isCurrent(firstDetailRequest), true, 'a fresh detail request is current');
detailGate.invalidate();
assert.equal(detailGate.isCurrent(firstDetailRequest), false, 'leaving the detail view invalidates the in-flight request');
const secondDetailRequest = detailGate.begin();
assert.equal(detailGate.isCurrent(secondDetailRequest), true, 'a new detail request replaces the old one');
assert.equal(detailGate.isCurrent(firstDetailRequest), false, 'an older request can never become current again');
assert.match(source, /const token = detailGate\.current\.begin\(\)/, 'openDetail must own a latest-request token');
assert.match(source, /if \(!detailGate\.current\.isCurrent\(token\)\) return;/, 'stale detail responses must be ignored after awaiting');
assert.match(source, /onRequestClose: leaveDetail/, 'Back/Escape must invalidate the in-flight detail request');
assert.match(source, /onRequestClose: closePanel/, 'closing the whole panel must invalidate the in-flight detail request');

assert.equal(normalizeWorkspaceFilter([{ cwd: 'C:/a' }, { cwd: 'C:/b' }], 'C:/a'), 'C:/a', 'an existing workspace filter stays selected');
assert.equal(normalizeWorkspaceFilter([{ cwd: 'C:/b' }], 'C:/a'), '', 'a workspace filter whose items all disappeared falls back to all workspaces');
assert.equal(normalizeWorkspaceFilter([], ''), '', 'no filter stays empty');

const longWorkspace = 'F:\\DeepSeekHarness-workspace\\dsh-session-cleaner';
const compactWorkspace = shortWorkspaceLabel(longWorkspace);
assert.ok(compactWorkspace.length <= 26, 'the compact workspace label must respect the fixed-width character budget');
assert.ok(compactWorkspace.startsWith('F:\\') && compactWorkspace.includes('…') && compactWorkspace.endsWith('dsh-session-cleaner'), 'long workspace paths keep the drive and recognizable tail around a middle ellipsis');
assert.equal(shortWorkspaceLabel('C:\\short'), 'C:\\short', 'a short workspace path stays unchanged');
assert.equal(shortWorkspaceLabel('F:\\very-long-parent-directory-name\\client-a\\src'), 'F:\\…\\client-a\\src', 'a long workspace path keeps as many trailing directories as fit');

const restoreFailures = restoreFailureText([
  { id: 'session-a', message: 'target exists' },
  { id: 'session-b', message: 'disk busy' }
], 3, key => key === 'trash.restorePartialFailure' ? '恢复失败 {failed} 项（共 {total} 项）：{details}' : key);
assert.equal(restoreFailures, '恢复失败 2 项（共 3 项）：session-a: target exists；session-b: disk busy', 'batch restore reports every failed id and attempts all items');
assert.equal(restoreFailureText([], 3, key => key), '', 'a fully successful restore has no failure text');
assert.match(source, /const failures = \[\];/, 'restore collects failures instead of stopping at the first error');
assert.match(source, /failures\.push\(\{ id, message: String\(error\) \}\);/, 'a transport error on one restore item still allows later items to be attempted');

const previousForHttpTest = globalThis.fetch;
globalThis.fetch = async () => ({ ok: false, status: 403, text: async () => 'Forbidden' });
try {
  assert.deepEqual(await callApi('/trash/list', {}), { ok: false, error: 'HTTP 403: Forbidden' }, 'plain-text HTTP failures become readable errors instead of JSON syntax exceptions');
  const liveConflict = { ok: false, code: 'session-active', forceAvailable: true, error: '该会话仍在运行或已打开，请先结束并关闭会话后再删除' };
  globalThis.fetch = async () => ({ ok: false, status: 409, text: async () => JSON.stringify(liveConflict) });
  const structuredFailure = await callApi('/trash', { sessionId: 'session-live' });
  assert.deepEqual(structuredFailure, liveConflict, 'structured 409 JSON must be returned unchanged so code and forceAvailable survive');
  assert.equal(shouldOfferForceDelete(structuredFailure, false), true, 'a live 409 with forceAvailable must still open the force-delete confirmation');
  assert.equal(structuredFailure.error.startsWith('HTTP '), false, 'structured host errors must not be replaced by an HTTP-prefixed string');
} finally {
  globalThis.fetch = previousForHttpTest;
}

assert.equal(summarize({ results: [{ sessionId: 'a', deleted: true }] }), null, 'all deleted must be success');
assert.equal(summarize({ results: [] }, true), null, 'empty bin may legitimately return zero rows');
const emptyPurge = summarize({ results: [] });
assert.equal(emptyPurge.count, 1, 'nonempty purge with zero rows must not report success');
assert.equal(emptyPurge.total, 0);

const partial = summarize({ results: [
  { sessionId: 'a', deleted: true },
  { sessionId: 'b', deleted: false, error: 'schedule delete failure' },
  { sessionId: 'c', deleted: false, reason: 'skipped' }
] });
assert.equal(partial.count, 2, 'partial failure count must include every undeleted row');
assert.equal(partial.total, 3, 'partial failure total must preserve requested row count');
assert.match(partial.details.join('\n'), /b: schedule delete failure/, 'failure details must include session id and error');
assert.match(partial.details.join('\n'), /c: skipped/, 'failure details must include skip reason');

const malformed = summarize(null);
assert.equal(malformed.count, 1, 'malformed purge response must fail closed');
assert.equal((source.match(/purgeFailureOf\(r\.result/g) ?? []).length, 2, 'purge and empty handlers must both inspect per-item results');

assert.equal(shouldOfferForceDelete({ code: 'session-active', forceAvailable: true }, false), true, 'live-session refusal must offer force confirmation');
assert.equal(shouldOfferForceDelete({ code: 'session-active', forceAvailable: false }, false), false, 'job/terminal refusal must not offer force confirmation');
assert.equal(shouldOfferForceDelete({ code: 'session-active' }, true), false, 'force refusal must not reopen confirmation');
assert.equal(shouldOfferForceDelete({ code: 'unsupported-backend' }, false), false, 'unrelated errors must not offer force deletion');
assert.deepEqual(forceDeletePayload('session-a', false), { sessionId: 'session-a' }, 'ordinary payload must stay unchanged');
assert.deepEqual(forceDeletePayload('session-a', true), { sessionId: 'session-a', force: true }, 'confirmed payload must set force');
assert.match(source, /id: "session-cleaner-force-delete"/, 'force confirmation must register in shell.overlay');
assert.match(source, /"force\.title"/, 'force confirmation title must be localized');
assert.match(source, /"force\.message"/, 'force warning must be localized');
assert.match(source, /"force\.confirm"/, 'force action label must be localized');
assert.match(source, /"toast\.liveHandleUnavailable"/, 'missing official handle guidance must be localized');
assert.match(source, /r\.reason === "live-handle-unavailable"/, 'missing-handle reason must select the specific guidance');
assert.ok(!source.includes('toastStore'), 'native context-menu notices replace the private toast store');
assert.ok(!source.includes('@deepseek-ai/dsh-client-ui-primitives'), 'client must not load DSH Client internals');
assert.ok(!source.includes('detectTheme'), 'client must follow the official theme hook, not DOM sniffing');

const visible = [{ id: 'visible-a' }, { id: 'visible-b' }];
assert.deepEqual(selectedVisibleIds(visible, new Set(['visible-b', 'hidden-c'])), ['visible-b'], 'bulk actions must ignore checked rows hidden by filters');
assert.deepEqual(selectedVisibleIds([], new Set(['hidden-c'])), [], 'empty filters must never act on hidden selections');

const baseEmpty = { items: [{ id: 'a' }], keyword: '', workspaceFilter: '', searching: false, loadError: '', contentMatches: null };
assert.equal(trashEmptyState({ ...baseEmpty, items: [] }), 'empty', 'an actually empty bin keeps the empty-bin message');
assert.equal(trashEmptyState({ ...baseEmpty, keyword: 'nothing' }), 'noMatches', 'a title miss must not claim the whole bin is empty');
assert.equal(trashEmptyState({ ...baseEmpty, workspaceFilter: 'ws-none' }), 'noMatches', 'a workspace-filter miss must not claim the whole bin is empty');
assert.equal(trashEmptyState({ ...baseEmpty, searching: true }), 'searching', 'content search shows a searching state');
assert.equal(trashEmptyState({ ...baseEmpty, loadError: 'disk failed' }), 'error', 'a list failure shows an error state instead of endless loading');
assert.equal(trashEmptyState({ ...baseEmpty, keyword: 'x', contentMatches: { other: 2 } }), 'noMatches', 'a content-search miss shows no-match state');

assert.match(source, /setKeyword\(e\.target\.value\);\s*setChecked\(new Set\(\)\)/, 'keyword changes clear the selection');
assert.match(source, /setWorkspaceFilter\(e\.target\.value\); setChecked\(new Set\(\)\)/, 'workspace changes clear the selection');
assert.match(source, /\}, \[keyword, searchContent, open\]\);/, 'content search must cancel on close and rerun when the panel reopens');
assert.match(source, /function SclModal\(/, 'dialogs share the SclModal accessibility implementation');
assert.match(source, /event\.key !== "Tab"/, 'dialogs trap keyboard focus');
assert.match(source, /event\.key !== "Escape"/, 'dialogs handle Escape in a stack-aware way');
assert.match(source, /modalStack\[modalStack\.length - 1\]/, 'Escape closes only the topmost dialog even when focus is outside it');
assert.match(source, /window\.addEventListener\("keydown", onModalTab, true\)/, 'Tab trapping is attached at window capture so focus on body cannot escape');
assert.match(source, /window\.addEventListener\("keydown", onModalEscape, true\)[\s\S]{0,120}onModalTab/, 'Tab and Escape share the modal-stack lifetime');
assert.match(source, /active === panel \|\| !panel\.contains\(active\)/, 'a focused dialog panel or body counts as outside the tab cycle');
assert.match(source, /initialFocus === "panel"\s*\? panel\s*: panel\.querySelector/, 'dialogs can opt into focus on the panel without selecting an input');
assert.match(source, /const preferred = outside \? panel\.querySelector\("\[data-autofocus\]"\) : null;/, 'Tab from the focused panel enters at its preferred control');
assert.match(source, /const target = preferred && focusables\.includes\(preferred\) \? preferred : first;/, 'the preferred Tab target must still be focusable');
assert.match(source, /onRequestClose: closePanel, busy, useTheme, initialFocus: "panel"/, 'the recycle bin opens with focus on its panel instead of the search input');
assert.doesNotMatch(source, /ref: searchRef,[\s\S]{0,300}?autoFocus: true/, 'the recycle-bin search input must not autofocus when the panel opens');
assert.match(source, /event\.isComposing \|\| event\.keyCode === 229/, 'Escape during IME composition must not close the dialog');
assert.match(source, /searchRef\.current\?\.focus\(\{ preventScroll: true \}\)/, 'after a busy operation drops focus to body it returns to the search field');
assert.match(source, /else if \(failures\.length > 0\) \{[\s\S]{0,220}await refreshList\(\);/, 'a fully failed restore still refreshes stale rows from the list');
assert.match(source, /setContentMatches\(null\);\s*setSearching\(false\);\s*setItems\(null\)/, 'reopening the panel clears stale content-search hits before the new search');
assert.match(source, /className: "scl-fade scl-mdUser"/, 'collapsed questions keep the user role color');
assert.match(source, /h\("div", \{ className: "scl-role" \}, t\("detail.you"\)\)/, 'conversation log shows the user role label');
assert.match(source, /h\("div", \{ key: "role", className: "scl-role", style: \{ marginTop: 8 \} \}, t\("detail.assistant"\)\)/, 'conversation log shows the assistant role label');
assert.match(source, /h\("span", \{ className: "scl-collapsedLabel" \}, t\("detail.you"\) \+ ":"\)/, 'collapsed rows keep the visible user label');
assert.ok(!source.includes('scl-srOnly'), 'conversation log role labels are no longer visually hidden');
assert.match(source, /className: "scl-turn", key: i, onClick: toggle/, 'the whole conversation turn remains clickable like 0.8.8');
assert.match(source, /onClick: \(event\) => \{ event\.stopPropagation\(\); toggle\(\); \}/, 'the accessible turn header does not double-toggle the card');
assert.match(source, /"data-autofocus": ""/, 'dialogs specify a safe initial focus target');
assert.match(source, /className: "scl-btn", "data-autofocus": "",[\s\S]{0,100}onClick: close/, 'force confirmation focuses its cancel button');
assert.match(source, /role: "alert"/, 'errors use an alert live region');
assert.match(source, /role: "status"/, 'success feedback uses a status live region');
assert.match(source, /aria-busy/, 'dialogs expose busy state');
assert.match(source, /hostCtx\?\.sessions\?\.refresh/, 'client uses the public Sessions refresh method');
assert.match(source, /await refreshList\(\);\s*await refreshSidebar\(\);/, 'restore refreshes the session baseline after rewriting files');
assert.match(source, /h\(TrashIcon, \{ size: wide \? 16 : 18 \}\)/, 'footer entry uses the plugin trash-can icon');
assert.ok(!source.includes('ArchiveIcon'), 'footer entry no longer uses the archive icon');
assert.ok(!source.includes('scl-countBadge'), 'footer entry must not render a count badge beside the recycle-bin title');
assert.ok(!source.includes('trash.buttonCount'), 'footer entry must not expose count-bearing labels');
assert.ok(!source.includes('trashCountStore'), 'footer entry must not maintain a separate count store');
assert.match(source, /h\("div", \{ className: "scl-searchGroup" \}/, 'the search field and content checkbox are grouped as one flexible unit');
assert.match(source, /h\("div", \{ className: "scl-filterGroup" \}/, 'workspace, sort and direction controls are grouped so the direction button cannot wrap alone');
assert.match(source, /workspaces\.map\(\(cwd\) => h\("option", \{ key: cwd, value: cwd, title: cwd \}, shortWorkspaceLabel\(cwd\)\)\)/, 'workspace options abbreviate long paths and retain the full path as a tooltip');
assert.match(source, /title: workspaceTitle/, 'the workspace select exposes the full selected path on hover');
assert.match(source, /"trash\.search": "搜索标题"/, 'the Chinese search placeholder is concise');
assert.match(source, /"trash\.search": "Search titles"/, 'the English search placeholder fits the fixed layout');
assert.match(source, /"trash\.searchContent": "Content"/, 'the English content-search label is shortened');
assert.match(source, /"trash\.searchContentHint": "Also search message content"/, 'the shortened English label keeps an explanatory tooltip');

// Regression: after moving a cold Session, the Host no longer lists it but the
// Client still holds its old summary. Without sessions.refresh() the deleted
// Session detaches from its Workspace account and shows under DSH "Ungrouped".
const calls = { refresh: 0, trash: 0, list: 0, notice: [] };
const previousFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url).endsWith('/trash')) {
    calls.trash++;
    return { json: async () => ({ ok: true, result: { trashed: true } }) };
  }
  if (String(url).endsWith('/trash/list')) {
    calls.list++;
    return { json: async () => ({ ok: true, result: { items: [], totalBytes: 0, nextPurgeAt: null } }) };
  }
  throw new Error(`unexpected fetch: ${String(url)} ${init?.method ?? ''}`);
};
try {
  const applyCtx = {
    effect(fn) { return fn(); },
    locale: { register: () => () => {}, bind: () => key => key },
    slots: {
      inject(name, fn) {
        const result = fn();
        if (result && typeof result[Symbol.iterator] === 'function') for (const _ of result) { /* drain registrations */ }
        return () => {};
      },
      register: () => ({})
    },
    contextMenus: { register: () => () => {}, notify: (text, success) => calls.notice.push({ text, success }) },
    sessions: {
      async refresh() { calls.refresh++; },
      async refreshProjections() { throw new Error('the full baseline refresh must be preferred'); }
    }
  };
  exportsObj.apply(applyCtx);
  assert.equal(calls.refresh, 1, 'plugin application refreshes a stale baseline left by an earlier version');
  calls.refresh = 0;
  await performTrash('session-refresh-test', key => key);
  assert.equal(calls.trash, 1, 'trash performs exactly one delete request');
  assert.equal(calls.refresh, 1, 'successful trash refreshes the public Sessions baseline to remove the deleted row');
  assert.equal(calls.list, 0, 'successful trash no longer fetches a count for a footer badge');
  assert.equal(calls.notice[0]?.success, true, 'successful trash still reports native success feedback');
} finally {
  globalThis.fetch = previousFetch;
}

console.log('client behavior: passed');
