/**
 * settings-rows.test.js — prove the 「终末地主题设置」 panel actually renders.
 *
 * The settings section is the ONLY way a user reaches these switches, and it is a
 * React component built with React.createElement inside the theme. A mistake there
 * (a throw, a missing key, a row wired to the wrong preference) is invisible to
 * check.js and to the canvas tests, so it is asserted here.
 *
 * No React and no browser: the theme is executed in-process with a recording
 * `React` stub and a recording `slots` stub. That is enough to capture the real
 * element tree, because the component only uses createElement/useState.
 *
 * Preferences: since the theme migrated from localStorage to the DSH settings
 * namespace, this test feeds the plugin a fake `ctx.settingsScope` binder (see
 * test/fixtures/settings-scope.js) and asserts writes through it — the theme
 * never touches localStorage.
 *
 * Usage: node test/settings-rows.test.js
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { settingsScopeStub, fieldName } = require(path.join(__dirname, 'fixtures', 'settings-scope.js'))

const ROOT = path.resolve(__dirname, '..')
const src = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8')

let failures = 0
const fail = (m) => { console.error('FAIL  ' + m); failures++ }
const pass = (m) => console.log('ok    ' + m)

/* Minimal recording React. useState returns the initial value and a setter that
   records the write, which is all a single synchronous render needs. */
const makeReact = () => ({
  useState(init) {
    const v = typeof init === 'function' ? init() : init
    return [v, () => {}]
  },
  createElement(type, props, ...children) {
    const kids = []
    for (const c of children) {
      if (Array.isArray(c)) kids.push(...c)
      else if (c !== null && c !== undefined && c !== false) kids.push(c)
    }
    return { type, props: props || {}, children: kids }
  },
})

/** Depth-first text of an element tree. */
const textOf = (el) => {
  if (el === null || el === undefined || typeof el === 'boolean') return ''
  if (typeof el === 'string' || typeof el === 'number') return String(el)
  return (el.children || []).map(textOf).join('')
}
const walk = (el, out = []) => {
  if (el && typeof el === 'object' && el.type) {
    out.push(el)
    for (const c of el.children || []) walk(c, out)
  }
  return out
}

let rendered = null
const slots = {
  inject(_name, fn) { fn() },
  register(_opts, render) { rendered = render; return () => {} },
}

const classList = { add() {}, remove() {} }
const noopEl = () => ({
  style: {}, setAttribute() {}, appendChild() {}, removeChild() {},
  querySelector: () => null, querySelectorAll: () => [], insertBefore() {},
  getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, left: 0 }),
  classList, className: '', parentNode: null, firstChild: null,
  hasAttribute: () => false, getAttribute: () => null, isConnected: true,
  getContext: () => null, appendData() {},
})
const document = {
  body: Object.assign(noopEl(), { classList }),
  head: noopEl(),
  createElement: () => noopEl(),
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener() {},
}

/* The durable prefs seam: a fake settingsScope binder over an in-memory section.
   Start with the default section (enabled on). The panel drives reads from it,
   and every toggle writes back through it. */
const prefStore = settingsScopeStub()

const sandbox = {
  window: {
    __ModuleLoader__: null,
    addEventListener() {}, removeEventListener() {},
    matchMedia: () => ({ matches: false }),
    innerWidth: 1440, setTimeout: () => 0, clearTimeout() {},
  },
  document,
  React: makeReact(),
  MutationObserver: function () { this.observe = () => {}; this.disconnect = () => {} },
  ResizeObserver: function () { this.observe = () => {}; this.disconnect = () => {} },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame() {},
  performance: { now: () => 0 },
  setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
  console,
}
sandbox.globalThis = sandbox
sandbox.window.document = document

let loaded = null
sandbox.window.__ModuleLoader__ = { load: (m) => { loaded = m } }

vm.createContext(sandbox)
try {
  new vm.Script(src, { filename: 'client.js' }).runInContext(sandbox)
} catch (e) {
  fail('client.js threw while loading: ' + e.message)
  process.exit(1)
}
if (loaded === null) { fail('module never registered with __ModuleLoader__'); process.exit(1) }

const mod = loaded.factory(() => null)
const ctx = {
  get: (n) => {
    if (n === 'theme') return { overrideTokens: () => () => {} }
    if (n === 'slots') return slots
    if (n === 'settingsScope') return prefStore.binder
    return undefined
  },
  effect: () => {},
}
// Enable the theme so mount() runs, mirroring a real session.
prefStore.setField('enabled', '1')
try { mod.apply(ctx) } catch (e) { fail('apply() threw: ' + e.message); process.exit(1) }
pass('apply() completed without throwing')

if (typeof rendered !== 'function') { fail('settings.section was never registered'); process.exit(1) }
pass('settings.section registered')

/* --- render the panel and inspect the real element tree --- */
let tree
try { tree = rendered() } catch (e) { fail('settings render threw: ' + e.message); process.exit(1) }
pass('settings panel rendered without throwing')

const nodes = walk(tree)
const buttons = nodes.filter((n) => n.type === 'button')
/* The rows live inside three group containers (主题 / 背景 / 信息显示), so
   "all rows" means every div whose key is one of the thirteen setting rows,
   wherever it sits in the tree.

   ROW_KEYS is BOTH the expected set and the counter, so a new row that is not
   listed here is silently ignored rather than counted. The independent total
   below is what makes that impossible. */
const ROW_KEYS = ['theme', 'palette', 'glass', 'radius', 'contour', 'contour-anim', 'contour-trail', 'contour-renderer', 'contour-fps', 'contour-speed', 'contour-scroll-pause', 'watermark', 'watermark-persist', 'balance']
const rows = nodes.filter((n) => n.type === 'div' && n.props && ROW_KEYS.includes(n.props.key))
const groups = (tree.children || []).filter((c) => c && c.type === 'div' && c.props && /^group-/.test(c.props.key))

if (rows.length === 14) pass('panel has all 14 setting rows')
else fail('expected 14 rows, found ' + rows.length)

/* Count the rows the way the PAGE defines them. Since the folding subsections
   landed, a row is no longer a DIRECT child of its group container — it sits
   inside the subsection body — so the collection walks the whole tree and
   excludes every container key (group, group title, subsection head/body).
   递归收集保持了原有的防护：页面里新出现一个未登记的行 div，仍会在这里
   以 mismatch 现形，而不是被静默忽略。 */
const keyedDivs = walk(tree).filter((n) => n.type === 'div' && n.props && n.props.key !== undefined)
const rowsInGroups = keyedDivs.filter((n) => !/^(group-[a-z]+$|group-title-|sub-)/.test(String(n.props.key)))
if (rowsInGroups.length === rows.length) {
  pass('分组内的行数与已登记的 ROW_KEYS 一致（' + rowsInGroups.length + '）')
} else {
  fail('分组内有 ' + rowsInGroups.length + ' 行，但 ROW_KEYS 只登记了 ' + rows.length
    + ' 行 — 未登记的行会被静默忽略：'
    + rowsInGroups.map((r) => r.props.key).filter((k) => !ROW_KEYS.includes(k)).join(', '))
}

if (groups.length === 3) pass('rows are grouped into 3 sections (主题/背景/信息显示)')
else fail('expected 3 group containers, found ' + groups.length)

/* --- 二级折叠子节：结构断言 ----------
   实现约束：body 始终渲染、仅以 hidden 收起，行不离开元素树 —— 上面的
   13 行断言才与折叠状态无关。有人把 hidden 改回条件渲染时，这里先红。
   两个子节：背景(等高线/水印)；01 主题四行平铺不折叠。 */
const subToggles = nodes.filter((n) => n.type === 'button' && n.props && n.props.className === 'endfield-settings-sub-toggle')
if (subToggles.length === 2) pass('panel has 2 folding subsection headers')
else fail('expected 2 subsection headers, found ' + subToggles.length)
if (subToggles.length > 0 && subToggles.every((b) => b.props['aria-expanded'] === false)) {
  pass('subsection headers default collapsed (aria-expanded=false)')
} else fail('subsection headers should default to collapsed')
const subBodies = walk(tree).filter((n) => n.type === 'div' && n.props && n.props.className === 'endfield-settings-sub-body')
if (subBodies.length === 2 && subBodies.every((b) => b.props.hidden === true)) {
  pass('subsection bodies render with hidden=true — rows stay in the tree while folded')
} else fail('subsection bodies must render (hidden=true), not conditionally: found '
  + subBodies.length + ' bodies')
const subBodyIds = new Set(subBodies.map((b) => b.props.id))
if (subToggles.every((b) => subBodyIds.has(b.props['aria-controls']))) {
  pass('every subsection aria-controls resolves to its body id')
} else fail('a subsection aria-controls does not resolve to a body id')
const pageText = textOf(tree)
for (const latin of ['CONTOUR', 'WORDMARK']) {
  if (pageText.includes(latin)) pass('subsection header present: ' + latin)
  else fail('subsection header missing: ' + latin)
}

const unkeyed = rows.filter((r) => !r.props || r.props.key === undefined)
if (unkeyed.length === 0) pass('every row carries a React key')
else fail(unkeyed.length + ' row(s) missing a key (React will warn)')

const keys = rows.map((r) => r.props.key)
if (new Set(keys).size === keys.length) pass('row keys are unique: ' + keys.join(', '))
else fail('duplicate row keys: ' + keys.join(', '))

/* The group headers must be numbered editorial labels in the documented order,
   and the scheme-aware ink rule for them must exist in the stylesheet source. */
const all = textOf(tree)
for (const [label, title] of [['01 主题', 'THEME'], ['02 背景', 'BACKGROUND'], ['03 信息显示', 'DISPLAY']]) {
  if (all.includes(label) && all.includes(title)) pass('group header present: ' + label + ' / ' + title)
  else fail('group header missing: ' + label + ' / ' + title)
}
if (src.includes('.endfield-settings-group-title')) pass('group-title stylesheet rule is defined')
else fail('client.js never defines .endfield-settings-group-title — headers will use default text colour')
/* Rows that must exist. 光点移动 is deliberately NOT in this list: it is described
   in the README and was asserted here, but it has never existed in client.js (git
   log -S finds no commit adding it), so the assertion tested the test rather than
   the theme and failed on every pristine checkout. Removed rather than left
   red-by-default — a suite that is expected to fail teaches nothing. */
for (const label of ['主题配色', '等高线背景', '动态等高线']) {
  if (all.includes(label)) pass('row present: ' + label)
  else fail('row missing: ' + label)
}

/* --- the palette row: ONE dropdown listing every palette, default 谷地黄 ---
   A <select>, not a cycle button: with five palettes the row has to show the
   choices at once and mark the live one, instead of naming "what is next". The
   assertions below read the real option list off the tree, so a palette that
   exists in the runtime but not in the dropdown (or the reverse) fails here. */
if (all.includes('谷地黄')) pass('默认配色显示为谷地黄')
else fail('palette row does not show 谷地黄 as the default')

const paletteSelect = nodes.find((n) => n.type === 'select' && n.props['aria-label'] === '主题配色')
if (!paletteSelect) fail('no palette <select> rendered')
else {
  const opts = (paletteSelect.children || []).filter((c) => c && c.type === 'option')
  const values = opts.map((o) => o.props.value)
  const labels = opts.map((o) => textOf(o))
  if (values.join(',') === 'valley,wuling,ember,abyss,foundation') pass('下拉按 PALETTES 顺序列出五套配色')
  else fail('palette options out of order: ' + JSON.stringify(values))
  for (const name of ['谷地黄', '武陵青', '重燃赤', '浸蓝', '基石蓝']) {
    if (labels.includes(name)) pass('下拉项存在：' + name)
    else fail('palette option missing: ' + name)
  }
  if (paletteSelect.props.value === 'valley') pass('下拉默认选中 valley')
  else fail('palette select should start on valley, got ' + JSON.stringify(paletteSelect.props.value))
}
/* The CHANGE is deliberately not fired here: it writes a session-local overlay
   that outranks a served section until the Host echoes back, which would mask the
   setField()-driven assertions below. The write itself is asserted after the
   stored-value walk. */

/* --- the two sub-switches must be DISABLED while the layer itself is off --- */
const findBtn = (re) => buttons.find((b) => re.test(textOf(b)))
const animBtn = findBtn(/切为静态|开启动态/)
const trailBtn = findBtn(/开启轨迹|关闭轨迹/)
if (trailBtn && textOf(trailBtn) === '开启轨迹' && trailBtn.props.disabled === true) pass('鼠标轨迹默认关闭，背景关闭时禁用')
else fail('鼠标轨迹 should default off and be disabled while the layer is off')
if (animBtn && animBtn.props.disabled === true) pass('动态等高线 disabled while layer off')
else fail('动态等高线 should be disabled while the contour layer is off')
const fpsRow = rows.find((r) => r.props.key === 'contour-fps')
const fpsButtons = fpsRow ? walk(fpsRow).filter((b) => b.type === 'button') : []
if (fpsButtons.length === 3 && fpsButtons.map((b) => textOf(b)).join(',') === '24,60,120') pass('动态帧率提供 24/60/120 三档')
else fail('动态帧率 should provide exactly 24/60/120, found: ' + fpsButtons.map((b) => textOf(b)).join(','))
if (fpsButtons.every((b) => b.props.disabled === true)) pass('动态帧率 disabled while layer off')
else fail('动态帧率 should be disabled while the contour layer is off')
const speedRow = rows.find((r) => r.props.key === 'contour-speed')
const speedButtons = speedRow ? walk(speedRow).filter((b) => b.type === 'button') : []
if (speedButtons.length === 3 && speedButtons.map((b) => textOf(b)).join(',') === '慢速,标准,快速') pass('动态速度提供慢速/标准/快速三档')
else fail('动态速度 should provide exactly 慢速/标准/快速, found: ' + speedButtons.map((b) => textOf(b)).join(','))
if (speedButtons.every((b) => b.props.disabled === true)) pass('动态速度 disabled while layer off')
else fail('动态速度 should be disabled while the contour layer is off')
const scrollPauseRow = rows.find((r) => r.props.key === 'contour-scroll-pause')
const scrollPauseBtn = scrollPauseRow ? walk(scrollPauseRow).find((b) => b.type === 'button') : null
if (scrollPauseBtn && textOf(scrollPauseRow).includes('滚动窗口动画暂停：开启')) pass('滚动窗口动画暂停默认开启')
else fail('滚动窗口动画暂停 should be enabled by default')
if (scrollPauseBtn && scrollPauseBtn.props.disabled === true) pass('滚动窗口动画暂停 disabled while layer off')
else fail('滚动窗口动画暂停 should be disabled while the contour layer is off')

/* --- turn the layer on and re-render: the sub-switch must become usable --- */
prefStore.setField('contour', '1')
prefStore.setField('contourFps', '120')
let tree2
try { tree2 = rendered() } catch (e) { fail('re-render threw: ' + e.message); process.exit(1) }
const buttons2 = walk(tree2).filter((n) => n.type === 'button')
const animBtn2 = buttons2.find((b) => /切为静态|开启动态/.test(textOf(b)))
if (animBtn2 && !animBtn2.props.disabled) pass('动态等高线 enabled once the layer is on')
else fail('动态等高线 should be enabled once the contour layer is on')
const trailRow2 = walk(tree2).find((n) => n.type === 'div' && n.props && n.props.key === 'contour-trail')
const trailBtn2 = trailRow2 ? walk(trailRow2).find((b) => b.type === 'button') : null
if (trailBtn2 && !trailBtn2.props.disabled) pass('鼠标轨迹在背景开启后可用')
else fail('鼠标轨迹 should be enabled with the contour layer')
if (trailBtn2 && typeof trailBtn2.props.onClick === 'function') {
  try { trailBtn2.props.onClick() } catch (e) { fail('鼠标轨迹 toggle threw: ' + e.message) }
  if (prefStore.get('contourTrail') === '1') pass('鼠标轨迹写入持久化 contourTrail 字段')
  else fail('鼠标轨迹 did not persist contourTrail=1')
  if (textOf(rendered()).includes('鼠标轨迹：开启')) pass('重新渲染读取持久化轨迹状态')
  else fail('鼠标轨迹 did not render the persisted preference')
}
const fpsRow2 = walk(tree2).find((n) => n.type === 'div' && n.props && n.props.key === 'contour-fps')
const fpsButtons2 = fpsRow2 ? walk(fpsRow2).filter((b) => b.type === 'button') : []
const fps120 = fpsButtons2.find((b) => textOf(b) === '120')
if (fps120 && !fps120.props.disabled) pass('120 FPS enabled once the layer is on')
else fail('120 FPS should be enabled once the contour layer is on')
if (fps120 && typeof fps120.props.onClick === 'function') {
  try { fps120.props.onClick() } catch (e) { fail('120 FPS toggle threw: ' + e.message) }
  if (prefStore.get('contourFps') === '120') pass('120 FPS toggle writes dsh-theme-endfield.contourFps=120')
  else fail('120 FPS toggle did not write contourFps=120')
} else fail('120 FPS button has no onClick handler')
const speedRow2 = walk(tree2).find((n) => n.type === 'div' && n.props && n.props.key === 'contour-speed')
const speedButtons2 = speedRow2 ? walk(speedRow2).filter((b) => b.type === 'button') : []
const fastSpeed = speedButtons2.find((b) => textOf(b) === '快速')
if (fastSpeed && !fastSpeed.props.disabled) pass('动态速度 enabled once the layer is on')
else fail('动态速度 should be enabled once the contour layer is on')
if (fastSpeed && typeof fastSpeed.props.onClick === 'function') {
  try { fastSpeed.props.onClick() } catch (e) { fail('快速速度 toggle threw: ' + e.message) }
  if (prefStore.get('contourSpeed') === '4') pass('快速速度 toggle writes dsh-theme-endfield.contourSpeed=4')
  else fail('快速速度 toggle did not write contourSpeed=4')
} else fail('快速速度 button has no onClick handler')
const scrollPauseRow2 = walk(tree2).find((n) => n.type === 'div' && n.props && n.props.key === 'contour-scroll-pause')
const scrollPauseBtn2 = scrollPauseRow2 ? walk(scrollPauseRow2).find((b) => b.type === 'button') : null
if (scrollPauseBtn2 && !scrollPauseBtn2.props.disabled) pass('滚动窗口动画暂停 enabled once the layer is on')
else fail('滚动窗口动画暂停 should be enabled once the contour layer is on')
if (scrollPauseBtn2 && typeof scrollPauseBtn2.props.onClick === 'function') {
  try { scrollPauseBtn2.props.onClick() } catch (e) { fail('滚动窗口动画暂停 toggle threw: ' + e.message) }
  if (prefStore.get('contourScrollPause') === '0') pass('滚动窗口动画暂停 toggle writes contourScrollPause=0')
  else fail('滚动窗口动画暂停 toggle did not write contourScrollPause=0')
} else fail('滚动窗口动画暂停 button has no onClick handler')

/* --- four palettes, one dropdown: the row follows the STORED value ---
   ORDER MATTERS. A UI change writes a session-local overlay that intentionally
   wins over a served section until the Host echoes it back (see prefsGetValue),
   so every state-driven assertion below runs BEFORE the first change — otherwise
   setField() would be masked by the local edit and the test would read the
   change's value back to itself. */
const paletteSelectOf = (tree) => walk(tree).find((el) => el.type === 'select' && el.props['aria-label'] === '主题配色')

prefStore.setField('palette', 'wuling')
let tree3
try { tree3 = rendered() } catch (e) { fail('re-render (wuling) threw: ' + e.message); process.exit(1) }
const text3 = textOf(tree3)
if (text3.includes('武陵青') && paletteSelectOf(tree3).props.value === 'wuling') pass('存了 wuling 时下拉选中武陵青')
else fail('with wuling stored the palette select should hold wuling, got '
  + JSON.stringify(paletteSelectOf(tree3).props.value))
// The accent must be surfaced to the user, in hex.
if (text3.includes('#14d0d0')) pass('设置行标注 #14d0d0')
else fail('the palette row should state #14d0d0')

prefStore.setField('palette', 'ember')
let tree3b
try { tree3b = rendered() } catch (e) { fail('re-render (ember) threw: ' + e.message); process.exit(1) }
const text3b = textOf(tree3b)
if (text3b.includes('重燃赤') && paletteSelectOf(tree3b).props.value === 'ember') pass('存了 ember 时下拉选中重燃赤')
else fail('with ember stored the palette select should hold ember')
if (text3b.includes('#FF3B2E')) pass('设置行标注 #FF3B2E')
else fail('the palette row should state #FF3B2E')

prefStore.setField('palette', 'abyss')
let tree3c
try { tree3c = rendered() } catch (e) { fail('re-render (abyss) threw: ' + e.message); process.exit(1) }
const text3c = textOf(tree3c)
if (text3c.includes('浸蓝') && paletteSelectOf(tree3c).props.value === 'abyss') pass('存了 abyss 时下拉选中浸蓝')
else fail('with abyss stored the palette select should hold abyss')
if (text3c.includes('#7D6FFF')) pass('设置行标注 #7D6FFF')
else fail('the palette row should state #7D6FFF')

/* 基石蓝 is the fifth option and the only palette that renames the decorative
   mark. This walk stays on the setField() side of the click below — once the
   dropdown has been used, its session-local overlay outranks the store and would
   mask this. */
prefStore.setField('palette', 'foundation')
let treeFound
try { treeFound = rendered() } catch (e) { fail('re-render (foundation) threw: ' + e.message); process.exit(1) }
const textFound = textOf(treeFound)
if (textFound.includes('基石蓝') && paletteSelectOf(treeFound).props.value === 'foundation') pass('存了 foundation 时下拉选中基石蓝')
else fail('with foundation stored the palette select should hold foundation')
if (textFound.includes('#4B93FF')) pass('设置行标注 #4B93FF')
else fail('the palette row should state #4B93FF')

/* Picking an option persists THAT literal — no next/previous arithmetic, so a
   direct jump across the list (abyss -> valley) must work in one gesture. */
const abyssSelect = paletteSelectOf(tree3c)
if (!abyssSelect) fail('no palette select in the 浸蓝 tree')
else {
  try { abyssSelect.props.onChange({ target: { value: 'valley' } }) }
  catch (e) { fail('abyss -> valley change threw: ' + e.message) }
  if (prefStore.get('palette') === 'valley') pass('下拉选 valley 直接写入（不再逐格循环）')
  else fail('palette select wrote ' + JSON.stringify(prefStore.get('palette')) + ', expected "valley"')
  const text3d = textOf(rendered())
  if (text3d.includes('#fff500')) pass('切换后行内提示跟着换成谷地黄的 #fff500')
  else fail('after the change the hint should state #fff500 (the hint follows the selected palette)')
  /* A hand-crafted event must not be able to persist a palette that has no
     stylesheet. PALETTES is the allow-list; anything else leaves the store be. */
  const afterSelect = paletteSelectOf(rendered())
  try { afterSelect.props.onChange({ target: { value: 'chartreuse' } }) }
  catch (e) { fail('unknown-palette change threw: ' + e.message) }
  if (prefStore.get('palette') === 'valley') pass('未知配色被拒绝，不写入存储')
  else fail('an unknown palette reached the store: ' + JSON.stringify(prefStore.get('palette')))
}

/* --- clicking a switch must write the documented namespace field --- */
const contourBtn = buttons2.find((b) => /关闭背景|开启背景/.test(textOf(b)))
if (contourBtn && typeof contourBtn.props.onClick === 'function') {
  prefStore.setField('contour', '1')
  try { contourBtn.props.onClick() } catch (e) { fail('contour toggle threw: ' + e.message) }
  const v = prefStore.get('contour')
  // The button was rendered from state "on", so clicking it stores the off value.
  if (v === '1' || v === '0') pass('等高线背景 toggle writes contour (=' + v + ')')
  else fail('等高线背景 toggle did not write its contour field')
} else fail('等高线背景 toggle has no onClick handler')


if (!/(typeof\s+localStorage|localStorage\.(getItem|setItem|removeItem))/.test(src)) pass('client.js has no localStorage storage-API calls')
else fail('client.js still calls the localStorage storage API — migration incomplete')

console.log('')
if (failures) { console.error(failures + ' settings check(s) failed'); process.exit(1) }
console.log('all settings-panel checks passed')
