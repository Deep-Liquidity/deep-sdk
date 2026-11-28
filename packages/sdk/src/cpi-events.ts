/**
 * DEEP events read from a transaction's INNER INSTRUCTIONS (Anchor's `event-cpi` channel).
 *
 * The upgraded programs emit every event twice: as the `Program data:` log line they always
 * wrote, and as a self-CPI, an instruction of the program itself whose data is
 * `EVENT_IX_TAG_LE ‖ sha256("event:<Name>")[..8] ‖ borsh(event)`, signed by the program's
 * `["__event_authority"]` PDA. The runtime records inner instructions in full, so this copy
 * survives the ~10 kB log cut (docs/KNOWN_ISSUES.md IX-1) that loses the log line.
 *
 * The rule for every reader: when a transaction carries CPI events of the program, they are
 * the record (complete, in order, numbered exactly as the log numbers them, because the
 * programs pair every `emit!` with its CPI in the same order); the log copy is only used to
 * fill a gap (`mergeIndexed`) and is otherwise the fallback for transactions of the programs
 * deployed before the upgrade, which have no CPI events. Nothing here changes how a
 * transaction without CPI events is read.
 *
 * Only a self-CPI can carry the tag: the program's dispatcher requires the event authority as
 * a signer, and only the program can sign for it. So an inner instruction of the program with
 * the tag is a genuine event, whatever invoked the program (a top-level instruction with the
 * tag fails, and failed transactions are never read).
 */
import { PublicKey } from "@solana/web3.js";
import {
  decodeAmmReferralApprovalChanged,
  decodeAmmReferralClaimed,
  decodeAmmReferralFee,
  decodeAmmSwapEvent,
  decodeAmmSwapFeesV1,
  referralFeeMatch,
  swapFeesV1Match,
  type AmmEventSource,
  type AmmReferralEvent,
  type ParsedAmmSwap,
} from "./amm-events.js";
import { DEEP_CURVE_PROGRAM_ID } from "./constants.js";
import { decodeEvent, decodeFeeEvent, type DeepEvent, type FeeEvent } from "./events.js";
import { DEEP_AMM_PROGRAM_ID } from "./raydium-cpmm.js";
import { txFrames, type RpcTransaction, type TxFrame } from "./tx-frames.js";

/** `sha256("anchor:event")[..8]`, little-endian: the first 8 bytes of every event self-CPI. */
export const EVENT_IX_TAG_LE: Uint8Array = Uint8Array.of(
  0xe4,
  0x45,
  0xa5,
  0x2e,
  0x51,
  0xcb,
  0x9a,
  0x1d,
);

/** True for an instruction of `pid` whose data starts with the event tag. */
export function isEventCpiData(data: Uint8Array): boolean {
  return data.length >= 8 && EVENT_IX_TAG_LE.every((b, i) => data[i] === b);
}

/** An event self-CPI of `pid`: an inner instruction of the program carrying the tag. */
export function isEventCpiFrame(f: TxFrame, pid: string): boolean {
  return f.programId === pid && f.depth !== 1 && isEventCpiData(f.data);
}

/** One CPI event of a program, with the frame it was emitted from. */
export interface CpiEventPayload {
  /** The event bytes: discriminator ‖ borsh. */
  payload: Uint8Array;
  /** The self-CPI frame. */
  frame: TxFrame;
  /** The program invocation that emitted it (the frame's parent), when the node reported it. */
  parent: TxFrame | null;
}

/**
 * The CPI events of `programId` in a transaction, in execution order, each with the program
 * invocation that emitted it. `frames` may be passed when the caller already has them.
 */
export function cpiEventPayloads(
  tx: RpcTransaction,
  programId: PublicKey,
  frames: readonly TxFrame[] = txFrames(tx),
): CpiEventPayload[] {
  const pid = programId.toBase58();
  const out: CpiEventPayload[] = [];
  for (const f of frames) {
    if (!isEventCpiFrame(f, pid)) continue;
    // the parent: the nearest earlier frame one level up whose subtree holds this frame
    let parent: TxFrame | null = null;
    if (f.descendantsKnown)
      for (let i = f.index - 1; i >= 0; i--) {
        const p = frames[i]!;
        if (p.top !== f.top) break;
        if (p.depth === f.depth - 1 && p.end > f.index) {
          parent = p;
          break;
        }
      }
    out.push({ payload: f.data.subarray(8), frame: f, parent });
  }
  return out;
}

/** True when the transaction carries at least one CPI event of `programId`. */
export function hasCpiEvents(tx: RpcTransaction, programId: PublicKey): boolean {
  const pid = programId.toBase58();
  return txFrames(tx).some((f) => isEventCpiFrame(f, pid));
}

const safe = <T>(fn: (b: Uint8Array) => T | null, b: Uint8Array): T | null => {
  try {
    return fn(b);
  } catch {
    return null; // malformed payload: the log parsers skip it too
  }
};

/**
 * deep-curve events from the transaction's CPI events, numbered as `parseEventsFromLogs`
 * numbers them (the ordinal among the transaction's DeepEvents). Empty when the transaction
 * carries no CPI events (the programs before the upgrade).
 */
export function parseEventsFromInstructions(
  tx: RpcTransaction,
  programId: PublicKey = DEEP_CURVE_PROGRAM_ID,
): { index: number; event: DeepEvent }[] {
  const out: { index: number; event: DeepEvent }[] = [];
  for (const { payload } of cpiEventPayloads(tx, programId)) {
    const event = safe(decodeEvent, payload);
    if (event) out.push({ index: out.length, event });
  }
  return out;
}

/** deep-curve fee/splitter events from the CPI events, in `parseFeeEventsFromLogs` order. */
export function parseFeeEventsFromInstructions(
  tx: RpcTransaction,
  programId: PublicKey = DEEP_CURVE_PROGRAM_ID,
): FeeEvent[] {
  const out: FeeEvent[] = [];
  for (const { payload } of cpiEventPayloads(tx, programId)) {
    const event = safe(decodeFeeEvent, payload);
    if (event) out.push(event);
  }
  return out;
}

/**
 * CPI events first, the log copy only where the CPI channel has no event at that index. Both
 * lists are numbered the same way, so for a transaction of the upgraded programs the result
 * is the CPI list; a log-only transaction (before the upgrade) passes through unchanged.
 */
export function mergeIndexed<T>(
  cpi: readonly { index: number; event: T }[],
  log: readonly { index: number; event: T }[],
): { index: number; event: T }[] {
  if (cpi.length === 0) return [...log];
  const seen = new Set(cpi.map((e) => e.index));
  const out = [...cpi];
  for (const e of log) if (!seen.has(e.index)) out.push(e);
  return out.sort((a, b) => a.index - b.index);
}

/**
 * The source of a deep-amm invocation frame, as `parseAmmSwapEventsWithSource` numbers it:
 * `cpi` counts the program's inner invocations under the same top-level instruction, event
 * self-CPIs excluded.
 */
function sourceOf(frame: TxFrame, frames: readonly TxFrame[], pid: string): AmmEventSource {
  if (frame.depth === 1) return { topLevel: frame.top, cpi: null };
  let cpi = 0;
  for (const f of frames) {
    if (f.index >= frame.index) break;
    if (f.top === frame.top && f.programId === pid && f.depth !== 1 && !isEventCpiData(f.data))
      cpi++;
  }
  return { topLevel: frame.top, cpi };
}

/**
 * DeepSwap swaps from the transaction's CPI events, grouped by the swap invocation that
 * emitted them, with the same `source`, `feesV1` and `referral` pairing as
 * `parseAmmSwapEventsWithSource`. Empty when the transaction carries no CPI events of the
 * program. Needs the node's stack heights (every node of the last years reports them); without
 * them the events cannot be grouped and the result is empty, so the caller falls back to the log.
 */
export function parseAmmSwapEventsFromInstructions(
  tx: RpcTransaction,
  programId: PublicKey = DEEP_AMM_PROGRAM_ID,
): ParsedAmmSwap[] {
  const pid = programId.toBase58();
  const frames = txFrames(tx);
  const events = cpiEventPayloads(tx, programId, frames);
  if (events.length === 0 || events.some((e) => !e.parent)) return [];
  const out: ParsedAmmSwap[] = [];
  /** Per invocation: its swap, and whether its SwapFeesV1 may still follow (the very next event). */
  const byParent = new Map<number, { swap: ParsedAmmSwap | null; waiting: boolean }>();
  for (const { payload, parent } of events) {
    const key = parent!.index;
    let inv = byParent.get(key);
    if (!inv) {
      inv = { swap: null, waiting: false };
      byParent.set(key, inv);
    }
    const waiting = inv.waiting;
    inv.waiting = false;
    const swap = safe(decodeAmmSwapEvent, payload);
    if (swap) {
      const parsed: ParsedAmmSwap = { event: swap, source: sourceOf(parent!, frames, pid) };
      out.push(parsed);
      inv.swap = parsed;
      inv.waiting = true;
      continue;
    }
    const fees = waiting && inv.swap ? safe(decodeAmmSwapFeesV1, payload) : null;
    if (fees && inv.swap && swapFeesV1Match(inv.swap.event, fees)) inv.swap.feesV1 = fees;
    const referral = inv.swap && !inv.swap.referral ? safe(decodeAmmReferralFee, payload) : null;
    if (inv.swap && referral && referralFeeMatch(inv.swap.event, inv.swap.feesV1, referral))
      inv.swap.referral = referral;
  }
  return out;
}

/** deep-amm `ReferralClaimed` / `ReferralApprovalChanged` from the CPI events, in order. */
export function parseAmmReferralEventsFromInstructions(
  tx: RpcTransaction,
  programId: PublicKey = DEEP_AMM_PROGRAM_ID,
): AmmReferralEvent[] {
  const out: AmmReferralEvent[] = [];
  for (const { payload } of cpiEventPayloads(tx, programId)) {
    const claimed = safe(decodeAmmReferralClaimed, payload);
    if (claimed) {
      out.push({ name: "ReferralClaimed", ...claimed });
      continue;
    }
    const approval = safe(decodeAmmReferralApprovalChanged, payload);
    if (approval) out.push({ name: "ReferralApprovalChanged", ...approval });
  }
  return out;
}

/** Execution order of two swaps by their source (top-level first, then CPI position). */
export function compareAmmSources(a: AmmEventSource, b: AmmEventSource): number {
  if (a.topLevel !== b.topLevel) return a.topLevel - b.topLevel;
  return (a.cpi ?? -1) - (b.cpi ?? -1);
}

/**
 * CPI swaps first, log swaps only for an invocation the CPI channel shows nothing of (keyed
 * by `source`), in execution order. A log-only transaction passes through unchanged.
 */
export function mergeAmmSwaps(
  cpi: readonly ParsedAmmSwap[],
  log: readonly ParsedAmmSwap[],
): ParsedAmmSwap[] {
  if (cpi.length === 0) return [...log];
  const key = (s: AmmEventSource) => `${s.topLevel}:${s.cpi ?? "top"}`;
  const seen = new Set(cpi.map((s) => key(s.source)));
  const out = [...cpi];
  for (const s of log) if (!seen.has(key(s.source))) out.push(s);
  return out.sort((a, b) => compareAmmSources(a.source, b.source));
}
