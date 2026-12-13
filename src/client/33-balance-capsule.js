    /* ---------- 顶部余额胶囊 ----------
       A fixed stadium at the top of the frame showing three live reads from the
       DeepSeek account as three equal-rank cells divided by hairlines: the wallet
       balance, today's token usage, and the peak/off-peak state with a live
       countdown to the next switch (峰时 2:13 转谷). Styled after the Endfield
       HUD plate: dark pill, white three-layer square mark, a small letter-spaced
       tag beside big tabular digits.

       WHY THREE CELLS AND NOT ONE RUN-ON LINE. The old plate glued a tiny 今日
       count onto the wallet reading, so today's usage read as a footnote and the
       three values ran together. Equal cells with the same tag/digit typography
       give every read the same weight; the hairline is the only separator.

       WHY A HOST ROUTE. Only Host consumers can obtain the request credential
       the account service needs, and only the host can read other sessions'
       logs, so the page cannot answer either question itself — it polls
       /theme-endfield/balance and /theme-endfield/usage (index.js
       registerBalanceBridge) and renders whatever arrives. A failed or empty
       answer keeps the last known values on screen instead of flashing an error
       state; a 60s poll keeps a drifted display within a minute of the truth at
       the cost of one cheap local request.

       WHY RAW DOM, NOT A SLOT COMPONENT. Every other floating surface in this
       theme (the watermark) is a plain fixed element owned by lifecycle code
       this file already has — mount/unmount/sync/reconcile — and a slot
       registration would hand the frame's React tree a component that must
       survive re-roots this theme does not control. The capsule is static once
       painted (only text nodes change), so raw DOM loses nothing. It is NOT
       clickable and NOT interactive: pointer-events:none, so it can never eat a
       click aimed at the header behind it. */
    const BALANCE_KEY = 'balanceCapsule'
    const BALANCE_URL = '/theme-endfield/balance'
    const BALANCE_USAGE_URL = '/theme-endfield/usage'
    const BALANCE_POLL_MS = 60000

    /* 停靠位与防遮挡偏好。键名沿用原设置项，未写入偏好时按原默认值解析：
       居中、侧栏展开不隐藏（读 === '1'）、指针靠近隐藏开（读 !== '0'）。 */
    const BALANCE_POSITION_KEY = 'balanceCapsulePosition'
    const BALANCE_POSITION_OPTIONS = ['center', 'left', 'right']
    const BALANCE_SIDEBAR_HIDE_KEY = 'balanceCapsuleSidebarHide'
    const BALANCE_HOVER_HIDE_KEY = 'balanceCapsuleHoverHide'
    const readBalanceCapsulePosition = () => {
      const v = prefsGet(BALANCE_POSITION_KEY)
      return BALANCE_POSITION_OPTIONS.indexOf(v) >= 0 ? v : 'center'
    }
    const isBalanceSidebarHideOn = () => prefsGet(BALANCE_SIDEBAR_HIDE_KEY) === '1'
    const isBalanceHoverHideOn = () => prefsGet(BALANCE_HOVER_HIDE_KEY) !== '0'

    /* ---------- 峰谷时段判定（固定 UTC+8） ----------
       DeepSeek 的 API 峰谷时间：高峰为北京时间工作日 09:00–12:00、
       14:00–18:00，其余时间为低谷。法定节假日全天低谷，调休上班的周末仍按
       周末低谷计（DeepSeek「API 峰谷时间补充说明」2026-09-19）；节假日表摘自
       国办发明电〔2025〕7 号（2026 年）与国办发明电〔2026〕10 号（2027 年）。
       这里只用它产出「峰 / 谷」状态，以及「距离下次切换还有多久」的倒计时；倒计时
       本文件按秒自己算，不需要宿主提供额外数据。 */
    const BALANCE_PEAK_WINDOWS = [[9 * 60, 12 * 60], [14 * 60, 18 * 60]]
    const BALANCE_OFF_PEAK_RANGES = [
      ['2026-01-01', '2026-01-03'], ['2026-02-15', '2026-02-23'], ['2026-04-04', '2026-04-06'],
      ['2026-05-01', '2026-05-05'], ['2026-06-19', '2026-06-21'], ['2026-09-25', '2026-09-27'],
      ['2026-10-01', '2026-10-07'],
      ['2027-01-01', '2027-01-03'], ['2027-02-05', '2027-02-13'], ['2027-04-03', '2027-04-05'],
      ['2027-05-01', '2027-05-05'], ['2027-06-09', '2027-06-09'], ['2027-09-15', '2027-09-15'],
      ['2027-10-01', '2027-10-07'],
    ]
    /* 北京时间的日历字段，走 UTC 读数 + 8h 偏移：宿主时区与本机无关。 */
    const balanceBeijingParts = (ms) => {
      const d = new Date(ms + 8 * 3600 * 1000)
      const pad = (n) => (n < 10 ? '0' + n : String(n))
      return {
        key: d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()),
        minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
        weekday: d.getUTCDay(),
      }
    }
    const balanceIsPeak = (ms) => {
      const parts = balanceBeijingParts(ms)
      const holiday = BALANCE_OFF_PEAK_RANGES.some((r) => parts.key >= r[0] && parts.key <= r[1])
      if (holiday || parts.weekday === 0 || parts.weekday === 6) return false
      return BALANCE_PEAK_WINDOWS.some((w) => parts.minutes >= w[0] && parts.minutes < w[1])
    }

    /* ---------- 下一次切换的时刻 ----------
       解析计算，不逐分钟扫描：谷时找「今天窗口里还没开始的那个」，都过了就看下一个
       工作日；峰时直接是当前窗口的结束。工作日/节假日判定与 balanceIsPeak 共用同一份
       表，两者不会互相矛盾。只在查满 21 天仍无峰时段时返回 null（节日表范围内不会
       发生），调用方按「没有倒计时」处理。 */
    const balanceIsWorkdayAt = (dayStartMs) => {
      /* Noon probe: under the fixed +8h read, noon of a Beijing day is that same day. */
      const parts = balanceBeijingParts(dayStartMs + 12 * 3600 * 1000)
      const holiday = BALANCE_OFF_PEAK_RANGES.some((r) => parts.key >= r[0] && parts.key <= r[1])
      return !holiday && parts.weekday !== 0 && parts.weekday !== 6
    }
    const balanceNextFlipAt = (ms) => {
      const parts = balanceBeijingParts(ms)
      const secondOfMinute = Math.floor((ms % 60000) / 1000)
      const todayStart = ms - (parts.minutes * 60 + secondOfMinute) * 1000
      for (let day = 0; day < 21; day++) {
        const dayStart = todayStart + day * 86400000
        if (!balanceIsWorkdayAt(dayStart)) continue
        for (let i = 0; i < BALANCE_PEAK_WINDOWS.length; i++) {
          const startAt = dayStart + BALANCE_PEAK_WINDOWS[i][0] * 60000
          const endAt = dayStart + BALANCE_PEAK_WINDOWS[i][1] * 60000
          if (ms < startAt) return startAt
          if (ms < endAt) return endAt
        }
      }
      return null
    }
    /* 一小时以上给「时:分」，一小时以内给「分:秒」，跨天给「N天N时」——永远不超过
       6 个字符。倒计时是读数，不是第二行文字，所以宽度靠 ch 定死，不让它抖。 */
    const balanceCountdownText = (ms) => {
      const total = Math.max(0, Math.floor(ms / 1000))
      const pad = (n) => (n < 10 ? '0' + n : String(n))
      const days = Math.floor(total / 86400)
      const hours = Math.floor((total % 86400) / 3600)
      const minutes = Math.floor((total % 3600) / 60)
      if (days > 0) return days + '天' + hours + '时'
      if (hours > 0) return hours + ':' + pad(minutes)
      return pad(minutes) + ':' + pad(total % 60)
    }

    /* Token counts read as a glance, not a ledger: 940 / 12.4k / 1.2M. */
    const balanceCompactTokens = (n) => {
      const value = Number(n)
      if (!Number.isFinite(value) || value <= 0) return '0'
      if (value >= 1000000) return (value / 1000000).toFixed(1) + 'M'
      if (value >= 1000) return (value / 1000).toFixed(1) + 'k'
      return String(Math.round(value))
    }

    const isBalanceCapsuleOn = () => prefsGet(BALANCE_KEY) === '1'
    let balanceEl = null
    let balancePollTimer = 0
    /* 倒计时每秒刷新：数据接口仍是 60s 一次，秒针只碰文本节点。 */
    let balanceTickTimer = 0
    let balanceBusy = false
    /* 防遮挡状态：两个独立原因（侧栏展开常驻、指针靠近瞬时）合成一个 CSS 属性。 */
    let balanceShadeEl = null
    let balanceSidebarRo = null
    let balanceSidebarMo = null
    let balanceSidebarOpen = false
    let balanceHoverHide = false
    let balanceHoverUntil = 0
    let balanceHideRaf = 0

    /* 胶囊的隐藏态由两个原因与各自开关相与得到；会话与遮挡无关，重新渲染会话
       时布局列节点可能被 React 重挂——所以 sidebarCol 缩放突变时由
       ResizeObserver 自己重找目标（isConnected 守卫）。 */
    const balanceShadeApply = () => {
      if (balanceEl === null) return
      const wantHide = (isBalanceSidebarHideOn() && balanceSidebarOpen)
        || (isBalanceHoverHideOn() && balanceHoverHide)
      if (wantHide) balanceEl.setAttribute('data-endfield-balance-shade', '')
      else balanceEl.removeAttribute('data-endfield-balance-shade')
    }
    /* 在整份 DOM 里找当前布局的侧栏列。两个后缀在客户端 UI 里唯一属于布局
       frame（`_sidebarCol`/`_rightbarCol`），位置选择决定盯哪根：居中盯左栏，
       靠右盯右栏。 */
    const balanceSidebarSelector = () => {
      const pos = readBalanceCapsulePosition()
      return pos === 'right'
        ? '[class$="_rightbarCol"], [class*="_rightbarCol "]'
        : '[class$="_sidebarCol"], [class*="_sidebarCol "]'
    }
    const balanceFindSidebarCol = () => {
      if (typeof document === 'undefined' || !document.querySelector) return null
      try {
        const nodes = document.querySelectorAll(balanceSidebarSelector())
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i]
          if (node && typeof node.isConnected === 'boolean' ? node.isConnected : true) return node
        }
      } catch (e) { /* selector 引擎不可用时不遮挡判定退化为关闭 */ }
      return null
    }
    /* 列宽是否越过「展开」阈值：收起后的占位列仍有渲染宽度（骨架/图标条），
       所以不能用 >0 判定。 */
    const BALANCE_SIDEBAR_OPEN_PX = 96
    const balanceShadeSync = () => {
      if (balanceEl === null) return
      let open = false
      if (balanceShadeEl !== null && balanceShadeEl.isConnected !== false) {
        const rect = balanceShadeEl.getBoundingClientRect()
        open = rect.width >= BALANCE_SIDEBAR_OPEN_PX
      }
      if (open !== balanceSidebarOpen) {
        balanceSidebarOpen = open
        balanceShadeApply()
      }
    }
    const balanceWatchSidebar = () => {
      const col = balanceFindSidebarCol()
      if (col === balanceShadeEl) return
      if (balanceSidebarRo !== null) {
        try { balanceSidebarRo.disconnect() } catch (e) { /* already gone */ }
        balanceSidebarRo = null
      }
      if (balanceSidebarMo !== null) {
        try { balanceSidebarMo.disconnect() } catch (e) { /* already gone */ }
        balanceSidebarMo = null
      }
      balanceShadeEl = col
      balanceSidebarOpen = false
      if (col !== null && typeof ResizeObserver === 'function') {
        balanceSidebarRo = new ResizeObserver(() => {
          if (balanceShadeEl !== null && balanceShadeEl.isConnected === false) {
            balanceWatchSidebar()
            return
          }
          balanceShadeSync()
        })
        try { balanceSidebarRo.observe(col) } catch (e) { balanceSidebarRo = null }
      }
      /* 布局列是惰性挂载的：首帧 querySelector 可能扑空，用 MutationObserver
         盯 body 的子树变化，一旦列出现就换上 ResizeObserver。 */
      if (col === null && balanceEl !== null && typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
        balanceSidebarMo = new MutationObserver(() => {
          if (balanceEl === null) return
          if (balanceFindSidebarCol() !== null) balanceWatchSidebar()
        })
        try { balanceSidebarMo.observe(document.body, { childList: true, subtree: true }) } catch (e) { balanceSidebarMo = null }
      }
      balanceShadeSync()
    }
    /* 鼠标靠近自动隐藏。pointer-events:none 让胶囊吃不到自己的事件，所以判定
       挂在 window 的 mousemove 上，并用共享 rect 的几何测试（中线 ±160px、
       顶向上 8px、底向下 12px 的呼吸余量），节流到 rAF 一次，离开判定带
       240ms 滞回。 */
    const BALANCE_HOVER_HALF_W = 160
    const BALANCE_HOVER_TOP = -8
    const BALANCE_HOVER_BOTTOM = 12
    const BALANCE_HOVER_HYSTERESIS_MS = 240
    const balanceHoverSync = (now) => {
      const hide = now < balanceHoverUntil
      if (hide !== balanceHoverHide) {
        balanceHoverHide = hide
        balanceShadeApply()
      }
    }
    const balanceOnMouseMove = (ev) => {
      if (balanceEl === null) return
      const clientX = ev && typeof ev.clientX === 'number' ? ev.clientX : null
      const clientY = ev && typeof ev.clientY === 'number' ? ev.clientY : null
      if (clientX === null || clientY === null) return
      const rect = balanceEl.getBoundingClientRect()
      if (rect.width <= 0) return
      const inside = clientX >= rect.left + rect.width / 2 - BALANCE_HOVER_HALF_W
        && clientX <= rect.left + rect.width / 2 + BALANCE_HOVER_HALF_W
        && clientY >= rect.top + BALANCE_HOVER_TOP
        && clientY <= rect.bottom + BALANCE_HOVER_BOTTOM
      const now = Date.now()
      if (inside) balanceHoverUntil = now + BALANCE_HOVER_HYSTERESIS_MS
      if (balanceHideRaf !== 0 || typeof requestAnimationFrame !== 'function') {
        balanceHoverSync(now)
        return
      }
      balanceHideRaf = requestAnimationFrame(() => {
        balanceHideRaf = 0
        balanceHoverSync(Date.now())
      })
    }

    /* One wallet pair -> the capsule's three text values. The balance arrives as
       strings ("12.34"), so the integer part is sliced out of the text rather
       than parsed: parsing would round a partial yuan amount into a lie about
       the user's money. The fraction is capped at TWO digits — the source can
       carry more, and a capsule is a glanceable read, not a ledger. */
    const balancePickWallet = (wallets) => {
      if (!Array.isArray(wallets) || wallets.length === 0) return null
      const preferred = wallets.find((w) => w && w.currency === 'CNY') || wallets[0]
      const raw = String((preferred && preferred.balance) || '0')
      const num = Number.parseFloat(raw)
      if (!Number.isFinite(num)) return null
      const [intPart, fracPart = ''] = raw.split('.')
      return {
        currency: (preferred && preferred.currency) || '',
        int: intPart || '0',
        frac: fracPart.slice(0, 2),
      }
    }

    const balanceSetText = (attr, text) => {
      if (balanceEl === null) return
      const node = balanceEl.querySelector('[' + attr + ']')
      if (node) node.textContent = text
    }

    /* 金额与「还能撑几天」：余额来自 /balance（字符串），费用来自 /usage 的
       cost 块（dsh-cost-meter 的账本聚合）。两个来源各自可能先到，谁到都重算一次
       可撑天数，不做缓存。 */
    let balanceMoney = null
    let balanceCost = null
    const balanceCny = (value) => {
      if (!Number.isFinite(value)) return '—'
      if (value > 0 && value < 0.01) return '<¥0.01'
      return '¥' + value.toFixed(2)
    }
    const balanceDaysText = () => {
      if (balanceMoney === null || balanceCost === null) return '—'
      if (balanceCost.recent === null || !(balanceCost.recentDays > 0)) return '—'
      const days = balanceCost.recent / balanceCost.recentDays
      if (!(days > 0) || !(balanceMoney > 0)) return '—'
      const left = balanceMoney / days
      if (!Number.isFinite(left)) return '—'
      return (left >= 10 ? String(Math.floor(left)) : left.toFixed(1)) + '天'
    }
    const balancePaintMoneyDerived = () => {
      balanceSetText('data-endfield-balance-month-value',
        balanceCost === null || balanceCost.month === null ? '—' : balanceCny(balanceCost.month))
      balanceSetText('data-endfield-balance-days-value', balanceDaysText())
    }

    const balancePaint = (data) => {
      if (balanceEl === null || typeof document === 'undefined') return
      balanceSetText('data-endfield-balance-int', data.int)
      balanceSetText('data-endfield-balance-frac', data.frac === '' ? '' : '.' + data.frac)
      balanceSetText('data-endfield-balance-currency', data.currency === 'USD' ? '$' : '¥')
      const money = Number.parseFloat(String(data.int) + (data.frac === '' ? '' : '.' + data.frac))
      balanceMoney = Number.isFinite(money) ? money : null
      balancePaintMoneyDerived()
    }

    /* Today's usage read: one compact token count plus the money that count
       actually cost. The cost block is absent when dsh-cost-meter is not
       installed — the money cells then read `—` instead of inventing a number. */
    const balancePaintUsage = (payload) => {
      if (balanceEl === null) return
      const total = payload && Number(payload.total)
      balanceSetText('data-endfield-balance-usage-value', balanceCompactTokens(total))
      const cost = payload && payload.cost
      /* `null` inside the payload means "the meter recorded no billable call",
         which is not the same as ¥0.00: keep it as null and let the cell read a
         dash, so a token count never sits beside an invented zero cost. */
      const numberOrNull = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
      balanceCost = cost && numberOrNull(cost.today) !== null ? {
        today: numberOrNull(cost.today),
        month: numberOrNull(cost.month),
        recent: numberOrNull(cost.recent),
        recentDays: Number(cost.recentDays) || 0,
      } : null
      balanceSetText('data-endfield-balance-cost-today',
        balanceCost === null ? '' : balanceCny(balanceCost.today))
      balancePaintMoneyDerived()
    }

    /* 峰/谷一格同时写三样：当前状态（峰时/谷时）、切换后的状态（转谷/转峰）、
       倒计时读数。切换时刻只在跨过之后才重算，所以每秒刷新只是一次比较加三次
       textContent 写入，不做日期运算。 */
    let balanceFlip = null
    const balancePhaseState = (now) => {
      if (balanceFlip !== null && now < balanceFlip.at) return balanceFlip
      const peak = balanceIsPeak(now)
      const at = balanceNextFlipAt(now)
      balanceFlip = at === null ? null : { peak, at }
      return balanceFlip
    }
    const balancePaintPhase = () => {
      if (balanceEl === null) return
      const now = Date.now()
      const state = balancePhaseState(now)
      const peak = state === null ? balanceIsPeak(now) : state.peak
      balanceSetText('data-endfield-balance-phase-tag', peak ? '峰时' : '谷时')
      balanceSetText('data-endfield-balance-phase-next', peak ? '转谷' : '转峰')
      balanceSetText('data-endfield-balance-phase', state === null ? '--:--' : balanceCountdownText(state.at - now))
      balanceEl.setAttribute('data-endfield-balance-phase-kind', peak ? 'peak' : 'off')
    }

    const balanceFetch = async () => {
      if (balanceBusy || typeof fetch !== 'function') return
      balanceBusy = true
      try {
        const [balanceRes, usageRes] = await Promise.all([
          fetch(BALANCE_URL, { method: 'GET' }).catch(() => null),
          fetch(BALANCE_USAGE_URL, { method: 'GET' }).catch(() => null),
        ])
        const balancePayload = balanceRes ? await balanceRes.json().catch(() => null) : null
        if (balancePayload && balancePayload.ok) {
          const wallet = balancePickWallet(balancePayload.wallets)
          if (wallet) balancePaint(wallet)
        }
        const usagePayload = usageRes ? await usageRes.json().catch(() => null) : null
        if (usagePayload && usagePayload.ok) balancePaintUsage(usagePayload)
        balancePaintPhase()
      } catch (e) { /* keep last known values; the next poll retries */ } finally {
        balanceBusy = false
      }
    }

    const destroyBalanceCapsule = () => {
      if (balancePollTimer !== 0) {
        clearInterval(balancePollTimer)
        balancePollTimer = 0
      }
      if (balanceTickTimer !== 0) {
        clearInterval(balanceTickTimer)
        balanceTickTimer = 0
      }
      balanceFlip = null
      balanceBusy = false
      if (balanceSidebarRo !== null) {
        try { balanceSidebarRo.disconnect() } catch (e) { /* already gone */ }
        balanceSidebarRo = null
      }
      if (balanceSidebarMo !== null) {
        try { balanceSidebarMo.disconnect() } catch (e) { /* already gone */ }
        balanceSidebarMo = null
      }
      balanceShadeEl = null
      balanceSidebarOpen = false
      balanceHoverHide = false
      balanceHoverUntil = 0
      if (balanceHideRaf !== 0 && typeof cancelAnimationFrame === 'function') {
        try { cancelAnimationFrame(balanceHideRaf) } catch (e) { /* already gone */ }
      }
      balanceHideRaf = 0
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        try { window.removeEventListener('mousemove', balanceOnMouseMove) } catch (e) { /* not attached */ }
      }
      if (balanceEl !== null && balanceEl.parentNode) {
        try { balanceEl.parentNode.removeChild(balanceEl) } catch (e) { /* already gone */ }
      }
      balanceEl = null
    }

    const showBalanceCapsule = () => {
      if (!isEnabled() || !isBalanceCapsuleOn()) return
      if (typeof document === 'undefined' || !document.body) return
      if (balanceEl !== null) return
      const el = document.createElement('div')
      el.setAttribute('data-endfield-balance', '')
      /* The pill's silhouette is DRAWN by its background gradients (see the
         stylesheet section): two end discs + a band, correct in every renderer.
         border-radius must therefore be ZERO, pinned inline with priority: the
         host roots corner-shape at superellipse(1.5) (Chrome 139+), and the
         squircle it draws for any radius — even a correctly clamped 999px — is
         exactly what stranded this capsule twice. Guarded because a jsdom-ish
         host hands back a createElement() node whose style object carries no
         setProperty. */
      if (el.style && typeof el.style.setProperty === 'function') {
        el.style.setProperty('border-radius', '0', 'important')
      }
      // Informational overlay over navigation: never announced, never hit-tested.
      el.setAttribute('aria-hidden', 'true')
      el.innerHTML =
        '<span data-endfield-balance-icon></span>' +
        '<span data-endfield-balance-cell data-endfield-balance-money>' +
        '<span data-endfield-balance-tag>余额</span>' +
        '<span data-endfield-balance-value>' +
        '<span data-endfield-balance-currency>¥</span>' +
        '<span data-endfield-balance-int>--</span>' +
        '<span data-endfield-balance-frac></span>' +
        '</span>' +
        '</span>' +
        '<span data-endfield-balance-rule></span>' +
        '<span data-endfield-balance-cell data-endfield-balance-usage>' +
        '<span data-endfield-balance-tag>今日</span>' +
        '<span data-endfield-balance-value>' +
        '<span data-endfield-balance-usage-value>--</span>' +
        '<span data-endfield-balance-cost-today></span>' +
        '</span>' +
        '</span>' +
        '<span data-endfield-balance-rule></span>' +
        '<span data-endfield-balance-cell data-endfield-balance-month>' +
        '<span data-endfield-balance-tag>本月</span>' +
        '<span data-endfield-balance-value>' +
        '<span data-endfield-balance-month-value>—</span>' +
        '</span>' +
        '</span>' +
        '<span data-endfield-balance-rule></span>' +
        '<span data-endfield-balance-cell data-endfield-balance-days>' +
        '<span data-endfield-balance-tag>可撑</span>' +
        '<span data-endfield-balance-value>' +
        '<span data-endfield-balance-days-value>—</span>' +
        '</span>' +
        '</span>' +
        '<span data-endfield-balance-rule></span>' +
        '<span data-endfield-balance-cell>' +
        '<span data-endfield-balance-phase-tag>谷时</span>' +
        '<span data-endfield-balance-value>' +
        '<span data-endfield-balance-phase>--:--</span>' +
        '<span data-endfield-balance-phase-next>转峰</span>' +
        '</span>' +
        '</span>'
      document.body.appendChild(el)
      balanceEl = el
      /* 停靠位：CSS 在 [data-endfield-balance-position='left'|'right'] 上换
         top/left 定位；居中是基规则，不需要属性。位置偏好变化走
         syncBalanceCapsule -> showBalanceCapsule（destroy 重建）。 */
      const bootPosition = readBalanceCapsulePosition()
      if (bootPosition !== 'center') el.setAttribute('data-endfield-balance-position', bootPosition)
      /* 防遮挡接线：先清一次隐藏态，再挂侧栏监听与 window mousemove —— 挂载
         失败（stub 环境）时两个判定保持关闭。 */
      balanceSidebarOpen = false
      balanceHoverHide = false
      balanceWatchSidebar()
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        try { window.addEventListener('mousemove', balanceOnMouseMove) } catch (e) { /* stub */ }
      }
      balancePaintPhase()
      void balanceFetch()
      balancePollTimer = setInterval(() => { void balanceFetch() }, BALANCE_POLL_MS)
      balanceTickTimer = setInterval(balancePaintPhase, 1000)
    }

    /* True when a live pill carries a docking attribute that no longer matches
       the preference (a centered pill mounts with NO attribute). Kept out of
       syncBalanceCapsule so the mount call stays that function's only job. */
    const balancePositionChanged = () => {
      if (balanceEl === null) return false
      const want = readBalanceCapsulePosition()
      return balanceEl.getAttribute('data-endfield-balance-position') !== (want === 'center' ? null : want)
    }

    const syncBalanceCapsule = () => {
      if (!(isEnabled() && isBalanceCapsuleOn())) {
        destroyBalanceCapsule()
        return
      }
      // Rebuild when the dock changed; a plain sync keeps the live pill.
      if (balancePositionChanged()) destroyBalanceCapsule()
      showBalanceCapsule()
    }
