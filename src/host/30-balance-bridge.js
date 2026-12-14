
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
