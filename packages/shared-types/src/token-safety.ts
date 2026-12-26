/**
 * Token safety panel and price alerts (docs/TOKEN_SAFETY.md).
 *
 *   GET {DEEP_API}/v1/tokens/:mint/safety      TokenSafety (chain + indexer, cached ~60 s)
 *   GET/POST/DELETE {SOCIAL}/v1/price-alerts   a signed-in wallet's price alerts
 *
 * Every figure is read from the chain or the indexer; a read that failed is null with an error
 * code, never a guess. Amounts are raw base units as decimal strings; shares are basis points
 * computed with integer math (floor). Prices are compared as exact rationals, never floats.
 */
import type { TokenSummary } from "./index.js";
import type { BubbleLabel } from "./token-social.js";

// ── Token safety (main API) ─────────────────────────────────────────────────────────────

/**
 * The launch window: buys whose block time is at most this many seconds after the token's
 * creation count as "bought at launch". 30 s is the anti-sniper fee's decay window; one
 * constant for every token.
 */
export const LAUNCH_WINDOW_SECONDS = 30;

/** Wallets listed in the safety panel's top-holders row. */
export const SAFETY_TOP_HOLDERS = 10;

export interface SafetyHolder {
  owner: string;
  /** Raw balance over all the owner's token accounts of the mint. */
  amount: string;
  /** amount × 10 000 / supply now, floor. */
  shareBps: number;
  /**
   * "creator" / "holder": a wallet. "curve", "pool", "burned", "deep": the bonding curve's
   * vault, a DeepSwap pool vault, the burn address or another DEEP program account; shown
   * labelled and never counted as a holder.
   */
  label: BubbleLabel;
}

export interface TokenSafety {
  mint: string;
  /** Token creation time (indexer), unix ms. */
  createdAt: number;
  /** The supply now (burns deducted), raw: the denominator of every share. */
  supply: string;
  decimals: number;
  /**
   * The mint account's authorities from chain: an address, or null when renounced (the
   * on-chain option is None). The whole object is null when the mint could not be read.
   */
  authorities: { mintAuthority: string | null; freezeAuthority: string | null } | null;
  /** Holders from chain (every token account of the mint, summed per owner); null on failure. */
  holders: {
    /** Distinct wallets with a balance (program accounts and the burn address left out). */
    wallets: number;
    /** The SAFETY_TOP_HOLDERS largest wallets, largest first. */
    top: SafetyHolder[];
    /** Σ shareBps of `top` (computed from the summed amounts, floor). */
    topShareBps: number;
    /** Program accounts and the burn address with a balance, largest first, labelled. */
    excluded: SafetyHolder[];
  } | null;
  creator: {
    wallet: string;
    /** The creator wallet's balance from chain; null when the holders read failed. */
    balance: string | null;
    shareBps: number | null;
  };
  /** Indexed buys in the launch window; null when the indexer read failed. */
  launchWindow: {
    seconds: number;
    /** unix ms: creation .. creation + seconds (inclusive). */
    from: number;
    to: number;
    /** False while the window is still open (the figures can still grow). */
    complete: boolean;
    buys: number;
    buyers: number;
    /** Σ tokens bought in the window, raw; and that as a share of the supply now. */
    tokensBought: string;
    shareBps: number;
    /** The creator's own buys in the window (included above). */
    creatorTokensBought: string;
    creatorShareBps: number;
  } | null;
  /**
   * Anti-sniper launch wallets (deep-curve PDA ["launch_wallets", mint], being built on
   * feat/anti-sniper). "not-deployed" until that program release is live and indexed: there
   * is no data yet, so nothing is shown as a figure. Appended later as `launchWallets`.
   */
  launchWalletsStatus: "not-deployed";
  /** Read failures: mint_rpc_refused, mint_not_found, holders_rpc_refused, rpc_unavailable, launch_window_unavailable. */
  errors: string[];
  asOf: number;
}

// ── Price alerts (DEEP Social) ──────────────────────────────────────────────────────────

/** Active alerts one wallet may hold at once. */
export const PRICE_ALERTS_MAX = 20;
/** Most fraction digits a target may have. */
export const PRICE_ALERT_MAX_DECIMALS = 18;
/** Most digits in total (integer + fraction) a target may have. */
export const PRICE_ALERT_MAX_DIGITS = 30;

export type PriceAlertDirection = "above" | "below";

/**
 * One price alert. `target` is the price of ONE WHOLE token in the token's quote asset
 * (`quoteMint`: SOL, DEEP, …), as the decimal string the user typed (normalised). It fires
 * once, when the spot price is at or past the target, then becomes "triggered".
 */
export interface PriceAlert {
  id: string;
  mint: string;
  symbol: string | null;
  direction: PriceAlertDirection;
  target: string;
  quoteMint: string;
  quoteDecimals: number;
  status: "active" | "triggered";
  createdAt: number;
  triggeredAt: number | null;
  /** The spot price that fired it (decimal string, same unit as `target`). */
  triggeredPrice: string | null;
}

/** POST /v1/price-alerts */
export interface NewPriceAlert {
  mint: string;
  direction: PriceAlertDirection;
  target: string;
}

/**
 * A decimal string as an exact rational `int / 10^scale`: "0.000012" → {int: 12n, scale: 6}.
 * Null for anything that is not a plain positive decimal within the limits (no signs,
 * exponents, spaces or separators).
 */
export function parseDecimal(s: string): { int: bigint; scale: number } | null {
  if (typeof s !== "string") return null;
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return null;
  const whole = m[1]!.replace(/^0+(?=\d)/, "");
  const frac = (m[2] ?? "").replace(/0+$/, "");
  if (frac.length > PRICE_ALERT_MAX_DECIMALS) return null;
  if (whole.replace(/^0+/, "").length + frac.length > PRICE_ALERT_MAX_DIGITS) return null;
  const int = BigInt(whole + frac);
  if (int <= 0n) return null;
  return { int, scale: frac.length };
}

/** The canonical string of a parsed decimal ("000.50" → "0.5"). */
export function decimalString(d: { int: bigint; scale: number }): string {
  if (d.scale === 0) return d.int.toString();
  const s = d.int.toString().padStart(d.scale + 1, "0");
  const out = `${s.slice(0, -d.scale)}.${s.slice(-d.scale)}`.replace(/\.?0+$/, "");
  return out;
}

/** Spot reserves in base units: quote per token. */
export interface SpotReservesRaw {
  quote: bigint;
  token: bigint;
}

/**
 * A token's spot reserves: its DeepSwap pool's latest reserves once graduated (when indexed),
 * else the curve's virtual reserves; the same source as the token page's price. Null when
 * there is no positive price.
 */
export function spotReservesOf(
  t: Pick<
    TokenSummary,
    | "lifecycle"
    | "virtualSolReserves"
    | "virtualTokenReserves"
    | "poolSolLiquidity"
    | "poolTokenReserves"
  >,
): SpotReservesRaw | null {
  try {
    if (t.lifecycle === "graduated" && t.poolSolLiquidity && t.poolTokenReserves) {
      const quote = BigInt(t.poolSolLiquidity);
      const token = BigInt(t.poolTokenReserves);
      return quote > 0n && token > 0n ? { quote, token } : null;
    }
    const quote = BigInt(t.virtualSolReserves);
    const token = BigInt(t.virtualTokenReserves);
    return quote > 0n && token > 0n ? { quote, token } : null;
  } catch {
    return null;
  }
}

/**
 * Compares the spot price of one whole token (in whole quote units) with a decimal target,
 * exactly: price = quote × 10^tokenDecimals / (token × 10^quoteDecimals). Returns -1, 0 or 1
 * (price below, at, above the target).
 */
export function comparePrice(
  r: SpotReservesRaw,
  tokenDecimals: number,
  quoteDecimals: number,
  target: { int: bigint; scale: number },
): -1 | 0 | 1 {
  const lhs = r.quote * 10n ** BigInt(tokenDecimals) * 10n ** BigInt(target.scale);
  const rhs = target.int * r.token * 10n ** BigInt(quoteDecimals);
  return lhs === rhs ? 0 : lhs > rhs ? 1 : -1;
}

/** Whether an alert fires at this comparison (the boundary itself fires). */
export const priceAlertFires = (direction: PriceAlertDirection, cmp: -1 | 0 | 1): boolean =>
  direction === "above" ? cmp >= 0 : cmp <= 0;

/**
 * The spot price of one whole token in whole quote units as a decimal string, floored, with at
 * most `significant` significant digits (default 6): "0.0000000281", "1.234". "0" when the
 * price is below 10^-PRICE_ALERT_MAX_DECIMALS.
 */
export function spotPriceString(
  r: SpotReservesRaw,
  tokenDecimals: number,
  quoteDecimals: number,
  significant = 6,
): string {
  const scale = PRICE_ALERT_MAX_DECIMALS;
  const num = r.quote * 10n ** BigInt(tokenDecimals) * 10n ** BigInt(scale);
  const den = r.token * 10n ** BigInt(quoteDecimals);
  let int = num / den;
  if (int === 0n) return "0";
  const digits = int.toString().length;
  if (digits > significant) {
    const cut = 10n ** BigInt(digits - significant);
    int = (int / cut) * cut;
  }
  return decimalString({ int, scale });
}
