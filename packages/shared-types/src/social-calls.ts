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
} as const;

/** The points a result is shown at. */
export const CALL_HORIZONS = ["1h", "24h", "7d"] as const;
export type CallHorizon = (typeof CALL_HORIZONS)[number];
export const CALL_HORIZON_MS: Readonly<Record<CallHorizon, number>> = {
  "1h": HOUR,
  "24h": DAY,
  "7d": 7 * DAY,
};
/**
 * A point needs an indexed trade in this window before it; otherwise it shows "No trades",
 * never a number.
 */
export const CALL_NO_TRADES_WINDOW_MS: Readonly<Record<CallHorizon, number>> = {
  "1h": 6 * HOUR,
  "24h": DAY,
  "7d": DAY,
};
/** The horizon the weekly board ranks by. */
export const CALL_BOARD_HORIZON: CallHorizon = "24h";

/** Fixed point of every per-coin price in this file (see the header). */
export const CALL_PRICE_SCALE = 1_000_000_000_000n;

// ── Types ───────────────────────────────────────────────────────────────────────────────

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
export type CallBlock =
  | "signed_out"
  | "no_wallet"
  | "banned"
  | "calls_off"
  | "paused"
  | "account_too_new"
  | "stock_pair"
  | "coin_too_new"
  | "no_price"
  | "balance_unknown"
  | "not_holding"
  | "holding_too_small"
  | "open_call"
  | "daily_limit"
  | "cooldown";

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
export const CALL_FEEDS = ["following", "recent"] as const;
export type CallFeed = (typeof CALL_FEEDS)[number];
export const CALL_PAGE_DEFAULT = 20;
export const CALL_PAGE_MAX = 50;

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
  mine?: { calls: number; coins: number; ranked: boolean };
}

// ── Admin (operators and up; viewers read) ──────────────────────────────────────────────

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
export const ADMIN_CALL_DAYS = 7;
/** How many history lines the admin page reads. */
export const ADMIN_CALL_LOG = 50;
/** GET /v1/admin/calls/overview: calls made per Los Angeles day, and the history. */
export interface AdminCallsOverview {
  /** The last ADMIN_CALL_DAYS Los Angeles days, oldest first; `day` is YYYY-MM-DD. */
  days: { day: string; calls: number }[];
  log: AdminCallLogEntry[];
}

/** Realtime (kept out of the unions older clients switch on, like the growth events). */
export type CallRealtimeEvent =
  | { type: "call"; call: Call }
  | {
      type: "call-result";
      callId: string;
      horizon: CallHorizon;
      changeBps: number | null;
      unit: "usd" | "quote" | null;
      state: CallResultState;
    }
  | { type: "call-status"; callId: string; holding: CallHolding; hidden: boolean }
  | { type: "call-removed"; callId: string };

// ── Followers' notifications (docs/CALLS.md "Telling followers") ────────────────────────
// They go through the signals machinery (social-signals.ts): one row per receiver and call,
// the hourly cap, the digest. Kept out of `Signal` and its unions like the growth and alert
// kinds: GET /v1/signals lists them only with `?calls=true`, and they are published to
// user#<wallet> as `{type: "call-signal", signal}` (an event type older clients ignore).
// Nothing is produced while Calls are off at the server.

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
  link: { app: string; web: string };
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
export const CALL_NOTICE_KINDS: readonly CallNoticeKind[] = ["call", "call-digest"];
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
] as const;

/** What a phone notification says for a call. No price, no forecast, and always "Not advice". */
export function callNoticeText(n: CallNotice): string {
  if (n.kind === "call-digest")
    return `${n.count} more ${n.count === 1 ? "call" : "calls"} from people you follow. ${CALL_NOT_ADVICE}.`;
  const who = n.caller.username ? `@${n.caller.username}` : "Someone you follow";
  const coin = n.symbol
    ? `$${n.symbol.replace(/^\$+/, "")}`
    : `${n.mint.slice(0, 4)}…${n.mint.slice(-4)}`;
  return `${who} called ${coin}. ${CALL_NOT_ADVICE}.`;
}

// ── Main API reads (apps/api) ───────────────────────────────────────────────────────────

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

// ── Pure rules ──────────────────────────────────────────────────────────────────────────

/**
 * Price per whole coin from the reserves right after a trade, in fixed point (× 1e12), rounded
 * down. Null when the coin side is empty.
 */
export function callPrice(
  quoteReserve: bigint,
  tokenReserve: bigint,
  tokenDecimals: number,
): bigint | null {
  if (tokenReserve <= 0n || quoteReserve < 0n) return null;
  return (quoteReserve * 10n ** BigInt(tokenDecimals) * CALL_PRICE_SCALE) / tokenReserve;
}

/** `amount × num / den`, rounded down. */
export function mulFraction(amount: bigint, f: PriceFraction): bigint {
  const den = BigInt(f.den);
  if (den <= 0n) throw new RangeError("fraction denominator must be positive");
  return (amount * BigInt(f.num)) / den;
}

/**
 * The dollar value of a balance of the coin at a fixed-point dollar price (micro-dollars × 1e12
 * per whole coin), in whole micro-dollars, rounded down.
 */
export function callHoldingUsdMicros(balance: bigint, priceUsd: bigint, decimals: number): bigint {
  return (balance * priceUsd) / (10n ** BigInt(decimals) * CALL_PRICE_SCALE);
}

/**
 * The change from `from` to `to` in signed basis points, rounded down (floor: a loss is never
 * shown smaller than it is, a gain never larger). Null when `from` is not positive.
 */
export function changeBps(from: bigint, to: bigint): number | null {
  if (from <= 0n || to < 0n) return null;
  const n = (to - from) * 10_000n;
  let q = n / from;
  if (n % from !== 0n && n < 0n) q -= 1n; // BigInt division truncates; floor the negatives
  // a coin that went up more than 2^53 bps is not a number anybody reads: cap, never overflow
  const cap = BigInt(Number.MAX_SAFE_INTEGER);
  return Number(q > cap ? cap : q);
}

/**
 * A point's result against the call: in dollars when the pair asset's dollar price is known at
 * both moments (so a DEEP-paired coin is not distorted by DEEP's own price), else in the pair
 * asset, labelled so.
 */
export function callChange(
  call: { priceQuote: string; priceUsd: string | null },
  point: { priceQuote: string; priceUsd: string | null },
): { changeBps: number; unit: "usd" | "quote" } | null {
  if (call.priceUsd !== null && point.priceUsd !== null) {
    const bps = changeBps(BigInt(call.priceUsd), BigInt(point.priceUsd));
    if (bps !== null) return { changeBps: bps, unit: "usd" };
  }
  const bps = changeBps(BigInt(call.priceQuote), BigInt(point.priceQuote));
  return bps === null ? null : { changeBps: bps, unit: "quote" };
}

/**
 * What a point becomes, given the last indexed trade at or before it (`tradeAt`, or null when
 * there is none): "no_trades" when that trade is older than the point's window. A trade after
 * the point is never used.
 */
export function callPointState(
  horizon: CallHorizon,
  dueAt: number,
  tradeAt: number | null,
): "done" | "no_trades" {
  if (tradeAt === null || tradeAt > dueAt) return "no_trades";
  return tradeAt < dueAt - CALL_NO_TRADES_WINDOW_MS[horizon] ? "no_trades" : "done";
}

/** Holding status of a card. `balanceNow` null = not read: the indexed sells decide alone. */
export function callHolding(c: {
  firstSellAt: number | null;
  soldAllAt: number | null;
  balanceNow?: bigint | null;
}): CallHolding {
  if (c.soldAllAt !== null || c.balanceNow === 0n) return "sold_all";
  return c.firstSellAt !== null ? "sold_part" : "holds";
}

/** The one-hour rule: a sell of any amount within the hour after the call hides it. */
export function soldWithinHour(createdAt: number, firstSellAt: number | null): boolean {
  return firstSellAt !== null && firstSellAt - createdAt < CALLS.soldWithinMs;
}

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

export type CallCheck = { ok: true } | { ok: false; block: CallBlock; retryAt?: number };

/** Every limit of "Making a call", in the order a person can fix them. Pure. */
export function callEligibility(i: CallEligibilityInput): CallCheck {
  const no = (block: CallBlock, retryAt?: number): CallCheck =>
    retryAt === undefined ? { ok: false, block } : { ok: false, block, retryAt };
  if (!i.signedIn) return no("signed_out");
  if (!i.wallet) return no("no_wallet");
  if (i.banned) return no("banned");
  if (i.callsOff) return no("calls_off");
  if (i.pausedUntil !== null && i.pausedUntil > i.now) return no("paused", i.pausedUntil);
  if (i.accountCreatedAt === null) return no("account_too_new");
  const oldEnough = i.accountCreatedAt + CALLS.minAccountAgeMs;
  if (oldEnough > i.now) return no("account_too_new", oldEnough);
  if (i.stockPair) return no("stock_pair");
  if (i.coinTrades === null || i.coinTrades < CALLS.minCoinTrades) return no("coin_too_new");
  if (i.priceAt === null || i.now - i.priceAt > CALLS.maxPriceAgeMs) return no("no_price");
  if (i.balance === null) return no("balance_unknown");
  if (i.balance <= 0n) return no("not_holding");
  // must hold at least $5 of it: without a dollar price that cannot be shown, so it is a "no"
  if (i.priceUsd === null) return no("no_price");
  if (callHoldingUsdMicros(i.balance, i.priceUsd, i.decimals) < BigInt(CALLS.minHoldingUsdMicros))
    return no("holding_too_small");
  if (i.hasOpenCall) return no("open_call");
  const day = i.recentCallTimes.filter((t) => t > i.now - DAY).sort((a, b) => a - b);
  if (day.length >= CALLS.perDay) return no("daily_limit", day[day.length - CALLS.perDay]! + DAY);
  const last = day.at(-1);
  if (last !== undefined && last + CALLS.cooldownMs > i.now)
    return no("cooldown", last + CALLS.cooldownMs);
  return { ok: true };
}

/** The automatic pause: 3 calls hidden by the one-hour rule in 7 days stop calling for 7 days. */
export function callPauseUntil(hiddenAt: readonly number[], now: number): number | null {
  const recent = hiddenAt.filter((t) => t > now - CALLS.autoPauseWindowMs).sort((a, b) => a - b);
  if (recent.length < CALLS.autoPauseHidden) return null;
  // counted from the hide that reached the limit
  const until = recent[recent.length - 1]! + CALLS.autoPauseMs;
  return until > now ? until : null;
}

/**
 * The median of signed basis points, an integer: the middle value, or for an even count the
 * mean of the two middle values rounded down. Null for an empty list.
 */
export function medianBps(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 === 1 ? v[mid]! : Math.floor((v[mid - 1]! + v[mid]!) / 2);
}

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
export function callCountsForBoard(c: BoardCall): boolean {
  return (
    (c.status === "open" || c.status === "closed") &&
    c.hidden === null &&
    !c.isCreator &&
    c.liquidityUsdMicros !== null &&
    c.liquidityUsdMicros >= BigInt(CALLS.boardMinLiquidityUsdMicros) &&
    c.holders !== null &&
    c.holders >= CALLS.boardMinHolders &&
    c.change24hBps !== null
  );
}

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
export function buildCallBoard(calls: readonly BoardCall[]): {
  rows: BoardRank[];
  unranked: { caller: string; calls: number; coins: number }[];
} {
  const by = new Map<string, BoardCall[]>();
  for (const c of calls) {
    if (!callCountsForBoard(c)) continue;
    const list = by.get(c.caller);
    if (list) list.push(c);
    else by.set(c.caller, [c]);
  }
  const ranked: (Omit<BoardRank, "rank"> & { first: number })[] = [];
  const unranked: { caller: string; calls: number; coins: number }[] = [];
  for (const [caller, list] of by) {
    const coins = new Set(list.map((c) => c.mint)).size;
    if (list.length < CALLS.boardMinCalls || coins < CALLS.boardMinCoins) {
      unranked.push({ caller, calls: list.length, coins });
      continue;
    }
    ranked.push({
      caller,
      medianChangeBps: medianBps(list.map((c) => c.change24hBps!))!,
      calls: list.length,
      coins,
      stillHolding: list.filter((c) => c.stillHolds).length,
      first: Math.min(...list.map((c) => c.createdAt)),
    });
  }
  ranked.sort(
    (a, b) =>
      b.medianChangeBps - a.medianChangeBps ||
      b.calls - a.calls ||
      a.first - b.first ||
      (a.caller < b.caller ? -1 : 1),
  );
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
function laClock(ms: number) {
  const p: Record<string, string> = {};
  for (const part of laParts.formatToParts(new Date(ms))) p[part.type] = part.value;
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    h: Number(p.hour),
    min: Number(p.minute),
    s: Number(p.second),
    /** 0 = Monday … 6 = Sunday */
    weekday: WEEKDAYS.indexOf(p.weekday!),
  };
}

const ymd = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

/** The instant of 00:00 Los Angeles time on a calendar date (correct across daylight saving). */
export function laMidnight(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError("date must be YYYY-MM-DD");
  const wall = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Los Angeles is UTC-8 or UTC-7: try both and keep the one whose wall clock is that midnight
  for (const offset of [8, 7]) {
    const t = wall + offset * HOUR;
    const c = laClock(t);
    if (c.h === 0 && c.min === 0 && ymd(c.y, c.m, c.d) === date) return t;
  }
  throw new RangeError(`no midnight on ${date}`);
}

/** The Monday (Los Angeles date, YYYY-MM-DD) of the week an instant falls in. */
export function callWeekStart(ms: number): string {
  const c = laClock(ms);
  // calendar arithmetic on the date alone: no hours, so no daylight-saving error
  const monday = new Date(Date.UTC(c.y, c.m - 1, c.d - c.weekday));
  return ymd(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate());
}

/** The Monday `weeks` weeks after (or before, negative) a Monday. */
export function callWeekShift(weekStart: string, weeks: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(weekStart);
  if (!m) throw new RangeError("date must be YYYY-MM-DD");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 7 * weeks));
  return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** The week's bounds as instants: [start, end). A week with a clock change is 167 or 169 h. */
export function callWeekRange(weekStart: string): { start: number; end: number } {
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
] as const;

/** Every card, share card and bot message carries it. */
export const CALL_NOT_ADVICE = "Not advice";

/** The banned words found in a label, the allowed "Not advice" aside. Empty = fine. */
export function callBannedWordsIn(text: string): string[] {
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
} as const;

/** The plain reason under a disabled Call button, one per block. */
export const CALL_BLOCK_TEXT: Readonly<Record<CallBlock, string>> = {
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
export const CALL_HORIZON_LABEL: Readonly<Record<CallHorizon, string>> = {
  "1h": "1 h",
  "24h": "24 h",
  "7d": "7 d",
};

/**
 * Signed basis points as a percent, by integer arithmetic: one decimal under 100%, whole
 * percent from there, always with its sign ("+12.3%", "-4.0%", "0.0%"). A loss is written as
 * plainly as a gain.
 */
export function callPercent(bps: number): string {
  const neg = bps < 0;
  const abs = Math.abs(Math.trunc(bps));
  const sign = neg ? "-" : abs === 0 ? "" : "+";
  if (abs >= 10_000) return `${sign}${Math.floor(abs / 100).toLocaleString("en-US")}%`;
  // one decimal, rounded towards the loss like the stored value: down for a gain, up for a loss
  const tenths = neg ? Math.ceil(abs / 10) : Math.floor(abs / 10);
  return `${sign}${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/** A finished point in words, past tense with its time: "24 h after the call: +12.0%". */
export function callResultText(horizon: CallHorizon, bps: number): string {
  return `${CALL_HORIZON_LABEL[horizon]} after the call: ${callPercent(bps)}`;
}

/** "5 min", "3 h", "2 d": a whole, rounded-down span for "in {time}" and "sold {time} after". */
export function callSpan(ms: number): string {
  const m = Math.max(0, Math.floor(ms / MINUTE));
  if (m < 1) return "under a minute";
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return `${Math.floor(m / 60)} h`;
  return `${Math.floor(m / (24 * 60))} d`;
}

/** Fill a label's `{name}` places. */
export function callLabel(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => values[key] ?? all);
}
