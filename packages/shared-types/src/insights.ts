// ───────────── DEEP Social insights: trader reputation and the creator dashboard ─────────────
//
// GET /v1/traders/:wallet/reputation  → TraderReputation
// GET /v1/creators/:creator/dashboard → CreatorDashboard
//
// Every figure is an exact integer sum of indexed DEEP events (curve trades and graduation-pool
// swaps) or a chain read, labelled with the window it covers and the number of trades behind
// it. Nothing is estimated or extrapolated: when the indexer holds only part of a wallet's
// history the response says so in `coverage`. Amounts are lamports as decimal strings; a
// signed amount (a realized result) may start with "-". See docs/INSIGHTS.md.

import type { RewardModelId, TokenLifecycle } from "./index.js";
import type { QuoteScope } from "./quotes.js";

/** The windows every insight figure is given for ("7d" is used by the leaderboards only). */
export type InsightWindowId = "all" | "30d" | "7d";

/** What a figure covers in time. */
export interface InsightWindow {
  id: InsightWindowId;
  /** First instant counted, unix ms; null for "all" (from the first indexed event). */
  from: number | null;
  /** Last instant counted (when the figure was computed), unix ms. */
  to: number;
}

/** Figures for each window: all time and the last 30 days. */
export interface InsightWindows<T> {
  all: T;
  last30d: T;
}

// ───────────── trader reputation ─────────────

/** FIFO hold time of the sells in a window that closed a position (open positions excluded). */
export interface TraderHoldStats {
  /**
   * Token-weighted average time from a buy to the sell that consumed it (FIFO per token),
   * seconds, rounded down. Null when no sell in the window belongs to a closed position.
   */
  averageSeconds: number | null;
  /** Sell trades the average covers. */
  trades: number;
  /** Token base units matched buy-to-sell (all tokens together; only a weight). */
  matchedTokens: string;
}

/** Realized results of the positions closed in a window (complete coverage only). */
export interface TraderResultStats {
  /** Closed positions counted: every token sold had an indexed buy. */
  closed: number;
  /** Closed with SOL out > SOL in. */
  wins: number;
  /** Closed with SOL out < SOL in. */
  losses: number;
  /** Closed with SOL out = SOL in. */
  breakeven: number;
  /** wins × 10000 / closed, rounded down; null when `closed` is 0 (no rate, not 0%). */
  winRateBps: number | null;
  /** Σ SOL paid by the buys of these positions, lamports (fees included as the chain recorded). */
  solIn: string;
  /** Σ SOL received by their sells, lamports (net of fees as the chain recorded). */
  solOut: string;
  /** solOut − solIn, lamports, signed. */
  realized: string;
  /** Trades (buys + sells) of the positions counted. */
  trades: number;
  /**
   * Positions that closed in the window but are left out because a sell exceeded the tokens the
   * indexed buys left (the wallet got tokens another way, or history is missing).
   */
  excludedIncomplete: number;
}

/** A wallet's trading in one window. */
export interface TraderWindowStats {
  window: InsightWindow;
  /** Trades in the window: every count and sum below except `hold` and `results` is over these. */
  trades: number;
  buys: number;
  sells: number;
  /** Σ SOL of the trades, lamports (a buy's SOL includes its fees, a sell's is net of them). */
  volume: string;
  buyVolume: string;
  sellVolume: string;
  /** Distinct tokens traded. */
  tokensTraded: number;
  /** unix ms; null without trades in the window. */
  firstTradeAt: number | null;
  lastTradeAt: number | null;
  /** Over the sells in the window that belong to closed positions; see `trades` inside. */
  hold: TraderHoldStats;
  /** Over the positions closed in the window; see `trades` inside. */
  results: TraderResultStats;
}

/**
 * One position: a token's trades from the first buy while flat until the wallet is flat again
 * (by its indexed fills). Positions are matched FIFO; the realized result is the exact
 * difference of SOL out and SOL in over the position's own trades.
 */
export interface TraderPosition {
  mint: string;
  symbol: string | null;
  name: string | null;
  status: "open" | "closed";
  /**
   * False when a sell exceeded the tokens the indexed buys left: SOL in is not the whole cost,
   * so the position has no realized result and no win/loss.
   */
  complete: boolean;
  /** First trade of the position, unix ms. */
  openedAt: number;
  /** The sell that made it flat, unix ms; null while open. */
  closedAt: number | null;
  venues: ("curve" | "deepswap")[];
  buys: number;
  sells: number;
  solIn: string;
  solOut: string;
  /** solOut − solIn (signed) of a closed, complete position; null otherwise. */
  realized: string | null;
  result: "win" | "loss" | "breakeven" | null;
  tokensBought: string;
  tokensSold: string;
  /** Tokens still held by the indexed fills (open positions; transfers out are not seen). */
  tokensHeld: string;
  /** Tokens sold beyond the indexed buys. */
  unmatchedTokens: string;
  /** FIFO token-weighted average hold of the tokens sold so far, seconds; null before a matched sell. */
  holdSeconds: number | null;
  /**
   * Open positions of GET /v1/traders/:wallet/reputation: the wallet's balance of the mint on
   * chain (its SPL token accounts summed) when the reputation was computed; null when the
   * read failed. Absent on closed positions and in other responses. Appended field.
   */
  chainBalance?: string | null;
  /**
   * Open positions with a chain balance: tokens the fills say are held but the chain does not
   * have (sent away or burned), base units. They are never a profit: a position left open by a
   * transfer has no realized result. Appended field.
   */
  transferredOut?: string;
  /** The same: tokens on chain beyond the fills (received by transfer, unknown cost). */
  transferredIn?: string;
  /** "transfers" when either is non-zero: the indexed figures do not cover the whole position. */
  pnlPartial?: "transfers" | null;
}

/** How much of a wallet's history the figures rest on. */
export interface TraderCoverage {
  /**
   * "complete": every sell was matched by indexed buys. "partial": at least one sell exceeded
   * them, or the read limit was reached (see the other fields). "none": no indexed trades.
   */
  status: "complete" | "partial" | "none";
  /** Sells that exceeded the tokens the indexed buys left. */
  unmatchedSells: number;
  /** Mints of those sells (at most 50). */
  tokensAffected: string[];
  /** Trades read from the indexer. */
  tradesRead: number;
  /** True when the read limit (`maxTrades`) was reached: newer trades are not included. */
  truncated: boolean;
  maxTrades: number;
  /** First indexed trade of the wallet, unix ms. */
  indexedFrom: number | null;
  /** What is counted at all (fixed text). */
  scope: string;
  /**
   * "sol-pairs": every lamport figure of the response (volume, SOL in/out, realized, positions)
   * is over tokens paired with SOL only. Appended field (2026-11-29); the behaviour is older.
   */
  quoteScope?: QuoteScope;
  /**
   * The wallet's indexed trades of tokens on another quote (DEEP, USDC, USDT) that were read and
   * left out of every figure. They are part of `tradesRead`. Appended field.
   */
  otherQuoteTrades?: number;
  /**
   * Open positions whose chain balance differs from the indexed fills (tokens moved by
   * transfer, see TraderPosition.pnlPartial); they make `status` "partial". Reputation only.
   * Appended field.
   */
  transferPositions?: number;
  /** When the wallet's chain balances were read, unix ms; null when the read failed. */
  balancesAsOf?: number | null;
  /** Why there are no chain balances ("rpc_unavailable", "rpc_refused"). */
  balancesError?: string;
}

/** A creator's launches in one window (by launch time). */
export interface CreatorTrackRecord {
  window: InsightWindow;
  launched: number;
  bonding: number;
  graduating: number;
  graduated: number;
  /** graduated × 10000 / launched, rounded down; null without launches. */
  graduationRateBps: number | null;
}

/** GET /v1/traders/:wallet/reputation */
export interface TraderReputation {
  wallet: string;
  /** When it was computed, unix ms (responses are cached for a short time). */
  asOf: number;
  /**
   * False for a program-derived address (off the ed25519 curve) that is not a registered Squads
   * vault: program-owned accounts are not ranked, and every figure below is null.
   */
  eligible: boolean;
  ineligibleReason?: "program_owned";
  trading: InsightWindows<TraderWindowStats> | null;
  positions: {
    /** Newest first, at most `limit`. */
    closed: TraderPosition[];
    open: TraderPosition[];
    closedTotal: number;
    openTotal: number;
    limit: number;
  } | null;
  creator: InsightWindows<CreatorTrackRecord> | null;
  coverage: TraderCoverage | null;
  source: "indexer";
}

// ───────────── creator dashboard ─────────────

/** One UTC day of a token's indexed trading. Only days with a trade are listed. */
export interface CreatorDailyActivity {
  /** Day start, unix seconds (UTC). */
  time: number;
  trades: number;
  curveVolume: string;
  poolVolume: string;
  /** Creator Rewards charged that day (curve + the graduation pool's V1 reward when it is the creator's). */
  creatorRewards: string;
}

/** One recorded daily holder snapshot. */
export interface HolderPoint {
  /** "YYYY-MM-DD" (UTC). */
  day: string;
  /** Distinct owners with a balance, excluding the curve's and DeepSwap pools' vaults. */
  holders: number;
  /** Token accounts with a balance (vaults included). */
  accounts: number;
  /** When the reading was taken, unix ms (the latest reading of the day is kept). */
  asOf: number;
}

/** Creator Rewards of one token. */
export interface CreatorTokenRewards {
  /** The token's own reward model and rate (bps per side), as launched; null while unknown. */
  model: RewardModelId | null;
  rateBps: number | null;
  /** True when the rewards go to this creator (Creator Rewards, or a pre-V1 creator fee). */
  toCreator: boolean;
  curve: {
    /** Σ TradeEvent.creator_fee of the indexed curve trades, lamports. */
    earned: string;
    /** Σ indexed CreatorFeesClaimed amounts (settled), lamports. */
    claimed: string;
    /** BondingCurve.creator_fees_unclaimed read on chain now (unsettled); null when unread. */
    unclaimed: string | null;
  };
  /** The graduation pool; null before graduation. */
  pool: {
    address: string;
    /** Σ V1 reward fees of the pool's indexed swaps when the reward is the creator's, lamports. */
    earned: string;
    /** Collects from the pool are not indexed: always null (see `unclaimed`). */
    claimed: null;
    /** The creator's claimable fee read from the pool account now (unsettled); null when unread. */
    unclaimed: string | null;
    /**
     * A legacy (pre-V1, devnet only) pool's creator fee, GROSS (shared with DEEP when
     * collected): not part of `earned`.
     */
    legacyGross: string;
  } | null;
  /** Why a chain read is missing: "rpc_unavailable", "rpc_error", "not_found". */
  chainError?: string;
}

/** One launched token on the dashboard. */
export interface CreatorDashboardToken {
  mint: string;
  symbol: string;
  name: string;
  /**
   * The token's quote (SOL_QUOTE_MINT for SOL): every amount of this token (curveSol,
   * activity, rewards) is in its base units. Appended field.
   */
  quoteMint?: string;
  quoteDecimals?: number;
  /** unix ms */
  createdAt: number;
  lifecycle: TokenLifecycle;
  /** Set when DEEP moderation hid the token from listings. */
  moderation?: { hidden: true; reason: string };
  /**
   * Curve depth: tokens sold from the curve / curve supply, bps (10000 once complete); null
   * while the curve reserves have not been observed.
   */
  depthBps: number | null;
  /** Real SOL in the curve, lamports (0 after graduation); null while unobserved. */
  curveSol: string | null;
  poolAddress: string | null;
  holders: {
    /** Read from chain now (cached up to 5 min); null with `error` when unavailable. */
    now: number | null;
    accounts: number | null;
    asOf: number | null;
    error?: string;
    /** Daily snapshots recorded by the API, oldest first. */
    series: HolderPoint[];
    /** First recorded day; null before the first snapshot. The series does not go further back. */
    seriesStartsAt: string | null;
  };
  activity: {
    /** All indexed trades of the token. */
    all: {
      trades: number;
      curveVolume: string;
      poolVolume: string;
      firstTradeAt: number | null;
      lastTradeAt: number | null;
    };
    /** Daily (UTC), oldest first, over `CreatorDashboard.series`. */
    daily: CreatorDailyActivity[];
  };
  rewards: CreatorTokenRewards;
  /**
   * Chat activity from DEEP Social. Not provided by this API yet (always absent); a later
   * version may fill it from apps/social.
   */
  chat?: { messages: number; window: InsightWindow };
}

/** GET /v1/creators/:creator/dashboard */
export interface CreatorDashboard {
  creator: string;
  asOf: number;
  /** The daily activity window. */
  series: { days: number; from: number; to: number; bucketSeconds: number };
  /** Every token the wallet launched, newest first. */
  tokens: CreatorDashboardToken[];
  /** Launch track record. */
  trackRecord: InsightWindows<CreatorTrackRecord>;
  /**
   * Σ over the SOL-quoted tokens, lamports. Null parts when any chain read is missing. Tokens
   * on another quote are summed per quote mint in `rewardsTotalByQuote`.
   */
  rewardsTotal: { earned: string; claimed: string; unclaimed: string | null };
  /** The same per non-SOL quote mint, in its base units. Absent without such tokens. */
  rewardsTotalByQuote?: Record<
    string,
    { earned: string; claimed: string; unclaimed: string | null }
  >;
  /** Live holder reads are limited per request; tokens beyond it carry error "not_read". */
  holderReadLimit: number;
  source: "indexer+chain";
}
