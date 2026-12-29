// ── Limits and rules (docs/CALLS.md; the spec's proposed values, owner informed 2026-12-24) ──
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const CALLS = {
    /** A caller may delete their call this long after making it; then only an admin removes it. */
    deleteWindowMs: 5 * MINUTE,
    /** The caller's balance must be worth at least this at the indexed price (micro-dollars). */
    minHoldingUsdMicros: 5_000_000,
    /** Calls per account in any 24 hours. */
    perDay: 3,
    /** Time between two calls by one account. */
    cooldownMs: 30 * MINUTE,
    /** The account must be this old. */
    minAccountAgeMs: 7 * DAY,
    /** The coin must have this many indexed trades. */
    minCoinTrades: 10,
    /** A call is "open" this long: one open call per caller per coin. */
    openMs: 7 * DAY,
    /** The indexed trade a call's price comes from may be at most this old. */
    maxPriceAgeMs: DAY,
    /** A sell this soon after the call hides it from the boards, the feeds and followers. */
    soldWithinMs: HOUR,
    /** This many calls hidden by that rule within `autoPauseWindowMs` stop the account calling... */
    autoPauseHidden: 3,
    autoPauseWindowMs: 7 * DAY,
    /** ...for this long. */
    autoPauseMs: 7 * DAY,
    /** Call notifications one receiver gets in an hour; the rest are folded into one. */
    notifyPerHour: 5,
    /** The weekly board: what a call needs at call time to count. */
    boardMinLiquidityUsdMicros: 10_000_000_000,
    boardMinHolders: 50,
    /** The weekly board: what a caller needs in the week to be ranked. */
    boardMinCalls: 5,
    boardMinCoins: 3,
};
/** The points a result is shown at. */
export const CALL_HORIZONS = ["1h", "24h", "7d"];
export const CALL_HORIZON_MS = {
    "1h": HOUR,
    "24h": DAY,
    "7d": 7 * DAY,
};
/**
 * A point needs an indexed trade in this window before it; otherwise it shows "No trades",
 * never a number.
 */
export const CALL_NO_TRADES_WINDOW_MS = {
    "1h": 6 * HOUR,
    "24h": DAY,
    "7d": DAY,
};
/** The horizon the weekly board ranks by. */
export const CALL_BOARD_HORIZON = "24h";
/** Fixed point of every per-coin price in this file (see the header). */
export const CALL_PRICE_SCALE = 1000000000000n;
export const CALL_FEEDS = ["following", "recent"];
export const CALL_PAGE_DEFAULT = 20;
export const CALL_PAGE_MAX = 50;
/** The days the admin page counts, newest last. */
export const ADMIN_CALL_DAYS = 7;
/** How many history lines the admin page reads. */
export const ADMIN_CALL_LOG = 50;
export const CALL_NOTICE_KINDS = ["call", "call-digest"];
/**
 * The two settings (docs/CALLS.md: in-app on by default, phone push off by default). A surface
 * draws these rows only where Calls are on; they are not part of NOTIFICATION_PREF_ROWS, which
 * every build shows.
 */
export const CALL_NOTIFICATION_PREF_ROWS = [
    {
        key: "calls",
        label: "Calls from people you follow",
        hint: "When someone you follow calls a coin.",
    },
    {
        key: "callsPush",
        label: "Calls on your phone",
        hint: "The same, as a phone notification. Needs the setting above.",
    },
];
/** What a phone notification says for a call. No price, no forecast, and always "Not advice". */
export function callNoticeText(n) {
    if (n.kind === "call-digest")
        return `${n.count} more ${n.count === 1 ? "call" : "calls"} from people you follow. ${CALL_NOT_ADVICE}.`;
    const who = n.caller.username ? `@${n.caller.username}` : "Someone you follow";
    const coin = n.symbol
        ? `$${n.symbol.replace(/^\$+/, "")}`
        : `${n.mint.slice(0, 4)}…${n.mint.slice(-4)}`;
    return `${who} called ${coin}. ${CALL_NOT_ADVICE}.`;
}
// ── Pure rules ──────────────────────────────────────────────────────────────────────────
/**
 * Price per whole coin from the reserves right after a trade, in fixed point (× 1e12), rounded
 * down. Null when the coin side is empty.
 */
export function callPrice(quoteReserve, tokenReserve, tokenDecimals) {
    if (tokenReserve <= 0n || quoteReserve < 0n)
        return null;
    return (quoteReserve * 10n ** BigInt(tokenDecimals) * CALL_PRICE_SCALE) / tokenReserve;
}
/** `amount × num / den`, rounded down. */
export function mulFraction(amount, f) {
    const den = BigInt(f.den);
    if (den <= 0n)
        throw new RangeError("fraction denominator must be positive");
    return (amount * BigInt(f.num)) / den;
}
/**
 * The dollar value of a balance of the coin at a fixed-point dollar price (micro-dollars × 1e12
 * per whole coin), in whole micro-dollars, rounded down.
 */
export function callHoldingUsdMicros(balance, priceUsd, decimals) {
    return (balance * priceUsd) / (10n ** BigInt(decimals) * CALL_PRICE_SCALE);
}
/**
 * The change from `from` to `to` in signed basis points, rounded down (floor: a loss is never
 * shown smaller than it is, a gain never larger). Null when `from` is not positive.
 */
export function changeBps(from, to) {
    if (from <= 0n || to < 0n)
        return null;
    const n = (to - from) * 10000n;
    let q = n / from;
    if (n % from !== 0n && n < 0n)
        q -= 1n; // BigInt division truncates; floor the negatives
    // a coin that went up more than 2^53 bps is not a number anybody reads: cap, never overflow
    const cap = BigInt(Number.MAX_SAFE_INTEGER);
    return Number(q > cap ? cap : q);
}
/**
 * A point's result against the call: in dollars when the pair asset's dollar price is known at
 * both moments (so a DEEP-paired coin is not distorted by DEEP's own price), else in the pair
 * asset, labelled so.
 */
export function callChange(call, point) {
    if (call.priceUsd !== null && point.priceUsd !== null) {
        const bps = changeBps(BigInt(call.priceUsd), BigInt(point.priceUsd));
        if (bps !== null)
            return { changeBps: bps, unit: "usd" };
    }
    const bps = changeBps(BigInt(call.priceQuote), BigInt(point.priceQuote));
    return bps === null ? null : { changeBps: bps, unit: "quote" };
}
/**
 * What a point becomes, given the last indexed trade at or before it (`tradeAt`, or null when
 * there is none): "no_trades" when that trade is older than the point's window. A trade after
 * the point is never used.
 */
export function callPointState(horizon, dueAt, tradeAt) {
    if (tradeAt === null || tradeAt > dueAt)
        return "no_trades";
    return tradeAt < dueAt - CALL_NO_TRADES_WINDOW_MS[horizon] ? "no_trades" : "done";
}
/** Holding status of a card. `balanceNow` null = not read: the indexed sells decide alone. */
export function callHolding(c) {
    if (c.soldAllAt !== null || c.balanceNow === 0n)
        return "sold_all";
    return c.firstSellAt !== null ? "sold_part" : "holds";
}
/** The one-hour rule: a sell of any amount within the hour after the call hides it. */
export function soldWithinHour(createdAt, firstSellAt) {
    return firstSellAt !== null && firstSellAt - createdAt < CALLS.soldWithinMs;
}
/** Every limit of "Making a call", in the order a person can fix them. Pure. */
export function callEligibility(i) {
    const no = (block, retryAt) => retryAt === undefined ? { ok: false, block } : { ok: false, block, retryAt };
    if (!i.signedIn)
        return no("signed_out");
    if (!i.wallet)
        return no("no_wallet");
    if (i.banned)
        return no("banned");
    if (i.callsOff)
        return no("calls_off");
    if (i.pausedUntil !== null && i.pausedUntil > i.now)
        return no("paused", i.pausedUntil);
    if (i.accountCreatedAt === null)
        return no("account_too_new");
    const oldEnough = i.accountCreatedAt + CALLS.minAccountAgeMs;
    if (oldEnough > i.now)
        return no("account_too_new", oldEnough);
    if (i.stockPair)
        return no("stock_pair");
    if (i.coinTrades === null || i.coinTrades < CALLS.minCoinTrades)
        return no("coin_too_new");
    if (i.priceAt === null || i.now - i.priceAt > CALLS.maxPriceAgeMs)
        return no("no_price");
    if (i.balance === null)
        return no("balance_unknown");
    if (i.balance <= 0n)
        return no("not_holding");
    // must hold at least $5 of it: without a dollar price that cannot be shown, so it is a "no"
    if (i.priceUsd === null)
        return no("no_price");
    if (callHoldingUsdMicros(i.balance, i.priceUsd, i.decimals) < BigInt(CALLS.minHoldingUsdMicros))
        return no("holding_too_small");
    if (i.hasOpenCall)
        return no("open_call");
    const day = i.recentCallTimes.filter((t) => t > i.now - DAY).sort((a, b) => a - b);
    if (day.length >= CALLS.perDay)
        return no("daily_limit", day[day.length - CALLS.perDay] + DAY);
    const last = day.at(-1);
    if (last !== undefined && last + CALLS.cooldownMs > i.now)
        return no("cooldown", last + CALLS.cooldownMs);
    return { ok: true };
}
/** The automatic pause: 3 calls hidden by the one-hour rule in 7 days stop calling for 7 days. */
export function callPauseUntil(hiddenAt, now) {
    const recent = hiddenAt.filter((t) => t > now - CALLS.autoPauseWindowMs).sort((a, b) => a - b);
    if (recent.length < CALLS.autoPauseHidden)
        return null;
    // counted from the hide that reached the limit
    const until = recent[recent.length - 1] + CALLS.autoPauseMs;
    return until > now ? until : null;
}
/**
 * The median of signed basis points, an integer: the middle value, or for an even count the
 * mean of the two middle values rounded down. Null for an empty list.
 */
export function medianBps(values) {
    if (values.length === 0)
        return null;
    const v = [...values].sort((a, b) => a - b);
    const mid = v.length >> 1;
    return v.length % 2 === 1 ? v[mid] : Math.floor((v[mid - 1] + v[mid]) / 2);
}
/** Does this call count for the weekly board? (Its 24 h result must exist.) */
export function callCountsForBoard(c) {
    return ((c.status === "open" || c.status === "closed") &&
        c.hidden === null &&
        !c.isCreator &&
        c.liquidityUsdMicros !== null &&
        c.liquidityUsdMicros >= BigInt(CALLS.boardMinLiquidityUsdMicros) &&
        c.holders !== null &&
        c.holders >= CALLS.boardMinHolders &&
        c.change24hBps !== null);
}
/**
 * The weekly board from one week's calls: callers with at least 5 counting calls on at least 3
 * coins, ranked by the median 24 h result (not the best, not the average); ties by more counting
 * calls, then the earlier first call, then the caller's address. `unranked` are the callers
 * under the minimum, with what they have so far.
 */
export function buildCallBoard(calls) {
    const by = new Map();
    for (const c of calls) {
        if (!callCountsForBoard(c))
            continue;
        const list = by.get(c.caller);
        if (list)
            list.push(c);
        else
            by.set(c.caller, [c]);
    }
    const ranked = [];
    const unranked = [];
    for (const [caller, list] of by) {
        const coins = new Set(list.map((c) => c.mint)).size;
        if (list.length < CALLS.boardMinCalls || coins < CALLS.boardMinCoins) {
            unranked.push({ caller, calls: list.length, coins });
            continue;
        }
        ranked.push({
            caller,
            medianChangeBps: medianBps(list.map((c) => c.change24hBps)),
            calls: list.length,
            coins,
            stillHolding: list.filter((c) => c.stillHolds).length,
            first: Math.min(...list.map((c) => c.createdAt)),
        });
    }
    ranked.sort((a, b) => b.medianChangeBps - a.medianChangeBps ||
        b.calls - a.calls ||
        a.first - b.first ||
        (a.caller < b.caller ? -1 : 1));
    unranked.sort((a, b) => b.calls - a.calls || (a.caller < b.caller ? -1 : 1));
    return {
        rows: ranked.map(({ first: _first, ...r }, i) => ({ ...r, rank: i + 1 })),
        unranked,
    };
}
// ── The week (Monday 00:00 to Sunday 24:00, America/Los_Angeles) ────────────────────────
export const CALL_BOARD_TIME_ZONE = "America/Los_Angeles";
const laParts = new Intl.DateTimeFormat("en-US", {
    timeZone: CALL_BOARD_TIME_ZONE,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
});
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** The Los Angeles wall clock of an instant. */
function laClock(ms) {
    const p = {};
    for (const part of laParts.formatToParts(new Date(ms)))
        p[part.type] = part.value;
    return {
        y: Number(p.year),
        m: Number(p.month),
        d: Number(p.day),
        h: Number(p.hour),
        min: Number(p.minute),
        s: Number(p.second),
        /** 0 = Monday … 6 = Sunday */
        weekday: WEEKDAYS.indexOf(p.weekday),
    };
}
const ymd = (y, m, d) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/** The instant of 00:00 Los Angeles time on a calendar date (correct across daylight saving). */
export function laMidnight(date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m)
        throw new RangeError("date must be YYYY-MM-DD");
    const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    // Los Angeles is UTC-8 or UTC-7: try both and keep the one whose wall clock is that midnight
    for (const offset of [8, 7]) {
        const t = wall + offset * HOUR;
        const c = laClock(t);
        if (c.h === 0 && c.min === 0 && ymd(c.y, c.m, c.d) === date)
            return t;
    }
    throw new RangeError(`no midnight on ${date}`);
}
/** The Monday (Los Angeles date, YYYY-MM-DD) of the week an instant falls in. */
export function callWeekStart(ms) {
    const c = laClock(ms);
    // calendar arithmetic on the date alone: no hours, so no daylight-saving error
    const monday = new Date(Date.UTC(c.y, c.m - 1, c.d - c.weekday));
    return ymd(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}
/** The Monday `weeks` weeks after (or before, negative) a Monday. */
export function callWeekShift(weekStart, weeks) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekStart);
    if (!m)
        throw new RangeError("date must be YYYY-MM-DD");
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 7 * weeks));
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** The week's bounds as instants: [start, end). A week with a clock change is 167 or 169 h. */
export function callWeekRange(weekStart) {
    if (callWeekStart(laMidnight(weekStart)) !== weekStart)
        throw new RangeError("a week starts on a Monday");
    return { start: laMidnight(weekStart), end: laMidnight(callWeekShift(weekStart, 1)) };
}
// ── Words (docs/CALLS.md "Wording rules") ───────────────────────────────────────────────
/** Never in a Calls label, on any surface. ("Not advice" is the one allowed use of "advice".) */
export const CALL_BANNED_WORDS = [
    "signal",
    "tip",
    "pick",
    "alpha",
    "gem",
    "recommendation",
    "recommend",
    "advice",
    "guaranteed",
    "guarantee",
    "profit",
    "returns",
    "win rate",
    "best since",
    "peak",
];
/** Every card, share card and bot message carries it. */
export const CALL_NOT_ADVICE = "Not advice";
/** The banned words found in a label, the allowed "Not advice" aside. Empty = fine. */
export function callBannedWordsIn(text) {
    const t = text.toLowerCase().replaceAll(CALL_NOT_ADVICE.toLowerCase(), " ");
    return CALL_BANNED_WORDS.filter((w) => new RegExp(`\\b${w}s?\\b`).test(t));
}
export const CALL_LABELS = {
    name: "Calls",
    boardName: "Callers board",
    action: "Call",
    actionOnCoin: "Call this coin",
    createRow: "Call a coin",
    notAdvice: CALL_NOT_ADVICE,
    boardFoot: "Past results. Not advice.",
    confirmTitle: "Call {SYMBOL} at {price}?",
    confirmBody: "Your followers are told. Not advice.",
    confirm: "Call",
    cancel: "Cancel",
    calledAt: "Called at {price}",
    mcapAtCall: "Market cap at the call {mcap}",
    creator: "Creator of this coin",
    holds: "Still holds",
    soldPart: "Sold part",
    soldAll: "Sold all",
    soldAfter: "sold {time} after calling",
    soldWithinHour: "Sold within the hour",
    pending: "in {time}",
    noTrades: "No trades",
    inPairAsset: "in {SYMBOL}",
    following: "Following",
    board: "Board",
    recent: "Recent",
    emptyFollowing: "No calls yet from people you follow",
    emptyCoin: "No calls on this coin yet",
    emptyProfile: "No calls yet",
    emptyBoard: "Nobody is ranked this week yet",
    unranked: "5 calls on 3 coins needed to be ranked",
    loadError: "Calls could not be loaded.",
    retry: "Try again",
    priceMissing: "Price not available. Try again.",
    deleteCall: "Delete call",
    report: "Report",
    block: "Block",
    reportReason: "Misleading call",
    removed: "Removed",
    notifySetting: "Calls from people you follow",
    notifyHint: "When someone you follow calls a coin.",
    notifyTitle: "{name} called {SYMBOL}",
    notifyMore: "{n} more calls",
    thisWeek: "This week so far",
    lastWeek: "Last week",
    boardMedian: "Median 24 h result",
    boardCalls: "Calls",
    boardHolding: "Still holds",
};
/** The plain reason under a disabled Call button, one per block. */
export const CALL_BLOCK_TEXT = {
    signed_out: "Sign in to call a coin",
    no_wallet: "Link a wallet to call a coin",
    banned: "This account cannot call coins",
    calls_off: "Calling is switched off for this account",
    paused: "Calling is paused for this account for now",
    account_too_new: "Your account must be 7 days old to call a coin",
    stock_pair: "Calls are not open for stock pairs",
    coin_too_new: "This coin needs more trades before it can be called",
    no_price: CALL_LABELS.priceMissing,
    balance_unknown: "Your balance could not be checked. Try again.",
    not_holding: "Hold this coin to call it",
    holding_too_small: "Hold at least $5 of this coin to call it",
    open_call: "You already have an open call on this coin",
    daily_limit: "You have made 3 calls in the last 24 hours",
    cooldown: "Wait 30 minutes between two calls",
};
/** The head of a result cell: "1 h", "24 h", "7 d". */
export const CALL_HORIZON_LABEL = {
    "1h": "1 h",
    "24h": "24 h",
    "7d": "7 d",
};
/**
 * Signed basis points as a percent, by integer arithmetic: one decimal under 100%, whole
 * percent from there, always with its sign ("+12.3%", "-4.0%", "0.0%"). A loss is written as
 * plainly as a gain.
 */
export function callPercent(bps) {
    const neg = bps < 0;
    const abs = Math.abs(Math.trunc(bps));
    const sign = neg ? "-" : abs === 0 ? "" : "+";
    if (abs >= 10_000)
        return `${sign}${Math.floor(abs / 100).toLocaleString("en-US")}%`;
    // one decimal, rounded towards the loss like the stored value: down for a gain, up for a loss
    const tenths = neg ? Math.ceil(abs / 10) : Math.floor(abs / 10);
    return `${sign}${Math.floor(tenths / 10)}.${tenths % 10}%`;
}
/** A finished point in words, past tense with its time: "24 h after the call: +12.0%". */
export function callResultText(horizon, bps) {
    return `${CALL_HORIZON_LABEL[horizon]} after the call: ${callPercent(bps)}`;
}
/** "5 min", "3 h", "2 d": a whole, rounded-down span for "in {time}" and "sold {time} after". */
export function callSpan(ms) {
    const m = Math.max(0, Math.floor(ms / MINUTE));
    if (m < 1)
        return "under a minute";
    if (m < 60)
        return `${m} min`;
    if (m < 48 * 60)
        return `${Math.floor(m / 60)} h`;
    return `${Math.floor(m / (24 * 60))} d`;
}
/** Fill a label's `{name}` places. */
export function callLabel(template, values) {
    return template.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
}
//# sourceMappingURL=social-calls.js.map