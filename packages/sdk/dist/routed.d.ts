import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { type BondingCurveAccount } from "./index.js";
import { type CpmmAmmConfig, type CpmmPoolState } from "./raydium-cpmm.js";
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
export type RoutedVenue = {
    kind: "curve";
    /** The decoded BondingCurve (`decodeBondingCurve`); `quoteMint` is the pair asset. */
    curve: BondingCurveAccount;
    /** deep-curve's program id. Default: the deployed one. */
    programId?: PublicKey;
} | {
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
    fees: {
        route: RoutedHopFees;
        venue: RoutedHopFees;
    };
    /** Both hops' price impact together, bps. Presentation only. */
    priceImpactBps: bigint;
}
export type RoutedErrorCode = 
/** The amount is zero, or too small to give one base unit after fees. */
"ZeroAmount"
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
export declare class RoutedTradeError extends Error {
    readonly code: RoutedErrorCode;
    constructor(code: RoutedErrorCode, message?: string);
}
/** The most the first hop's share of the slippage can be, bps. */
export declare const ROUTED_FIRST_HOP_MAX_BPS = 100;
/**
 * The share of the user's slippage the first hop gets: half of it (rounded down), at most 1%.
 * On a buy the SOL the pool hop did not need comes straight back; on a sell what the venue
 * returns above the amount swapped stays in the wallet as the pair asset, which is why the
 * share is kept small.
 */
export declare function routedFirstHopBps(slippageBps: number): number;
/**
 * The pair asset of a SOL route pool: the mint that is not SOL. Throws `NotRoutePool` unless
 * the pool is exactly {one other mint, SOL}.
 */
export declare function routedPairMint(route: RoutedPool): PublicKey;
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
export declare function quoteRoutedTrade(a: RoutedQuoteArgs): RoutedQuote;
/**
 * Compute units requested by default: pool hop + venue hop + the token accounts the
 * transaction may create. The trade bot measured the same route on mainnet (2026-11-29, a token
 * on its curve): about 94k for a buy or a sell with the wallet's accounts in place, about 134k
 * for a first buy that also creates two token accounts.
 */
export declare const ROUTED_COMPUTE_UNITS = 300000;
/** A transaction's size limit on the wire, bytes (1280 MTU − 48 bytes of headers). */
export declare const MAX_TRANSACTION_BYTES = 1232;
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
export declare function routedUserAccounts(payer: PublicKey, quote: Pick<RoutedQuote, "mint" | "pairMint" | "pairTokenProgram">): {
    /** Temporary: created if missing and closed in the same transaction. */
    wsol: PublicKey;
    /** The wallet's account of the pair asset: created if missing, kept (it may hold dust). */
    pair: PublicKey;
    /** The wallet's account of the token: created on a buy if missing. */
    token: PublicKey;
};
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
export declare function routedTradeIxs(a: RoutedIxArgs): TransactionInstruction[];
/**
 * The size on the wire, bytes, of a transaction of `ixs` paid by `payer`: a compact signature
 * count, 64 bytes per required signature, then the message. Computed from the message alone,
 * so it can be checked before anything is signed; the blockhash does not change it. `version`:
 * "legacy" (default) or 0 for a v0 message without address lookup tables.
 *
 * A transaction above `MAX_TRANSACTION_BYTES` (1232) is not accepted by the network: refuse it
 * instead of splitting the two hops, which would let one land without the other.
 */
export declare function routedTransactionSize(payer: PublicKey, ixs: readonly TransactionInstruction[], version?: "legacy" | 0): number;
/** Whether a transaction of `ixs` paid by `payer` fits the network's size limit. */
export declare function routedTransactionFits(payer: PublicKey, ixs: readonly TransactionInstruction[], version?: "legacy" | 0): boolean;
