/**
 * deep-amm (DeepSwap) `SwapEvent` decoding for the indexer. Layout matches
 * programs/deep-amm/src/states/events.rs (unchanged from upstream cp-swap).
 *
 * Only swaps in deep-curve's own graduation pools are DEEP markets: anyone can open
 * other pools for the same pair at any price (docs/KNOWN_ISSUES.md DA-4), so callers
 * filter with `isGraduationPool` before storing anything.
 */
import { PublicKey } from "@solana/web3.js";
import { discriminator } from "./constants.js";
import { DEEP_AMM_FEES } from "./deep-amm.js";
import type { PoolSwapEvent } from "./events.js";
import { pairQuoteMint } from "./quotes.js";
import { CPMM_FEE_DENOMINATOR, DEEP_AMM_PROGRAM_ID, NATIVE_MINT } from "./raydium-cpmm.js";

/** Raw deep-amm SwapEvent fields. */
export interface AmmSwapEventRaw {
  poolId: PublicKey;
  /** input vault minus accrued protocol/fund/creator fees, before the swap */
  inputVaultBefore: bigint;
  outputVaultBefore: bigint;
  /** amounts without token-2022 transfer fees */
  inputAmount: bigint;
  outputAmount: bigint;
  inputTransferFee: bigint;
  outputTransferFee: bigint;
  baseInput: boolean;
  inputMint: PublicKey;
  outputMint: PublicKey;
  tradeFee: bigint;
  creatorFee: bigint;
  creatorFeeOnInput: boolean;
}

const SWAP_EVENT_DISC = discriminator("event", "SwapEvent");
const SWAP_EVENT_SIZE = 32 + 8 * 6 + 1 + 32 + 32 + 8 + 8 + 1;

export function decodeAmmSwapEvent(data: Uint8Array): AmmSwapEventRaw | null {
  if (data.length < 8 + SWAP_EVENT_SIZE) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== SWAP_EVENT_DISC[i]) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8;
  const pk = () => {
    const k = new PublicKey(data.slice(o, o + 32));
    o += 32;
    return k;
  };
  const u64 = () => {
    const x = v.getBigUint64(o, true);
    o += 8;
    return x;
  };
  const bool = () => {
    const b = data[o++];
    if (b !== 0 && b !== 1) throw new RangeError("invalid bool");
    return b === 1;
  };
  return {
    poolId: pk(),
    inputVaultBefore: u64(),
    outputVaultBefore: u64(),
    inputAmount: u64(),
    outputAmount: u64(),
    inputTransferFee: u64(),
    outputTransferFee: u64(),
    baseInput: bool(),
    inputMint: pk(),
    outputMint: pk(),
    tradeFee: u64(),
    creatorFee: u64(),
    creatorFeeOnInput: bool(),
  };
}

/**
 * Raw deep-amm `SwapFeesV1` fields (DEEP V1). Emitted right after the `SwapEvent` of every
 * swap of a V1 pool (fee model 1), with the exact fee parts of that swap. All three amounts
 * are in `quoteMint`: the input token of a buy, the output token of a sell.
 */
export interface AmmSwapFeesV1Raw {
  poolId: PublicKey;
  /** True: quote token in, the fee came off the input. False: quote token out, the fee came
   * off the output and `SwapEvent.outputAmount` is already net of it. */
  isBuy: boolean;
  quoteMint: PublicKey;
  /** Stays in the pool as reserve. */
  lpFee: bigint;
  /** DEEP's part, accrued as protocol fee on the quote side. */
  protocolFee: bigint;
  /** The reward recipient's part, accrued as creator fee on the quote side (0 for Standard). */
  rewardFee: bigint;
  /** 0 Standard, 1 Creator, 2 Holder. */
  rewardModel: number;
}

const SWAP_FEES_V1_DISC = discriminator("event", "SwapFeesV1");
const SWAP_FEES_V1_SIZE = 32 + 1 + 32 + 8 * 3 + 1;

/** Null when `data` is not a SwapFeesV1 event; throws RangeError on an invalid bool. */
export function decodeAmmSwapFeesV1(data: Uint8Array): AmmSwapFeesV1Raw | null {
  if (data.length < 8 + SWAP_FEES_V1_SIZE) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== SWAP_FEES_V1_DISC[i]) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const isBuy = data[40];
  if (isBuy !== 0 && isBuy !== 1) throw new RangeError("invalid bool");
  return {
    poolId: new PublicKey(data.slice(8, 40)),
    isBuy: isBuy === 1,
    quoteMint: new PublicKey(data.slice(41, 73)),
    lpFee: v.getBigUint64(73, true),
    protocolFee: v.getBigUint64(81, true),
    rewardFee: v.getBigUint64(89, true),
    rewardModel: data[97]!,
  };
}

/**
 * deep-amm `ReferralFee` (docs/REFERRALS.md): a V1 swap paid its approved referrer a share of
 * DEEP's protocol fee, out of the pool's quote vault. Emitted by the swap's own invocation,
 * after its transfers. `protocolFee` is DEEP's WHOLE fee (what `SwapFeesV1.protocolFee` says);
 * `protocolFee - amount` stayed DEEP's.
 */
export interface AmmReferralFeeRaw {
  poolId: PublicKey;
  referrer: PublicKey;
  trader: PublicKey;
  quoteMint: PublicKey;
  isBuy: boolean;
  protocolFee: bigint;
  amount: bigint;
}

const REFERRAL_FEE_DISC = discriminator("event", "ReferralFee");
const REFERRAL_FEE_SIZE = 32 * 4 + 1 + 8 + 8;

/** Null when `data` is not a deep-amm ReferralFee event; throws RangeError on an invalid bool. */
export function decodeAmmReferralFee(data: Uint8Array): AmmReferralFeeRaw | null {
  if (data.length < 8 + REFERRAL_FEE_SIZE) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== REFERRAL_FEE_DISC[i]) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const isBuy = data[136];
  if (isBuy !== 0 && isBuy !== 1) throw new RangeError("invalid bool");
  return {
    poolId: new PublicKey(data.slice(8, 40)),
    referrer: new PublicKey(data.slice(40, 72)),
    trader: new PublicKey(data.slice(72, 104)),
    quoteMint: new PublicKey(data.slice(104, 136)),
    isBuy: isBuy === 1,
    protocolFee: v.getBigUint64(137, true),
    amount: v.getBigUint64(145, true),
  };
}

/** deep-amm `ReferralClaimed`: a referrer claimed (or closed) its vault of `mint`. */
export interface AmmReferralClaimedRaw {
  referrer: PublicKey;
  mint: PublicKey;
  amount: bigint;
}

/** deep-amm `ReferralApprovalChanged`: the admin approved or revoked a referral vault. */
export interface AmmReferralApprovalChangedRaw {
  referrer: PublicKey;
  mint: PublicKey;
  approved: boolean;
}

const REFERRAL_CLAIMED_DISC = discriminator("event", "ReferralClaimed");
const REFERRAL_APPROVAL_DISC = discriminator("event", "ReferralApprovalChanged");

export function decodeAmmReferralClaimed(data: Uint8Array): AmmReferralClaimedRaw | null {
  if (data.length < 8 + 72) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== REFERRAL_CLAIMED_DISC[i]) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    referrer: new PublicKey(data.slice(8, 40)),
    mint: new PublicKey(data.slice(40, 72)),
    amount: v.getBigUint64(72, true),
  };
}

/** Null when not that event; throws RangeError on an invalid bool. */
export function decodeAmmReferralApprovalChanged(
  data: Uint8Array,
): AmmReferralApprovalChangedRaw | null {
  if (data.length < 8 + 65) return null;
  for (let i = 0; i < 8; i++) if (data[i] !== REFERRAL_APPROVAL_DISC[i]) return null;
  const b = data[72];
  if (b !== 0 && b !== 1) throw new RangeError("invalid bool");
  return {
    referrer: new PublicKey(data.slice(8, 40)),
    mint: new PublicKey(data.slice(40, 72)),
    approved: b === 1,
  };
}

/**
 * True when `r` is the ReferralFee of the swap `e` with fees `fees`: same pool, same side and
 * quote mint, DEEP's whole fee as the swap reports it, and a share no larger than that fee.
 */
export function referralFeeMatch(
  e: AmmSwapEventRaw,
  fees: AmmSwapFeesV1Raw | undefined,
  r: AmmReferralFeeRaw,
): boolean {
  return (
    !!fees &&
    r.poolId.equals(e.poolId) &&
    r.isBuy === fees.isBuy &&
    r.quoteMint.equals(fees.quoteMint) &&
    r.protocolFee === fees.protocolFee &&
    r.amount > 0n &&
    r.amount <= fees.protocolFee
  );
}

/**
 * True when `fees` is the SwapFeesV1 of the swap `e`: same pool, same side, the quote mint on
 * the fee side, and the same amounts as the SwapEvent reports (for a V1 swap its `tradeFee`
 * is LP + protocol and its `creatorFee` the reward).
 */
export function swapFeesV1Match(e: AmmSwapEventRaw, fees: AmmSwapFeesV1Raw): boolean {
  return (
    fees.poolId.equals(e.poolId) &&
    fees.isBuy === e.creatorFeeOnInput &&
    fees.quoteMint.equals(fees.isBuy ? e.inputMint : e.outputMint) &&
    fees.lpFee + fees.protocolFee === e.tradeFee &&
    fees.rewardFee === e.creatorFee
  );
}

/**
 * The reserves right after a V1 swap, [input side, output side]: the DEEP and reward parts
 * leave the reserves on the QUOTE side (the input of a buy, the output of a sell), the LP
 * part stays. `SwapEvent.outputAmount` of a sell is already net of the whole fee.
 */
function reservesAfterV1(e: AmmSwapEventRaw, fees: AmmSwapFeesV1Raw): [bigint, bigint] {
  const accrued = fees.protocolFee + fees.rewardFee;
  return fees.isBuy
    ? [e.inputVaultBefore + e.inputAmount - accrued, e.outputVaultBefore - e.outputAmount]
    : [e.inputVaultBefore + e.inputAmount, e.outputVaultBefore - e.outputAmount - accrued];
}

/** [input side, output side] reserves after `e`; null when the payload is inconsistent. */
export function swapReservesAfter(
  e: AmmSwapEventRaw,
  rates: PoolSwapRates,
  feesV1?: AmmSwapFeesV1Raw | null,
): [bigint, bigint] | null {
  let after: [bigint, bigint];
  if (feesV1) {
    if (!swapFeesV1Match(e, feesV1)) return null;
    after = reservesAfterV1(e, feesV1);
  } else {
    const cut = (rate: bigint) => (e.tradeFee * rate) / CPMM_FEE_DENOMINATOR;
    after = [
      e.inputVaultBefore +
        e.inputAmount -
        cut(rates.protocolFeeRate) -
        cut(rates.fundFeeRate) -
        (e.creatorFeeOnInput ? e.creatorFee : 0n),
      e.outputVaultBefore - e.outputAmount - (e.creatorFeeOnInput ? 0n : e.creatorFee),
    ];
  }
  return after[0] < 0n || after[1] <= 0n ? null : after;
}

export interface PoolSwapRates {
  /** AmmConfig.protocol_fee_rate (share of the trade fee, per 1e6). */
  protocolFeeRate: bigint;
  /** AmmConfig.fund_fee_rate (share of the trade fee, per 1e6). */
  fundFeeRate: bigint;
}

/**
 * Turns a graduation-pool SwapEvent into a trade: side, amounts, and the pool's reserves right
 * after the swap. The side is decided by the pool's QUOTE (docs/MULTI_QUOTE.md): a buy pays
 * the quote in and gets the token out. The quote is, in order: the swap's
 * `SwapFeesV1.quoteMint` (set by the program on every V1 swap), `ctx.quoteMint` (the token's
 * indexed quote, when the caller knows it), else the approved quote among the two mints by
 * priority (SOL first, `pairQuoteMint`). The `sol*` fields of the result keep their names
 * and hold base units of that quote (lamports for a SOL pool); `quoteMint` says which, and is
 * absent on a SOL pool so SOL-pool events are unchanged.
 *
 * The protocol and fund slices of the trade fee leave the pool's reserves (same floor
 * rounding as the program), so they're subtracted from the input side; the LP share stays.
 * The creator fee (charged on top of the trade fee, on the input or the output side) leaves
 * the reserves too and is reported separately. For a sell with the creator fee on the quote
 * output, `solAmount` is what the trader received, i.e. already net of that fee. Returns null
 * for pairs without an approved quote.
 *
 * DEEP V1 pools: pass the swap's `SwapFeesV1` as `feesV1` (`parseAmmSwapEventsWithSource`
 * pairs them). Then `rates` is not used: every fee of a V1 swap is in the quote, on a sell
 * `solAmount` is net of the whole fee, `tradeFee` is the LP + DEEP parts, `protocolFee` is
 * DEEP's exact part, `fundFee` is 0, `creatorFee` is the reward part, and the DEEP and reward
 * parts leave the quote reserves in both directions. Returns null when `feesV1` does not
 * belong to `e`. Without `feesV1` the legacy arithmetic applies unchanged, which is WRONG for a
 * V1 swap: always pass it when the transaction has one.
 */
export function toPoolSwap(
  e: AmmSwapEventRaw,
  ctx: { trader: string; timestamp: bigint; quoteMint?: PublicKey },
  rates: PoolSwapRates = DEEP_AMM_FEES,
  feesV1?: AmmSwapFeesV1Raw | null,
): PoolSwapEvent | null {
  const quote = feesV1?.quoteMint ?? ctx.quoteMint ?? pairQuoteMint(e.inputMint, e.outputMint);
  if (!quote) return null;
  const quoteIn = e.inputMint.equals(quote);
  const quoteOut = e.outputMint.equals(quote);
  if (quoteIn === quoteOut) return null;
  const after = swapReservesAfter(e, rates, feesV1);
  if (!after) return null; // inconsistent payload: skip
  const [inputAfter, outputAfter] = after;
  const quoteField = quote.equals(NATIVE_MINT) ? {} : { quoteMint: quote.toBase58() };
  if (feesV1)
    return {
      name: "PoolSwap",
      pool: e.poolId.toBase58(),
      mint: (quoteIn ? e.outputMint : e.inputMint).toBase58(),
      trader: ctx.trader,
      isBuy: quoteIn,
      solAmount: quoteIn ? e.inputAmount : e.outputAmount,
      tokenAmount: quoteIn ? e.outputAmount : e.inputAmount,
      tradeFee: e.tradeFee,
      protocolFee: feesV1.protocolFee,
      fundFee: 0n,
      creatorFee: feesV1.rewardFee,
      // every part of a V1 swap is in the pool's quote, the unit of `solAmount`
      creatorFeeInSol: true,
      feeModel: 1,
      tradeFeeInSol: true,
      lpFee: feesV1.lpFee,
      rewardModel: feesV1.rewardModel,
      solReservesAfter: quoteIn ? inputAfter : outputAfter,
      tokenReservesAfter: quoteIn ? outputAfter : inputAfter,
      timestamp: ctx.timestamp,
      ...quoteField,
    };
  const cut = (rate: bigint) => (e.tradeFee * rate) / CPMM_FEE_DENOMINATOR;
  return {
    name: "PoolSwap",
    pool: e.poolId.toBase58(),
    mint: (quoteIn ? e.outputMint : e.inputMint).toBase58(),
    trader: ctx.trader,
    isBuy: quoteIn,
    solAmount: quoteIn ? e.inputAmount : e.outputAmount,
    tokenAmount: quoteIn ? e.outputAmount : e.inputAmount,
    tradeFee: e.tradeFee,
    protocolFee: cut(rates.protocolFeeRate) + cut(rates.fundFeeRate),
    fundFee: cut(rates.fundFeeRate),
    creatorFee: e.creatorFee,
    creatorFeeInSol: e.creatorFeeOnInput ? quoteIn : quoteOut,
    solReservesAfter: quoteIn ? inputAfter : outputAfter,
    tokenReservesAfter: quoteIn ? outputAfter : inputAfter,
    timestamp: ctx.timestamp,
    ...quoteField,
  };
}

function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Where a SwapEvent came from, to find the swap instruction's accounts. */
export interface AmmEventSource {
  /** Index of the top-level instruction the event happened under. */
  topLevel: number;
  /** null when deep-amm is that top-level instruction; otherwise the 0-based position of
   * this deep-amm invocation among deep-amm CPIs within that top-level instruction (the
   * order they appear in `meta.innerInstructions`). */
  cpi: number | null;
}

/** One swap found in a transaction's logs. */
export interface ParsedAmmSwap {
  event: AmmSwapEventRaw;
  source: AmmEventSource;
  /**
   * DEEP V1: the `SwapFeesV1` the same deep-amm invocation emitted right after `event`.
   * Present only for a swap of a V1 pool; pass it to `toPoolSwap` / `toPairSwap`.
   */
  feesV1?: AmmSwapFeesV1Raw;
  /**
   * The `ReferralFee` the same invocation emitted for this swap (docs/REFERRALS.md): DEEP's
   * fee of the swap is `feesV1.protocolFee - referral.amount`. Attached only when it belongs
   * to the swap (`referralFeeMatch`).
   */
  referral?: AmmReferralFeeRaw;
}

/**
 * SwapEvents emitted by `programId` itself, in log order, with the instruction that
 * emitted each. Tracks the invoke stack so `Program data:` lines from any other program
 * (spoofing) are ignored.
 *
 * DEEP V1: a swap of a V1 pool emits a `SwapFeesV1` right after its SwapEvent. It is attached
 * to that swap as `feesV1` only when it is the very next event of the SAME invocation and
 * belongs to it (`swapFeesV1Match`); a stray or mismatching one is dropped.
 */
export function parseAmmSwapEventsWithSource(
  logs: readonly string[],
  programId: PublicKey = DEEP_AMM_PROGRAM_ID,
): ParsedAmmSwap[] {
  const pid = programId.toBase58();
  /** `last`: the swap this invocation just emitted, still waiting for its SwapFeesV1. */
  const stack: {
    program: string;
    source: AmmEventSource;
    last: ParsedAmmSwap | null;
    /** The swap this invocation emitted: its ReferralFee comes after the swap's transfers. */
    swap: ParsedAmmSwap | null;
  }[] = [];
  const out: ParsedAmmSwap[] = [];
  let topLevel = -1;
  let cpiCount = 0;
  for (const line of logs) {
    const invoke = /^Program (\w+) invoke \[(\d+)\]$/.exec(line);
    if (invoke) {
      const depth = Number(invoke[2]);
      if (depth === 1) {
        topLevel++;
        cpiCount = 0;
      }
      const isAmm = invoke[1] === pid;
      const parent = stack[stack.length - 1];
      // The program invoking itself is its event self-CPI (Anchor `event-cpi`, the upgraded
      // programs): not a swap invocation, so it is neither counted as a deep-amm CPI nor
      // allowed to end the pairing of the invocation's SwapEvent with its SwapFeesV1.
      const selfCpi = isAmm && parent?.program === pid;
      // the two events of a V1 swap are emitted back to back, before any CPI
      if (parent && !selfCpi) parent.last = null;
      stack.push({
        program: invoke[1]!,
        source: selfCpi
          ? parent!.source
          : { topLevel, cpi: isAmm && depth > 1 ? cpiCount++ : null },
        last: null,
        swap: null,
      });
      continue;
    }
    if (/^Program \w+ (success|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    const top = stack[stack.length - 1];
    if (line.startsWith("Program data: ") && top?.program === pid) {
      const waiting = top.last;
      top.last = null;
      try {
        const bytes = base64ToBytes(line.slice("Program data: ".length).trim());
        const ev = decodeAmmSwapEvent(bytes);
        if (ev) {
          const swap: ParsedAmmSwap = { event: ev, source: top.source };
          out.push(swap);
          top.last = swap;
          top.swap = swap;
          continue;
        }
        const fees = waiting ? decodeAmmSwapFeesV1(bytes) : null;
        if (waiting && fees && swapFeesV1Match(waiting.event, fees)) waiting.feesV1 = fees;
        const referral = top.swap && !top.swap.referral ? decodeAmmReferralFee(bytes) : null;
        if (top.swap && referral && referralFeeMatch(top.swap.event, top.swap.feesV1, referral))
          top.swap.referral = referral;
      } catch {
        // malformed payload: skip, never crash the indexer
      }
    }
  }
  return out;
}

/** SwapEvents emitted by `programId` itself, in log order (see parseAmmSwapEventsWithSource). */
export function parseAmmSwapEvents(
  logs: readonly string[],
  programId: PublicKey = DEEP_AMM_PROGRAM_ID,
): AmmSwapEventRaw[] {
  return parseAmmSwapEventsWithSource(logs, programId).map((e) => e.event);
}

/** A deep-amm referral event that is not tied to a swap. */
export type AmmReferralEvent =
  | ({ name: "ReferralClaimed" } & AmmReferralClaimedRaw)
  | ({ name: "ReferralApprovalChanged" } & AmmReferralApprovalChangedRaw);

/**
 * `ReferralClaimed` and `ReferralApprovalChanged` events emitted by `programId` itself, in log
 * order (the invoke stack is tracked, so another program cannot spoof them). A swap's
 * `ReferralFee` is on its swap (`ParsedAmmSwap.referral`).
 */
export function parseAmmReferralEvents(
  logs: readonly string[],
  programId: PublicKey = DEEP_AMM_PROGRAM_ID,
): AmmReferralEvent[] {
  const pid = programId.toBase58();
  const stack: string[] = [];
  const out: AmmReferralEvent[] = [];
  for (const line of logs) {
    const invoke = /^Program (\w+) invoke \[(\d+)\]$/.exec(line);
    if (invoke) {
      stack.push(invoke[1]!);
      continue;
    }
    if (/^Program \w+ (success|failed)/.test(line)) {
      stack.pop();
      continue;
    }
    if (!line.startsWith("Program data: ") || stack[stack.length - 1] !== pid) continue;
    try {
      const bytes = base64ToBytes(line.slice("Program data: ".length).trim());
      const claimed = decodeAmmReferralClaimed(bytes);
      if (claimed) out.push({ name: "ReferralClaimed", ...claimed });
      const approval = claimed ? null : decodeAmmReferralApprovalChanged(bytes);
      if (approval) out.push({ name: "ReferralApprovalChanged", ...approval });
    } catch {
      // malformed payload: skip, never crash the indexer
    }
  }
  return out;
}
