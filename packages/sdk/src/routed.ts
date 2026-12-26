/**
 * Token pairs traded in SOL: "Pay with SOL" / "Receive SOL" on a token whose curve or pool is
 * quoted in another asset (DEEP today). ONE transaction carries two hops, through the pair
 * asset's own SOL pool on DeepSwap:
 *
 *   buy   SOL ─(route pool, exact out)→ pair asset ─(curve buy_v2 / token pool)→ token
 *   sell  token ─(curve sell_v2 / token pool)→ pair asset ─(route pool, exact in)→ SOL
 *
 * Both hops are in the same transaction, so either the whole trade happens or nothing does.
 * This module is the wallet-agnostic core: pure quotes on state the caller already decoded, the
 * ordered instruction list, and the transaction's size. It reads no chain, signs nothing, and
 * adds NO fee of its own: the only fees are the ones the programs charge on each hop.
 *
 * What the two hops guarantee, end to end (`s` = the user's slippage):
 *   - buy: the route pool takes at most `maxIn` lamports (never more than the SOL asked), and
 *     the wallet receives at least `minOut` tokens: `(1 − s)` of what the SOL asked buys on the
 *     state read.
 *   - sell: the route pool pays the wallet at least `minOut` lamports: `(1 − s)` of what the
 *     tokens are worth in SOL on the state read.
 *   On top of the trade the wallet pays the network fee and, once, the rent of its own token
 *   accounts it does not have yet (the token's and the pair asset's): rent in accounts the
 *   wallet owns, which it gets back by closing them. Neither is part of `maxIn` / `minOut`.
 *
 * The amount passed between the hops has to be fixed when the transaction is built: no program
 * forwards "whatever the first hop returned". So the first hop gets a share of the slippage
 * (`routedFirstHopBps`) and the second hop trades exactly the amount the first one guarantees:
 *   - buy: the route pool swaps `swap_base_output` for exactly `pairAmount`, paying at most
 *     `maxIn` lamports; the venue then spends exactly `pairAmount`. SOL the pool did not need
 *     comes back when the temporary WSOL account closes. No pair asset is left over, with one
 *     exception: a buy that completes the curve takes only what the remaining tokens cost. The
 *     quote sizes `pairAmount` for that, but when the curve moved between the quote and the
 *     landing (someone bought first), the part the curve did not take stays in the wallet's own
 *     account of the pair asset.
 *   - sell: the venue must return at least `pairAmount`, and exactly `pairAmount` is swapped to
 *     SOL. Whatever the venue returned above it (`pairDust`: the first hop's share of the
 *     venue's output when nothing moved, more when the venue moved in the seller's favour)
 *     stays in the wallet's own account of the pair asset.
 *   Pair asset that stays is always in the wallet's OWN associated token account: the user's,
 *   never in an account nobody can sign for.
 *
 * WSOL: the wallet's associated WSOL account is created if missing, used for the pool hop and
 * closed in the same transaction, which sends every lamport in it (the SOL not taken or the
 * SOL received, and the account's rent) to the wallet. A wallet that already held WSOL there
 * gets that balance back as SOL too.
 *
 * Ported from the trade bot (apps/trade-bot/src/trade/route.ts `quoteRouted`, execute.ts
 * `buildRoutedIxs` / `txBytes`) without its 1% fee. Everything else is the SDK's own:
 * `quoteDeepSwapExactIn` / `quoteDeepSwapExactOut`, @deepliquidity/curve-math `quoteBuyV1` /
 * `quoteSellV1`, `buyV2Ix` / `sellV2Ix`, `cpmmSwapBaseInputIx` / `cpmmSwapBaseOutputIx`,
 * `createAtaIdempotentIx`.
 *
 * Integer math only (bigint). Fees round up, outputs round down.
 */
import { CurveMathError, quoteBuyV1, quoteSellV1 } from "@deepliquidity/curve-math";
import {
  createCloseAccountInstruction,
  createSyncNativeInstruction,
  getAssociatedTokenAddressSync,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  type TransactionInstruction,
} from "@solana/web3.js";
import { DEEP_CURVE_PROGRAM_ID } from "./constants.js";
import { applySlippage, curveFees, type BondingCurveAccount } from "./index.js";
import { buyV2Ix, createAtaIdempotentIx, sellV2Ix } from "./quote.js";
import {
  cpmmReserves,
  cpmmSwapBaseInputIx,
  cpmmSwapBaseOutputIx,
  cpmmSwapEnabled,
  DEEP_AMM_FEE_MODEL,
  DEEP_AMM_PROGRAM_ID,
  quoteDeepSwapExactIn,
  quoteDeepSwapExactOut,
  type CpmmAmmConfig,
  type CpmmPoolState,
  type DeepSwapPoolQuote,
} from "./raydium-cpmm.js";

// ───────────── inputs ─────────────

/** A DeepSwap pool as read from chain: its address, decoded accounts and vault balances. */
export interface RoutedPool {
  /** The pool's address. */
  id: PublicKey;
  /** The decoded PoolState (`decodeCpmmPoolState`). */
  pool: CpmmPoolState;
  /** The decoded AmmConfig at `pool.ammConfig` (`decodeCpmmAmmConfig`). */
  config: CpmmAmmConfig;
  /** Token balances of `pool.token0Vault` / `pool.token1Vault` (accrued fees included). */
  vault0: bigint;
  vault1: bigint;
  /** The program that owns the pool. Default: deep-amm. */
  programId?: PublicKey;
}

/** Where the token trades against its pair asset: its curve, or its pool once graduated. */
export type RoutedVenue =
  | {
      kind: "curve";
      /** The decoded BondingCurve (`decodeBondingCurve`); `quoteMint` is the pair asset. */
      curve: BondingCurveAccount;
      /** deep-curve's program id. Default: the deployed one. */
      programId?: PublicKey;
    }
  | {
      kind: "pool";
      /** The token's own DeepSwap pool: exactly {token, pair asset}. */
      pool: RoutedPool;
    };

export type RoutedSide = "buy" | "sell";

export interface RoutedQuoteArgs {
  /** The token bought or sold. */
  mint: PublicKey;
  venue: RoutedVenue;
  /** The pair asset's SOL pool: a DeepSwap V1 pool of exactly {pair asset, SOL}. */
  route: RoutedPool;
  side: RoutedSide;
  /** buy: lamports, the most the route pool may take. sell: token base units. */
  amount: bigint;
  /** The user's slippage, end to end, bps (0..=5000). */
  slippageBps: number;
  /** Unix seconds the pools' open time is checked against. Default: now. */
  nowSec?: bigint;
}

// ───────────── outputs ─────────────

/** One hop's fees, as the program charges them, all in `mint`'s base units. */
export interface RoutedHopFees {
  /** The asset every figure here is in. */
  mint: PublicKey;
  /** `protocol + lp + reward`. */
  total: bigint;
  /** DEEP's protocol fee. */
  protocol: bigint;
  /** What stays in the pool for its liquidity providers (0 on a curve). */
  lp: bigint;
  /** The token's or the pool's reward fee (its creator's or its holders'). */
  reward: bigint;
}

export interface RoutedQuote {
  side: RoutedSide;
  venue: "curve" | "pool";
  mint: PublicKey;
  /** The pair asset passed between the hops. */
  pairMint: PublicKey;
  /** The token program of the pair asset. */
  pairTokenProgram: PublicKey;
  /** The pair asset's SOL pool the quote was made on. */
  routePool: PublicKey;
  /** The token's own pool the quote was made on (null on the curve). */
  venuePool: PublicKey | null;
  /** The amount asked: lamports (buy) or token base units (sell). */
  amount: bigint;
  /**
   * buy: the MOST lamports the route pool may take (what gets wrapped); at most `amount`.
   * sell: the token base units sold (= `amount`).
   */
  maxIn: bigint;
  /** buy: lamports the route pool takes on the state read (≤ `maxIn`). sell: = `amount`. */
  expectedIn: bigint;
  /** On the state read: tokens received (buy) or lamports the route pool pays (sell). */
  expectedOut: bigint;
  /** The floor the transaction enforces: tokens (buy) or lamports (sell). */
  minOut: bigint;
  /**
   * Pair base units passed between the hops. buy: bought exactly (`swap_base_output`) and
   * offered to the venue. sell: the least the venue must return, then swapped exactly.
   */
  pairAmount: bigint;
  /** sell: pair base units expected to stay in the wallet (venue output above `pairAmount`). */
  pairDust: bigint;
  /** The share of `slippageBps` given to the first hop, bps. */
  firstHopBps: number;
  slippageBps: number;
  /** buy on the curve: this trade completes the curve. */
  completes: boolean;
  /** Each hop's fees in the asset that hop charges them in. Never added across assets here. */
  fees: { route: RoutedHopFees; venue: RoutedHopFees };
  /** Both hops' price impact together, bps. Presentation only. */
  priceImpactBps: bigint;
}

export type RoutedErrorCode =
  /** The amount is zero, or too small to give one base unit after fees. */
  | "ZeroAmount"
  /** `slippageBps` is not an integer within 0..=5000. */
  | "InvalidSlippage"
  /** The route pool is not a pool of exactly {pair asset, SOL}. */
  | "NotRoutePool"
  /** The venue is not this token's curve or pool against the route's pair asset. */
  | "WrongVenue"
  /** A legacy fee model or a Token-2022 mint: not traded through this route. */
  | "Unsupported"
  /** A pool has swaps disabled or is not open yet. */
  | "PoolClosed"
  /** A pool side is empty, or the amount is more than a pool or the curve can pay. */
  | "InsufficientLiquidity"
  /** The curve is complete: the token trades on its pool (or is waiting to graduate). */
  | "CurveComplete"
  /** The exact-out hop would cost more than the SOL asked: quote again. */
  | "PriceMoved"
  /** The instruction function was given pools other than the ones the quote was made on. */
  | "QuoteMismatch";

export class RoutedTradeError extends Error {
  constructor(
    public readonly code: RoutedErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "RoutedTradeError";
  }
}

// ───────────── slippage split ─────────────

/** The most the first hop's share of the slippage can be, bps. */
export const ROUTED_FIRST_HOP_MAX_BPS = 100;

/**
 * The share of the user's slippage the first hop gets: half of it (rounded down), at most 1%.
 * On a buy the SOL the pool hop did not need comes straight back; on a sell what the venue
 * returns above the amount swapped stays in the wallet as the pair asset, which is why the
 * share is kept small.
 */
export function routedFirstHopBps(slippageBps: number): number {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 5_000)
    throw new RoutedTradeError("InvalidSlippage", "slippage must be 0–5000 bps");
  return Math.min(Math.floor(slippageBps / 2), ROUTED_FIRST_HOP_MAX_BPS);
}

// ───────────── pool checks ─────────────

const ceilDiv = (a: bigint, b: bigint): bigint => (a + b - 1n) / b;
const nowSeconds = () => BigInt(Math.floor(Date.now() / 1000));

function tokenProgramOf(p: RoutedPool, mint: PublicKey): PublicKey {
  return p.pool.token0Mint.equals(mint) ? p.pool.token0Program : p.pool.token1Program;
}
function hasMints(p: RoutedPool, a: PublicKey, b: PublicKey): boolean {
  const { token0Mint: m0, token1Mint: m1 } = p.pool;
  return !a.equals(b) && ((m0.equals(a) && m1.equals(b)) || (m0.equals(b) && m1.equals(a)));
}

/** The checks every pool of a routed trade passes before it is quoted. */
function assertTradable(p: RoutedPool, what: string, nowSec: bigint): void {
  if (
    p.pool.feeModel !== DEEP_AMM_FEE_MODEL.v1 ||
    p.config.feeModel !== DEEP_AMM_FEE_MODEL.v1 ||
    (p.pool.creatorFeeOn !== 1 && p.pool.creatorFeeOn !== 2)
  )
    throw new RoutedTradeError("Unsupported", `${what} is not a DeepSwap V1 pool`);
  // Token-2022 transfer fees and hooks are not priced or forwarded here: refused, not mis-quoted
  if (
    !p.pool.token0Program.equals(TOKEN_PROGRAM_ID) ||
    !p.pool.token1Program.equals(TOKEN_PROGRAM_ID)
  )
    throw new RoutedTradeError("Unsupported", `${what} holds a Token-2022 mint`);
  if (!cpmmSwapEnabled(p.pool, nowSec))
    throw new RoutedTradeError("PoolClosed", `${what} is not open for swaps`);
  let reserves: [bigint, bigint];
  try {
    reserves = cpmmReserves(p.pool, p.vault0, p.vault1);
  } catch {
    throw new RoutedTradeError("InsufficientLiquidity", `${what} owes more fees than it holds`);
  }
  if (reserves[0] <= 0n || reserves[1] <= 0n)
    throw new RoutedTradeError("InsufficientLiquidity", `${what} has an empty side`);
}

/**
 * The pair asset of a SOL route pool: the mint that is not SOL. Throws `NotRoutePool` unless
 * the pool is exactly {one other mint, SOL}.
 */
export function routedPairMint(route: RoutedPool): PublicKey {
  const { token0Mint: m0, token1Mint: m1 } = route.pool;
  const sol0 = m0.equals(NATIVE_MINT);
  const sol1 = m1.equals(NATIVE_MINT);
  if (sol0 === sol1)
    throw new RoutedTradeError("NotRoutePool", "the route pool is not a pool of one asset and SOL");
  return sol0 ? m1 : m0;
}

// ───────────── hop quotes ─────────────

/** One hop priced: the amounts, the fees in the hop's own asset and its price impact. */
interface Hop {
  amountIn: bigint;
  amountOut: bigint;
  fees: RoutedHopFees;
  impactBps: bigint;
  completes: boolean;
}

/** Errors of the SDK's and curve-math's quotes, as this module's. */
function priced<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof RoutedTradeError) throw e;
    if (e instanceof CurveMathError) {
      if (e.code === "ZeroAmount") throw new RoutedTradeError("ZeroAmount", e.message);
      if (e.code === "CurveComplete") throw new RoutedTradeError("CurveComplete", e.message);
      throw new RoutedTradeError("InsufficientLiquidity", e.message);
    }
    if (e instanceof RangeError) throw new RoutedTradeError("InsufficientLiquidity", e.message);
    throw e;
  }
}

function poolHop(p: RoutedPool, inputMint: PublicKey, amount: bigint, exactIn: boolean): Hop {
  if (amount <= 0n) throw new RoutedTradeError("ZeroAmount");
  const a = {
    pool: p.pool,
    config: p.config,
    inputMint,
    amount,
    vault0: p.vault0,
    vault1: p.vault1,
  };
  const q: DeepSwapPoolQuote = priced(() =>
    exactIn ? quoteDeepSwapExactIn(a) : quoteDeepSwapExactOut(a),
  );
  if (q.amountIn <= 0n || q.amountOut <= 0n)
    throw new RoutedTradeError("ZeroAmount", "amount too small: nothing would be received");
  return {
    amountIn: q.amountIn,
    amountOut: q.amountOut,
    // a V1 pool charges every part of its fee in its quote token (`feeMint`)
    fees: {
      mint: q.feeMint,
      total: q.lpFee + q.protocolFee + q.rewardFee,
      protocol: q.protocolFee,
      lp: q.lpFee,
      reward: q.rewardFee,
    },
    impactBps: q.priceImpactBps,
    completes: false,
  };
}

const E18 = 10n ** 18n;

/** The venue hop, in the pair asset's base units. `amount`: pair units (buy), tokens (sell). */
function venueHop(
  venue: RoutedVenue,
  mint: PublicKey,
  pairMint: PublicKey,
  side: RoutedSide,
  amount: bigint,
): Hop {
  if (amount <= 0n) throw new RoutedTradeError("ZeroAmount");
  if (venue.kind === "pool")
    return poolHop(venue.pool, side === "buy" ? pairMint : mint, amount, true);
  const { state } = venue.curve;
  const fees = curveFees(venue.curve);
  return priced(() => {
    const spot = (state.virtualSolReserves * E18) / state.virtualTokenReserves;
    const impact = (worse: bigint) => (spot === 0n || worse <= 0n ? 0n : (worse * 10_000n) / spot);
    if (side === "buy") {
      const q = quoteBuyV1(state, amount, fees);
      const eff = (q.solToCurve * E18) / q.tokensOut;
      return {
        amountIn: q.solIn,
        amountOut: q.tokensOut,
        fees: {
          mint: pairMint,
          total: q.fees.total,
          protocol: q.fees.protocol,
          lp: 0n,
          reward: q.fees.creator,
        },
        impactBps: impact(eff - spot),
        completes: q.completesCurve,
      };
    }
    const q = quoteSellV1(state, amount, fees);
    const eff = (q.solFromCurve * E18) / amount;
    return {
      amountIn: amount,
      amountOut: q.solOut,
      fees: {
        mint: pairMint,
        total: q.fees.total,
        protocol: q.fees.protocol,
        lp: 0n,
        reward: q.fees.creator,
      },
      impactBps: impact(spot - eff),
      completes: false,
    };
  });
}

/** Two hops' price impact together: 1 − (1 − a)(1 − b), bps, rounded down. */
function combineImpact(a: bigint, b: bigint): bigint {
  const x = a < 0n ? 0n : a;
  const y = b < 0n ? 0n : b;
  return x + y - (x * y) / 10_000n;
}

// ───────────── the quote ─────────────

/**
 * The quote of a token pair traded in SOL, on state the caller read and decoded. Pure: no
 * chain read, no clock other than `nowSec` (default: now) for the pools' open time.
 *
 * Read the route pool, its AmmConfig and both vaults (and the curve, or the token's pool with
 * its AmmConfig and vaults) at ONE slot where possible; the programs enforce `maxIn` /
 * `minOut` whatever was read, so a stale read can only make the transaction fail, never fill
 * worse than the quote's floor.
 *
 * Throws `RoutedTradeError` (see `RoutedErrorCode`).
 */
export function quoteRoutedTrade(a: RoutedQuoteArgs): RoutedQuote {
  const { venue, route, side, amount, mint } = a;
  const hopBps = routedFirstHopBps(a.slippageBps);
  const nowSec = a.nowSec ?? nowSeconds();
  if (typeof amount !== "bigint" || amount <= 0n) throw new RoutedTradeError("ZeroAmount");

  const pairMint = routedPairMint(route);
  if (mint.equals(pairMint) || mint.equals(NATIVE_MINT))
    throw new RoutedTradeError("WrongVenue", "the token is the pair asset or SOL itself");
  assertTradable(route, "the pair asset's SOL pool", nowSec);
  if (venue.kind === "curve") {
    const c = venue.curve;
    if (!c.mint.equals(mint))
      throw new RoutedTradeError("WrongVenue", "the curve is another token's");
    if (!c.quoteMint || !c.quoteMint.equals(pairMint))
      throw new RoutedTradeError("WrongVenue", "the curve is not paired with the route's asset");
    if (c.state.complete || c.graduated)
      throw new RoutedTradeError("CurveComplete", "the curve is complete");
  } else {
    if (!hasMints(venue.pool, mint, pairMint))
      throw new RoutedTradeError("WrongVenue", "the pool is not {token, pair asset}");
    if (venue.pool.id.equals(route.id))
      throw new RoutedTradeError("WrongVenue", "the token's pool is the route pool");
    assertTradable(venue.pool, "the token's pool", nowSec);
  }
  const base = {
    side,
    venue: venue.kind,
    mint,
    pairMint,
    pairTokenProgram: tokenProgramOf(route, pairMint),
    routePool: route.id,
    venuePool: venue.kind === "pool" ? venue.pool.id : null,
    amount,
    firstHopBps: hopBps,
    slippageBps: a.slippageBps,
  };

  if (side === "buy") {
    // what the SOL asked would buy with no room at all: the reference for the floor
    const ideal = poolHop(route, NATIVE_MINT, amount, true);
    const idealVenue = venueHop(venue, mint, pairMint, "buy", ideal.amountOut);
    let pairAmount = applySlippage(ideal.amountOut, hopBps);
    if (pairAmount <= 0n) throw new RoutedTradeError("ZeroAmount", "amount too small");
    let leg = venueHop(venue, mint, pairMint, "buy", pairAmount);
    // a buy that completes the curve takes less than offered: buy exactly what it takes
    const clamped = leg.amountIn < pairAmount;
    if (clamped) {
      pairAmount = leg.amountIn;
      leg = venueHop(venue, mint, pairMint, "buy", pairAmount);
    }
    const swap = poolHop(route, NATIVE_MINT, pairAmount, false);
    // the most the pool hop may take: the SOL asked; for a buy clamped by the curve, the
    // expected cost with the first hop's room (never more than the SOL asked)
    const roomed = ceilDiv(swap.amountIn * 10_000n, BigInt(10_000 - hopBps));
    const maxIn = clamped && roomed < amount ? roomed : amount;
    if (swap.amountIn > maxIn)
      throw new RoutedTradeError("PriceMoved", "the pool hop would cost more than the SOL asked");
    let minOut = applySlippage(idealVenue.amountOut, a.slippageBps);
    if (minOut > leg.amountOut) minOut = leg.amountOut;
    if (minOut <= 0n) throw new RoutedTradeError("ZeroAmount", "amount too small");
    return {
      ...base,
      maxIn,
      expectedIn: swap.amountIn,
      expectedOut: leg.amountOut,
      minOut,
      pairAmount,
      pairDust: 0n,
      completes: leg.completes,
      fees: { route: swap.fees, venue: leg.fees },
      priceImpactBps: combineImpact(swap.impactBps, leg.impactBps),
    };
  }

  const leg = venueHop(venue, mint, pairMint, "sell", amount);
  const pairAmount = applySlippage(leg.amountOut, hopBps);
  if (pairAmount <= 0n) throw new RoutedTradeError("ZeroAmount", "amount too small after fees");
  const swap = poolHop(route, pairMint, pairAmount, true);
  // what the tokens are worth in SOL with no room at all: the reference for the floor
  const ideal = pairAmount === leg.amountOut ? swap : poolHop(route, pairMint, leg.amountOut, true);
  let minOut = applySlippage(ideal.amountOut, a.slippageBps);
  if (minOut > swap.amountOut) minOut = swap.amountOut;
  if (minOut <= 0n) throw new RoutedTradeError("ZeroAmount", "amount too small after fees");
  return {
    ...base,
    maxIn: amount,
    expectedIn: amount,
    expectedOut: swap.amountOut,
    minOut,
    pairAmount,
    pairDust: leg.amountOut - pairAmount,
    completes: false,
    fees: { route: swap.fees, venue: leg.fees },
    priceImpactBps: combineImpact(leg.impactBps, swap.impactBps),
  };
}

// ───────────── instructions ─────────────

/**
 * Compute units requested by default: pool hop + venue hop + the token accounts the
 * transaction may create. The trade bot measured the same route on mainnet (2026-11-29, a token
 * on its curve): about 94k for a buy or a sell with the wallet's accounts in place, about 134k
 * for a first buy that also creates two token accounts.
 */
export const ROUTED_COMPUTE_UNITS = 300_000;

/** A transaction's size limit on the wire, bytes (1280 MTU − 48 bytes of headers). */
export const MAX_TRANSACTION_BYTES = 1232;

export interface RoutedIxArgs {
  /** The wallet: signs, pays and receives. Every account created is its own. */
  payer: PublicKey;
  /** From `quoteRoutedTrade`, made on exactly `route` and `venue`. */
  quote: RoutedQuote;
  route: RoutedPool;
  venue: RoutedVenue;
  /** Unix seconds after which a curve trade is refused by the program. Not read for a pool. */
  deadline: bigint;
  /** Compute units requested. Default `ROUTED_COMPUTE_UNITS`. */
  computeUnits?: number;
  /** Priority fee, micro-lamports per compute unit. Default: none (no instruction added). */
  priorityMicroLamports?: number;
}

/** The wallet's own accounts a routed trade uses (associated token accounts). */
export function routedUserAccounts(
  payer: PublicKey,
  quote: Pick<RoutedQuote, "mint" | "pairMint" | "pairTokenProgram">,
): {
  /** Temporary: created if missing and closed in the same transaction. */
  wsol: PublicKey;
  /** The wallet's account of the pair asset: created if missing, kept (it may hold dust). */
  pair: PublicKey;
  /** The wallet's account of the token: created on a buy if missing. */
  token: PublicKey;
} {
  return {
    wsol: getAssociatedTokenAddressSync(NATIVE_MINT, payer, false, TOKEN_PROGRAM_ID),
    pair: getAssociatedTokenAddressSync(quote.pairMint, payer, false, quote.pairTokenProgram),
    token: getAssociatedTokenAddressSync(quote.mint, payer, false, TOKEN_PROGRAM_ID),
  };
}

/**
 * The ordered instructions of a token pair traded in SOL, for ONE transaction (no chain read:
 * the pools are the ones the quote was made on, and a different pool is refused):
 *
 *   buy:  compute budget · create the wallet's WSOL and pair accounts if missing · wrap
 *         `maxIn` lamports · route pool `swap_base_output` (exactly `pairAmount` out, at most
 *         `maxIn` in) · close WSOL (the SOL not taken, and the account's rent, back to the
 *         wallet) · venue hop offering exactly `pairAmount`, at least `minOut` tokens out
 *         (`buy_v2`, which creates the wallet's token account itself; or a swap on the token's
 *         pool after creating that account if missing)
 *   sell: compute budget · create the wallet's pair account if missing · venue hop, at least
 *         `pairAmount` out (`sell_v2`, or a swap on the token's pool) · create the wallet's
 *         WSOL account if missing · route pool `swap_base_input` of exactly `pairAmount`, at
 *         least `minOut` lamports out · close WSOL (the SOL to the wallet)
 *
 * There is no fee instruction: no transfer to anyone but the wallet's own accounts and the
 * programs' vaults. Every account the transaction creates is the wallet's own associated token
 * account, paid by the wallet; the WSOL one is closed in the same transaction.
 *
 * Check `routedTransactionSize` against `MAX_TRANSACTION_BYTES` before asking for a signature.
 */
export function routedTradeIxs(a: RoutedIxArgs): TransactionInstruction[] {
  const { payer, quote: q, route, venue } = a;
  const mismatch = (why: string) => new RoutedTradeError("QuoteMismatch", why);
  if (!q.routePool.equals(route.id) || !routedPairMint(route).equals(q.pairMint))
    throw mismatch("the route pool is not the one the quote was made on");
  if (!tokenProgramOf(route, q.pairMint).equals(q.pairTokenProgram))
    throw mismatch("the pair asset's token program changed");
  if (venue.kind !== q.venue) throw mismatch("the venue is not the one the quote was made on");
  if (venue.kind === "curve") {
    if (!venue.curve.mint.equals(q.mint) || !venue.curve.quoteMint?.equals(q.pairMint))
      throw mismatch("the curve is not the one the quote was made on");
  } else if (!q.venuePool?.equals(venue.pool.id) || !hasMints(venue.pool, q.mint, q.pairMint))
    throw mismatch("the token's pool is not the one the quote was made on");
  for (const v of [q.maxIn, q.minOut, q.pairAmount])
    if (typeof v !== "bigint" || v <= 0n) throw mismatch("the quote has an empty amount");
  if (q.side === "buy" && q.maxIn > q.amount) throw mismatch("the quote pays more than asked");

  const units = a.computeUnits ?? ROUTED_COMPUTE_UNITS;
  const priority = a.priorityMicroLamports ?? 0;
  if (!Number.isInteger(units) || units <= 0) throw new RangeError("computeUnits must be > 0");
  if (!Number.isInteger(priority) || priority < 0)
    throw new RangeError("priorityMicroLamports must be a whole number >= 0");

  const acc = routedUserAccounts(payer, q);
  const ixs: TransactionInstruction[] = [ComputeBudgetProgram.setComputeUnitLimit({ units })];
  if (priority > 0) ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priority }));

  const createWsol = () => createAtaIdempotentIx(payer, payer, NATIVE_MINT, TOKEN_PROGRAM_ID);
  const createPair = () => createAtaIdempotentIx(payer, payer, q.pairMint, q.pairTokenProgram);
  // WSOL always lives under the legacy token program; every lamport in it goes to the wallet
  const closeWsol = () =>
    createCloseAccountInstruction(acc.wsol, payer, payer, [], TOKEN_PROGRAM_ID);
  const routeAccounts = {
    programId: route.programId ?? DEEP_AMM_PROGRAM_ID,
    payer,
    poolId: route.id,
    pool: route.pool,
  };
  /** The venue hop, in the pair asset: the curve's `_v2` instruction, or a swap on the pool. */
  const venueIx = (amount: bigint, minOut: bigint): TransactionInstruction => {
    if (venue.kind === "curve") {
      const args = {
        user: payer,
        mint: q.mint,
        quoteMint: q.pairMint,
        quoteTokenProgram: q.pairTokenProgram,
        userQuote: acc.pair,
        amount,
        minOut,
        deadline: a.deadline,
        programId: venue.programId ?? DEEP_CURVE_PROGRAM_ID,
      };
      return q.side === "buy" ? buyV2Ix(args) : sellV2Ix(args);
    }
    return cpmmSwapBaseInputIx({
      programId: venue.pool.programId ?? DEEP_AMM_PROGRAM_ID,
      payer,
      poolId: venue.pool.id,
      pool: venue.pool.pool,
      inputMint: q.side === "buy" ? q.pairMint : q.mint,
      amountIn: amount,
      minimumAmountOut: minOut,
    });
  };

  if (q.side === "buy") {
    ixs.push(
      createWsol(),
      createPair(),
      SystemProgram.transfer({ fromPubkey: payer, toPubkey: acc.wsol, lamports: q.maxIn }),
      createSyncNativeInstruction(acc.wsol, TOKEN_PROGRAM_ID),
      cpmmSwapBaseOutputIx({
        ...routeAccounts,
        inputMint: NATIVE_MINT,
        maxAmountIn: q.maxIn,
        amountOut: q.pairAmount,
      }),
      closeWsol(),
    );
    // buy_v2 creates the wallet's token account itself; a pool swap needs it to exist
    if (venue.kind === "pool")
      ixs.push(createAtaIdempotentIx(payer, payer, q.mint, TOKEN_PROGRAM_ID));
    ixs.push(venueIx(q.pairAmount, q.minOut));
    return ixs;
  }

  ixs.push(
    // the venue pays into the wallet's account of the pair asset: it has to exist first
    createPair(),
    venueIx(q.maxIn, q.pairAmount),
    createWsol(),
    cpmmSwapBaseInputIx({
      ...routeAccounts,
      inputMint: q.pairMint,
      amountIn: q.pairAmount,
      minimumAmountOut: q.minOut,
    }),
    closeWsol(),
  );
  return ixs;
}

// ───────────── size ─────────────

/**
 * The size on the wire, bytes, of a transaction of `ixs` paid by `payer`: a compact signature
 * count, 64 bytes per required signature, then the message. Computed from the message alone,
 * so it can be checked before anything is signed; the blockhash does not change it. `version`:
 * "legacy" (default) or 0 for a v0 message without address lookup tables.
 *
 * A transaction above `MAX_TRANSACTION_BYTES` (1232) is not accepted by the network: refuse it
 * instead of splitting the two hops, which would let one land without the other.
 */
export function routedTransactionSize(
  payer: PublicKey,
  ixs: readonly TransactionInstruction[],
  version: "legacy" | 0 = "legacy",
): number {
  const blockhash = PublicKey.default.toBase58();
  if (version === 0) {
    const msg = new TransactionMessage({
      payerKey: payer,
      recentBlockhash: blockhash,
      instructions: [...ixs],
    }).compileToV0Message();
    return 1 + 64 * msg.header.numRequiredSignatures + msg.serialize().length;
  }
  const tx = new Transaction({ feePayer: payer, blockhash, lastValidBlockHeight: 0 }).add(...ixs);
  const msg = tx.compileMessage();
  return 1 + 64 * msg.header.numRequiredSignatures + msg.serialize().length;
}

/** Whether a transaction of `ixs` paid by `payer` fits the network's size limit. */
export function routedTransactionFits(
  payer: PublicKey,
  ixs: readonly TransactionInstruction[],
  version: "legacy" | 0 = "legacy",
): boolean {
  return routedTransactionSize(payer, ixs, version) <= MAX_TRANSACTION_BYTES;
}
