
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
 * Today's usage — GET /theme-endfield/usage
 *
 * 「今日使用量」has no aggregate host service: the only real per-request datum
 * is `assistant/message.usage` (inputTokens / outputTokens / totalTokens),
 * which lives inside each session's event log. There is no cost field anywhere
 * host-side, so this read answers in TOKENS and never invents money.
 *
 * The fold has two halves, because the two kinds of session cost very
 * different amounts to read:
 *   - LIVE sessions are in memory already: ctx.sessions.list() +
 *     snapshotEvents() costs nothing, and it covers the session the user is
 *     watching plus every subagent it spawned.
 *   - PERSISTED sessions must be decoded from disk through
 *     sessionQuery.readSession(), so each one is read at most ONCE per local
 *     day and then cached here. The candidate set is narrowed to sessions
 *     whose header.createdAt falls on/after local midnight; a session that
 *     started yesterday, kept running past midnight and was then closed is
 *     therefore under-counted. That narrow gap is deliberate — scanning the
 *     whole multi-hundred-MB corpus on every poll would cost seconds of I/O
 *     inside the host process — and it is documented as a limitation.
 *
 * Boundary: the HOST MACHINE's local midnight (setHours(0,0,0,0)), reported
 * back as `day: 'YYYY-MM-DD'` so the page can show what it is summing.
 * ------------------------------------------------------------------------ */
const USAGE_ROUTE = '/theme-endfield/usage'
const USAGE_PERSISTED_CACHE = new Map()

/** Local midnight for `now` (the day boundary every read is summed over). */
function localDayStart(now = Date.now()) {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** `YYYY-MM-DD` in the host's local zone. */
function localDayKey(ms) {
  const d = new Date(ms)
  const pad = (n) => (n < 10 ? '0' + n : String(n))
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
}

/* ---------------------------------------------------------------------------
 * 费用 — 没有自己算，直接问 dsh-cost-meter
 *
 * 钱不能拍脑袋算：token 的三段（缓存命中 / 未命中 / 输出）单价各不相同，按模型
 * 和峰谷时段还有倍率，官方价表也在变。dsh-cost-meter 已经把「llm/stream 的 usage
 * 按官方价表记账」这件事做完了，并把结果沉淀成账本 + 统计接口。主题这边只读它的
 * 聚合结果（`getBillingStatistics`），不复制任何价格表；那个插件不在，就返回
 * null，页面把费用那几格显示成 `—`，而不是编一个数。
 * ------------------------------------------------------------------------ */
const COST_RECENT_DAYS = 7

async function fetchCostSummary(ctx, now) {
  const meter = serviceOf(ctx, 'costMeter')
  if (!meter || typeof meter.getBillingStatistics !== 'function') return null
  const today = localDayKey(now)
  const monthFirst = today.slice(0, 8) + '01'
  const recentFrom = localDayKey(now - (COST_RECENT_DAYS - 1) * 86400000)
  const read = (from, to) => meter.getBillingStatistics({ from, to, basis: 'total', displayCurrency: 'CNY' })
  const [day, month, recent] = await Promise.all([
    read(today, today),
    read(monthFirst, today),
    read(recentFrom, today),
  ])
  const amount = (stats, key) => {
    const totals = stats && stats.totals
    const value = Number(totals ? totals[key] : 0)
    return Number.isFinite(value) ? value : 0
  }
  /* A day with no recorded call has no cost to report — `0` there would read as
     "spent nothing" next to a token count that says otherwise, so those metrics
     go back as null and the page shows a dash instead of a fake zero. */
  const money = (stats) => (amount(stats, 'calls') > 0 ? amount(stats, 'cost') : null)
  return {
    currency: 'CNY',
    today: money(day),
    month: money(month),
    recent: money(recent),
    recentDays: COST_RECENT_DAYS,
    calls: amount(day, 'calls'),
    hits: amount(day, 'cacheRead'),
    misses: amount(day, 'input') - amount(day, 'cacheRead'),
  }
}

/** Fold one `assistant/message` usage record into a token bucket. */
function usageAdd(bucket, usage) {
  if (!usage) return
  const input = Number(usage.inputTokens) || 0
  const output = Number(usage.outputTokens) || 0
  const total = Number.isFinite(Number(usage.totalTokens))
    ? Number(usage.totalTokens)
    : input + output
  bucket.input += input
  bucket.output += output
  bucket.total += total
  bucket.calls += 1
}

/** Sum every assistant message in `events` that landed on/after `dayStart`. */
function usageSumEvents(bucket, events, dayStart) {
  if (!Array.isArray(events)) return
  for (const event of events) {
    if (!event || event.type !== 'assistant/message') continue
    if (!(Number(event.time) >= dayStart)) continue
    usageAdd(bucket, event.data && event.data.usage)
  }
}

/** Merge a previously cached per-session bucket into the running total. */
function usageMerge(bucket, part) {
  if (!part) return
  bucket.input += part.input
  bucket.output += part.output
  bucket.total += part.total
  bucket.calls += part.calls
}

async function fetchTodayUsage(ctx) {
  const dayStart = localDayStart()
  const bucket = { input: 0, output: 0, total: 0, calls: 0 }
  const liveIds = new Set()
  const sessions = serviceOf(ctx, 'sessions')
  if (sessions && typeof sessions.list === 'function') {
    let list = []
    try { list = sessions.list() || [] } catch (error) { list = [] }
    for (const session of list) {
      const id = session && session.header && session.header.id
      if (id) liveIds.add(id)
      let events = []
      try {
        events = typeof session.snapshotEvents === 'function' ? session.snapshotEvents() : []
      } catch (error) { events = [] }
      usageSumEvents(bucket, events, dayStart)
    }
  }
  /* Persisted half: one disk read per session per day, cached by session id. */
  const query = serviceOf(ctx, 'sessionQuery')
  if (query && typeof query.readSession === 'function') {
    let records = []
    try { records = (await query.listSessions()) || [] } catch (error) { records = [] }
    for (const record of records) {
      const header = record && record.header
      if (!header || !header.id || liveIds.has(header.id)) continue
      if (!(Number(header.createdAt) >= dayStart)) continue
      const cached = USAGE_PERSISTED_CACHE.get(header.id)
      if (cached !== undefined && cached.dayStart === dayStart) {
        usageMerge(bucket, cached.usage)
        continue
      }
      let snapshot = null
      try { snapshot = await query.readSession(header.id) } catch (error) { snapshot = null }
      const usage = { input: 0, output: 0, total: 0, calls: 0 }
      if (snapshot) usageSumEvents(usage, snapshot.events, dayStart)
      USAGE_PERSISTED_CACHE.set(header.id, { dayStart, usage })
      usageMerge(bucket, usage)
    }
  }
  /* Drop yesterday's cached buckets so the map cannot grow without bound. */
  for (const [id, entry] of USAGE_PERSISTED_CACHE) {
    if (entry.dayStart !== dayStart) USAGE_PERSISTED_CACHE.delete(id)
  }
  const day = new Date(dayStart)
  const pad = (n) => (n < 10 ? '0' + n : String(n))
  return {
    ok: true,
    day: day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate()),
    input: bucket.input,
    output: bucket.output,
    total: bucket.total,
    calls: bucket.calls,
    cost: await fetchCostSummary(ctx, Date.now()).catch(() => null),
    at: Date.now(),
  }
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
            if (apiKeyResult !== null) return send(res, 200, apiKeyResult);
            // No API key configured -> the account-login route.
            return send(res, 200, await fetchAccountBalance(ctx));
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
        path: USAGE_ROUTE,
        handler: async (req, res) => {
          const pathname = String(req.url || '').split('?')[0];
          if (req.method !== 'GET' || pathname !== USAGE_ROUTE) {
            return send(res, 404, { error: 'not found' });
          }
          try {
            return send(res, 200, await fetchTodayUsage(ctx));
          } catch (error) {
            return send(res, 200, { ok: false, why: String(error && error.message ? error.message : error) });
          }
        },
      });
    } catch (error) {
      console.error(`${LOG_TAG} usage bridge failed: ${error && error.message ? error.message : error}`);
    }
  };
  if (webServer !== undefined) mount(webServer);
  else if (typeof ctx.inject === 'function') ctx.inject(['webServer'], (scope) => mount(scope.webServer));
}
