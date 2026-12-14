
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
