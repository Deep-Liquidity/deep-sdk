/** The locker has had no outside review: every surface that states lock facts says so. */
export declare const LOCKER_NOT_AUDITED = "The locker has not been audited.";
/** What a bot prints when the lock data could not be read. */
export declare const LOCKS_NOT_READ = "not read";
/** An index read older than this is not shown as the present state. */
export declare const LOCK_FACTS_MAX_AGE_MS: number;
/** Locks listed one by one at most (the soonest to end first). */
export declare const LOCK_FACTS_ROWS = 3;
export interface LockFactRow {
    address: string;
    /** Who made the lock. */
    creator: string;
    /** The wallet that can claim. */
    beneficiary: string;
    /** Base units its dates still hold back now. */
    held: bigint;
    /** One date frees everything (a time lock); false: it releases over time (a vesting). */
    timeLock: boolean;
    cliffTs: number;
    endTs: number;
}
export interface TokenLockFacts {
    mint: string;
    /** Base units the open locks hold back together. */
    locked: bigint;
    /** Unix seconds: the earliest moment any of it is released. */
    next: number;
    when: "until" | "from" | "now";
    /** Locks that still hold something back. */
    count: number;
    /** A classic SPL token: its issuer cannot take tokens out of a lock. */
    plain: boolean;
    /** Unix ms of the index's last full read of the chain. */
    asOf: number;
    /** The soonest-ending locks; null when the list was not asked for or could not be read. */
    rows: LockFactRow[] | null;
}
export type LockFactsRead = {
    state: "not_read";
}
/** Read, and no open lock holds anything back. */
 | {
    state: "none";
    asOf: number;
} | {
    state: "locked";
    facts: TokenLockFacts;
};
/**
 * GET /v1/locks/standing?mints=<mint> as facts. `open: false` (the index has not read the locks),
 * a body of another shape, another mint's entry or a read older than `maxAgeMs`: not read.
 */
export declare function parseLockStanding(body: unknown, mint: string, nowMs: number, maxAgeMs?: number): LockFactsRead;
/**
 * GET /v1/locks?mint=<mint>&sort=end as rows: the locks that still hold something back at
 * `nowSec`, soonest end first. Null when the answer cannot be used.
 */
export declare function parseLockRows(body: unknown, mint: string, nowSec: number, max?: number): LockFactRow[] | null;
export interface ReadLockFactsOptions {
    /** Also read the single locks (who made them, who receives). */
    rows?: boolean;
    timeoutMs?: number;
    fetchFn?: typeof fetch;
    /** Unix ms now (tests). */
    now?: () => number;
    maxAgeMs?: number;
}
/** A token's lock facts from the DEEP API. Never throws: every failure is "not read". */
export declare function readTokenLockFacts(apiUrl: string, mint: string, o?: ReadLockFactsOptions): Promise<LockFactsRead>;
/** "Jan 31, 2027 (UTC)": the dates of a lock are the cluster's clock, shown in UTC and saying so. */
export declare const lockDay: (unixSec: number) => string;
/** Basis points as a share: "36%" from 1% up (rounded down), "0.36%" below, never "0%". */
export declare function lockShareText(bps: number): string;
/**
 * The value after a "Locks" label: "36% of supply locked until Jan 31, 2027 (UTC)". Plain text
 * (escape it for HTML). Null: nothing is locked, so no line. `supply` is the mint's supply now, in base units;
 * without one no share can be stated and the line says so.
 */
export declare function lockFactLine(read: LockFactsRead, supply: bigint): string | null;
export interface LockRowWords {
    /** Base units of the token as text with its symbol: "1.2M PEED". */
    amount: (units: bigint) => string;
    /** An address, shortened. */
    short: (address: string) => string;
    /** The token's creator, to name a lock that pays the creator. */
    tokenCreator?: string | undefined;
}
/** One lock in words: "1.2M PEED locked until Jan 31, 2027 (UTC) · by AbCd…wxyz for the token's creator". */
export declare function lockRowLine(r: LockFactRow, nowSec: number, w: LockRowWords): string;
/** The single locks under the one line; empty when they were not read. */
export declare function lockRowLines(f: TokenLockFacts, nowSec: number, w: LockRowWords): string[];
