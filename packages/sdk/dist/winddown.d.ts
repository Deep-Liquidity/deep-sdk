import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import type { BondingCurveAccount } from "./index.js";
import { type QuoteCurveArgs } from "./quote.js";
/** Program constants (seconds): marked this long, then `SHORT_MARK_GRACE_SECONDS` to wind down. */
export declare const WIND_DOWN_DELAY_SECONDS: number;
/** The delay when less than `MIN_SHORTAGE_BPS` is missing, or nothing visibly blocks graduation. */
export declare const SLOW_WIND_DOWN_DELAY_SECONDS: number;
export declare const MIN_SHORTAGE_BPS = 100n;
export interface WindDownDelays {
    quick: number;
    slow: number;
}
/** The program's delays on `cluster`: the devnet build shortens them to 1 and 4 hours. */
export declare const windDownDelays: (cluster: string) => WindDownDelays;
export declare const SHORT_MARK_GRACE_SECONDS: number;
/** deep-curve errors of stock launches and short curves (custom program error numbers). */
export declare const STOCK_CURVE_ERRORS: {
    /** Trades, claims, sweeps and graduation of a curve whose quote vault is short. */
    readonly InsolventCurve: 6014;
    readonly QuoteMintPaused: 6057;
    readonly HolderRewardsUnavailable: 6058;
    readonly QuoteNotSupportedByAmm: 6059;
    readonly CurveWoundDown: 6060;
    readonly CurveNotShort: 6061;
    readonly ShortMarkNotReady: 6062;
    readonly CurveNotWoundDown: 6063;
    /** The buy would complete a curve whose stock freezes new accounts. */
    readonly QuoteAccountsBornFrozen: 6064;
    /** `sweep_quote_excess` while a mark is on the curve: `clearShortMarkIx` first. */
    readonly CurveMarked: 6065;
    /** `exit_curve`: the account to pay is frozen or no wallet's. */
    readonly InvalidExitAccount: 6069;
};
/** `["curve_short", mint]`: since when a curve has been seen short or stuck. */
export declare function shortMarkPda(mint: PublicKey, programId?: PublicKey): PublicKey;
/** `short`: quote is missing. `stuck`: complete, nothing missing, but not graduated. */
export type ShortMarkKind = "short" | "stuck";
export interface ShortMarkAccount {
    mint: PublicKey;
    since: bigint;
    payer: PublicKey;
    kind: ShortMarkKind;
    /** Not a weak case when it was made: the 7 days can apply. */
    quick: boolean;
    /** Made while the stock was paused or the vault frozen: it does not count, mark again after. */
    halted: boolean;
    /** What the vault owed and held when it was made. */
    owed: bigint;
    held: bigint;
}
export declare function decodeShortMark(data: Uint8Array): ShortMarkAccount;
/** `pool` of a curve with a live mark: `MARKED_SHORT` / `MARKED_STUCK` in the program. */
export declare const CURVE_MARKERS: Record<ShortMarkKind, PublicKey>;
type CurveState = {
    mint: PublicKey;
    graduated: boolean;
    pool: PublicKey;
};
/**
 * The curve's DeepSwap pool, null before it graduates. Read this, never `pool` by itself: until
 * graduation that field can also hold a mark (`CURVE_MARKERS`) or the curve's own address.
 */
export declare const curvePool: (curve: Pick<CurveState, "graduated" | "pool">) => PublicKey | null;
/** `wind_down_curve` ran: not graduated, and `pool` is the curve's own address. */
export declare function isWoundDown(curve: CurveState, programId?: PublicKey): boolean;
/** The mark on a curve that has not graduated, null when there is none (or it is a leftover). */
export declare function liveMarkKind(curve: CurveState): ShortMarkKind | null;
/** The program's `is_material`: `missing` is at least 1% of `owed`. */
export declare const isMaterialShortage: (missing: bigint, owed: bigint) => boolean;
/**
 * When `wind_down_curve` opens, unix seconds. A shortage keeps the class of its mark, whatever is
 * sent back later. `quickNow` counts for a stuck curve only: new accounts are born frozen now.
 * `delays`: pass `windDownDelays("devnet")` on devnet.
 */
export declare const windDownReadyAt: (m: Pick<ShortMarkAccount, "since" | "quick" | "kind">, quickNow: boolean, delays?: WindDownDelays) => number;
/** What a curve's quote vault owes, quote base units. */
export interface VaultClaims {
    holders: bigint;
    creator: bigint;
    reward: bigint;
    protocol: bigint;
}
/** What the curve owes, from its account (the program's `quote_owed`). */
export declare const curveClaims: (c: Pick<BondingCurveAccount, "state" | "graduated" | "rentQuoteSpent" | "creatorFeesUnclaimed" | "holderFeesUnclaimed" | "protocolFeesUnclaimed">) => VaultClaims;
export declare const totalClaims: (c: VaultClaims) => bigint;
/**
 * The claims once the vault really holds `held` (the program's `VaultClaims::settle`): a loss
 * cuts every claim by the same percentage; rounding dust and any surplus go to the holders.
 */
export declare function settleClaims(claims: VaultClaims, held: bigint, hasHolders?: boolean): VaultClaims;
/**
 * What `exit_curve` pays for `tokens`: `floor(pool * tokens / supply)`, the same for every token
 * whatever its holder paid, with `pool` the wound-down
 * curve's `realSolReserves` and `supply` the launched token's mint supply. Mirrors the program's
 * `exit_payout`; before it, the program shares any later loss or return, so quote right before
 * sending and pass the result (less a tolerance) as `minQuoteOut`.
 */
export declare function exitPayout(pool: bigint, tokens: bigint, supply: bigint): bigint;
/** PERMISSIONLESS: records that a curve is short or stuck (`payer` fronts the rent, returned later). */
export declare function markCurveShortIx(a: QuoteCurveArgs & {
    payer: PublicKey;
}): TransactionInstruction;
/** PERMISSIONLESS: closes the mark of a refilled curve, or a leftover one; `markPayer` = `ShortMark.payer`. */
export declare function clearShortMarkIx(a: QuoteCurveArgs & {
    markPayer: PublicKey;
}): TransactionInstruction;
/** PERMISSIONLESS, one way: still short or stuck once the mark is old enough (`windDownReadyAt`). */
export declare function windDownCurveIx(a: QuoteCurveArgs & {
    markPayer: PublicKey;
}): TransactionInstruction;
/** A holder of a wound-down curve's token burns `tokensIn` for its share (`exitPayout`), and of `grad_rent` SOL. */
export declare function exitCurveIx(a: QuoteCurveArgs & {
    user: PublicKey;
    tokensIn: bigint;
    minQuoteOut: bigint;
    userToken?: PublicKey;
    /**
     * Receives the quote; default: the user's ATA. Any wallet's account the user names, for when
     * their own is frozen. A program's vault or a frozen account is refused.
     */
    userQuote?: PublicKey;
}): TransactionInstruction;
/** PERMISSIONLESS: shares a later loss or return. ATA(quote, fee vault) must exist. */
export declare function settleWoundDownIx(a: QuoteCurveArgs): TransactionInstruction;
export {};
