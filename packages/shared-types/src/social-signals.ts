/**
 * DEEP Social "Signals" (docs/SOCIAL.md, section Signals): verified holder levels, copy alerts
 * and graduation events. Served by `apps/social`; the chain facts come from the main DEEP API
 * (`apps/api`), which reads them from its indexer and from chain. Every number is real: a level
 * is never estimated, and a fact that could not be read is `null`, never 0.
 *
 * Nothing here trades: a copy alert only opens the buy screen for a token, the user always
 * confirms, and there is no fee on alerts.
 */
import type { Page, ProfileCard } from "./social.js";
import type { VoiceLiveSignal } from "./social-voice.js";

// ── Holder levels ───────────────────────────────────────────────────────────────────────

/**
 * Badge tiers, defined in this one place (apps/social computes them with `holderBadges`; the
 * UI only shows them). Thresholds are part of the contract: change them here only.
 */
export const HOLDER_TIERS = {
  /** Rank 1..10 among the token's holders. */
  top10Rank: 10,
  /** Rank 11..100 (a top-10 holder carries "top10" only). */
  top100Rank: 100,
  /** At least 1% of the token's total supply (basis points). */
  whaleShareBps: 100,
  /** Held at least this many days since the first indexed buy... */
  diamondDays: 30,
  /** ...and sold at most this share of what the wallet bought (basis points, 10% = 1000). */
  diamondMaxSoldBps: 1_000,
  /** The wallet's first buy was among the token's first N indexed trades. */
  earlyTrades: 100,
} as const;

export type HolderBadge = "creator" | "top10" | "top100" | "whale" | "diamond" | "early";

/** Display order (most significant first) with a short label and what it means. */
export const HOLDER_BADGES: readonly { id: HolderBadge; label: string; description: string }[] = [
  { id: "creator", label: "Creator", description: "Launched this token" },
  { id: "top10", label: "Top 10", description: "One of the 10 largest holders" },
  { id: "top100", label: "Top 100", description: "One of the 100 largest holders" },
  { id: "whale", label: "Whale", description: "Holds at least 1% of the supply" },
  {
    id: "diamond",
    label: "Diamond hands",
    description: "Held for 30 days or more and sold at most 10% of what they bought",
  },
  { id: "early", label: "Early", description: "Bought in the token's first 100 trades" },
];

/**
 * GET {DEEP_API}/v1/tokens/:mint/holders/:wallet (main API): one wallet's position in a token,
 * from chain (balances of every SPL token account of the mint) and the indexer (the wallet's
 * trades). Program-owned accounts (the curve vault, DeepSwap pool vaults, the holder vault,
 * DEEP's fee vault, the graduation payer, LP locks: any off-curve owner) and the incinerator
 * (burn) are not holders: they are never ranked or counted. 404 for a token the indexer does
 * not know. Amounts are base units as decimal strings; times unix ms.
 */
export interface HolderPosition {
  mint: string;
  wallet: string;
  /** The wallet's balance over all its token accounts of the mint; null when chain was unreadable. */
  balance: string | null;
  /** 1-based rank among holders (largest first); null for a zero balance, an excluded owner or unknown. */
  rank: number | null;
  /** Holders counted for ranking (non-zero, not excluded); null when chain was unreadable. */
  holders: number | null;
  /** balance / total supply, basis points (floor); null when the balance is unknown. */
  shareBps: number | null;
  /** The wallet is a protocol or program-owned account (never ranked). */
  excluded: boolean;
  /** The wallet launched the token (indexer). */
  creator: boolean;
  /** Indexer: time of the wallet's first buy of this token, curve or DeepSwap; null when none. */
  firstBuyAt: number | null;
  /** Indexer: 1-based position of that buy among all the token's trades (oldest first). */
  firstBuyTradeNumber: number | null;
  /** Indexer: time of the wallet's latest sell, or null. */
  lastSellAt: number | null;
  buys: number;
  sells: number;
  /** Indexer: total tokens bought and sold by the wallet (base units). */
  tokensBought: string;
  tokensSold: string;
  /** When the holder list was read (unix ms); null when it could not be. */
  holdersAsOf: number | null;
  /** Why the chain part is missing: "rpc_unavailable" | "rpc_refused" | "pending". */
  holdersError?: string;
  source: "indexer+chain";
}

/**
 * GET /v1/tokens/:mint/holders/:wallet/level (social API, public): the verified level of a
 * wallet in a token. Cached per (wallet, mint) for about 60 s.
 */
export interface HolderLevel {
  mint: string;
  wallet: string;
  /** Base units; null when chain could not be read (then only indexer badges are shown). */
  balance: string | null;
  rank: number | null;
  holders: number | null;
  shareBps: number | null;
  /** ISO time of the first indexed buy (tokens received by transfer are not seen), or null. */
  firstAcquiredAt: string | null;
  /** Whole days since firstAcquiredAt, or null. */
  holdDays: number | null;
  creator: boolean;
  /** In HOLDER_BADGES order. Empty when the wallet holds nothing and created nothing. */
  badges: HolderBadge[];
  /** True when the chain part (balance, rank, share) was unavailable: badges may be incomplete. */
  partial: boolean;
  asOf: string;
}

/** The part of a level carried on a token-chat message's author (Message.author.level). */
export interface AuthorLevel {
  badges: HolderBadge[];
  rank: number | null;
  shareBps: number | null;
}

const DAY_MS = 86_400_000;

/** The badges a position earns at time `now` (unix ms), in HOLDER_BADGES order. */
export function holderBadges(p: HolderPosition, now: number): HolderBadge[] {
  const out = new Set<HolderBadge>();
  const holds = p.balance !== null && BigInt(p.balance) > 0n && !p.excluded;
  if (p.creator) out.add("creator");
  if (holds && p.rank !== null) {
    if (p.rank <= HOLDER_TIERS.top10Rank) out.add("top10");
    else if (p.rank <= HOLDER_TIERS.top100Rank) out.add("top100");
  }
  if (holds && p.shareBps !== null && p.shareBps >= HOLDER_TIERS.whaleShareBps) out.add("whale");
  if (holds && p.firstBuyAt !== null && now - p.firstBuyAt >= HOLDER_TIERS.diamondDays * DAY_MS) {
    const bought = BigInt(p.tokensBought);
    const sold = BigInt(p.tokensSold);
    if (bought > 0n && sold * 10_000n <= bought * BigInt(HOLDER_TIERS.diamondMaxSoldBps))
      out.add("diamond");
  }
  if (holds && p.firstBuyTradeNumber !== null && p.firstBuyTradeNumber <= HOLDER_TIERS.earlyTrades)
    out.add("early");
  return HOLDER_BADGES.map((b) => b.id).filter((id) => out.has(id));
}

/** The HolderLevel view of a position. */
export function holderLevel(p: HolderPosition, now: number): HolderLevel {
  return {
    mint: p.mint,
    wallet: p.wallet,
    balance: p.balance,
    rank: p.rank,
    holders: p.holders,
    shareBps: p.shareBps,
    firstAcquiredAt: p.firstBuyAt === null ? null : new Date(p.firstBuyAt).toISOString(),
    holdDays: p.firstBuyAt === null ? null : Math.max(0, Math.floor((now - p.firstBuyAt) / DAY_MS)),
    creator: p.creator,
    badges: holderBadges(p, now),
    partial: p.holdersAsOf === null,
    asOf: new Date(now).toISOString(),
  };
}

// ── Copy alerts ─────────────────────────────────────────────────────────────────────────
// GET /v1/alerts                       → CopyAlertSetting[]  (wallets I turned alerts on for)
// GET /v1/follows/:wallet/alerts       → CopyAlertSetting
// PUT /v1/follows/:wallet/alerts {enabled: boolean} → CopyAlertSetting
//   Turning alerts on needs a follow of :wallet (403 not-following) and a profile; it is off
//   by default. Unfollowing or blocking (either way) turns it off. Alerts are sent only while
//   :wallet's profile has publicActivity = true (otherwise the setting stays but nothing is sent).
export interface CopyAlertSetting {
  wallet: string;
  enabled: boolean;
  following: boolean;
  /** The followed wallet's privacy choice; alerts are sent only when true. */
  publicActivity: boolean;
}

/** Most copy alerts a follower gets per rolling hour; the rest are summed into one digest. */
export const COPY_ALERTS_PER_HOUR = 30;

/** Where a signal opens: the buy screen for the token, pre-filled (the user still confirms). */
export interface SignalLink {
  /** Mobile deep link, e.g. deep://trade/<mint>?side=buy */
  app: string;
  /** Web URL, e.g. https://<app host>/token/<mint>?side=buy */
  web: string;
}

interface SignalBase {
  id: string;
  createdAt: string;
  read: boolean;
}

/** A wallet you follow (with alerts on) bought or sold on Deep Curve or DeepSwap. */
export interface CopyTradeSignal extends SignalBase {
  kind: "copy-trade";
  trader: ProfileCard;
  mint: string;
  symbol: string | null;
  side: "buy" | "sell";
  venue: "curve" | "deepswap";
  /**
   * The quote-side amount in base units of `quoteMint`, decimal string: lamports on a
   * SOL-quoted token (the field name is kept for older clients).
   */
  solAmount: string;
  /** Base units, decimal string. */
  tokenAmount: string;
  /** The token's quote mint (wrapped SOL for SOL). Absent on older alerts: SOL. */
  quoteMint?: string;
  /** Decimals of `quoteMint`. Absent: 9 (SOL). */
  quoteDecimals?: number;
  signature: string;
  tradedAt: string;
  link: SignalLink;
  /**
   * True when the follower's hourly limit was reached: the alert is in the list but was not
   * pushed (a copy-digest summarises it).
   */
  suppressed: boolean;
}

/** Copy alerts held back by the hourly limit, summed. */
export interface CopyDigestSignal extends SignalBase {
  kind: "copy-digest";
  count: number;
  /** Up to 5 of the traders involved. */
  traders: ProfileCard[];
  /** Time span of the summed alerts. */
  from: string;
  to: string;
}

/** A Deep Curve token graduated: its curve completed and trading moved to its DeepSwap pool. */
export interface GraduationSignal extends SignalBase {
  kind: "graduation";
  mint: string;
  symbol: string | null;
  name: string | null;
  /** The DeepSwap pool, when the indexer knows it. */
  pool: string | null;
  link: SignalLink;
  /** Set when the token's voice room was live as it graduated (watch party; social-voice.ts). */
  voice?: { live: true; room: string };
}

/** A Deep Curve token's curve crossed NEAR_GRADUATION_DEPTH_BPS (once per token). */
export interface NearGraduationSignal extends SignalBase {
  kind: "near-graduation";
  mint: string;
  symbol: string | null;
  name: string | null;
  depthBps: number;
  link: SignalLink;
}

export type Signal =
  | CopyTradeSignal
  | CopyDigestSignal
  | GraduationSignal
  | NearGraduationSignal
  /** Voice rooms (social-voice.ts): the creator went live. */
  | VoiceLiveSignal;
export type SignalKind = Signal["kind"];

// ── Growth signals (docs/GROWTH.md) ─────────────────────────────
// Kept out of `Signal` so clients built before them never see an unknown kind: GET
// /v1/signals lists them only with `?growth=true`, and they are published to user#<wallet>
// as `{type: "growth-signal", signal}` (an event type older clients ignore). Push texts are
// plain and carry the same `url`.

/** A friend (mutual follow, publicActivity on) bought a token. */
export interface FriendTradeSignal extends SignalBase {
  kind: "friend-trade";
  friend: ProfileCard;
  mint: string;
  symbol: string | null;
  /**
   * What the buy paid, in base units of `quoteMint`, decimal string: lamports on a SOL-quoted
   * token, DEEP base units on a DEEP pair (the field name is kept for older clients).
   */
  solAmount: string;
  /**
   * The token's quote mint (wrapped SOL for SOL), from the trade feed. Appended 2026-11-29;
   * absent on signals stored before it: read as SOL unless the token itself says otherwise.
   */
  quoteMint?: string;
  /** Decimals of `quoteMint`. Absent: 9 (SOL). */
  quoteDecimals?: number;
  signature: string;
  tradedAt: string;
  link: SignalLink;
}

/** You moved up on the current season's traders board (seasons.ts). */
export interface SeasonRankSignal extends SignalBase {
  kind: "season-rank";
  /** Season id (its Monday, YYYY-MM-DD). */
  season: string;
  rank: number;
  /** The rank at the last such notice (or when first seen this season). */
  previous: number;
  total: number;
  /** Opens the season board. */
  link: SignalLink;
}

/** Your token's chat is busy right now (sent to the token's creator). */
export interface ChatBusySignal extends SignalBase {
  kind: "chat-busy";
  mint: string;
  symbol: string | null;
  name: string | null;
  /** Live messages and distinct authors in the last CHAT_BUSY_WINDOW_MS. */
  messages: number;
  authors: number;
  link: SignalLink;
}

export type GrowthSignal = FriendTradeSignal | SeasonRankSignal | ChatBusySignal;
export type GrowthSignalKind = GrowthSignal["kind"];
export const GROWTH_SIGNAL_KINDS: readonly GrowthSignalKind[] = [
  "friend-trade",
  "season-rank",
  "chat-busy",
];
// ── Alert signals (price alerts; token-safety.ts) ─────────────
// Kept out of `Signal` and `GrowthSignal` for the same reason as the growth kinds: GET
// /v1/signals lists them only with `?alerts=true`, and they are published to user#<wallet> as
// `{type: "alert-signal", signal}` (an event type older clients ignore).

/** A price alert you set fired: the token's spot price reached your target. */
export interface PriceAlertSignal extends SignalBase {
  kind: "price-alert";
  alertId: string;
  mint: string;
  symbol: string | null;
  direction: "above" | "below";
  /** The target and the spot price that fired it: one whole token in the quote asset. */
  target: string;
  price: string;
  quoteMint: string;
  quoteDecimals: number;
  /** Opens the token page (no trade is pre-filled). */
  link: SignalLink;
}

export type AlertSignal = PriceAlertSignal;
export type AlertSignalKind = AlertSignal["kind"];
export const ALERT_SIGNAL_KINDS: readonly AlertSignalKind[] = ["price-alert"];

/** Published to user#<wallet> for every new alert signal. */
export interface AlertSignalEvent {
  type: "alert-signal";
  signal: AlertSignal;
}

/**
 * Every signal a client that opted in may receive (`?growth=true` for the growth kinds,
 * `?alerts=true` for the alert kinds).
 */
export type AnySignal = Signal | GrowthSignal | AlertSignal;
export type AnySignalKind = AnySignal["kind"];

/** Published to user#<wallet> for every new growth signal. */
export interface GrowthSignalEvent {
  type: "growth-signal";
  signal: GrowthSignal;
}

/** Rate limits and thresholds of the growth signals. */
export const FRIEND_TRADES_PER_HOUR = 5;
/** A friend's buys of one token notify once per this window. */
export const FRIEND_TRADE_REPEAT_MS = 6 * 3_600_000;
/** "You moved up": at least this many places, at most once per window per wallet. */
export const SEASON_RANK_MIN_MOVE = 3;
export const SEASON_RANK_REPEAT_MS = 12 * 3_600_000;
/** "Your token's chat is busy": this many live messages from this many people in the window. */
export const CHAT_BUSY_MIN_MESSAGES = 20;
export const CHAT_BUSY_MIN_AUTHORS = 5;
export const CHAT_BUSY_WINDOW_MS = 15 * 60_000;
/** At most once per token per window. */
export const CHAT_BUSY_REPEAT_MS = 6 * 3_600_000;

// GET  /v1/signals ?cursor → Page<Signal>   (signed in; newest first)
// POST /v1/signals/read     → 204           (marks all read)
export type SignalPage = Page<Signal>;

// ── Graduation events ───────────────────────────────────────────────────────────────────
// PUT    /v1/tokens/:mint/watch → TokenWatch  (signed in; holder, trader or creator: else 403 not-holder)
// DELETE /v1/tokens/:mint/watch → TokenWatch
// GET    /v1/tokens/:mint/watch → TokenWatch  (signed in)
// A watch opts a holder in to the token's graduation and near-graduation notifications.
// Also notified, without opting in: everyone who posted in the token's chat and the
// followers of the token's creator.
export interface TokenWatch {
  mint: string;
  watching: boolean;
}

/** Curve depth (tokens sold / curve supply) at which "near-graduation" fires, basis points. */
export const NEAR_GRADUATION_DEPTH_BPS = 9_000;

/** Published to "token:<mint>" once per token (idempotent across restarts and replicas). */
export interface GraduationEvent {
  type: "graduation";
  mint: string;
  symbol: string | null;
  pool: string | null;
  /** ISO time the social service saw it. */
  at: string;
  /** Set when the token's voice room is live (a graduation watch party): join it. */
  voice?: { live: true; room: string };
}
export interface NearGraduationEvent {
  type: "near-graduation";
  mint: string;
  depthBps: number;
  at: string;
}

/** Published to "user#<wallet>" for every new signal of that wallet (not for suppressed ones). */
export interface SignalEvent {
  type: "signal";
  signal: Signal;
}

export type SignalRealtimeEvent = GraduationEvent | NearGraduationEvent | SignalEvent;

// ── Main API feed the social service reads (apps/api) ───────────────────────────────────

/**
 * GET {DEEP_API}/v1/trades/feed ?after=<cursor> ?limit=1..500 (default 200): every indexed
 * trade, curve and DeepSwap, OLDEST first by (timestamp, signature, event index), strictly
 * after the cursor. `cursor` is the position of the last item (pass it back as `after`), or the
 * `after` that was sent when the page is empty. A cursor is "<unix ms>.<signature>.<index>";
 * "<unix ms>.." starts at that time. Hidden (moderated) tokens and trades whose token is not
 * indexed yet are left out. A trade indexed late can land before the cursor: readers re-read
 * a short overlap and de-duplicate by signature.
 */
export interface FeedTrade {
  signature: string;
  /** Event index within the transaction. */
  index: number;
  mint: string;
  symbol: string | null;
  side: "buy" | "sell";
  trader: string;
  venue: "curve" | "deepswap";
  /**
   * The trade's quote-side amount, in base units of `quoteMint` (lamports only on a SOL-quoted
   * token; DEEP base units on a DEEP pair). The name is kept for older readers.
   */
  solAmount: string;
  tokenAmount: string;
  /** unix ms (block time). */
  timestamp: number;
  /**
   * The token's quote mint (docs/MULTI_QUOTE.md): wrapped SOL
   * (So11111111111111111111111111111111111111112) on a SOL-quoted token. Optional so a reader
   * keeps working against an API that predates it; absent means SOL.
   */
  quoteMint?: string;
  /** Decimals of `quoteMint` (9 for SOL). Absent: 9 (SOL). */
  quoteDecimals?: number;
}
export interface TradeFeedPage {
  items: FeedTrade[];
  cursor: string;
}
