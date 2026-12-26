/**
 * Token curves that cannot go on (docs/MULTI_QUOTE.md "Stocks as a curve pair",
 * programs/deep-curve `src/winddown.rs`). The issuer of a stock can take stock tokens out of any
 * account. When a curve's quote vault then holds less than it owes, the curve halts by itself
 * (`InsolventCurve`); anyone can refill it with a plain transfer. The issuer can also change the
 * mint so that a completed curve can't graduate. If that lasts 7 days (30 in a weak case), the
 * curve can be wound down, and every token holder burns tokens for a pro-rata share
 * (`exitCurveIx`).
 *
 * When the quote mint has an active transfer hook, `exitCurveIx` and `settleWoundDownIx` need its
 * accounts: `withHookAccounts(ix, await resolveTransferHookAccounts(…))`, as every other
 * token-quote instruction that moves the quote.
 */
import { Buffer } from "buffer";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import { DEEP_CURVE_PROGRAM_ID, discriminator } from "./constants.js";
import type { BondingCurveAccount } from "./index.js";
import { eventCpiMetas } from "./event-cpi-accounts.js";
import { curveQuoteVault, feeVaultQuoteAta, gradRentPda, type QuoteCurveArgs } from "./quote.js";
import { feeVaultPda } from "./fee-vault.js";

const enc = new TextEncoder();
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false): AccountMeta => ({
  pubkey,
  isSigner,
  isWritable,
});
const u64le = (v: bigint) => {
  if (v < 0n || v >= 1n << 64n) throw new RangeError("u64 out of range");
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(v);
  return b;
};
const ixData = (name: string, ...parts: Uint8Array[]) =>
  Buffer.concat([Buffer.from(discriminator("global", name)), ...parts]);
const curveOf = (mint: PublicKey, programId: PublicKey) =>
  PublicKey.findProgramAddressSync([enc.encode("curve"), mint.toBytes()], programId)[0];

/** Program constants (seconds): marked this long, then `SHORT_MARK_GRACE_SECONDS` to wind down. */
export const WIND_DOWN_DELAY_SECONDS = 7 * 24 * 3600;
/** The delay when less than `MIN_SHORTAGE_BPS` is missing, or nothing visibly blocks graduation. */
export const SLOW_WIND_DOWN_DELAY_SECONDS = 30 * 24 * 3600;
export const MIN_SHORTAGE_BPS = 100n;

export interface WindDownDelays {
  quick: number;
  slow: number;
}
/** The program's delays on `cluster`: the devnet build shortens them to 1 and 4 hours. */
export const windDownDelays = (cluster: string): WindDownDelays =>
  cluster === "devnet"
    ? { quick: 3600, slow: 4 * 3600 }
    : { quick: WIND_DOWN_DELAY_SECONDS, slow: SLOW_WIND_DOWN_DELAY_SECONDS };
export const SHORT_MARK_GRACE_SECONDS = 7 * 24 * 3600;

/** deep-curve errors of stock launches and short curves (custom program error numbers). */
export const STOCK_CURVE_ERRORS = {
  /** Trades, claims, sweeps and graduation of a curve whose quote vault is short. */
  InsolventCurve: 6014,
  QuoteMintPaused: 6057,
  HolderRewardsUnavailable: 6058,
  QuoteNotSupportedByAmm: 6059,
  CurveWoundDown: 6060,
  CurveNotShort: 6061,
  ShortMarkNotReady: 6062,
  CurveNotWoundDown: 6063,
  /** The buy would complete a curve whose stock freezes new accounts. */
  QuoteAccountsBornFrozen: 6064,
  /** `sweep_quote_excess` while a mark is on the curve: `clearShortMarkIx` first. */
  CurveMarked: 6065,
  /** `exit_curve`: the account to pay is frozen or no wallet's. */
  InvalidExitAccount: 6069,
} as const;

/** `["curve_short", mint]`: since when a curve has been seen short or stuck. */
export function shortMarkPda(mint: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return PublicKey.findProgramAddressSync(
    [enc.encode("curve_short"), mint.toBytes()],
    programId,
  )[0];
}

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

export function decodeShortMark(data: Uint8Array): ShortMarkAccount {
  const disc = discriminator("account", "ShortMark");
  if (data.length < 100 || disc.some((b, i) => data[i] !== b))
    throw new Error("not a ShortMark account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    mint: new PublicKey(data.slice(8, 40)),
    since: v.getBigInt64(40, true),
    payer: new PublicKey(data.slice(48, 80)),
    kind: data[81] === 1 ? "stuck" : "short",
    quick: data[82] === 1,
    halted: data[83] === 1,
    owed: v.getBigUint64(84, true),
    held: v.getBigUint64(92, true),
  };
}

/** `pool` of a curve with a live mark: `MARKED_SHORT` / `MARKED_STUCK` in the program. */
export const CURVE_MARKERS: Record<ShortMarkKind, PublicKey> = {
  short: new PublicKey(new Uint8Array(32).fill(1)),
  stuck: new PublicKey(new Uint8Array(32).fill(2)),
};

type CurveState = { mint: PublicKey; graduated: boolean; pool: PublicKey };

/**
 * The curve's DeepSwap pool, null before it graduates. Read this, never `pool` by itself: until
 * graduation that field can also hold a mark (`CURVE_MARKERS`) or the curve's own address.
 */
export const curvePool = (curve: Pick<CurveState, "graduated" | "pool">): PublicKey | null =>
  curve.graduated && !curve.pool.equals(PublicKey.default) ? curve.pool : null;

/** `wind_down_curve` ran: not graduated, and `pool` is the curve's own address. */
export function isWoundDown(curve: CurveState, programId = DEEP_CURVE_PROGRAM_ID): boolean {
  return !curve.graduated && curve.pool.equals(curveOf(curve.mint, programId));
}

/** The mark on a curve that has not graduated, null when there is none (or it is a leftover). */
export function liveMarkKind(curve: CurveState): ShortMarkKind | null {
  if (curve.graduated) return null;
  if (curve.pool.equals(CURVE_MARKERS.short)) return "short";
  return curve.pool.equals(CURVE_MARKERS.stuck) ? "stuck" : null;
}

/** The program's `is_material`: `missing` is at least 1% of `owed`. */
export const isMaterialShortage = (missing: bigint, owed: bigint): boolean =>
  missing > 0n && missing * 10_000n >= owed * MIN_SHORTAGE_BPS;

/**
 * When `wind_down_curve` opens, unix seconds. A shortage keeps the class of its mark, whatever is
 * sent back later. `quickNow` counts for a stuck curve only: new accounts are born frozen now.
 * `delays`: pass `windDownDelays("devnet")` on devnet.
 */
export const windDownReadyAt = (
  m: Pick<ShortMarkAccount, "since" | "quick" | "kind">,
  quickNow: boolean,
  delays: WindDownDelays = windDownDelays("mainnet-beta"),
): number =>
  Number(m.since) + (m.quick && (quickNow || m.kind === "short") ? delays.quick : delays.slow);

/** What a curve's quote vault owes, quote base units. */
export interface VaultClaims {
  holders: bigint;
  creator: bigint;
  reward: bigint;
  protocol: bigint;
}

/** What the curve owes, from its account (the program's `quote_owed`). */
export const curveClaims = (
  c: Pick<
    BondingCurveAccount,
    | "state"
    | "graduated"
    | "rentQuoteSpent"
    | "creatorFeesUnclaimed"
    | "holderFeesUnclaimed"
    | "protocolFeesUnclaimed"
  >,
): VaultClaims => ({
  holders: c.state.realSolReserves - (c.graduated ? 0n : (c.rentQuoteSpent ?? 0n)),
  creator: c.creatorFeesUnclaimed,
  reward: c.holderFeesUnclaimed,
  protocol: c.protocolFeesUnclaimed,
});

export const totalClaims = (c: VaultClaims): bigint =>
  c.holders + c.creator + c.reward + c.protocol;

/**
 * The claims once the vault really holds `held` (the program's `VaultClaims::settle`): a loss
 * cuts every claim by the same percentage; rounding dust and any surplus go to the holders.
 */
export function settleClaims(claims: VaultClaims, held: bigint, hasHolders = true): VaultClaims {
  const c = hasHolders ? claims : { ...claims, holders: 0n };
  const total = totalClaims(c);
  const cut = (v: bigint) => (held < total ? (v * held) / total : v);
  const next = {
    holders: cut(c.holders),
    creator: cut(c.creator),
    reward: cut(c.reward),
    protocol: cut(c.protocol),
  };
  if (hasHolders) next.holders += held - totalClaims(next);
  return next;
}

/**
 * What `exit_curve` pays for `tokens`: `floor(pool * tokens / supply)`, the same for every token
 * whatever its holder paid, with `pool` the wound-down
 * curve's `realSolReserves` and `supply` the launched token's mint supply. Mirrors the program's
 * `exit_payout`; before it, the program shares any later loss or return, so quote right before
 * sending and pass the result (less a tolerance) as `minQuoteOut`.
 */
export function exitPayout(pool: bigint, tokens: bigint, supply: bigint): bigint {
  if (supply <= 0n || tokens < 0n || tokens > supply) throw new RangeError("tokens above supply");
  return (pool * tokens) / supply;
}

/** PERMISSIONLESS: records that a curve is short or stuck (`payer` fronts the rent, returned later). */
export function markCurveShortIx(a: QuoteCurveArgs & { payer: PublicKey }): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.payer, true, true),
      meta(curveOf(a.mint, pid), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid)),
      meta(shortMarkPda(a.mint, pid), true),
      meta(qtp),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
    ],
    data: ixData("mark_curve_short"),
  });
}

/** PERMISSIONLESS: closes the mark of a refilled curve, or a leftover one; `markPayer` = `ShortMark.payer`. */
export function clearShortMarkIx(
  a: QuoteCurveArgs & { markPayer: PublicKey },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curveOf(a.mint, pid), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid)),
      meta(shortMarkPda(a.mint, pid), true),
      meta(a.markPayer, true),
      meta(qtp),
    ],
    data: ixData("clear_short_mark"),
  });
}

/** PERMISSIONLESS, one way: still short or stuck once the mark is old enough (`windDownReadyAt`). */
export function windDownCurveIx(
  a: QuoteCurveArgs & { markPayer: PublicKey },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const curve = curveOf(a.mint, pid);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curve, true),
      meta(a.mint, true),
      meta(getAssociatedTokenAddressSync(a.mint, curve, true), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid)),
      meta(shortMarkPda(a.mint, pid), true),
      meta(a.markPayer, true),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("wind_down_curve"),
  });
}

/** A holder of a wound-down curve's token burns `tokensIn` for its share (`exitPayout`), and of `grad_rent` SOL. */
export function exitCurveIx(
  a: QuoteCurveArgs & {
    user: PublicKey;
    tokensIn: bigint;
    minQuoteOut: bigint;
    userToken?: PublicKey;
    /**
     * Receives the quote; default: the user's ATA. Any wallet's account the user names, for when
     * their own is frozen. A program's vault or a frozen account is refused.
     */
    userQuote?: PublicKey;
  },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.user, true, true),
      meta(curveOf(a.mint, pid), true),
      meta(a.mint, true),
      meta(a.userToken ?? getAssociatedTokenAddressSync(a.mint, a.user, true), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(a.userQuote ?? getAssociatedTokenAddressSync(a.quoteMint, a.user, true, qtp), true),
      meta(gradRentPda(a.mint, pid), true),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
    ],
    data: ixData("exit_curve", u64le(a.tokensIn), u64le(a.minQuoteOut)),
  });
}

/** PERMISSIONLESS: shares a later loss or return. ATA(quote, fee vault) must exist. */
export function settleWoundDownIx(a: QuoteCurveArgs): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const curve = curveOf(a.mint, pid);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curve, true),
      meta(a.mint, true),
      meta(getAssociatedTokenAddressSync(a.mint, curve, true), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(feeVaultPda(pid), true),
      meta(feeVaultQuoteAta(a.quoteMint, qtp, pid), true),
      meta(gradRentPda(a.mint, pid), true),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
    ],
    data: ixData("settle_wound_down"),
  });
}
