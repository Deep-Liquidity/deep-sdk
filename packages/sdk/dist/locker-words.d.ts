/**
 * A lock as every screen of DEEP says it (web app and phone app): what is held and due now, what the
 * token's issuer can still do, and the locker's own errors (docs/LOCKER.md fixes the words).
 */
import { type LockAccount, type LockRefusal, type LockRisk } from "./locker.js";
/** Without the account's bookkeeping (version and bumps), which no screen shows. */
export interface LockView extends Omit<LockAccount, "version" | "bump" | "vaultBump"> {
    address: string;
    /** What its vault holds. */
    vault: bigint;
}
export type LockPhase = "waiting" | "releasing" | "ended";
export declare function lockNow(l: LockView, now: bigint): {
    phase: LockPhase;
    claimable: bigint;
    vested: bigint;
    /** Still held back by the schedule. */
    locked: bigint;
};
/** What the mint account says about locking it (chain.ts `useMintPowers`). */
export interface MintPowers {
    risks: LockRisk[];
    refusal: LockRefusal | null;
}
export interface LockWarning {
    id: string;
    /**
     * "block": this token cannot be locked. "take": the issuer can remove what is locked, which
     * needs its own yes. "warn": read before signing. "note": good to know.
     */
    level: "block" | "take" | "warn" | "note";
    text: string;
}
/** Everything to read before signing, and next to a lock: refusals, then `take`, then the rest. */
export declare function lockWarnings(p: MintPowers, symbol: string): LockWarning[];
export declare const issuerCanTake: (p: MintPowers) => boolean;
export declare const LOCKER_ERROR_WORDS: Record<number, string>;
/** The trust that is left, in the words docs/LOCKER.md fixes for it. */
export declare const UPGRADE_NOTE = "DEEP can change this program. 2 of 3 signers must approve a change, and it then waits 48 hours before it takes effect. A changed program could change what happens to existing locks.";
/** Said on the lists, before signing and on "How locks work" until an outside audit exists. */
export declare const AUDIT_NOTE = "The locker has not been audited.";
/** An LP token has no issuer powers of its own; the tokens in its pool may. */
export declare const LP_NOTE = "The lock covers the LP, not the tokens in the pool: what their issuers can do, they can still do to the pool.";
