'use strict';
/**
 * dsh-theme-Simpleline — installed (bundle) HOST half.
 *
 * This module is the cordis plugin the loader mounts when the package is
 * installed through the official CLI:
 *
 *   dsh plugin --profile web add github:liuziddd/dsh-theme-Simpleline
 *
 * The `dsh.bundle.patch` layer (cordis.patch.yml) inserts this package's row;
 * the loader requires this main entry and uses its `name` + `apply` exports.
 * The theme itself is pure client-side (browser): token overrides via the
 * `theme` service and a global stylesheet via the `styles` builtin, both
 * registered in the client half (`exports["./client"]` -> client.js).
 *
 * Durable preferences, per DSH generation
 * ---------------------------------------
 * The theme's switches used to live in the browser's `localStorage`, which is
 * scoped to a single origin: DSH Desktop binds a fresh, random loopback port on
 * every launch, so a port change changed the origin and the stored settings
 * silently reset to defaults.
 *
 * DSH 0.1.7-rc.1 replaced that whole persistence layer once more:
 *
 *   - `ctx.settings.register(namespace, schema)` is GONE, `@deepseek-ai/
 *     dsh-settings-file` is not part of the distribution any more, and
 *     `<dshHome>/settings.yaml` is no longer the user-settings carrier (DSH
 *     renames an existing file to `settings.yaml.imported` on first boot and
 *     only remaps a few section names). `ctx.settings` now *projects plugin
 *     Config schemas into forms* (`configure/describe/update/replace/mutate`)
 *     and persists user edits into the PROFILE PATCH
 *     (`<profile>/cordis.patch.yml`) through `ctx.configEditor`.
 *   - The settings namespace of a plugin is therefore the PROFILE ENTRY ID —
 *     the `id` of the row this package's `cordis.patch.yml` inserts
 *     (`theme-endfield`), NOT the old namespace string. That id is
 *     SETTINGS_ENTRY below; the browser half reads/writes it through the
 *     `configForms` client service.
 *   - Only schema fields marked `.volatile()` are user-editable, which is why
 *     every field of the exported `Config` below carries `.volatile()`.
 *
 * The browser half (client.js) reaches the same entry over the
 * `configForms.get('theme-endfield')` mirror and live-reacts to changes with
 * the form's subscription (and still falls back to the pre-0.1.7
 * `ctx.settingsScope` seam on older hosts).
 *
 * The namespace fields mirror exactly the setting keys, defaults and polarity
 * the theme has always shipped (see docs/features.md): default-ON switches
 * default to the string '1' and are read with `!== '0'`, default-OFF switches
 * default to '0' and are read with `=== '1'`. Choosing string-typed schema
 * fields keeps the value model (and the settings panel's own reads/writes)
 * byte-for-byte identical to every previous storage generation, so the client
 * store, its key table and its tests did not have to change with the transport.
 *
 * `schemastery` is deliberately imported lazily and only from the host realm:
 * this package otherwise ships no runtime dependency beyond the optional
 * cordis peer, so the theme degrades to a no-op the same way it always did in
 * any profile that does not supply a settings service.
 */

const NAME = 'dsh-theme-Simpleline';

/**
 * DSH 0.1.7-rc.1 settings namespace: the profile entry id of this plugin's row
 * (cordis.patch.yml: `id: theme-endfield`). `ctx.settings.describe()` keys every
 * form by `entry.options.id`, and the browser's `configForms.get(ns)` mirrors
 * the same string, so this constant is what ties the two halves together.
 */
const SETTINGS_ENTRY = 'theme-endfield';

/**
 * Pre-0.1.7 settings namespace, registered through `ctx.settings.register` and
 * persisted to `<dshHome>/settings.yaml`. Kept so an older host keeps working
 * (and so the legacy client seam in client.js still has a producer).
 */
const LEGACY_NAMESPACE = 'dsh-theme-endfield';

/** Historical name of the namespace; kept for callers and tests. */
const NAMESPACE = LEGACY_NAMESPACE;

/**
 * Schema defaults for every field. Field names are the short tails of the
 * original localStorage keys (the `dsh-theme-endfield-` prefix is implied by
 * the namespace). Keeping the actual stored values as strings means the value
 * model survives every storage generation unchanged, and an older persisted
 * document still validates without a migration step.
 *
 * Default polarity (same rules as before, now enforced by the schema defaults
 * instead of by an "absent key" check, and documented in docs/features.md):
 *   - default-ON switches store '1' and the client reads them as `!== '0'`;
 *   - default-OFF switches store '0' and the client reads them as `=== '1'`;
 *   - palettes / radii / frame-rate / speed each store exactly one of their
 *     documented literals ('valley'/'wuling'/'ember'/'abyss'; 'square'/'round'; fps in
 *     24/60/120; speed in 1/2/4), with the shipped default filled in here.
 */
const FIELD_DEFAULTS = {
  enabled: '1',             // 终末地主题 —— default on
  palette: 'valley',        // 主题配色 —— 谷地黄 (walley default)
  glass: 'off',             // optional local frost; original material by default
  radius: 'square',         // 主题圆角 —— 直角
  contour: '0',             // 等高线背景 —— default off
  contourAnim: '1',         // 动态等高线 —— default on
  contourFps: '24',         // 动态帧率 —— 24 FPS
  contourSpeed: '2',        // 动态速度 —— 标准 2x
  contourRenderer: 'canvas', // opt-in Worker/WebGL; original backend by default
  contourTrail: '0',        // optional mouse deformation, default off
  contourScrollPause: '1',  // 滚动暂停 —— default on
  watermark: '1',           // 背景水印 —— default on
  watermarkPersist: '0',    // 水印保持显示 —— default off
  balanceCapsule: '0',      // 顶部余额胶囊 —— default off
  balanceCapsulePosition: 'center', // 胶囊停靠位 —— 居中
  balanceCapsuleSidebarHide: '0',   // 侧栏展开时隐藏 —— default off
  balanceCapsuleHoverHide: '1',     // 指针靠近时隐藏 —— default on
};

/** The two spellings a reachable Schemastery builder can have on disk. */
const SCHEMA_SPECS = ['@deepseek-ai/schemastery', 'schemastery'];

/* Where a usable builder came from, for the diagnostics apply() logs. Set by
   loadSchemastery; stays null while nothing was found. */
let SCHEMA_SOURCE = null;

/* HOW the chosen builder marks a field editable — also for the diagnostics.
   'native'      the builder carries schemastery's own `.volatile()`;
   'synthesized' it predates `.volatile()`, so the marker is set through the
                 generic `.extra('volatile', true)` that `.volatile()` is
                 implemented on top of;
   'plain'       the builder marks nothing; only ever chosen for the pre-0.1.7
                 registration, which persisted whole namespaces;
   null          no usable builder was found at all, so this entry exports no
                 Config and every preference stays page-local. */
let SCHEMA_MODE = null;

/* Resolve a Schemastery namespace builder.

   This file has no schemastery dependency of its own (it must stay installable
   with nothing but an optional cordis peer), so the builder is RESOLVED at
   module-evaluation time — the loader reads `Config` off this module before any
   plugin body runs, which is why the whole search happens at the top level.

   1) Published profile installs put schemastery / @deepseek-ai/schemastery on
      this package's OWN require path (real bundles like dsh-better-sidebar do
      `import z from "schemastery"` and it resolves). Those are covered by the
      first tries below.
   2) A DEV-LINK bundle (this repo symlinked into the profile's node_modules,
      e.g. `"dsh-theme-endfield": "link:E:/..."`) does NOT: Node resolves the
      symlink to its real path first, so this file's own require chain starts at
      the repo (E:\…), where no schemastery lives — the bare requires throw
      MODULE_NOT_FOUND and the profile's node_modules is never consulted. So
      when they miss, every DSH-rooted directory that could own a copy is asked
      explicitly ({@link resolutionRoots}, resolved through
      `require.resolve(spec, { paths })`, the form that expresses "as if from
      here").
   3) WHICH builder matters, not just any builder. DSH ships BOTH
      `@deepseek-ai/schemastery` (>= 3.18, has `.volatile()`) and the unscoped
      `schemastery` that some third-party plugins depend on (3.18.0, NO
      `.volatile()` at all). Only a volatile schema produces an editable form in
      DSH 0.1.7, so `loadSchemastery(true)` keeps scanning until it finds a
      builder that really has `.volatile()` and returns undefined otherwise —
      silently claiming a form we cannot build is exactly the "settings won't
      save" class of bug this file keeps guarding against.
   Kept guarded throughout: a profile with no usable schemastery degrades to a
   no-op rather than crashing the host half — but a no-op is no longer silent:
   apply() logs which roots were tried, because "the theme works yet every
   switch resets on reload" is precisely this failure and it used to leave no
   trace at all. */

/** Every directory a DSH-owned schemastery install could be resolved from.
 *  Order is most-likely first; duplicates are dropped.
 *  @returns absolute directory paths to resolve from. */
function resolutionRoots() {
  const fs = require('fs');
  const path = require('path');
  const out = [];
  const push = (dir) => {
    if (typeof dir !== 'string' || dir === '') return;
    if (out.indexOf(dir) === -1) out.push(dir);
  };
  // This module's own tree: a profile- or app-installed package resolves here.
  push(__dirname);
  // The module the DSH process was started with. Its own graph necessarily
  // reaches schemastery (the host settings service imports it), so this is the
  // one root that exists wherever DSH itself is installed — a global npm
  // install, an app bundle, or the profile.
  try { if (require.main && require.main.filename) push(path.dirname(require.main.filename)); } catch (e) { /* no main module */ }
  try { if (require.main && typeof require.main.path === 'string') push(require.main.path); } catch (e) { /* no main module */ }
  // The process working directory: `dsh web` is normally started from a profile.
  try { push(process.cwd()); } catch (e) { /* no cwd */ }
  // Ancestors of this module, so a checkout nested under a tree that has its own
  // node_modules resolves without knowing anything about DSH's layout.
  let dir = __dirname;
  for (let i = 0; i < 6; i += 1) {
    const parent = path.dirname(dir);
    if (!parent || parent === dir) break;
    dir = parent;
    push(path.join(dir, 'node_modules'));
    push(dir);
  }
  // The DSH home and every profile under it — the profiles root itself, each
  // profile, and each profile's node_modules (where the scoped copy lives).
  for (const home of dshHomeDirs()) pushLayout(home, push);
  // The same layout, discovered STRUCTURALLY rather than from the environment:
  // a DSH home is the directory whose `profiles/<name>/node_modules` holds the
  // install, so walking up from anything the process can name finds it without
  // trusting DSH_HOME, homedir() or the working directory to be any particular
  // value. This is the sweep that survives a launcher which sets none of them.
  for (const seed of processSeeds()) {
    let base = seed;
    for (let i = 0; i < 5; i += 1) {
      const parent = path.dirname(base);
      if (!parent || parent === base) break;
      base = parent;
      push(base);
      push(path.join(base, 'node_modules'));
      pushLayout(base, push);
    }
  }
  // The launched script and the node binary: a global `dsh` install keeps its
  // dependencies beside one of them, which is where a copy would live when DSH
  // itself is not installed into the profile.
  try { if (process.argv && typeof process.argv[1] === 'string') push(path.dirname(process.argv[1])); } catch (e) { /* no argv */ }
  try { push(path.dirname(process.execPath)); } catch (e) { /* no execPath */ }
  try {
    const appData = process.env && (process.env.APPDATA || process.env.LOCALAPPDATA);
    if (typeof appData === 'string' && appData) push(path.join(appData, 'npm', 'node_modules'));
  } catch (e) { /* no app data */ }
  // Every PATH directory (bounded): the parent of a global `dsh` shim, and any
  // other install root an operator put in front of it.
  try {
    const raw = process.env && process.env.PATH;
    if (typeof raw === 'string' && raw) {
      const entries = raw.split(path.delimiter);
      for (let i = 0; i < entries.length && i < 40; i += 1) push(entries[i]);
    }
  } catch (e) { /* no PATH */ }
  return out;
}

/** Every directory this process can name as a starting point for a layout
 *  search. Each one is expected to sit INSIDE a DSH tree of some shape.
 *  @returns absolute directory paths. */
function processSeeds() {
  const path = require('path');
  const out = [];
  const push = (dir) => {
    if (typeof dir !== 'string' || dir === '') return;
    if (out.indexOf(dir) === -1) out.push(dir);
  };
  push(__dirname);
  try { push(process.cwd()); } catch (e) { /* no cwd */ }
  try { if (require.main && require.main.filename) push(path.dirname(require.main.filename)); } catch (e) { /* no main module */ }
  try { if (process.argv && typeof process.argv[1] === 'string') push(path.dirname(process.argv[1])); } catch (e) { /* no argv */ }
  try { push(path.dirname(process.execPath)); } catch (e) { /* no execPath */ }
  return out;
}

/** Add one directory's DSH layout: the directory itself, its node_modules, and
 *  each of its profiles with that profile's node_modules.
 *  @param base - candidate DSH home.
 *  @param push - collector for a de-duplicated root. */
function pushLayout(base, push) {
  if (typeof base !== 'string' || base === '') return;
  const fs = require('fs');
  const path = require('path');
  push(base);
  push(path.join(base, 'node_modules'));
  const profiles = path.join(base, 'profiles');
  push(profiles);
  push(path.join(profiles, 'node_modules'));
  try {
    if (fs.existsSync(profiles)) {
      for (const name of fs.readdirSync(profiles)) {
        const profile = path.join(profiles, name);
        push(profile);
        push(path.join(profile, 'node_modules'));
      }
    }
  } catch (e) { /* an unreadable profiles dir just yields no extra roots */ }
}

/** The DSH home directories to consider, most explicit first.
 *  @returns candidate absolute home paths (may be empty). */
function dshHomeDirs() {
  const out = [];
  const push = (dir) => {
    if (typeof dir !== 'string' || dir === '') return;
    if (out.indexOf(dir) === -1) out.push(dir);
  };
  try { if (process.env && typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME) push(process.env.DSH_HOME); } catch (e) { /* no env */ }
  try { push(require('path').join(require('os').homedir(), '.dsh')); } catch (e) { /* no home dir */ }
  return out;
}

function normalizeSchemastery(found) {
  if (!found) return undefined;
  // Normalize a CJS default-export wrapper to a plain { string, object } API.
  if (found.default && !found.object && found.default.object && found.default.string) {
    return {
      string: (v) => found.default.string(v),
      object: (o) => found.default.object(o),
      union: typeof found.default.union === 'function' ? (...a) => found.default.union(...a) : undefined,
    };
  }
  return found;
}

/** Does this builder have the `.volatile()` modifier (schemastery >= 3.18)? */
function hasVolatile(z) {
  try { return !!(z && typeof z.string === 'function' && typeof z.string().volatile === 'function'); }
  catch (e) { return false; }
}

/** Does this builder expose the generic `.extra()` metadata setter?
 *
 *  `Schema.prototype.volatile` (schemastery >= 3.18.4) is LITERALLY
 *  `this.extra('volatile', true)`, and `.extra()` has existed since long before
 *  it — including in the unscoped `schemastery` 3.18.0 that ships NO
 *  `.volatile()` at all. Marking a field through `.extra()` therefore produces
 *  the very schema node DSH's settings service looks for (`meta.volatile`),
 *  which is what keeps the form editable on a host whose only reachable *and
 *  loadable* builder is one of those older copies. */
function hasVolatileMarker(z) {
  try { return !!(z && typeof z.string === 'function' && typeof z.string().extra === 'function'); }
  catch (e) { return false; }
}

/** Mark one leaf field editable, by whichever of the two spellings the selected
 *  builder supports. The leaf comes back unchanged only when it supports
 *  neither, which {@link selectBuilder} never picks on purpose.
 *  @param leaf - a schema node produced by the selected builder.
 *  @returns the field schema with `meta.volatile === true`. */
function volatileField(leaf) {
  if (leaf && typeof leaf.volatile === 'function') return leaf.volatile();
  if (leaf && typeof leaf.extra === 'function') return leaf.extra('volatile', true);
  return leaf;
}

/** Every reachable schemastery builder, closest require path first.
 *  @returns `{ z, source }` records; `source` names the root that answered, for
 *    the diagnostics apply() logs when nothing usable was found. */
/* WHY a fast path AND a cache: the full scan below (resolutionRoots +
   require.resolve across every root) costs ~80ms of module-evaluation time on a
   real install. That window is not free — the host half must finish evaluating
   before its loader entry activates, and a web page that boots while it runs
   picks up a boot graph without this theme's row ("import failed (see
   console)"). Heavy sibling plugins (e.g. dsh-codearts-auth) widen that window
   further, so every millisecond shaved here narrows the race. The fast path
   answers from the two require chains — a handful of stats — and short-circuits
   ONLY on a native-volatile builder, the top preference of selectBuilder, so it
   can never choose worse than the scan would. The cache key is a registry
   Symbol so re-evaluation of this module in the SAME process (plugin reload,
   dual require/import) reuses the first scan with zero filesystem access.

   The cache holds SUCCESSFUL scans only (see cacheableScan): a scan that found
   nothing usable is a statement about this millisecond, not about this process,
   and memoizing it is what converts a transient boot race into permanent
   "settings never save". */
const SCHEMA_SCAN_CACHE = Symbol.for('dsh-theme-endfield.schemastery.scan');

/** Whether a scan result is worth memoizing process-wide.
 *
 *  "No usable builder right now" and "this entry has no settings form" are not
 *  the same claim, and DSH treats the second one as permanent: an entry without
 *  a volatile Config gets no settings form at all, so every preference stays
 *  page-local and resets on reload. The first one, by contrast, is a property of
 *  the moment and heals by itself:
 *
 *    - `require(esm)` throws ERR_REQUIRE_ESM_RACE_CONDITION while the ESM
 *      dependency of a CJS candidate is still in flight (DSH's own concurrent
 *      boot does exactly that to `@deepseek-ai/schemastery`, whose CJS build
 *      requires the pure-ESM `@deepseek-ai/cosmokit`), and
 *    - the module cache can hold a half-evaluated copy, whose `exports` is still
 *      `{}` — truthy, so it would otherwise be recorded as a candidate that
 *      fails every builder check in selectBuilder.
 *
 *  Both states clear within milliseconds, so a later evaluation (a hot reload, a
 *  re-mounted entry) deserves a fresh scan. A successful scan is what the cache
 *  is FOR; a failed one costs a filesystem sweep that the fast path usually
 *  short-circuits anyway.
 *
 *  @param list - a candidate list, possibly one left by an earlier scan.
 *  @returns true when at least one candidate can actually build a schema. */
function cacheableScan(list) {
  if (!Array.isArray(list)) return false;
  return list.some((candidate) => {
    const z = candidate && candidate.z;
    return !!(z && typeof z.object === 'function' && typeof z.string === 'function');
  });
}

function schemasteryCandidates() {
  /* Same-process re-evaluation: the first USABLE scan's answer is still this
     process's answer. */
  try {
    const cached = globalThis[SCHEMA_SCAN_CACHE];
    if (cacheableScan(cached)) return cached;
  } catch (e) { /* fall through to a fresh scan */ }
  const out = [];
  const seenBuilders = [];
  const take = (found, source) => {
    const builder = normalizeSchemastery(found);
    if (!builder) return;
    /* Reject anything that cannot build a schema before it is recorded. A
       half-evaluated module in the require cache exports `{}`, which is truthy
       and would otherwise enter the list as a candidate that then fails every
       check in selectBuilder — indistinguishable, downstream, from "this
       process has no schemastery". */
    if (typeof builder.object !== 'function' || typeof builder.string !== 'function') return;
    if (seenBuilders.indexOf(builder) !== -1) return;
    seenBuilders.push(builder);
    out.push({ z: builder, source });
  };
  /* FAST PATH — scoped spec first, plain require chain then require.main's, the
     two shapes a real install answers through (published profile installs
     resolve from this package's own chain; dev-link installs from the host
     process's). Each miss is a failed resolve against a short ancestor chain,
     i.e. microseconds. A hit is accepted only when it carries schemastery's
     OWN .volatile(): that is selectBuilder's highest preference, so skipping
     the scan cannot demote the choice. A marker-only builder (.extra(), no
     .volatile()) deliberately falls through — the scan's candidate order still
     decides between it and a native copy found elsewhere. */
  for (const spec of SCHEMA_SPECS) {
    const attempts = [[spec, () => require(spec)]];
    try {
      if (require.main && typeof require.main.require === 'function') {
        attempts.push([spec + ' via require.main', () => require.main.require(spec)]);
      }
    } catch (e) { /* no main module to ask */ }
    for (const [source, attempt] of attempts) {
      try {
        const builder = normalizeSchemastery(attempt());
        if (builder && typeof builder.object === 'function' && typeof builder.string === 'function' && hasVolatile(builder)) {
          out.push({ z: builder, source });
          try { if (cacheableScan(out)) globalThis[SCHEMA_SCAN_CACHE] = out; } catch (e) { /* cache is best-effort */ }
          return out;
        }
      } catch (e) { /* keep trying */ }
    }
  }
  // Roots are computed once: the scan touches the filesystem.
  const roots = resolutionRoots();
  /* Spec-major, SCOPED FIRST: `@deepseek-ai/schemastery` is the builder DSH's
     own settings service validates against, so whenever a scoped copy exists
     anywhere it must win over the unscoped one a sibling plugin may have left on
     an earlier path. Within one spec the plain require chain is asked first
     (that is the published-install case), then every explicit root. */
  for (const spec of SCHEMA_SPECS) {
    try { take(require(spec), spec); } catch (e) { /* not on this path */ }
    for (const dir of roots) {
      try {
        take(require(require.resolve(spec, { paths: [dir] })), spec + ' from ' + dir);
      } catch (e) { /* keep scanning the remaining roots */ }
    }
  }
  // Finally, the host process's own main module, asked through ITS require: the
  // last resort for a layout none of the paths above describes.
  try {
    if (require.main && typeof require.main.require === 'function') {
      for (const spec of SCHEMA_SPECS) {
        try { take(require.main.require(spec), spec + ' via require.main'); } catch (e) { /* keep scanning */ }
      }
    }
  } catch (e) { /* no main module to ask */ }
  // Absolute last resort: a copy ALREADY LOADED in this process. DSH's own
  // settings service imports schemastery, so whatever reached the CommonJS
  // module cache is usable by identity even when no path describes this
  // install. Read-only: nothing is executed, only cached exports inspected.
  try {
    const cache = require.cache || {};
    for (const id of Object.keys(cache)) {
      if (id.indexOf('schemastery') === -1) continue;
      let exported = null;
      try { exported = cache[id] && cache[id].exports; } catch (e) { continue; }
      take(exported, id + ' (already loaded in this process)');
    }
  } catch (e) { /* no module cache to read */ }
  /* Successful scans only: see cacheableScan. Leaving the slot empty makes the
     next evaluation rescan, which is exactly what a caller that lost a race
     needs. */
  try { if (cacheableScan(out)) globalThis[SCHEMA_SCAN_CACHE] = out; } catch (e) { /* cache is best-effort */ }
  return out;
}

/**
 * Pick the builder to build `Config` with: the best of the reachable ones.
 *
 * The preference order is the whole point of this function.
 *
 *   1. a builder with schemastery's OWN `.volatile()` — highest fidelity, the
 *      exact copy DSH validates against;
 *   2. a builder that only has `.extra()`, with the marker synthesized.
 *
 * Step 2 exists because "no `.volatile()` anywhere" used to mean "no Config",
 * and a missing Config is NOT a degraded theme — it is no persistence at all.
 * DSH projects no settings form for an entry without a volatile Config, so
 * every switch the user flips stays page-local and resets on the next reload:
 * the panel opens, the switches move, and nothing is ever written down. That is
 * exactly what happened on a host whose only *loadable* schemastery was the
 * unscoped 3.18.0 (no `.volatile()`), while the 3.18.4 copy that does have it
 * resolved from the profile but could not be required. Marking through
 * `.extra()` builds the same node shape (`.meta.volatile === true`), which is
 * all DSH's projection reads.
 *
 * @param candidates - `{ z, source }` records, closest require path first.
 * @param requireVolatile - when true only an editable (volatile) schema is
 *   acceptable, because DSH drops a non-volatile field and suppresses the whole
 *   form; when false any usable builder does (the pre-0.1.7 registration
 *   persisted whole namespaces instead of a volatile Config).
 * @returns `{ z, source, mode }`, or undefined when nothing is usable. */
function selectBuilder(candidates, requireVolatile) {
  const usable = [];
  for (const candidate of candidates) {
    const z = candidate.z;
    if (!z || typeof z.object !== 'function' || typeof z.string !== 'function') continue;
    usable.push(candidate);
  }
  if (!requireVolatile) {
    const first = usable[0];
    if (!first) return undefined;
    /* 'plain' unconditionally: this call site deliberately marks NOTHING, so
       naming the builder's own capability here would misdescribe the schema. */
    return { z: first.z, source: first.source, mode: 'plain' };
  }
  for (const candidate of usable) {
    if (hasVolatile(candidate.z)) return { z: candidate.z, source: candidate.source, mode: 'native' };
  }
  for (const candidate of usable) {
    if (hasVolatileMarker(candidate.z)) return { z: candidate.z, source: candidate.source, mode: 'synthesized' };
  }
  return undefined;
}

/**
 * @param requireVolatile - when true only a builder that can produce an
 *   editable (volatile) schema is acceptable (needed for DSH 0.1.7's Config).
 * @returns a usable builder, or undefined when none is reachable. On success
 *   SCHEMA_SOURCE records the root it came from and SCHEMA_MODE how it marks a
 *   field editable.
 */
function loadSchemastery(requireVolatile) {
  const chosen = selectBuilder(schemasteryCandidates(), requireVolatile);
  if (!chosen) return undefined;
  SCHEMA_SOURCE = chosen.source;
  SCHEMA_MODE = chosen.mode;
  return chosen.z;
}

/** Build the object schema over FIELD_DEFAULTS with an EXPLICIT builder.
 *
 *  Split out of {@link buildSchema} so the field contract — one string field per
 *  FIELD_DEFAULTS entry, each carrying its shipped default and, when asked, the
 *  volatile marker — can be asserted against a stand-in builder instead of
 *  whatever schemastery the test machine happens to have. A Host check that
 *  silently skips on a schemastery-free machine is precisely how
 *  "settings won't save" shipped green.
 *
 *  @param z - a schemastery builder.
 *  @param volatileFields - mark every field editable.
 *  @returns the object schema. */
function buildSchemaWith(z, volatileFields) {
  const fields = {};
  for (const [field, fallback] of Object.entries(FIELD_DEFAULTS)) {
    let leaf = z.string().default(fallback);
    if (volatileFields) leaf = volatileField(leaf);
    fields[field] = leaf;
  }
  return z.object(fields);
}

/**
 * Build one schemastery object schema over FIELD_DEFAULTS with the best
 * reachable builder.
 *
 * @param volatileFields - when true every field is marked editable (volatile),
 *   which is what makes it user-editable through DSH 0.1.7's settings service
 *   (only volatile paths are projected into a form and accepted by a write).
 *   The legacy pre-0.1.7 registration used the same schema shape without the
 *   flag, because that generation persisted whole namespaces instead of a
 *   Config.
 * @returns the schema, or undefined when no usable schemastery builder is
 *   reachable (the theme then stays a no-op instead of crashing the host half).
 */
function buildSchema(volatileFields) {
  try {
    const z = loadSchemastery(volatileFields === true);
    if (z === undefined || typeof z.object !== 'function' || typeof z.string !== 'function') return undefined;
    return buildSchemaWith(z, volatileFields === true);
  } catch (e) {
    // A schema we cannot build must never take the entry (and the theme) down.
    return undefined;
  }
}

/**
 * The Config DSH 0.1.7 projects into a settings form for this entry. It is
 * read off the plugin module namespace (`entry.fiber.runtime.Config`) when the
 * loader mounts the row, so it must exist at module evaluation time.
 *
 * `ctx.settings` refuses a write to any path that is not volatile, and it
 * suppresses the whole form when NO field is volatile — hence `true` here.
 * When no schemastery is reachable the property is omitted entirely, which is
 * exactly "this plugin has nothing to configure" and not an error — but it is
 * also the one failure that silently costs the user every preference on every
 * reload, so apply() reports it instead of staying quiet.
 */
const Config = buildSchema(true);

/** File name of the failure report written next to the profile patch. */
const DIAGNOSTIC_FILE = 'theme-endfield-diagnostic.json';

/** Where the failure report goes: the profile directory when the context names
 *  one, else the DSH home. Written only when no Config could be built, and
 *  deleted again the moment one can.
 *  @returns an absolute path, or null when neither location is derivable. */
function diagnosticPath(ctx) {
  const path = require('path');
  try {
    const base = ctx && typeof ctx.baseUrl === 'string' ? ctx.baseUrl : null;
    if (base && base.indexOf('file:') === 0) {
      return path.join(require('url').fileURLToPath(base), DIAGNOSTIC_FILE);
    }
    // A few hosts carry the profile as a plain directory rather than a URL.
    if (base && path.isAbsolute(base)) return path.join(base, DIAGNOSTIC_FILE);
  } catch (e) { /* fall through to the DSH home */ }
  try {
    const homes = dshHomeDirs();
    if (homes.length) return path.join(homes[0], DIAGNOSTIC_FILE);
  } catch (e) { /* no home to write into */ }
  return null;
}

/** Per-root resolution outcome, for the failure report.
 *  @returns one row per spec/root pair, or a single row describing the throw. */
function resolutionReport() {
  const rows = [];
  let roots = [];
  try { roots = resolutionRoots(); } catch (e) { return [{ roots: 'threw: ' + String((e && e.message) || e) }]; }
  for (const spec of SCHEMA_SPECS) {
    try { rows.push({ spec, from: 'plain require', resolved: require.resolve(spec) }); } catch (e) { rows.push({ spec, from: 'plain require', error: String((e && e.code) || (e && e.message) || e) }); }
  }
  for (const dir of roots) {
    for (const spec of SCHEMA_SPECS) {
      const row = { spec, from: dir };
      try {
        row.resolved = require.resolve(spec, { paths: [dir] });
        /* Resolving is NOT loading: a copy can resolve perfectly and still throw
           on require (a dependency that will not load, a half-written install).
           The old report stopped at the resolve, so a row reading "resolved"
           next to a Config that was never built looked like a contradiction
           instead of an answer. Record what the require actually did. */
        try {
          const loaded = require(row.resolved);
          row.loaded = true;
          row.volatile = hasVolatile(loaded);
          row.marker = hasVolatileMarker(loaded);
        } catch (e) {
          row.loadError = String((e && e.code) || (e && e.message) || e);
        }
      } catch (e) { row.error = String((e && e.code) || (e && e.message) || e); }
      rows.push(row);
    }
  }
  return rows;
}

/** Everything needed to explain a missing settings form on THIS machine.
 *  @returns a JSON-serializable snapshot; every read is individually guarded. */
function diagnosticSnapshot(ctx) {
  const read = (produce) => { try { return produce(); } catch (e) { return 'threw: ' + String((e && e.message) || e); } };
  let loader = null;
  try { loader = ctx && typeof ctx.get === 'function' ? ctx.get('loader') : null; } catch (e) { loader = null; }
  return {
    at: new Date().toISOString(),
    plugin: read(() => NAME + ' ' + require('./package.json').version),
    configBuilt: Config !== undefined,
    schemaSource: SCHEMA_SOURCE,
    schemaMode: SCHEMA_MODE,
    node: process.version,
    pid: process.pid,
    execPath: process.execPath,
    argv: process.argv.slice(0, 6),
    cwd: read(() => process.cwd()),
    dirname: __dirname,
    filename: __filename,
    mainModule: read(() => (require.main && require.main.filename) || null),
    baseUrl: read(() => (ctx && typeof ctx.baseUrl === 'string' ? ctx.baseUrl : null)),
    dshHomeDirs: read(dshHomeDirs),
    homedir: read(() => require('os').homedir()),
    envDshHome: read(() => (process.env && process.env.DSH_HOME) || null),
    envCordisShared: read(() => (process.env && process.env.CORDIS_SHARED) || null),
    loaderStartedAt: read(() => {
      const start = loader && loader.envData && loader.envData.startTime;
      return typeof start === 'number' ? new Date(start).toISOString() : null;
    }),
    cachedSchemasteryModules: read(() => Object.keys(require.cache || {}).filter((id) => id.indexOf('schemastery') !== -1)),
    resolution: read(resolutionReport),
  };
}

/** Report a missing settings form: a warn line for the log, plus the JSON
 *  report above so the exact machine state can be inspected afterwards. */
function reportMissingConfig(ctx) {
  const note = NAME + ': no schemastery builder that can mark a field volatile was reachable, so this entry'
    + ' exports no Config: DSH projects no settings form for it and every preference stays'
    + ' page-local (it resets on each reload). Tried ' + SCHEMA_SPECS.join(', ') + ' through the'
    + ' plain require chain, this module\'s own tree, the DSH home profiles, the working'
    + ' directory, this module\'s ancestors, require.main and the process module cache.'
    + ' Neither `.volatile()` nor the `.extra()` it is built on was available, so no field'
    + ' could be marked editable.';
  try {
    if (ctx.logger && typeof ctx.logger.warn === 'function') ctx.logger.warn(note);
    else if (typeof console !== 'undefined' && console.warn) console.warn(note);
  } catch (e) { /* a logger that throws must not kill the theme */ }
  try {
    const target = diagnosticPath(ctx);
    if (!target) return;
    require('fs').writeFileSync(target, JSON.stringify(diagnosticSnapshot(ctx), null, 2) + '\n');
    if (ctx.logger && typeof ctx.logger.warn === 'function') {
      ctx.logger.warn(NAME + ': wrote the failure report to ' + target);
    }
  } catch (e) { /* a report that cannot be written must not kill the theme */ }
}

/** Drop a report left by an earlier boot: the form exists now. */
function clearStaleDiagnostic(ctx) {
  try {
    const target = diagnosticPath(ctx);
    if (!target) return;
    const fs = require('fs');
    if (fs.existsSync(target)) fs.unlinkSync(target);
  } catch (e) { /* nothing to clean up */ }
}

/** Host-side log prefix (the package name), used by the bridge and apply(). */
const LOG_TAG = 'dsh-theme-endfield';

/** Read a service off the context without letting a missing one throw. */
function serviceOf(ctx, key) {
  try {
    return ctx.get(key);
  } catch (error) {
    return undefined;
  }
}

/* ---------------------------------------------------------------------------
 * Balance bridge — GET /theme-endfield/balance
 *
 * The browser half cannot reach the account balance itself: only Host
 * consumers can obtain the request credential the account service needs, so
 * the capsule in the page asks THIS route instead. The handler mirrors the
 * account service's own client-metadata shape (version/locale/timezone) and
 * returns the balance payload verbatim; a failure is reported as
 * { ok: false } rather than a thrown 500 so the page can keep the last known
 * numbers on screen instead of flickering an error state.
 *
 * TWO BALANCE ROUTES, API KEY FIRST (mirrors dsh-whale-widget v759/v781).
 * A user who only configured DEEPSEEK_API_KEY and never logged into the
 * DeepSeek account gets NOTHING from the account service — that route answers
 * only for the client-login identity. So the handler now tries, in order:
 *   1. API key route — GET https://api.deepseek.com/user/balance with the
 *      resolved DEEPSEEK_API_KEY credential. Always first when a key exists.
 *   2. Account route — the DSH `deepseekAccount` service (the original path).
 * The two never fall back into each other silently in reverse: with a key
 * configured, the key route's answer is authoritative even when it fails
 * (the failure reason is reported so the page can keep stale numbers); the
 * account route is only consulted when no key resolves at all.
 * ------------------------------------------------------------------------ */
const DSH_CLIENT_VERSION_FALLBACK = '0.2.0-rc.2';
const BALANCE_API_URL = 'https://api.deepseek.com/user/balance';
const BALANCE_API_TIMEOUT_MS = 8000;

/* Route 1: the API key path. Resolves the DEEPSEEK_API_KEY credential through
 * the host credentials service and asks the official balance endpoint.
 * Returns null when there is no key to try (caller falls through to the
 * account route) or `{ ok:false, why }` on a definitive failure; a success is
 * the same wallet payload the account route produces, so the page-side
 * contract never changes. Transient network/5xx failures retry once after a
 * short backoff before being reported. */
async function fetchApiKeyBalance(ctx) {
  let cred = null;
  try {
    const credentials = serviceOf(ctx, 'credentials');
    if (credentials && typeof credentials.resolve === 'function') {
      cred = await credentials.resolve('DEEPSEEK_API_KEY');
    }
  } catch (error) {
    return { ok: false, why: 'API key 读取失败: ' + String(error && error.message ? error.message : error) };
  }
  if (!cred || !cred.value) return null; // no key configured -> account route
  let lastError = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await fetch(BALANCE_API_URL, {
        headers: { Authorization: 'Bearer ' + cred.value },
        signal: AbortSignal.timeout(BALANCE_API_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = String(error && error.message ? error.message : error);
      if (attempt === 0) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
      return { ok: false, why: '余额接口请求失败: ' + lastError };
    }
    if (!res.ok) {
      lastError = 'HTTP ' + res.status;
      if (res.status < 500) return { ok: false, why: '余额接口返回 ' + lastError }; // 4xx: key bad/unauthorized, no retry
      if (attempt === 0) { await new Promise((resolve) => setTimeout(resolve, 500)); continue; }
      return { ok: false, why: '余额接口请求失败: ' + lastError };
    }
    let data;
    try {
      data = await res.json();
    } catch (error) {
      return { ok: false, why: '余额接口返回不是合法 JSON' };
    }
    const infos = Array.isArray(data && data.balance_infos) ? data.balance_infos : [];
    const info = infos.find((x) => x && x.currency === 'CNY') || infos[0];
    if (!info || info.total_balance === undefined || !Number.isFinite(Number(info.total_balance))) {
      return { ok: false, why: '余额接口返回结构异常' };
    }
    return {
      ok: true,
      wallets: [{ currency: String(info.currency || 'CNY'), balance: String(info.total_balance) }],
      bonusWallets: info.granted_balance !== undefined && Number.isFinite(Number(info.granted_balance))
        ? [{ currency: String(info.currency || 'CNY'), balance: String(info.granted_balance) }]
        : [],
      at: Date.now(),
    };
  }
  return { ok: false, why: '余额接口请求失败: ' + lastError }; // unreachable, keeps lint honest
}

/* Route 2: the DSH account-login path (the original implementation). Returns
 * the wallet payload on success, `{ ok:false, why }` on any failure — the
 * why text distinguishes "service absent" (no such host generation) from
 * "not logged in" so a user can tell the two apart. */
async function fetchAccountBalance(ctx) {
  const account = serviceOf(ctx, 'deepseekAccount');
  if (!account || typeof account.getBalance !== 'function') {
    return { ok: false, why: 'account service absent' };
  }
  const client = {
    version: DSH_CLIENT_VERSION_FALLBACK,
    locale: 'zh-CN',
    timezoneOffsetSeconds: -(new Date()).getTimezoneOffset() * 60,
  };
  const balance = await account.getBalance(client);
  if (!balance || balance.status !== 'ready') {
    return { ok: false, why: balance && balance.status ? String(balance.status) : 'null' };
  }
  return {
    ok: true,
    wallets: balance.value || [],
    bonusWallets: balance.bonusWallets || [],
    at: Date.now(),
  };
}

/* ---------------------------------------------------------------------------
 * 费用 — GET /theme-endfield/cost
 *
 * 顶部那一条只显示钱：今天花了多少、这个月花了多少。钱由主题自己算，不依赖任何
 * 外部计费插件：
 *
 *   - 本机账本 `~/.dsh/storages/theme-endfield/history.json` 里有两段数据：
 *     `days[]` 是从 dsh-cost-meter 账本导入的历史日汇总（人民币，金额照抄，口径
 *     不变），`switchedAt` 是导入那一刻的时间戳，`blendUsdPerM` 是从历史全部用量
 *     反推的混合单价（美元 / 百万 token）。
 *   - `switchedAt` 之后的新用量折进同目录的 `usage.json`：按 `assistant/message`
 *     的 `usage.inputTokens / cacheReadTokens / outputTokens` 累加成「本机日 → 用量」，
 *     再分三档计价（见 PRICING）。
 *
 * 钱怎么算（SPEND FIRST, TOKENS SECOND）。精确的钱只有一个来源：余额本身。
 * 主题每 60 秒本来就要拉一次余额来显示，于是顺手把「这一次」和「上一次」的余额
 * 相减，只认下降——降了多少就是这段期间真花掉多少；上升当成充值，不算花费。
 * 余额是账单的直接投影，不需要任何单价假设，也不受峰谷、赠送、抵扣影响。
 *
 * 余额差额唯一覆盖不到的是「导入账本之后、第一次采样之前」那一小段（刚装好、
 * 刚重启时）。那段用下面的 token 折叠估算补上，所以折叠的切口钉在第一次采样时刻
 * foldTo：事件时间早于 foldTo 的进折叠，晚于等于的交给余额差额，两段不重不漏。
 *
 * PRICING（只对切口之前那段生效）。缓存命中、未命中、输出三档的真实单价差一个
 * 数量级，用单一混合单价等于把「写长文」和「在缓存里重读一百遍」算成一样贵。这里
 * 取相对权重 1 : 10 : 15（命中 : 未命中 : 输出，与官方价目表形状一致），再整体锚回
 * 历史真实总额。形状来自真实价差，水平来自真实账单，不引入拍下来的数字。
 *
 * WHY THE FOLD IS PERSISTED. 早先的版本每次轮询都从会话日志重算、不留账。那样只要
 * DSH 重启，同一个会话就从「活的」变成「已落盘的」，而落盘分支按 `createdAt >= 起点`
 * 过滤——重启前就存在的会话整条被跳过，今日金额当场掉回导入值（¥2.64），看着像
 * 「回到固定费用」。折叠账本把口径钉在「事件发生的那一刻」，与会话此刻是活的还是
 * 落盘的无关，所以重启、刷新、跨天都不会回退。
 *
 * 折叠是幂等的：每个会话记一条 `lastSeq` 水位，只折 seq 更大的事件。落盘会话收尾时
 * 补读一次（水位之后那段尾巴），补完标记 final 就不再重读；会话重新活起来时这个标记
 * 被清掉，所以「活 → 落盘 → 再活 → 再落盘」每轮只折增量，既不漏也不重。常态轮询因此
 * 只是内存里扫一遍活会话。
 *
 * 差额法的已知边界：赠送余额到期会表现为一次「下降」（记成消费）；同一个账号在别的
 * 机器上花的钱也会被算进这里（余额是账号级的）；采样那一刻正好有充值到账而没被看到，
 * 会让下一次下降算多。都只影响个别分钟的量级，不改长趋势。
 *
 * Boundary: the HOST MACHINE's local day (`YYYY-MM-DD`).
 * ------------------------------------------------------------------------ */
const COST_ROUTE = '/theme-endfield/cost'
const CURRENCY_SIGN = { CNY: '¥', USD: '$', EUR: '€', JPY: '¥', GBP: '£', HKD: 'HK$', TWD: 'NT$' }
const LEDGER_TTL_MS = 30 * 1000
const FOLD_FILE = 'usage.json'
const SPEND_FILE = 'spend.json'

/** `YYYY-MM-DD` in the host's local zone. */
function localDayKey(ms) {
  const d = new Date(ms)
  const pad = (n) => (n < 10 ? '0' + n : String(n))
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/** One file under `~/.dsh/storages/theme-endfield/`. */
function themeStorageFile(name) {
  const path = require('node:path')
  const os = require('node:os')
  return path.join(os.homedir(), '.dsh', 'storages', 'theme-endfield', name)
}

let ledgerCache = null

async function loadBillingLedger() {
  const now = Date.now()
  if (ledgerCache !== null && now - ledgerCache.at < LEDGER_TTL_MS) return ledgerCache.data
  try {
    const fs = require('node:fs')
    const raw = JSON.parse(await fs.promises.readFile(themeStorageFile('history.json'), 'utf8')) || {}
    const rate = Number(raw.rate)
    const blend = Number(raw.blendUsdPerM)
    const unit = Number.isFinite(rate) && rate > 0 ? rate : 1
    const byDate = new Map()
    let usd = 0
    let weight = 0
    for (const day of Array.isArray(raw.days) ? raw.days : []) {
      if (!day || typeof day.date !== 'string') continue
      const value = Number(day.costCny)
      if (!Number.isFinite(value)) continue
      byDate.set(day.date, value)
      /* 百万 token，按 1 : 10 : 15（命中 : 未命中 : 输出）加权 */
      usd += value / unit
      weight += ((Number(day.hit) || 0) + (Number(day.miss) || 0) * 10 + (Number(day.out) || 0) * 15) / 1e6
    }
    const perTok = weight > 0 && usd > 0 ? usd / weight : 0
    const data = {
      currency: typeof raw.currency === 'string' && raw.currency ? raw.currency : 'CNY',
      rate: unit,
      blendUsdPerM: Number.isFinite(blend) && blend > 0 ? blend : 0,
      /* 分档单价（美元 / 百万 token），锚定后历史总额不变 */
      perClass: perTok > 0 ? { hit: perTok, miss: perTok * 10, out: perTok * 15 } : null,
      switchedAt: Number.isFinite(Number(raw.switchedAt)) && Number(raw.switchedAt) > 0 ? Number(raw.switchedAt) : 0,
      byDate,
    }
    ledgerCache = { at: now, data }
    return data
  } catch (error) {
    ledgerCache = { at: now, data: null }
    return null
  }
}

/* ---------- 余额差额账本：只认余额的下降，那是真实花掉的钱 ---------- */

let spendStore = null
let spendDirty = false

async function loadSpendStore() {
  if (spendStore !== null) return spendStore
  const store = { version: 1, foldFrom: 0, last: null, foldTo: 0, currency: 'CNY', days: {} }
  try {
    const fs = require('node:fs')
    const raw = JSON.parse(await fs.promises.readFile(themeStorageFile(SPEND_FILE), 'utf8')) || {}
    if (Number.isFinite(Number(raw.last))) store.last = Number(raw.last)
    if (Number.isFinite(Number(raw.foldFrom)) && Number(raw.foldFrom) > 0) store.foldFrom = Number(raw.foldFrom)
    if (Number.isFinite(Number(raw.foldTo)) && Number(raw.foldTo) > 0) store.foldTo = Number(raw.foldTo)
    if (typeof raw.currency === 'string' && raw.currency) store.currency = raw.currency
    if (raw.days && typeof raw.days === 'object') store.days = raw.days
  } catch (error) { /* 还没有账本：从头开始采样 */ }
  spendStore = store
  return store
}

async function saveSpendStore() {
  if (spendStore === null || !spendDirty) return
  spendDirty = false
  try {
    const fs = require('node:fs')
    const path = require('node:path')
    const file = themeStorageFile(SPEND_FILE)
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, JSON.stringify(spendStore), 'utf8')
  } catch (error) {
    spendDirty = true
  }
}

/* 重新导入账本 = 换了一个账面起点：旧的差额跨度（last 与 days）全部作废，切口重钉到
   此刻，让折叠去补「新起点 → 此刻」，差额从下一次采样重新起算。这么做的代价是
   「此刻 → 下一次采样」这不到一分钟的窗口两边都不覆盖（少算一点点），但不会重复计。 */
async function syncSpendEpoch(foldFrom) {
  if (!(foldFrom > 0)) return
  const store = await loadSpendStore()
  if (store.foldFrom === foldFrom) return
  store.foldFrom = foldFrom
  store.last = null
  store.foldTo = Date.now()
  store.days = {}
  spendDirty = true
  await saveSpendStore()
}

/* 钱包总额：充值余额 + 赠送余额（赠送也是被扣掉的真钱）。币种按第一条钱包取，
   不同币种的钱包不混加。 */
function walletTotal(payload) {
  const wallets = Array.isArray(payload.wallets) ? payload.wallets : []
  const bonus = Array.isArray(payload.bonusWallets) ? payload.bonusWallets : []
  const list = wallets.concat(bonus)
  if (list.length === 0) return null
  const currency = (list[0] && list[0].currency) || ''
  let sum = 0
  let seen = false
  for (const wallet of list) {
    if (!wallet) continue
    if (currency && wallet.currency && wallet.currency !== currency) continue
    const value = Number.parseFloat(String(wallet.balance))
    if (!Number.isFinite(value)) continue
    sum += value
    seen = true
  }
  return seen ? { value: sum, currency } : null
}

/* 每次成功拉到余额就记一笔：第一次只立基准并钉住折叠切口，之后只把下降累进当天。 */
async function recordSpendSample(payload) {
  if (!payload || payload.ok !== true) return
  const total = walletTotal(payload)
  if (total === null) return
  const ledger = await loadBillingLedger()
  if (ledger) await syncSpendEpoch(ledger.switchedAt)
  const store = await loadSpendStore()
  if (store.last === null) {
    store.last = total.value
    store.currency = total.currency || store.currency
    store.foldTo = Date.now()
    spendDirty = true
    await saveSpendStore()
    return
  }
  if (total.value < store.last) {
    const delta = Math.round((store.last - total.value) * 1e4) / 1e4
    if (delta > 0) {
      const key = localDayKey(Date.now())
      store.days[key] = Math.round(((Number(store.days[key]) || 0) + delta) * 1e4) / 1e4
    }
    store.last = total.value
    spendDirty = true
    await saveSpendStore()
    return
  }
  if (total.value > store.last) {
    /* 充值（或赠送到账）：基准上移，但不算花费。 */
    store.last = total.value
    spendDirty = true
    await saveSpendStore()
  }
}

/** Fold one `assistant/message` usage record into a token bucket. */
function billingAddTokens(bucket, usage) {
  if (!usage) return
  bucket.miss += Number(usage.inputTokens) || 0
  bucket.hit += Number(usage.cacheReadTokens) || 0
  bucket.out += Number(usage.outputTokens) || 0
  bucket.calls += 1
}

/* ---------- 折叠账本：switchedAt 之后的用量，按本机日累加并落盘 ---------- */

const emptyBucket = () => ({ miss: 0, hit: 0, out: 0, calls: 0 })

let foldStore = null
let foldDirty = false

async function loadFoldStore(foldFrom) {
  if (foldStore !== null) return foldStore
  const store = { version: 1, foldFrom, days: {}, sessions: {}, finalized: {} }
  try {
    const fs = require('node:fs')
    const raw = JSON.parse(await fs.promises.readFile(themeStorageFile(FOLD_FILE), 'utf8')) || {}
    /* A different switchover means a different ledger: the old fold no longer
       lines up with `days[]`, so it is dropped rather than mixed in. */
    if (Number(raw.foldFrom) === foldFrom) {
      store.days = raw.days && typeof raw.days === 'object' ? raw.days : {}
      store.sessions = raw.sessions && typeof raw.sessions === 'object' ? raw.sessions : {}
      store.finalized = raw.finalized && typeof raw.finalized === 'object' ? raw.finalized : {}
    }
  } catch (error) { /* no ledger yet: start empty */ }
  foldStore = store
  return store
}

async function saveFoldStore() {
  if (foldStore === null || !foldDirty) return
  foldDirty = false
  try {
    const fs = require('node:fs')
    const path = require('node:path')
    const file = themeStorageFile(FOLD_FILE)
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, JSON.stringify(foldStore), 'utf8')
  } catch (error) {
    foldDirty = true /* retry on the next poll */
  }
}

/* Fold one session's log into the store. `floorSeq` drops events inherited from
   a parent: a fork replays the parent's log under its own id, and counting those
   again would double the parent's usage. */
function foldSession(store, id, events, floorSeq, foldTo) {
  const lastSeq = Number(store.sessions[id]) || 0
  let maxSeq = lastSeq
  for (const event of events) {
    if (!event || event.type !== 'assistant/message') continue
    const seq = Number(event.seq) || 0
    if (seq <= lastSeq) continue
    if (seq > maxSeq) maxSeq = seq
    if (seq < floorSeq) continue
    const time = Number(event.time)
    if (!(time >= store.foldFrom)) continue
    /* 切口之后的花费已经由余额差额精确记账，这里不能再算一遍。 */
    if (foldTo > 0 && !(time < foldTo)) continue
    const key = localDayKey(time)
    if (store.days[key] === undefined) store.days[key] = emptyBucket()
    billingAddTokens(store.days[key], event.data && event.data.usage)
  }
  if (maxSeq > lastSeq) {
    store.sessions[id] = maxSeq
    foldDirty = true
  }
}

/** Catch the fold up with every session it has not folded yet. */
async function foldSessions(ctx, store, foldTo) {
  const liveIds = new Set()
  const sessions = serviceOf(ctx, 'sessions')
  if (sessions && typeof sessions.list === 'function') {
    let list = []
    try { list = sessions.list() || [] } catch (error) { list = [] }
    for (const session of list) {
      const header = session && session.header
      const id = header && header.id
      if (!id) continue
      liveIds.add(id)
      let events = []
      try { events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : [] } catch (error) { events = [] }
      const floorSeq = header.parentSession ? Number(session.firstLiveSeq) || 0 : 0
      foldSession(store, id, events, floorSeq, foldTo)
      /* A session that is live again is no longer final: its log keeps growing,
         so the closing read has to happen once more after it is persisted. */
      if (store.finalized[id] !== undefined) {
        delete store.finalized[id]
        foldDirty = true
      }
    }
  }
  /* Persisted sessions are read at most ONCE: their log cannot change, and a
     session that comes back to life is folded by the live pass above. */
  const query = serviceOf(ctx, 'sessionQuery')
  if (query && typeof query.listSessions === 'function' && typeof query.readSession === 'function') {
    let records = []
    try { records = (await query.listSessions()) || [] } catch (error) { records = [] }
    for (const record of records) {
      const header = record && record.header
      const id = header && header.id
      if (!id || liveIds.has(id) || store.finalized[id] !== undefined) continue
      let snapshot = null
      try { snapshot = await query.readSession(id) } catch (error) { continue }
      const floorSeq = header.parentSession ? Number(snapshot && snapshot.inheritedEventCount) || 0 : 0
      foldSession(store, id, (snapshot && snapshot.events) || [], floorSeq, foldTo)
      /* Final: the log cannot change again unless the session is resumed, which
         clears the mark in the live pass above. */
      store.finalized[id] = true
      if (store.sessions[id] === undefined) store.sessions[id] = 0
      foldDirty = true
    }
  }
  await saveFoldStore()
}

async function fetchCostSummary(ctx, now) {
  const ledger = await loadBillingLedger()
  if (ledger === null || ledger.byDate.size === 0) return null
  const spend = await loadSpendStore()
  await syncSpendEpoch(ledger.switchedAt)
  await foldSessions(ctx, await loadFoldStore(ledger.switchedAt), spend.foldTo)
  const sampled = (key) => Number(spend.days[key]) || 0
  const today = localDayKey(now)
  const monthFirst = today.slice(0, 8) + '01'
  const sign = ledger.currency === 'CNY' ? '¥' : CURRENCY_SIGN[ledger.currency] || ledger.currency
  const seed = (key) => {
    const value = ledger.byDate.get(key)
    return Number.isFinite(value) ? value : 0
  }
  /* A folded day is pure self-measured usage; the switch day also carries the
     imported amount, which stops exactly where the fold starts. */
  const foldCost = (key) => {
    const bucket = foldStore.days[key]
    if (!bucket) return 0
    const hit = Number(bucket.hit) || 0
    const miss = Number(bucket.miss) || 0
    const out = Number(bucket.out) || 0
    if (ledger.perClass !== null) {
      const usd = (hit * ledger.perClass.hit + miss * ledger.perClass.miss + out * ledger.perClass.out) / 1e6
      return usd * ledger.rate
    }
    if (!(ledger.blendUsdPerM > 0)) return 0
    return ((hit + miss + out) / 1e6) * ledger.blendUsdPerM * ledger.rate
  }
  let todayCost = seed(today) + foldCost(today) + sampled(today)
  let monthCost = todayCost
  for (const [key, value] of ledger.byDate) {
    if (key >= monthFirst && key < today) monthCost += value
  }
  for (const key of Object.keys(foldStore.days)) {
    if (key >= monthFirst && key < today) monthCost += foldCost(key)
  }
  for (const key of Object.keys(spend.days)) {
    if (key >= monthFirst && key < today) monthCost += sampled(key)
  }
  return { currency: ledger.currency, sign, today: todayCost, month: monthCost }
}

function registerBalanceBridge(ctx) {
  const webServer = serviceOf(ctx, 'webServer');
  const mount = (webServer) => {
    if (webServer === undefined || typeof webServer.register !== 'function') return;
    const send = (res, code, payload) => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(payload));
    };
    try {
      webServer.register({
        kind: 'prefix',
        path: '/theme-endfield/balance',
        handler: async (req, res) => {
          const pathname = String(req.url || '').split('?')[0];
          if (req.method !== 'GET' || pathname !== '/theme-endfield/balance') {
            return send(res, 404, { error: 'not found' });
          }
          try {
            // API key route first; a resolved key makes its answer authoritative
            // (success or reported failure — no silent fall-through to login).
            const apiKeyResult = await fetchApiKeyBalance(ctx);
            if (apiKeyResult !== null) {
              await recordSpendSample(apiKeyResult);
              return send(res, 200, apiKeyResult);
            }
            // No API key configured -> the account-login route.
            const accountResult = await fetchAccountBalance(ctx);
            await recordSpendSample(accountResult);
            return send(res, 200, accountResult);
          } catch (error) {
            return send(res, 200, { ok: false, why: String(error && error.message ? error.message : error) });
          }
        },
      });
    } catch (error) {
      console.error(`${LOG_TAG} balance bridge failed: ${error && error.message ? error.message : error}`);
    }
    try {
      webServer.register({
        kind: 'prefix',
        path: COST_ROUTE,
        handler: async (req, res) => {
          const pathname = String(req.url || '').split('?')[0];
          if (req.method !== 'GET' || pathname !== COST_ROUTE) {
            return send(res, 404, { error: 'not found' });
          }
          try {
            return send(res, 200, {
              ok: true,
              day: localDayKey(Date.now()),
              cost: await fetchCostSummary(ctx, Date.now()),
              at: Date.now(),
            });
          } catch (error) {
            return send(res, 200, { ok: false, why: String(error && error.message ? error.message : error) });
          }
        },
      });
    } catch (error) {
      console.error(`${LOG_TAG} cost bridge failed: ${error && error.message ? error.message : error}`);
    }
  };
  if (webServer !== undefined) mount(webServer);
  else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (scope) => mount(scope.webServer));
}

function apply(ctx, config) {
  /* Diagnostics, once per mount. Without a volatile Config this entry has no
     settings form, so the browser half reads and writes its preferences
     page-locally: every switch still works, and every switch is gone on the next
     reload. That is indistinguishable from "the theme is broken" unless the host
     says what happened — so it says it in the log AND leaves a readable report
     behind, because the reason is a property of this machine's install layout
     (see resolutionRoots) that no generic message can name. */
  if (Config === undefined) {
    reportMissingConfig(ctx);
  } else {
    clearStaleDiagnostic(ctx);
    // Which copy answered, at debug level: the one question that decides whether
    // a form exists at all, and otherwise invisible.
    try {
      if (ctx.logger && typeof ctx.logger.debug === 'function') ctx.logger.debug(NAME + ': Config built from ' + String(SCHEMA_SOURCE) + ' (volatile mode: ' + String(SCHEMA_MODE) + ')');
    } catch (e) { /* logging is never load-bearing */ }
  }

  /* The balance capsule route mounts unconditionally: the page polls it only
     when its own switch is on, so the route itself costs nothing at rest. */
  try { registerBalanceBridge(ctx); } catch (e) { /* never load-bearing */ }

  // Wait for the host settings service. Cordis `ctx.inject(['settings'], ...)`
  // WAITS for the service (same convention as @deepseek-ai/dsh-client-ui-theme,
  // dsh-agent-presets, …), so registration is reliable however concurrently
  // mounted plugins interleave; a synchronous `ctx.get('settings')` probe would
  // race and could see it absent.
  //
  // It is still only an ASK, and asking is what has to be feature-detected — the
  // webServer lookup above does. A context without `inject` used to throw here
  // and take the whole mount down; it now simply skips the settings work.
  if (typeof ctx.inject !== 'function') {
    return;
  }
  ctx.inject(['settings'], (settingsCtx) => {
    if (!settingsCtx || !settingsCtx.settings) {
      return;
    }
    const settings = settingsCtx.settings;

    /* DSH >= 0.1.7: page policy only.
       This plugin renders its own settings page (client.js registers a
       `settings.section` row with two groups), so the auto-generated Config page
       would be a second, poorer copy of it. An absent `autoGenerate:false` policy
       is what makes DSH add that page. Scoped to this plugin's fiber and disposed
       with the run. */
    if (typeof settings.configure === 'function') {
      try {
        settingsCtx.effect(() => settings.configure({ auto: false }, ctx.fiber));
      } catch (e) {
        // A policy may already be registered for this fiber (double mount);
        // the theme must still load.
      }
    }

    /* DSH <= 0.1.5-rc.2: the legacy namespace registration.
       Those hosts persisted a plugin-declared namespace to
       `<dshHome>/settings.yaml` and mirrored it to the browser through
       `ctx.settingsScope`, which the client half still binds when no
       `configForms` service exists. Feature-detected: on 0.1.7 `register` is
       gone and this branch is simply skipped — the Config above is the
       declaration instead. */
    if (typeof settings.register === 'function') {
      const schema = buildSchema(false);
      if (schema !== undefined) {
        try {
          // Registration is scoped to this plugin's fiber and disposed with the run.
          settings.register(LEGACY_NAMESPACE, schema, { applies: 'live' });
        } catch (e) {
          // A throw here must not kill the whole theme; leaving it unregistered
          // just means browser prefs stay page-local on that host generation.
        }
      }
    }
  });
}

/* The module export.
 *
 * `Config` is written as a STATIC property of the literal on purpose. DSH
 * imports loader entries through Node's internal ESM loader, which interops a
 * CommonJS file by building its namespace from cjs-module-lexer's static
 * analysis of this file. A property assigned afterwards
 * (`exported.Config = Config`) is invisible to that analysis, and a namespace
 * that cannot see it leaves DSH's `unwrapExports()` with an object whose
 * `apply` (a literal property, so detected) mounts the entry while `Config`
 * stays undefined — the entry runs, `Config.listConfigs` reports `absent`, and
 * no settings form exists. Hence: literal property, always present, with the
 * value `undefined` when no schemastery builder was reachable (which is a
 * legitimate "nothing to configure" and not a broken schema). */
module.exports = {
  name: NAME,
  apply,
  Config,
  // Exposed for tests/documentation.
  NAMESPACE,
  SETTINGS_ENTRY,
  LEGACY_NAMESPACE,
  FIELD_DEFAULTS,
  /* Pure helpers, so the settings contracts below can be asserted against a
     stand-in builder instead of whatever schemastery the test machine happens
     to have (see test/settings-config-fallback.test.js). */
  buildSchemaWith,
  selectBuilder,
  volatileField,
  /* Balance bridge, asserted by test/balance-bridge.test.js. */
  registerBalanceBridge,
};
