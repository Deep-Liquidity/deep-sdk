/**
 * DEEP Social "Calls" (docs/CALLS.md): a person who holds a coin calls it; DEEP records who,
 * which coin, the coin's indexed price and market cap at that moment and the time, and shows
 * how the coin did 1 hour, 24 hours and 7 days later. A weekly board ranks callers by the
 * median of their 24 h results.
 *
 * It is a public record of what someone said and what happened next: not advice, nothing
 * anybody pays for, and DEEP pays nobody for it. Behind `CALLS=on` in apps/social
 * (on with the V3 release: the owner's approval, 2026-12-25).
 *
 * This file is the one source of the name, the limits, the rules and the words: every surface
 * reads them from here and none types its own copy of a number.
 *
 * Money and percent values are integers, never floats:
 * - a price is a decimal string in fixed point, `CALL_PRICE_SCALE` (1e12) times the amount per
 *   WHOLE coin: pair-asset base units for `priceQuote`, micro-dollars for `priceUsd`;
 * - market cap and liquidity are whole micro-dollars;
 * - a change is signed basis points, rounded down (towards the loss).
 */
import type { PriceFraction } from "./quotes.js";
import type { Page, ProfileCard } from "./social.js";
export declare const CALLS: {
    /** A caller may delete their call this long after making it; then only an admin removes it. */
    readonly deleteWindowMs: number;
    /** The caller's balance must be worth at least this at the indexed price (micro-dollars). */
    readonly minHoldingUsdMicros: 5000000;
    /** Calls per account in any 24 hours. */
    readonly perDay: 3;
    /** Time between two calls by one account. */
    readonly cooldownMs: number;
    /** The account must be this old. */
    readonly minAccountAgeMs: number;
    /** The coin must have this many indexed trades. */
    readonly minCoinTrades: 10;
    /** A call is "open" this long: one open call per caller per coin. */
    readonly openMs: number;
    /** The indexed trade a call's price comes from may be at most this old. */
    readonly maxPriceAgeMs: number;
    /** A sell this soon after the call hides it from the boards, the feeds and followers. */
    readonly soldWithinMs: number;
    /** This many calls hidden by that rule within `autoPauseWindowMs` stop the account calling... */
    readonly autoPauseHidden: 3;
    readonly autoPauseWindowMs: number;
    /** ...for this long. */
    readonly autoPauseMs: number;
    /** Call notifications one receiver gets in an hour; the rest are folded into one. */
    readonly notifyPerHour: 5;
    /** The weekly board: what a call needs at call time to count. */
    readonly boardMinLiquidityUsdMicros: 10000000000;
    readonly boardMinHolders: 50;
    /** The weekly board: what a caller needs in the week to be ranked. */
    readonly boardMinCalls: 5;
    readonly boardMinCoins: 3;
};
/** The points a result is shown at. */
export declare const CALL_HORIZONS: readonly ["1h", "24h", "7d"];
export type CallHorizon = (typeof CALL_HORIZONS)[number];
export declare const CALL_HORIZON_MS: Readonly<Record<CallHorizon, number>>;
/**
 * A point needs an indexed trade in this window before it; otherwise it shows "No trades",
 * never a number.
 */
export declare const CALL_NO_TRADES_WINDOW_MS: Readonly<Record<CallHorizon, number>>;
/** The horizon the weekly board ranks by. */
export declare const CALL_BOARD_HORIZON: CallHorizon;
/** Fixed point of every per-coin price in this file (see the header). */
export declare const CALL_PRICE_SCALE = 1000000000000n;
/** `open` for 7 days, then `closed`; `deleted` by the caller, `removed` by an admin. */
export type CallStatus = "open" | "closed" | "deleted" | "removed";
export type CallHiddenReason = "sold_within_hour";
export type CallResultState = "pending" | "done" | "no_trades";
/** From indexed trades and the balance: see `callHolding`. */
export type CallHolding = "holds" | "sold_part" | "sold_all";
/** One point of a call. Stored once computed and never recomputed. */
export interface CallResult {
    horizon: CallHorizon;
    /** ISO time the point is reached. */
    dueAt: string;
    state: CallResultState;
    /** Signed basis points against the price at the call, rounded down; null unless `done`. */
    changeBps: number | null;
    /**
     * What the change was measured in: dollars, or the coin's pair asset when the pair asset's
     * dollar price was unknown at the call or at the point (then the card says so).
     */
    unit: "usd" | "quote" | null;
    computedAt: string | null;
}
/**
 * The coin's symbol and name as the main API gave them at the call; null when it gave none.
 * The picture is not kept here: a surface loads it from DEEP's storage by the coin's address.
 */
export interface CallToken {
    symbol: string;
    name: string | null;
}
/** One call, as every list and card shows it. Times are ISO strings. */
export interface Call {
    id: string;
    caller: ProfileCard;
    mint: string;
    token: CallToken | null;
    /** The coin's pair asset. */
    quoteMint: string;
    /** Price at the call per whole coin, pair-asset base units × CALL_PRICE_SCALE. */
    priceQuote: string;
    /** Price at the call per whole coin, micro-dollars × CALL_PRICE_SCALE; null when unknown. */
    priceUsd: string | null;
    /** Market cap at the call, micro-dollars; null when unknown. Never liquidity. */
    mcapUsdMicros: string | null;
    /** The time of the indexed trade the price came from. */
    priceAt: string;
    /** The caller launched this coin: the card always says so. */
    isCreator: boolean;
    createdAt: string;
    status: CallStatus;
    /** Set on the caller's own profile only; hidden calls are on no other list. */
    hidden: CallHiddenReason | null;
    holding: CallHolding;
    /** The first sell (or send out) after the call. */
    firstSellAt: string | null;
    soldAllAt: string | null;
    /** In CALL_HORIZONS order, always all three. */
    results: CallResult[];
    /** The caller may delete it until then (ISO); null once the window has passed. */
    deletableUntil: string | null;
}
/** Why a person cannot call a coin now. One reason is shown, the first that applies. */
export type CallBlock = "signed_out" | "no_wallet" | "banned" | "calls_off" | "paused" | "account_too_new" | "stock_pair" | "coin_too_new" | "no_price" | "balance_unknown" | "not_holding" | "holding_too_small" | "open_call" | "daily_limit" | "cooldown";
/** GET /v1/calls/eligibility?mint= */
export interface CallEligibility {
    mint: string;
    ok: boolean;
    /** Present when `ok` is false. */
    block?: CallBlock;
    /** The plain sentence for `block` (CALL_BLOCK_TEXT). */
    reason?: string;
    /** When the block lifts by itself (cooldown, daily limit, pause, account age), ISO. */
    retryAt?: string;
    /** What the confirm sheet shows, as read just now; absent when it could not be read. */
    priceQuote?: string;
    priceUsd?: string | null;
    quoteMint?: string;
}
/** POST /v1/calls */
export interface CallCreate {
    mint: string;
}
/** GET /v1/calls?feed=following|recent, /v1/tokens/:mint/calls, /v1/profiles/:handle/calls */
export type CallPage = Page<Call>;
export declare const CALL_FEEDS: readonly ["following", "recent"];
export type CallFeed = (typeof CALL_FEEDS)[number];
export declare const CALL_PAGE_DEFAULT = 20;
export declare const CALL_PAGE_MAX = 50;
/** One ranked caller of a week. */
export interface CallBoardRow {
    rank: number;
    caller: ProfileCard;
    /** Median 24 h result of the caller's counting calls, signed basis points. */
    medianChangeBps: number;
    /** Counting calls, and the different coins among them. */
    calls: number;
    coins: number;
    /** How many of those coins' calls the caller still holds (no sell since the call). */
    stillHolding: number;
}
/** GET /v1/calls/board?week=YYYY-MM-DD (a Monday, Los Angeles) */
export interface CallBoard {
    /** Monday of the week, Los Angeles date. */
    weekStart: string;
    /** ISO bounds of the week: [startsAt, endsAt). */
    startsAt: string;
    endsAt: string;
    /** False while the week is still running ("this week so far"). */
    final: boolean;
    rows: CallBoardRow[];
    builtAt: string;
}
export interface CallBoards {
    /** The last finished week (or the one asked for); null when none was built yet. */
    last: CallBoard | null;
    /** This week so far; absent when a past week was asked for. */
    current?: CallBoard;
    /** The signed-in caller's own counting calls and coins this week, when not ranked. */
    mine?: {
        calls: number;
        coins: number;
        ranked: boolean;
    };
}
/** GET /v1/admin/calls ?cursor ?limit: every call, newest first, with what only the team sees. */
export interface AdminCall {
    call: Call;
    /** Hidden from the lists by the one-hour rule. */
    hidden: CallHiddenReason | null;
    /** Quote-side liquidity (micro-dollars) and holders at the call: the board's coin rules. */
    liquidityUsdMicros: string | null;
    holders: number | null;
    removedBy: string | null;
    removedReason: string | null;
    /** An admin switched calling off for the caller (the newest calls-off / calls-on decides). */
    callerCallsOff: boolean;
}
export type AdminCallPage = Page<AdminCall>;
export type AdminCallAction = "calls-off" | "calls-on" | "remove-call";
/** One line of the history: who did what to whom, and why. */
export interface AdminCallLogEntry {
    id: string;
    action: AdminCallAction;
    /** The account acted on (for a removal: the caller); null when its account is gone. */
    account: ProfileCard | null;
    wallet: string | null;
    /** For a removal: the call's id. */
    callId: string | null;
    by: string;
    reason: string | null;
    createdAt: string;
}
/** The days the admin page counts, newest last. */
export declare const ADMIN_CALL_DAYS = 7;
/** How many history lines the admin page reads. */
export declare const ADMIN_CALL_LOG = 50;
/** GET /v1/admin/calls/overview: calls made per Los Angeles day, and the history. */
export interface AdminCallsOverview {
    /** The last ADMIN_CALL_DAYS Los Angeles days, oldest first; `day` is YYYY-MM-DD. */
    days: {
        day: string;
        calls: number;
    }[];
    log: AdminCallLogEntry[];
}
/** Realtime (kept out of the unions older clients switch on, like the growth events). */
export type CallRealtimeEvent = {
    type: "call";
    call: Call;
} | {
    type: "call-result";
    callId: string;
    horizon: CallHorizon;
    changeBps: number | null;
    unit: "usd" | "quote" | null;
    state: CallResultState;
} | {
    type: "call-status";
    callId: string;
    holding: CallHolding;
    hidden: boolean;
} | {
    type: "call-removed";
    callId: string;
};
/** Someone you follow called a coin. */
export interface CallSignal {
    id: string;
    createdAt: string;
    read: boolean;
    kind: "call";
    callId: string;
    caller: ProfileCard;
    mint: string;
    symbol: string | null;
    /** The price at the call, as on the card (fixed point; `priceUsd` null when unknown). */
    priceQuote: string;
    priceUsd: string | null;
    quoteMint: string;
    /** When the call was made (ISO): a figure is never shown without its time. */
    calledAt: string;
    /** Opens the coin's page at its Calls strip (no trade is pre-filled). */
    link: {
        app: string;
        web: string;
    };
    /** Over the receiver's hourly limit: listed, not pushed (a call-digest sums it). */
    suppressed: boolean;
}
/** Calls held back by the hourly limit, summed ("3 more calls"). */
export interface CallDigestSignal {
    id: string;
    createdAt: string;
    read: boolean;
    kind: "call-digest";
    count: number;
    /** Up to 5 of the callers. */
    callers: ProfileCard[];
    from: string;
    to: string;
}
export type CallNotice = CallSignal | CallDigestSignal;
export type CallNoticeKind = CallNotice["kind"];
export declare const CALL_NOTICE_KINDS: readonly CallNoticeKind[];
/** Published to user#<wallet> for every new call notification. */
export interface CallSignalEvent {
    type: "call-signal";
    signal: CallNotice;
}
/**
 * The two settings (docs/CALLS.md: in-app on by default, phone push off by default). A surface
 * draws these rows only where Calls are on; they are not part of NOTIFICATION_PREF_ROWS, which
 * every build shows.
 */
export declare const CALL_NOTIFICATION_PREF_ROWS: readonly [{
    readonly key: "calls";
    readonly label: "Calls from people you follow";
    readonly hint: "When someone you follow calls a coin.";
}, {
    readonly key: "callsPush";
    readonly label: "Calls on your phone";
    readonly hint: "The same, as a phone notification. Needs the setting above.";
}];
/** What a phone notification says for a call. No price, no forecast, and always "Not advice". */
export declare function callNoticeText(n: CallNotice): string;
/**
 * GET /v1/tokens/:mint/price-at?ts=<unix ms>: the last indexed trade of the coin at or before
 * `ts` (curve before graduation, its DeepSwap pool after), 404 `no_trade` when there is none.
 * Candles are not used: a candle's close can be later than the moment asked for.
 */
export interface TokenPriceAt {
    mint: string;
    /** The moment asked for, unix ms. */
    ts: number;
    quoteMint: string;
    quoteDecimals: number;
    /** Spot price right after that trade, per whole coin: pair-asset base units × 1e12. */
    priceQuote: string;
    /**
     * The pair asset's dollar price at the trade's time: micro-dollars per base unit, exact; null
     * when DEEP has no reading for that moment.
     */
    quoteUsd: PriceFraction | null;
    /** priceQuote in dollars: micro-dollars × 1e12 per whole coin; null with `quoteUsd`. */
    priceUsd: string | null;
    venue: "curve" | "deepswap";
    slot: number;
    /** The trade's block time, unix ms (never after `ts`). */
    tradeAt: number;
    signature: string;
    source: "indexer";
}
/**
 * GET /v1/tokens/:mint/call-snapshot: what a call records, in one answer. Every figure is read
 * from the indexer (the holder count from chain, as the holder list does); a figure that could
 * not be read is null, never 0.
 */
export interface TokenCallSnapshot {
    mint: string;
    symbol: string;
    name: string;
    creator: string;
    decimals: number;
    graduated: boolean;
    /** The newest indexed trade's price; null when the coin has no indexed trade. */
    price: TokenPriceAt | null;
    /** Indexed trades of the coin, counted up to `CALLS.minCoinTrades` (enough for the rule). */
    trades: number;
    /** price × the supply on chain now, micro-dollars; null without a dollar price. */
    mcapUsdMicros: string | null;
    /**
     * The quote side really in the curve or the pool, pair-asset base units; null when a
     * graduated coin's pool reserves are not indexed yet.
     */
    liquidityQuote: string | null;
    /** That in micro-dollars; null without a dollar price. Market cap is never used for this. */
    liquidityUsdMicros: string | null;
    holders: number | null;
    /** When the holder list was read, unix ms; null when it could not be. */
    holdersAsOf: number | null;
    /** unix ms */
    asOf: number;
    source: "indexer+chain";
}
/**
 * GET /v1/tokens/:mint/sells/:wallet?since=<unix ms>: the wallet's indexed sells of the coin at
 * or after `since` (curve and DeepSwap).
 */
export interface WalletSellsSince {
    mint: string;
    wallet: string;
    since: number;
    /** unix ms of the first such sell, or null. */
    firstSellAt: number | null;
    sells: number;
    /** Token base units. */
    tokensSold: string;
    /**
     * False when the wallet has more indexed trades of the coin than one answer reads: then
     * `firstSellAt` is the earliest sell that was read, and an earlier one may exist.
     */
    complete: boolean;
    source: "indexer";
}
/**
 * Price per whole coin from the reserves right after a trade, in fixed point (× 1e12), rounded
 * down. Null when the coin side is empty.
 */
export declare function callPrice(quoteReserve: bigint, tokenReserve: bigint, tokenDecimals: number): bigint | null;
/** `amount × num / den`, rounded down. */
export declare function mulFraction(amount: bigint, f: PriceFraction): bigint;
/**
 * The dollar value of a balance of the coin at a fixed-point dollar price (micro-dollars × 1e12
 * per whole coin), in whole micro-dollars, rounded down.
 */
export declare function callHoldingUsdMicros(balance: bigint, priceUsd: bigint, decimals: number): bigint;
/**
 * The change from `from` to `to` in signed basis points, rounded down (floor: a loss is never
 * shown smaller than it is, a gain never larger). Null when `from` is not positive.
 */
export declare function changeBps(from: bigint, to: bigint): number | null;
/**
 * A point's result against the call: in dollars when the pair asset's dollar price is known at
 * both moments (so a DEEP-paired coin is not distorted by DEEP's own price), else in the pair
 * asset, labelled so.
 */
export declare function callChange(call: {
    priceQuote: string;
    priceUsd: string | null;
}, point: {
    priceQuote: string;
    priceUsd: string | null;
}): {
    changeBps: number;
    unit: "usd" | "quote";
} | null;
/**
 * What a point becomes, given the last indexed trade at or before it (`tradeAt`, or null when
 * there is none): "no_trades" when that trade is older than the point's window. A trade after
 * the point is never used.
 */
export declare function callPointState(horizon: CallHorizon, dueAt: number, tradeAt: number | null): "done" | "no_trades";
/** Holding status of a card. `balanceNow` null = not read: the indexed sells decide alone. */
export declare function callHolding(c: {
    firstSellAt: number | null;
    soldAllAt: number | null;
    balanceNow?: bigint | null;
}): CallHolding;
/** The one-hour rule: a sell of any amount within the hour after the call hides it. */
export declare function soldWithinHour(createdAt: number, firstSellAt: number | null): boolean;
/** What `callEligibility` looks at. Times unix ms; anything not read is null (fail closed). */
export interface CallEligibilityInput {
    now: number;
    signedIn: boolean;
    /** The active linked wallet, or null (a sign-in with email or X alone cannot call). */
    wallet: string | null;
    banned: boolean;
    /** An admin stopped this account from calling. */
    callsOff: boolean;
    /** The automatic pause runs until then, or null. */
    pausedUntil: number | null;
    accountCreatedAt: number | null;
    /** The coin is paired with a stock (no calls until counsel agrees). */
    stockPair: boolean;
    /** Indexed trades of the coin (counted up to the minimum); null when not read. */
    coinTrades: number | null;
    /** Time of the indexed trade the price comes from; null when there is no price. */
    priceAt: number | null;
    /** Fixed-point dollar price per whole coin; null when unknown. */
    priceUsd: bigint | null;
    decimals: number;
    /** The caller's indexed balance, base units; null when the read failed. */
    balance: bigint | null;
    /** The caller already has an open call on this coin. */
    hasOpenCall: boolean;
    /** Times of the caller's calls in the last 24 hours (any coin). */
    recentCallTimes: readonly number[];
}
export type CallCheck = {
    ok: true;
} | {
    ok: false;
    block: CallBlock;
    retryAt?: number;
};
/** Every limit of "Making a call", in the order a person can fix them. Pure. */
export declare function callEligibility(i: CallEligibilityInput): CallCheck;
/** The automatic pause: 3 calls hidden by the one-hour rule in 7 days stop calling for 7 days. */
export declare function callPauseUntil(hiddenAt: readonly number[], now: number): number | null;
/**
 * The median of signed basis points, an integer: the middle value, or for an even count the
 * mean of the two middle values rounded down. Null for an empty list.
 */
export declare function medianBps(values: readonly number[]): number | null;
/** What the board needs to know of a call. */
export interface BoardCall {
    caller: string;
    mint: string;
    /** unix ms */
    createdAt: number;
    status: CallStatus;
    hidden: CallHiddenReason | null;
    isCreator: boolean;
    /** At call time; null = unknown, which does not count. */
    liquidityUsdMicros: bigint | null;
    holders: number | null;
    /** The 24 h result; null unless it is done. */
    change24hBps: number | null;
    /** No sell since the call. */
    stillHolds: boolean;
}
/** Does this call count for the weekly board? (Its 24 h result must exist.) */
export declare function callCountsForBoard(c: BoardCall): boolean;
export interface BoardRank {
    caller: string;
    rank: number;
    medianChangeBps: number;
    calls: number;
    coins: number;
    stillHolding: number;
}
/**
 * The weekly board from one week's calls: callers with at least 5 counting calls on at least 3
 * coins, ranked by the median 24 h result (not the best, not the average); ties by more counting
 * calls, then the earlier first call, then the caller's address. `unranked` are the callers
 * under the minimum, with what they have so far.
 */
export declare function buildCallBoard(calls: readonly BoardCall[]): {
    rows: BoardRank[];
    unranked: {
        caller: string;
        calls: number;
        coins: number;
    }[];
};
export declare const CALL_BOARD_TIME_ZONE = "America/Los_Angeles";
/** The instant of 00:00 Los Angeles time on a calendar date (correct across daylight saving). */
export declare function laMidnight(date: string): number;
/** The Monday (Los Angeles date, YYYY-MM-DD) of the week an instant falls in. */
export declare function callWeekStart(ms: number): string;
/** The Monday `weeks` weeks after (or before, negative) a Monday. */
export declare function callWeekShift(weekStart: string, weeks: number): string;
/** The week's bounds as instants: [start, end). A week with a clock change is 167 or 169 h. */
export declare function callWeekRange(weekStart: string): {
    start: number;
    end: number;
};
/** Never in a Calls label, on any surface. ("Not advice" is the one allowed use of "advice".) */
export declare const CALL_BANNED_WORDS: readonly ["signal", "tip", "pick", "alpha", "gem", "recommendation", "recommend", "advice", "guaranteed", "guarantee", "profit", "returns", "win rate", "best since", "peak"];
/** Every card, share card and bot message carries it. */
export declare const CALL_NOT_ADVICE = "Not advice";
/** The banned words found in a label, the allowed "Not advice" aside. Empty = fine. */
export declare function callBannedWordsIn(text: string): string[];
export declare const CALL_LABELS: {
    readonly name: "Calls";
    readonly boardName: "Callers board";
    readonly action: "Call";
    readonly actionOnCoin: "Call this coin";
    readonly createRow: "Call a coin";
    readonly notAdvice: "Not advice";
    readonly boardFoot: "Past results. Not advice.";
    readonly confirmTitle: "Call {SYMBOL} at {price}?";
    readonly confirmBody: "Your followers are told. Not advice.";
    readonly confirm: "Call";
    readonly cancel: "Cancel";
    readonly calledAt: "Called at {price}";
    readonly mcapAtCall: "Market cap at the call {mcap}";
    readonly creator: "Creator of this coin";
    readonly holds: "Still holds";
    readonly soldPart: "Sold part";
    readonly soldAll: "Sold all";
    readonly soldAfter: "sold {time} after calling";
    readonly soldWithinHour: "Sold within the hour";
    readonly pending: "in {time}";
    readonly noTrades: "No trades";
    readonly inPairAsset: "in {SYMBOL}";
    readonly following: "Following";
    readonly board: "Board";
    readonly recent: "Recent";
    readonly emptyFollowing: "No calls yet from people you follow";
    readonly emptyCoin: "No calls on this coin yet";
    readonly emptyProfile: "No calls yet";
    readonly emptyBoard: "Nobody is ranked this week yet";
    readonly unranked: "5 calls on 3 coins needed to be ranked";
    readonly loadError: "Calls could not be loaded.";
    readonly retry: "Try again";
    readonly priceMissing: "Price not available. Try again.";
    readonly deleteCall: "Delete call";
    readonly report: "Report";
    readonly block: "Block";
    readonly reportReason: "Misleading call";
    readonly removed: "Removed";
    readonly notifySetting: "Calls from people you follow";
    readonly notifyHint: "When someone you follow calls a coin.";
    readonly notifyTitle: "{name} called {SYMBOL}";
    readonly notifyMore: "{n} more calls";
    readonly thisWeek: "This week so far";
    readonly lastWeek: "Last week";
    readonly boardMedian: "Median 24 h result";
    readonly boardCalls: "Calls";
    readonly boardHolding: "Still holds";
};
/** The plain reason under a disabled Call button, one per block. */
export declare const CALL_BLOCK_TEXT: Readonly<Record<CallBlock, string>>;
/** The head of a result cell: "1 h", "24 h", "7 d". */
export declare const CALL_HORIZON_LABEL: Readonly<Record<CallHorizon, string>>;
/**
 * Signed basis points as a percent, by integer arithmetic: one decimal under 100%, whole
 * percent from there, always with its sign ("+12.3%", "-4.0%", "0.0%"). A loss is written as
 * plainly as a gain.
 */
export declare function callPercent(bps: number): string;
/** A finished point in words, past tense with its time: "24 h after the call: +12.0%". */
export declare function callResultText(horizon: CallHorizon, bps: number): string;
/** "5 min", "3 h", "2 d": a whole, rounded-down span for "in {time}" and "sold {time} after". */
export declare function callSpan(ms: number): string;
/** Fill a label's `{name}` places. */
export declare function callLabel(template: string, values: Readonly<Record<string, string>>): string;
