import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8');
const match = source.match(/const CSS = `([\s\S]*?)`;/);
assert.ok(match, 'client stylesheet must exist');
const css = match[1];
const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
let passed = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  passed++;
}
function declarations(selector) {
  const rules = [...cssWithoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(match => match[1].split(',').map(part => part.trim()).includes(selector));
  assert.ok(rules.length > 0, `missing CSS rule: ${selector}`);
  return rules.flatMap(rule => rule[2].split(';').map((part) => part.trim()).filter(Boolean));
}
function has(selector, declaration) {
  return declarations(selector).includes(declaration);
}

const wide = declarations('.scl-footerSlot');
ok(wide.includes('flex:1 1 auto'), 'wide recycle-bin slot must fill remaining footer space');
ok(wide.includes('min-width:0'), 'wide recycle-bin slot must be allowed to shrink beside theme toggle');
ok(!wide.some((item) => item.startsWith('width:100%')), 'wide recycle-bin slot must not claim the whole footer row');
ok(!wide.includes('flex:0 0 auto'), 'wide recycle-bin slot must not shrink to its label width');

const rail = declarations('.scl-railOnly');
ok(rail.includes('flex:0 0 36px'), 'collapsed recycle-bin slot must keep its 36px rail footprint');
ok(rail.includes('width:36px'), 'collapsed recycle-bin slot must stay centered in the rail');
ok(has('.scl-footerBtnRail', 'width:36px'), 'collapsed recycle-bin button must remain 36px');
ok(has('.scl-footerBtnRail', 'min-width:36px'), 'collapsed recycle-bin button must not shrink');

ok(has('.scl-footerBtn', 'background:var(--dsw-alias-button-elevated-fill)'), 'footer entry keeps the polished host-style raised button surface');
ok(has('.scl-footerBtn', 'color:var(--dsw-alias-label-primary)'), 'footer entry uses the primary label token on its raised surface');
ok(has('.scl-footerBtn', 'min-height:38px'), 'footer entry keeps the comfortable 38px hit area');
ok(has('.scl-footerBtn', 'justify-content:center'), 'footer entry label stays centered like a real action button');
ok(has('.scl-footerBtn:hover', 'background:var(--dsw-alias-button-floating-hover)'), 'footer hover follows the host floating-button token');
ok(!css.includes('scl-countBadge'), 'footer entry has no count badge like the previous 0.8.8 interface');
ok(css.includes('var(--dsw-specific-sidebar-glass-fill)') && css.includes('var(--dsw-specific-sidebar-glass-collapsed-fill)'), 'macOS glass sidebar tokens are honored in wide and rail states');

ok(has('.scl-btnDanger', 'color:var(--dsw-alias-label-primary-foreground)'), 'filled danger buttons use the matching foreground token');
ok(has('.scl-btnDanger:hover:not(:disabled)', 'background:var(--dsw-alias-state-error-primary)'), 'danger confirmation keeps its error fill on hover');
ok(has('.scl-miniBtn', 'background:var(--dsw-alias-bg-layer-3)'), 'secondary buttons restore the 0.8.8 neutral filled surface');
ok(has('.scl-miniBtn', 'border-color:var(--dsw-alias-border-l2)'), 'secondary buttons restore the 0.8.8 hairline border');
ok(has('.scl-miniBtn', 'color:var(--dsw-alias-label-primary)'), 'secondary buttons restore the 0.8.8 neutral label color');
ok(has('.scl-miniBtn', 'min-height:26px'), 'secondary buttons restore the 0.8.8 compact height');
ok(has('.scl-dangerGhost', 'color:var(--dsw-alias-state-error-primary)'), 'destructive secondary actions color only their text');
ok(has('.scl-dangerGhost', 'background:transparent'), 'destructive secondary actions restore the 0.8.8 transparent surface');
ok(has('.scl-dangerGhost', 'border-color:var(--dsw-alias-border-l1)'), 'destructive secondary actions restore the 0.8.8 hairline border');
ok(has('.scl-turnBadge', 'color:var(--dsw-alias-state-done-primary)'), 'turn badges restore the 0.8.8 violet accent');
ok(has('.scl-md pre', 'background:color-mix(in srgb,var(--dsw-alias-label-secondary) 14%,transparent)'), 'code blocks keep a visible surface in both light and dark themes');
ok(has('.scl-md code', 'background:color-mix(in srgb,var(--dsw-alias-label-secondary) 16%,transparent)'), 'inline code keeps a visible surface in both light and dark themes');
ok(has('.scl-mdUser', 'color:color-mix(in srgb,var(--dsw-alias-link) 88%,var(--dsw-alias-label-primary))'), 'user messages restore the 0.8.8 blue with a contrast-safe link-token mix');
ok(has('.scl-mdModel', 'color:color-mix(in srgb,var(--dsw-alias-state-success-primary) 62%,var(--dsw-alias-label-primary))'), 'assistant messages restore the 0.8.8 green with a contrast-safe success-token mix');
ok(!declarations('.scl-mdUser').some(item => item.startsWith('border-left') || item.startsWith('padding-left')), 'conversation log has no left rule or indent beside user messages');
ok(!declarations('.scl-mdModel').some(item => item.startsWith('border-left') || item.startsWith('padding-left')), 'conversation log has no alignment rule or indent beside assistant messages');
ok(has('.scl-modalHeader', 'border-bottom:1px solid var(--dsw-alias-border-l1)'), 'modal headers restore the 0.8.8 hairline divider');
ok(!declarations('.scl-tRow').some(item => item.startsWith('background') && !item.includes('transparent')), 'recycle-bin rows restore the 0.8.8 transparent surface');
ok(!declarations('.scl-turn').some(item => item.startsWith('background:var(--dsw-alias-bg-layer-2)')), 'conversation turns restore the 0.8.8 transparent surface');
ok(has('.scl-role', 'color:var(--dsw-alias-label-secondary)'), 'role labels are visible again in secondary text color');
ok(has('.scl-role', 'font-weight:600'), 'role labels stay visually distinct from body text');
ok(has('.scl-input:focus-visible', 'outline:none'), 'search input focus does not add an outer outline box');
ok(has('.scl-input:focus-visible', 'border-color:var(--dsw-alias-brand-primary)'), 'search input focus highlights its existing border');
ok(has('.scl-select:focus-visible', 'outline:none'), 'select focus does not add an outer outline box');
ok(has('.scl-searchGroup', 'min-width:0'), 'the search group can shrink instead of pushing controls to another row');
ok(has('.scl-input', 'min-width:0'), 'the search field can shrink within its group');
ok(has('.scl-input', 'text-overflow:ellipsis'), 'long search text and placeholder are visually ellipsized');
ok(has('.scl-filterGroup', 'flex-wrap:nowrap'), 'workspace, sort and direction controls stay on one line inside their group');
ok(has('.scl-selectWorkspace', 'width:200px') && has('.scl-selectWorkspace', 'flex:0 0 200px'), 'workspace select has a fixed width');
ok(has('.scl-selectSort', 'width:118px') && has('.scl-selectSort', 'flex:0 0 118px'), 'sort select has a fixed width');
ok(has('.scl-noticeSuccess', 'background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 11%,transparent)'), 'success notices use a tinted surface instead of low-contrast green text');
ok(has('.scl-noticeError', 'background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 9%,transparent)'), 'error notices use a tinted surface instead of raw state text');

const body = css.slice(0, css.indexOf('@media'));
ok(!/#[0-9a-f]{3,8}\b/iu.test(body), 'stylesheet contains no hardcoded hex palette');
const colorDeclarations = [...body.matchAll(/(?:^|[{;])([a-z-]+):([^;}]+)/gu)]
  .filter(([, property]) => /^(?:color|background|border|outline|accent-color)$/u.test(property) || /^border-(?:color|top|bottom|left|right)$/u.test(property))
  .map(([, property, value]) => ({ property, value: value.trim() }));
ok(colorDeclarations.every(item => /^(?:0|none)(?:\s|$)/u.test(item.value) || item.value.includes('transparent') || item.value.includes('var(--dsw-') || item.value.includes('color-mix(') || item.value.includes('currentColor') || item.value === 'inherit'), 'every explicit color declaration is a DSH token, color-mix, currentColor, inherit, transparent, or a non-color reset');
ok(css.includes(':focus-visible'), 'interactive controls expose focus-visible styles');
const outlineSelectors = [...cssWithoutComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .filter(match => match[2].split(';').map(part => part.trim()).includes('outline:2px solid var(--dsw-alias-brand-primary)'))
  .flatMap(match => match[1].split(',').map(part => part.trim()));
ok(!outlineSelectors.includes('.scl-input:focus-visible') && !outlineSelectors.includes('.scl-select:focus-visible'), 'form fields do not receive the extra outer focus ring');
ok(css.includes('@media (prefers-reduced-motion:reduce)'), 'reduced-motion preference disables transitions');

console.log(`client layout: ${passed} passed / 0 failed`);
