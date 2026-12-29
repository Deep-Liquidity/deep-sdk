/**
 * What the open locks of one mint hold back together, for the lock badge (docs/LOCKER.md "Badge
 * rules"). One implementation for the API and the app, so a list and a token page can never
 * disagree.
 *
 * Held back by one lock = its vault balance − what its receiver could claim at this moment.
 * What a vesting has already released can leave at any time and does not count; neither does
 * anything in a lock that has ended. Always from live vault balances, never from `total`.
 */
import { type LockSchedule } from "./locker.js";
export interface StandLock extends LockSchedule {
    total: bigint;
    released: bigint;
    /** What its vault holds. */
    vault: bigint;
    createdAt: bigint;
}
export interface LockStanding {
    /** Base units the schedules still hold back. */
    locked: bigint;
    /** The earliest moment any of it is released. */
    next: bigint;
    /**
     * "until": one date frees everything. "from": the first of several releases. "now": some is
     * being released already, until `next`.
     */
    when: "until" | "from" | "now";
    /** The last date on which anything is still held. */
    end: bigint;
    /** When the newest of them was made. */
    last: bigint;
    count: number;
}
/** What one lock still holds back at `now`; zero from its end on. */
export declare function lockHeldBack(l: StandLock, now: bigint): bigint;
/** Null when the schedules hold nothing back any more. */
export declare function lockStanding(locks: readonly StandLock[], now: bigint): LockStanding | null;
/** `part` of `whole` in basis points, rounded down; 0 without a whole. Capped at 100%. */
export declare function lockedBps(part: bigint, whole: bigint): number;
