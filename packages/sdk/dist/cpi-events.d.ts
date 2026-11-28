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
import { type AmmEventSource, type AmmReferralEvent, type ParsedAmmSwap } from "./amm-events.js";
import { type DeepEvent, type FeeEvent } from "./events.js";
import { type RpcTransaction, type TxFrame } from "./tx-frames.js";
/** `sha256("anchor:event")[..8]`, little-endian: the first 8 bytes of every event self-CPI. */
export declare const EVENT_IX_TAG_LE: Uint8Array;
/** True for an instruction of `pid` whose data starts with the event tag. */
export declare function isEventCpiData(data: Uint8Array): boolean;
/** An event self-CPI of `pid`: an inner instruction of the program carrying the tag. */
export declare function isEventCpiFrame(f: TxFrame, pid: string): boolean;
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
export declare function cpiEventPayloads(tx: RpcTransaction, programId: PublicKey, frames?: readonly TxFrame[]): CpiEventPayload[];
/** True when the transaction carries at least one CPI event of `programId`. */
export declare function hasCpiEvents(tx: RpcTransaction, programId: PublicKey): boolean;
/**
 * deep-curve events from the transaction's CPI events, numbered as `parseEventsFromLogs`
 * numbers them (the ordinal among the transaction's DeepEvents). Empty when the transaction
 * carries no CPI events (the programs before the upgrade).
 */
export declare function parseEventsFromInstructions(tx: RpcTransaction, programId?: PublicKey): {
    index: number;
    event: DeepEvent;
}[];
/** deep-curve fee/splitter events from the CPI events, in `parseFeeEventsFromLogs` order. */
export declare function parseFeeEventsFromInstructions(tx: RpcTransaction, programId?: PublicKey): FeeEvent[];
/**
 * CPI events first, the log copy only where the CPI channel has no event at that index. Both
 * lists are numbered the same way, so for a transaction of the upgraded programs the result
 * is the CPI list; a log-only transaction (before the upgrade) passes through unchanged.
 */
export declare function mergeIndexed<T>(cpi: readonly {
    index: number;
    event: T;
}[], log: readonly {
    index: number;
    event: T;
}[]): {
    index: number;
    event: T;
}[];
/**
 * DeepSwap swaps from the transaction's CPI events, grouped by the swap invocation that
 * emitted them, with the same `source`, `feesV1` and `referral` pairing as
 * `parseAmmSwapEventsWithSource`. Empty when the transaction carries no CPI events of the
 * program. Needs the node's stack heights (every node of the last years reports them); without
 * them the events cannot be grouped and the result is empty, so the caller falls back to the log.
 */
export declare function parseAmmSwapEventsFromInstructions(tx: RpcTransaction, programId?: PublicKey): ParsedAmmSwap[];
/** deep-amm `ReferralClaimed` / `ReferralApprovalChanged` from the CPI events, in order. */
export declare function parseAmmReferralEventsFromInstructions(tx: RpcTransaction, programId?: PublicKey): AmmReferralEvent[];
/** Execution order of two swaps by their source (top-level first, then CPI position). */
export declare function compareAmmSources(a: AmmEventSource, b: AmmEventSource): number;
/**
 * CPI swaps first, log swaps only for an invocation the CPI channel shows nothing of (keyed
 * by `source`), in execution order. A log-only transaction passes through unchanged.
 */
export declare function mergeAmmSwaps(cpi: readonly ParsedAmmSwap[], log: readonly ParsedAmmSwap[]): ParsedAmmSwap[];
