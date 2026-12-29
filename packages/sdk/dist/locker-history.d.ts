import { type RpcTransaction } from "./tx-frames.js";
export type LockAct = 
/**
 * `amount`: what the lock received. `claimableNow`: what could be claimed at once (a vesting that
 * started in the past); null when the node has no block time. `releasedAtCliff`: what comes free
 * at once on the cliff date (everything, for a time lock).
 */
{
    name: "created";
    mint: string;
    amount: bigint;
    endTs: bigint;
    claimableNow: bigint | null;
    releasedAtCliff: bigint;
}
/** `amount`: what left the lock's account; null when the node did not record the transfer. */
 | {
    name: "claimed";
    mint: string;
    amount: bigint | null;
}
/**
 * `lockedSince`: since when the tokens were held without a break after it. It depends on the end
 * before, which the instruction doesn't name: null from `lockActs`, see `lockTerm`.
 */
 | {
    name: "extended";
    endTs: bigint;
    lockedSince: bigint | null;
}
/** `to` null: the offer was taken back. */
 | {
    name: "offered";
    to: string | null;
} | {
    name: "handed";
    to: string;
} | {
    name: "closed";
    mint: string;
};
/** The locks one successful transaction did something to, each once. */
export declare function locksIn(tx: RpcTransaction): string[];
/** What one successful transaction did to `lock`, in order. */
export declare function lockActs(tx: RpcTransaction, lock: string): LockAct[];
/** A lock's end, and since when it held its tokens without a break (null: not known). */
export interface LockTerm {
    endTs: bigint;
    lockedSince: bigint | null;
}
/**
 * The term after `act`, at block time `at` (seconds). The program's own rule: extending a lock that
 * had already ended starts it anew, because the tokens were free in between.
 */
export declare function lockTerm(before: LockTerm | null, act: LockAct, at: number | null): LockTerm | null;
/** Claims the lock account counts but the list does not show, base units (0: none missing). */
export declare function unlisted(acts: readonly LockAct[], released: bigint): bigint;
