/**
 * Token and LP locks (deep-locker; docs/LOCKER.md), read by DEEP's indexer from the lock accounts
 * and the transactions of the program.
 *
 *   GET {DEEP_API}/v1/locks                    LockPage     open locks, filtered, sorted, paged
 *   GET {DEEP_API}/v1/locks/:address/history   LockHistory  what happened to one lock
 *   GET {DEEP_API}/v1/locks/:address           LockOne      one lock, open or closed
 *   GET {DEEP_API}/v1/locks/standing           LockStandings  what the locks of each mint hold back
 *
 * `open` is false until the locker program is on the cluster and its accounts have been read once:
 * the lists are then empty because there is nothing to list yet, not because nobody locked.
 * Amounts are base units as decimal strings, times are unix seconds of the cluster's clock.
 */
/** An open lock: its account and its vault's balance, both read at `slot`. */
export interface LockSummary {
    address: string;
    creator: string;
    /** The wallet that can claim. */
    beneficiary: string;
    /** The wallet it was offered to, until that wallet accepts. */
    pendingBeneficiary: string | null;
    mint: string;
    tokenProgram: string;
    lockId: string;
    /** What the lock received. */
    total: string;
    /** What claims paid out. */
    released: string;
    /** What its vault holds. What is still locked follows from this and the dates. */
    vault: string;
    transferable: boolean;
    createdAt: number;
    startTs: number;
    cliffTs: number;
    /** Equal to `cliffTs` when everything unlocks at once. */
    endTs: number;
    /** The end it was created with. It never changes and is part of the lock's address. */
    initialEndTs: number;
    /**
     * Since when the tokens were held without a break: `createdAt`, or later when the lock was
     * extended after it had ended. "Locked since" is this, never `createdAt`.
     */
    lockedSince: number;
    slot: number;
}
/** GET /v1/locks takes one of these at most, plus `sort`, `order`, `limit` and `cursor`. */
export type LockFilter = "mint" | "pool" | "creator" | "beneficiary" | "pending";
export declare const LOCK_SORTS: readonly ["end", "created"];
export type LockSort = (typeof LOCK_SORTS)[number];
export declare const MAX_LOCK_PAGE = 500;
export interface LockPage {
    open: boolean;
    /** Unix ms of the last time every lock was compared with the chain; null while not open. */
    asOf: number | null;
    locks: LockSummary[];
    /** Open locks that match, on all pages. */
    total: number;
    /** `cursor` of the next page; null on the last one. */
    next: string | null;
}
/** One thing a transaction did to a lock, from its instructions and token transfers. */
export type LockEvent = {
    signature: string;
    slot: number;
    /** Block time; null when the node has none. */
    at: number | null;
} & 
/**
 * `claimableNow`: what could be claimed at once (a vesting that started in the past; null when
 * the node has no block time). `releasedAtCliff`: what comes free at once on the cliff date.
 */
({
    name: "created";
    mint: string;
    amount: string;
    endTs: number;
    claimableNow: string | null;
    releasedAtCliff: string;
}
/** `amount` null: the node did not record the transfer. */
 | {
    name: "claimed";
    mint: string;
    amount: string | null;
}
/** `lockedSince` as in LockSummary, after this extension; null when it isn't known. */
 | {
    name: "extended";
    endTs: number;
    lockedSince: number | null;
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
});
export interface LockHistory {
    open: boolean;
    /** Newest first, back to the lock's creation. An address is one lock, never used again. */
    events: LockEvent[];
    /** Older ones exist than `limit` returned. */
    more: boolean;
}
/** GET /v1/locks/:address. `lock` null: DEEP's index never saw a lock at this address. */
export interface LockOne {
    open: boolean;
    lock: LockSummary | null;
    /** The chain had no account there any more at `lock.slot`: claimed out and closed. */
    closed: boolean;
}
/** GET /v1/locks/standing takes at most this many mints in `mints`. */
export declare const MAX_STANDING_MINTS = 200;
/**
 * What the open locks of one mint hold back right now (docs/LOCKER.md "Badge rules"): vault
 * balances minus what could be claimed, ended locks left out. Divide `locked` by the mint's
 * supply now (for LP: by the pool's own LP supply) for the share. Never market cap or value.
 */
export interface MintLockStanding {
    mint: string;
    /** Base units. */
    locked: string;
    /** Unix seconds: the earliest moment any of it is released. */
    next: number;
    /**
     * "until": one date (`next`) frees everything. "from": `next` is the first of several
     * releases. "now": some is being released already, until `next`.
     */
    when: "until" | "from" | "now";
    /** Unix seconds: the last date on which anything is still held. */
    end: number;
    /** Locks that still hold something back. */
    count: number;
    /**
     * True: a classic SPL token, whose issuer cannot take tokens out of a lock. False: a
     * Token-2022 mint, whose issuer may be able to take, freeze or tax them; a badge may then say
     * "locked" only after reading the mint (SDK `lockRisks`).
     */
    plain: boolean;
}
export interface LockStandings {
    open: boolean;
    /** Unix ms of the last time every lock was compared with the chain; null while not open. */
    asOf: number | null;
    /** Unix seconds the standings were worked out for. */
    now: number;
    /** Only mints with something held back; a mint that is missing has nothing locked. */
    standings: MintLockStanding[];
    /** Without `mints`: there are more open locks than one answer reads, so mints are missing. */
    partial: boolean;
}
