// ── Wallet portfolio (docs/INSIGHTS.md "Portfolio") ─────────────────────────────────────────
// GET /v1/traders/:wallet/portfolio
//   A wallet's DEEP tokens and DeepSwap LP positions with their value now, the cost of what it
//   still holds, and its realised and unrealised result, from two sources only: the wallet's
//   own indexed trades (curve trades and swaps in each token's graduation pool) and its token
//   accounts on chain.
//
//   Every amount is an exact integer (decimal string) in base units of the token's PAIR ASSET
//   (`quoteMint`: lamports on a SOL pair, DEEP / USDC / USDT base units otherwise). Amounts in
//   different pair assets are never added together: totals are per pair asset (`totals`), and
//   a SOL figure exists only where the pair asset's exact SOL rate was read (`rate`).
//
//   Cost method: FIFO (`costMethod`), the same book as GET /v1/tokens/:mint/position/:wallet,
//   so a token's row here and its "Your position" card agree to the base unit. A buy adds a
//   lot at what it paid, fees included; a sell uses up the oldest lots first.
//   Tokens that arrived by transfer have NO cost basis: they are valued (`value`) but are in
//   no result (`transferredIn`, `costedTokens`). Tokens sent away leave at cost: neither
//   profit nor loss.
//
//   Estimates, labelled so by every client: `value` and `unrealized` (held tokens at the
//   current spot price, before fees and price impact). A value is never liquidity.

import type { TokenLifecycle } from "./index.js";

/** How a sold token's cost is found. "fifo": the oldest bought tokens are sold first. */
export type PortfolioCostMethod = "fifo";

/** One DEEP token the wallet traded or holds. Amounts: base units of `quoteMint`. */
export interface PortfolioPosition {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  decimals: number;
  lifecycle: TokenLifecycle;
  /** The token's pair asset (wrapped SOL for a SOL pair) and its decimals. */
  quoteMint: string;
  quoteDecimals: number;
  /** "open" while the wallet holds any of it (chain balance; the fills' net without one). */
  status: "open" | "closed";
  buys: number;
  sells: number;
  /** Paid by its buys (fees included) / received by its sells (after fees), as recorded. */
  paid: string;
  received: string;
  /** Fees its trades paid (DEEP, LP and reward parts). Already inside `paid` and `received`. */
  feesPaid: string;
  /** unix ms of the wallet's first and newest indexed trade of the token; null without one. */
  firstTradeAt: number | null;
  lastTradeAt: number | null;
  /** Token base units held: the chain balance, or the indexed fills' net when it was not read. */
  tokensHeld: string;
  /** Token base units on chain (all the wallet's accounts of the mint); null when not read. */
  chainBalance: string | null;
  /** Held tokens beyond the indexed buys (received by transfer): no cost basis, in no result. */
  transferredIn: string;
  /** Bought tokens no longer on chain (sent away or burned) and their FIFO cost. */
  transferredOut: string;
  transferredOutCost: string;
  /** Held token base units whose cost is known (0 when the history is incomplete). */
  costedTokens: string;
  /** FIFO cost of `costedTokens`; null when the history is incomplete. */
  costBasis: string | null;
  /** costBasis × 10^decimals / costedTokens: cost per whole token still held (floor); null without one. */
  avgCost: string | null;
  /** Spot price per whole token (floor); null without a price. */
  price: string | null;
  /** `tokensHeld` at spot (floor), an estimate; null without a price. */
  value: string | null;
  /** `value` in lamports at the pair asset's exact SOL rate (floor); null without value or rate. */
  valueSol: string | null;
  /** Received − FIFO cost of the sold tokens, signed; null when the history is incomplete. */
  realized: string | null;
  /** costedTokens at spot − costBasis, signed, an estimate; null when unknown. */
  unrealized: string | null;
  /**
   * false: the wallet sold more than its indexed buys gave it (tokens came another way first),
   * or its history is longer than one read covers. Counts and sums only, no result.
   */
  complete: boolean;
}

/** One side of a DeepSwap pool and the wallet's part of it. */
export interface PortfolioLpSide {
  mint: string;
  symbol: string;
  decimals: number;
  imageUrl: string | null;
  /** lpBalance × reserve / lpSupply (floor), base units of this token: what a withdrawal pays. */
  amount: string;
}

/** LP tokens of one DeepSwap pool held by the wallet. Deposits are not indexed: no cost basis. */
export interface PortfolioLpPosition {
  pool: string;
  kind: "graduation" | "user";
  lpMint: string;
  /** LP base units held (chain) and the pool's lp_supply. */
  lpBalance: string;
  lpSupply: string;
  /** lpBalance × 10 000 / lpSupply (floor). */
  shareBps: number;
  token0: PortfolioLpSide;
  token1: PortfolioLpSide;
  /** The side values are counted in (SOL first, else an approved pair asset); null: neither side is one. */
  quoteMint: string | null;
  quoteDecimals: number | null;
  /**
   * Both sides in base units of `quoteMint`: its own side plus the other side at the pool's
   * price (floor), an estimate. Null without a `quoteMint` or with an empty pool.
   */
  value: string | null;
  /** `value` in lamports (floor); null without value or SOL rate. */
  valueSol: string | null;
}

/** An exact fraction: lamports per base unit of a pair asset. */
export interface PortfolioRate {
  num: string;
  den: string;
}

/** Sums over the positions (and LP positions) of one pair asset, in its base units. */
export interface PortfolioQuoteTotals {
  quoteMint: string;
  quoteDecimals: number;
  /** Lamports per base unit ({1,1} for SOL); null when the rate could not be read. */
  rate: PortfolioRate | null;
  /** Token positions of this pair asset, and how many are still held. */
  positions: number;
  open: number;
  /** Σ value of the tokens held (priced ones). */
  value: string;
  /** Σ value of the LP positions counted in this asset. */
  lpValue: string;
  /** Σ costBasis and Σ value of the tokens that have one (`costedTokens` at spot). */
  costBasis: string;
  costedValue: string;
  /** Σ unrealized = costedValue − costBasis, over positions with a result and a price. */
  unrealized: string;
  /** Σ realized over positions with a result. */
  realized: string;
  /** Σ paid, received and feesPaid over every position, with or without a result. */
  paid: string;
  received: string;
  feesPaid: string;
  /** Held positions with tokens that have no cost basis (received by transfer). */
  withTransfers: number;
  /** Positions without a result (`complete: false`): outside `realized` and `unrealized`. */
  incomplete: number;
  /** Held positions without a price: outside `value`. */
  unpriced: number;
}

export interface Portfolio {
  wallet: string;
  costMethod: PortfolioCostMethod;
  /** Held tokens first (largest SOL value first), then closed positions, newest trade first. */
  positions: PortfolioPosition[];
  /** Closed positions left out of `positions` (the newest are listed); totals count them all. */
  closedOmitted: number;
  lp: PortfolioLpPosition[];
  /** One entry per pair asset, SOL first. */
  totals: PortfolioQuoteTotals[];
  /**
   * Σ valueSol of every token and LP position that has one, lamports. `valueSolPartial`: some
   * valued position has no SOL rate, so this is a lower bound.
   */
  valueSol: string;
  valueSolPartial: boolean;
  /** Indexed trades read; `truncated`: the wallet has more than one read covers (no results then). */
  fills: number;
  truncated: boolean;
  /** unix ms of the computation and of the chain balance read (null when it failed). */
  asOf: number;
  balancesAsOf: number | null;
  /** Failed reads ("rpc_unavailable", "rpc_refused", "rate_unavailable:<mint>"). */
  errors: string[];
  /** What is and is not counted, in plain words. */
  scope: string;
}
