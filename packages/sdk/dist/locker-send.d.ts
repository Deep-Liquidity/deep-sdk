import { PublicKey, type Connection, type TransactionInstruction } from "@solana/web3.js";
import { type LockView } from "./locker-words.js";
import { ACCEPT_NOTHING, type CreateLockArgs, type LockQuote, type LockSchedule } from "./locker.js";
/** Everything on one date, or released over time. */
export type LockKind = "date" | "vesting";
/** The least that must arrive. */
export type Minimum = bigint | typeof ACCEPT_NOTHING;
export type CreateArgs = Omit<CreateLockArgs, keyof LockSchedule | "hookAccounts" | "tokenProgram"> & {
    tokenProgram: PublicKey;
};
export declare function createIxs(connection: Connection, args: CreateArgs, kind: LockKind, s: LockSchedule, now: bigint): Promise<TransactionInstruction[]>;
/** What would leave the creator's account and what would arrive in the lock. Throws if it fails. */
export declare function quoteCreate(connection: Connection, args: Omit<CreateArgs, "minReceived">, kind: LockKind, s: LockSchedule, now: bigint): Promise<LockQuote>;
/** What a claim would take out of the lock and what would arrive. Throws if it fails. */
export declare function quoteClaim(connection: Connection, lock: LockView, now: bigint): Promise<LockQuote>;
/** Pays into the receiver's own token account (made if missing); after the end it also closes. */
export declare function claimIxs(connection: Connection, lock: LockView, now: bigint, minReceived: Minimum): Promise<TransactionInstruction[]>;
/**
 * The least that must arrive, as signed with a claim: what the quote showed. When nothing would
 * arrive, only someone who ticked the box for that may sign; null until then.
 */
export declare function claimMinimum(q: LockQuote, agreedToNothing: boolean): Minimum | null;
