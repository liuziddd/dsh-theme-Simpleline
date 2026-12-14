
    /* ---------- Settings page copy: zh / en dictionaries ----------
       The panel followed DSH's language setting for nothing before this: every
       label was a hardcoded Chinese literal, so an English UI showed a wholly
       Chinese settings page.

       The texts go through the app's own `locale` service (@deepseek-ai/dsh-client-
       locale) rather than a private language guess: it already owns the user's
       preference, its own durable storage and the re-render channel, and reading
       navigator.language here would drift from the setting the user actually chose.

       zh is the source of truth for the key set (this repo's convention) and en is
       kept complete against it — a key present in one and missing in the other would
       silently fall back to the raw key string in the UI, which is why the test suite
       compares the two key sets rather than trusting review.

       Naming: keys are grouped by row (`theme*`, `palette*`, `contour*`) so a row's
       copy stays discoverable next to its switch. */
    const ENDFIELD_NS = 'settings.theme-endfield'
    const LOCALE_ZH = {
      nav: 'Simpleline 主题设置',
      /* The separator between a row label and its value. It is a DICTIONARY KEY, not
         a literal: Chinese uses the full-width '：' with no trailing space, English
         the ASCII ': '. Hardcoding the full-width form (as the first version did) put
         a Chinese colon into every English row — subtle, but exactly the kind of
         thing that makes a localized page feel machine-translated. */
      sep: '：',
      on: '开启',
      off: '关闭',
      groupTheme: '主题',
      groupBg: '背景',
      /* 二级折叠子节的标题（组 > 子节 > 行）。子节头是「名称 + 拉丁大写 +
         状态摘要」加一个随展开态翻转的箭头；与组头一样，拉丁行在英文界面下
         与中文名重复时省略。状态摘要复用各行已有的 on/off 文案，不新增词汇。 */
      subContour: '等高线',
      subWatermark: '水印',
      themeRow: 'Simpleline 主题',
      themeOn: '开启主题',
      themeOff: '关闭主题',
      paletteRow: '主题配色',
      paletteValley: '谷地黄',
      paletteWuling: '武陵青',
      paletteEmber: '重燃赤',
      paletteAbyss: '浸蓝',
      paletteFoundation: '基石蓝',
      paletteHintValley: '默认信号黄 #fff500（终末地官网强调色）',
      paletteHintWuling: '青碧色强调 #14d0d0，用于按钮、悬停、选中行与等高线',
      paletteHintEmber: '战役红 #FF3B2E（危机合约取色），压黑底 5.33:1；纸上落一档 #B01F14',
      paletteHintAbyss: '靛蓝强调 #7D6FFF（浸蓝测试作战取色），压黑底 5.04:1；纸上回到原画蓝 #2831CC',
      paletteHintFoundation: '电光蓝 #4B93FF（The Foundation 圣所取色），压黑底 6.23:1；纸上落一档 #1B3FB0，背景大字随之改为 THE FOUNDATION',
      radiusRow: '主题圆角',
      radiusRound: '圆角',
      radiusSquare: '直角',
      radiusToRound: '切换圆角',
      radiusToSquare: '切换直角',
      contourRow: '等高线背景',
      contourOn: '开启背景',
      contourOff: '关闭背景',
      contourHintOn: '当前配色的地形等高线铺满界面底层（置于所有内容之下）；窄窗口自动降低线密度',
      contourHintOff: '默认关闭；开启后在界面底层绘制等高线地形纹理',
      contourTrailRow: '鼠标轨迹',
      contourTrailOn: '开启轨迹',
      contourTrailOff: '关闭轨迹',
      contourTrailHint: '鼠标移动时局部扰动等高线并逐渐恢复；仅动态模式生效，静态或减少动态效果时暂停',
      contourTrailHintWorker: 'Worker/WebGL 渲染暂不支持轨迹，切回 Canvas 渲染后生效',
      contourAnimRow: '动态等高线',
      contourAnimOn: '开启动态',
      contourAnimOff: '切为静态',
      contourAnimHintOn: '等高线缓慢流动变形（可选 24 / 60 / 120 FPS，关闭后为静态图案）',
      contourAnimHintOff: '静态等高线，不做任何逐帧计算',
      contourAnimHintReduced: '系统已开启「减少动态效果」，当前保持静态',
      glassRow: '磨砂玻璃', glassHint: '停靠面板使用局部模糊；输入框使用同色底但不模糊，避免气泡抖动',
      glassOff: '关闭', glassSubtle: '轻度', glassStandard: '标准', glassStrong: '浓厚',
      contourRendererRow: '等高线绘制', contourRendererCanvas: 'Canvas', contourRendererWorker: 'Worker / WebGL',
      contourRendererHint: '实验性后台绘制；不支持时自动回退，适合对照滚动性能',
      contourFpsRow: '动态帧率',
      contourFpsHint: '选择等高线动画的刷新档位',
      contourFpsUnit: 'FPS',
      contourSpeedRow: '动态速度',
      contourSpeedHint: '选择等高线变形速度，不影响刷新率',
      contourSpeedSlow: '慢速',
      contourSpeedNormal: '标准',
      contourSpeedFast: '快速',
      contourScrollPauseRow: '滚动窗口动画暂停',
      contourScrollPauseOn: '开启暂停',
      contourScrollPauseOff: '关闭暂停',
      contourScrollPauseHintOn: '滚动上下文窗口时暂停等高线动画，停止滚动后约 10ms 恢复',
      contourScrollPauseHintOff: '警告：关闭后可能出现滚动卡顿',
      contourAnimNeedLayer: '请先开启等高线背景',
      watermarkRow: '背景水印',
      watermarkOn: '开启水印',
      watermarkOff: '关闭水印',
      wmPersistRow: '水印保持显示',
      wmPersistOn: '保持显示',
      wmPersistOff: '仅新建页',
      wmPersistHintOn: '在对话等非新建会话页面也显示水印（置于正文之下）',
      wmPersistHintOff: '仅在新建会话页显示水印',
      wmPersistNeedWm: '请先开启背景水印',
      groupInfo: '信息显示',
      balanceRow: '余额胶囊',
      balanceOn: '开启显示',
      balanceOff: '关闭显示',
    balanceHintOn: '页面顶部以三格并列显示余额、今日与本月费用、峰谷时段（含距下次切换的倒计时），数字每 60 秒静默刷新，倒计时按秒走；费用取自本机 dsh-cost-meter 的账本，未装该插件时显示破折号',
    balanceHintOff: '默认关闭；开启后只向本机宿主读取余额与本地账本，不发起外部请求',
    }
    const LOCALE_EN = {
      nav: 'Simpleline Theme',
      sep: ': ',
      /* Capitalised: these are VALUES in a "Label: Value" readout, not sentence
         fragments, and the screenshot showed lowercase reading like a typo there. */
      on: 'On',
      off: 'Off',
      groupTheme: 'THEME',
      groupBg: 'BACKGROUND',
      subContour: 'CONTOUR',
      subWatermark: 'WORDMARK',
      themeRow: 'Simpleline theme',
      themeOn: 'Turn on',
      themeOff: 'Turn off',
      paletteRow: 'Accent palette',
      paletteValley: 'Valley Yellow',
      paletteWuling: 'Wuling Cyan',
      paletteEmber: 'Rekindle Red',
      paletteAbyss: 'Immersed Blue',
      paletteFoundation: 'Foundation Blue',
      paletteHintValley: 'Default signal yellow #fff500 (the Endfield site accent)',
      paletteHintWuling: 'Teal-cyan accent #14d0d0 for buttons, hover, selected rows and contours',
      paletteHintEmber: 'Campaign red #FF3B2E from the Contingency Contract art — 5.33:1 on ink, sinks to #B01F14 on paper',
      paletteHintAbyss: 'Indigo accent #7D6FFF from the Immersed Blue key art — 5.04:1 on ink, returns to the art\'s own #2831CC on paper',
      paletteHintFoundation: 'Reliquary blue #4B93FF from The Foundation key art — 6.23:1 on ink, sinks to #1B3FB0 on paper, and renames the background mark to THE FOUNDATION',
      radiusRow: 'Corners',
      radiusRound: 'Rounded',
      radiusSquare: 'Square',
      radiusToRound: 'Use rounded',
      radiusToSquare: 'Use square',
      contourRow: 'Contour background',
      contourOn: 'Turn on',
      contourOff: 'Turn off',
      contourHintOn: 'Topographic contour lines fill the lowest layer, beneath all content; narrow windows use a sparser line density',
      contourHintOff: 'Off by default; draws a contour terrain texture behind the interface',
      contourTrailRow: 'Mouse trail',
      contourTrailOn: 'Enable trail',
      contourTrailOff: 'Disable trail',
      contourTrailHint: 'Locally deforms contours near the mouse, then fades; pauses in static or reduced-motion mode',
      contourTrailHintWorker: 'Not drawn by the Worker/WebGL renderer; switch back to Canvas to use it',
      contourAnimRow: 'Animated contours',
      contourAnimOn: 'Animate',
      contourAnimOff: 'Make static',
      contourAnimHintOn: 'The field drifts at 24, 60 or 120 FPS (static pattern when off)',
      contourAnimHintOff: 'Static contours, with no per-frame work at all',
      contourAnimHintReduced: 'Your system asks for reduced motion, so it stays static',
      glassRow: 'Frosted glass', glassHint: 'Local blur on the docked panel; the composer keeps an opaque tint without blur so tooltips stay stable',
      glassOff: 'Off', glassSubtle: 'Subtle', glassStandard: 'Standard', glassStrong: 'Strong',
      contourRendererRow: 'Contour renderer', contourRendererCanvas: 'Canvas', contourRendererWorker: 'Worker / WebGL',
      contourRendererHint: 'Experimental background rendering with automatic fallback; compare scrolling on your device',
      contourFpsRow: 'Animation frame rate',
      contourFpsHint: 'Choose the contour animation refresh rate',
      contourFpsUnit: 'FPS',
      contourSpeedRow: 'Animation speed',
      contourSpeedHint: 'Choose contour motion speed without changing refresh rate',
      contourSpeedSlow: 'Slow',
      contourSpeedNormal: 'Normal',
      contourSpeedFast: 'Fast',
      contourScrollPauseRow: 'Pause animation while scrolling',
      contourScrollPauseOn: 'Pause on scroll',
      contourScrollPauseOff: 'Keep animating',
      contourScrollPauseHintOn: 'Pauses contour animation while scrolling and resumes about 10ms after it stops',
      contourScrollPauseHintOff: 'Warning: scrolling may stutter when this is off',
      contourAnimNeedLayer: 'Turn on the contour background first',
      watermarkRow: 'Background wordmark',
      watermarkOn: 'Turn on',
      watermarkOff: 'Turn off',
      wmPersistRow: 'Keep wordmark visible',
      wmPersistOn: 'Keep visible',
      wmPersistOff: 'New session only',
      wmPersistHintOn: 'Also shown on conversations and other pages, behind the text',
      wmPersistHintOff: 'Shown only on the new-session screen',
      wmPersistNeedWm: 'Turn on the background wordmark first',
      groupInfo: 'DISPLAY',
      balanceRow: 'Balance capsule',
      balanceOn: 'Show',
      balanceOff: 'Hide',
    balanceHintOn: 'Shows five parallel cells at the top of the page: balance, today\'s tokens and cost, this month, the number of days the balance lasts at the last seven days\' rate, and the peak/off-peak window with a live countdown to the next switch. Numbers refresh silently every 60 seconds, the countdown ticks every second. Cost and runway come from the local dsh-cost-meter ledger and show a dash when that plugin is absent',
    balanceHintOff: 'Off by default; when on it reads the balance and the local ledger from the host routes only, never from the network directly',
    }

    /* The locale service is optional, exactly like `theme` and `sessions`: the
       in-process settings tests mount this theme with a ctx carrying only
       theme/slots, and a composition without the locale plugin must still get a
       working (Chinese) settings page rather than a crash. `t` therefore falls back
       to the zh dictionary, and only the key itself as a last resort — a visible
       key beats a blank row. */
    const locale = ctx.get('locale')
    let t = (key) => (Object.prototype.hasOwnProperty.call(LOCALE_ZH, key) ? LOCALE_ZH[key] : key)
    let localeReady = false
    if (locale !== undefined && typeof locale.register === 'function' && typeof locale.bind === 'function') {
      /* Registered through ctx.effect so the dictionaries retire with the run;
         re-applying the bundle would otherwise throw on the duplicate (ns, locale)
         the service rejects by design. */
      ctx.effect(() => locale.register(ENDFIELD_NS, { zh: LOCALE_ZH, en: LOCALE_EN }))
      const bound = locale.bind(ENDFIELD_NS)
      if (typeof bound === 'function') {
        t = bound
        localeReady = true
      }
    }
