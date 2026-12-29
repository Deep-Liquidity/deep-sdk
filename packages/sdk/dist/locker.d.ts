import { PublicKey, TransactionInstruction, type AccountMeta, type Connection } from "@solana/web3.js";
import { type HookTransfer } from "./transfer-hook.js";
/** The locker's program id (mainnet). */
export declare const DEEP_LOCKER_PROGRAM_ID: PublicKey;
/** True for a real program id. It was false before the launch, while the id was a placeholder. */
export declare const LOCKER_CONFIGURED: boolean;
/** The stand-in id spells "placeholder"; a real key never will. */
export declare function isPlaceholderId(id: string): boolean;
/** Flat fee per new lock: 0.144 SOL, no percentage. */
export declare const LOCK_FEE_LAMPORTS = 144000000n;
/**
 * Longest time a lock may still have to run when created or extended: 30 calendar years
 * (30 × 365 + 8 leap days).
 */
export declare const MAX_LOCK_SECONDS = 946771200n;
/** How long ago a vesting may have started when it is recorded: 2 years (731 days). */
export declare const MAX_START_AGE_SECONDS = 63158400n;
/** `Lock` account size, and the offsets for `memcmp` filters. */
export declare const LOCK_ACCOUNT_SIZE = 260;
export declare const LOCK_CREATOR_OFFSET = 12;
export declare const LOCK_BENEFICIARY_OFFSET = 44;
export declare const LOCK_MINT_OFFSET = 108;
/** LockerError codes (append-only in the program). */
export declare const LOCKER_ERRORS: {
    readonly Unauthorized: 6000;
    readonly ZeroAmount: 6001;
    readonly InvalidSchedule: 6002;
    /** No longer raised: freezable tokens are accepted (`lockRisks` warns about them). */
    readonly MintHasFreezeAuthority: 6003;
    readonly UnsupportedMintExtension: 6004;
    readonly BeneficiaryCannotSign: 6005;
    readonly AmountMismatch: 6006;
    readonly InvalidFeeVault: 6007;
    readonly InvalidMint: 6008;
    readonly NothingToClaim: 6009;
    readonly LockNotEnded: 6010;
    readonly VaultNotEmpty: 6011;
    readonly NotATimeLock: 6012;
    readonly CannotShorten: 6013;
    readonly NotTransferable: 6014;
    readonly LockChanged: 6015;
    readonly Overflow: 6016;
    readonly NonTransferableMint: 6017;
    readonly TokenStartsFrozen: 6018;
    readonly HookAccountsMissing: 6019;
    readonly VaultFrozen: 6020;
    readonly ReceivedTooLittle: 6021;
};
/**
 * A lock's address. `initialEndTs` is the end the lock was CREATED with, not the one an extension
 * gave it: it makes the address single-use, so one address is one lock forever.
 */
export declare function lockPda(creator: PublicKey, lockId: bigint, initialEndTs: bigint, programId?: PublicKey): PublicKey;
/** The lock's own token vault. */
export declare function lockVaultPda(lock: PublicKey, programId?: PublicKey): PublicKey;
export interface LockSchedule {
    startTs: bigint;
    cliffTs: bigint;
    endTs: bigint;
}
export declare function lockEndIsValid(endTs: bigint, now: bigint): boolean;
export declare function lockScheduleIsValid(s: LockSchedule, now: bigint): boolean;
/** 0 before the cliff, everything from the end on, linear and rounded down in between. */
export declare function lockVestedAmount(total: bigint, s: LockSchedule, now: bigint): bigint;
/**
 * What the beneficiary could take at once if a lock of `amount` were created `now`: show it before
 * signing and next to the lock. Above zero only for a vesting that starts in the past.
 */
export declare function lockClaimableAtCreation(amount: bigint, s: LockSchedule, now: bigint): bigint;
/**
 * What becomes free at once on the cliff date (everything, for a time lock). While the cliff is
 * ahead, show it: "{x}% is released at once on {cliff}".
 */
export declare function lockReleasedAtCliff(total: bigint, s: LockSchedule): bigint;
/**
 * What `claim` takes out of the vault at `now`; from the end on, the whole vault balance. Before
 * it never more than the vault holds: a token's issuer may have taken some. A token with a
 * transfer fee delivers less than this to the beneficiary. For wrapped SOL the program syncs the
 * vault first, so plain SOL sent to it can make the last claim pay more than `vaultBalance` read
 * before.
 */
export declare function lockClaimable(l: LockSchedule & {
    total: bigint;
    released: bigint;
}, vaultBalance: bigint, now: bigint): bigint;
/**
 * A power the token's issuer keeps over locked tokens. The locker accepts these tokens, so a
 * page must show every entry BEFORE the user signs, and next to any lock badge.
 */
export type LockRisk = 
/** The issuer can freeze the vault: no claim until it is unfrozen. */
{
    code: "freeze";
    authority: PublicKey;
}
/** The issuer can take or burn the locked tokens at any time. The lock does not protect them. */
 | {
    code: "take";
    authority: PublicKey;
}
/**
 * Transfers cost a fee: once on the way in, once on the way out. `bps` and `maximumFee` are the
 * higher of the current and the scheduled value. With an `authority` they can still go up.
 */
 | {
    code: "fee";
    authority: PublicKey | null;
    bps: number;
    maximumFee: bigint;
}
/** The issuer can stop all transfers of the token, claims included. */
 | {
    code: "pause";
    authority: PublicKey | null;
    paused: boolean;
}
/** Transfers run a program outside DEEP that can refuse them. `program` null: none set yet. */
 | {
    code: "hook";
    authority: PublicKey | null;
    program: PublicKey | null;
}
/** More of the token can be made at any time: the locked share of the supply can shrink. */
 | {
    code: "mint";
    authority: PublicKey;
}
/**
 * The issuer can change the amount wallets display (interest-bearing or scaled amount). The
 * number of base units in the lock does not change.
 */
 | {
    code: "display";
    authority: PublicKey;
};
/** Why `create_lock` would refuse the token (names from LOCKER_ERRORS). */
export type LockRefusal = "InvalidMint" | "NonTransferableMint" | "TokenStartsFrozen" | "UnsupportedMintExtension";
/** A mint account as read from chain (`AccountInfo` fits). */
export interface MintAccountData {
    owner: PublicKey;
    data: Uint8Array;
}
/**
 * Every power the issuer of `mint` keeps over locked tokens, from the mint account's data alone.
 * Empty: none. Throws when the account is not a mint, so a failed read never looks harmless.
 *
 * DeepSwap's own authority is no "mint" risk: it makes LP tokens only for liquidity paid in.
 */
export declare function lockRisks(mint: MintAccountData): LockRisk[];
/** Why the locker would refuse this token, or null when it can be locked. */
export declare function lockRefusal(mint: MintAccountData): LockRefusal | null;
export interface CreateLockArgs extends LockSchedule {
    /** Signs, owns the tokens, pays the fee and the rent (which returns to it). */
    creator: PublicKey;
    beneficiary: PublicKey;
    mint: PublicKey;
    creatorToken: PublicKey;
    /** The mint's token program (default SPL Token). LP mints use SPL Token. */
    tokenProgram?: PublicKey;
    lockId: bigint;
    /** Leaves the creator's account; with a transfer fee the lock holds less (`Lock.total`). */
    amount: bigint;
    /**
     * The least that must arrive in the vault: `quoteLockReceived` of the simulation the user was
     * shown. If the issuer raises the transfer fee before the transaction lands, it is refused.
     */
    minReceived: bigint;
    /** Whether the beneficiary may hand the lock over later. Cannot be changed. */
    transferable: boolean;
    /**
     * Only for a token with a "hook" risk: `await resolveTransferHookAccounts(connection,
     * [createLockTransfer(args)])` (transfer-hook.ts).
     */
    hookAccounts?: AccountMeta[];
}
/**
 * The transfer `create_lock` makes, to resolve a transfer hook's accounts. The vault does not
 * exist yet, so its token-account data is given for hooks that read the destination.
 */
export declare function createLockTransfer(a: Pick<CreateLockArgs, "creator" | "mint" | "creatorToken" | "lockId" | "amount" | "endTs">, programId?: PublicKey): HookTransfer;
/** The transfer `claim` makes; `amount` = `lockClaimable(...)`. */
export declare function claimLockTransfer(l: Pick<LockRef, "address" | "mint">, destination: PublicKey, amount: bigint, programId?: PublicKey): HookTransfer;
export declare function createLockIx(a: CreateLockArgs, programId?: PublicKey): TransactionInstruction;
/** A time lock: nothing until `unlockTs`, then everything. */
export declare function createTimeLockIx(a: Omit<CreateLockArgs, keyof LockSchedule> & {
    now: bigint;
    unlockTs: bigint;
}, programId?: PublicKey): TransactionInstruction;
/** What the claim, close and hand-over instructions need of a lock. */
export type LockRef = Pick<LockAccount, "creator" | "beneficiary" | "mint" | "tokenProgram"> & {
    address: PublicKey;
};
/**
 * In place of a `minReceived`: the claim goes through even when nothing arrives, and still uses up
 * what is due. Never sign it without the user's clear yes.
 */
export declare const ACCEPT_NOTHING = "accept-nothing";
/**
 * Beneficiary: pays what is released into `destination` (a token account it owns), or fails when
 * less than `minReceived` would arrive. `minReceived` is `quoteLockReceived(...).received` of the
 * simulation the user was shown; 0n throws. `ACCEPT_NOTHING` is for the simulation itself, and for
 * a user who agreed to empty a lock whose token now takes everything as its fee. `hookAccounts`
 * only for a token with a "hook" risk: resolve them for `claimLockTransfer(...)`.
 */
export declare function claimLockIx(l: LockRef, destination: PublicKey, minReceived: bigint | typeof ACCEPT_NOTHING, programId?: PublicKey, hookAccounts?: AccountMeta[]): TransactionInstruction;
/** Anyone, after the end and once the vault is empty: returns the rent to the creator. */
export declare function closeLockIx(l: LockRef, programId?: PublicKey): TransactionInstruction;
/** The last claim: drains the vault and closes both accounts in one transaction. */
export declare function finalClaimLockIxs(l: LockRef, destination: PublicKey, minReceived: bigint | typeof ACCEPT_NOTHING, programId?: PublicKey, hookAccounts?: AccountMeta[]): TransactionInstruction[];
/** Beneficiary of a time lock: a later end, never an earlier one. */
export declare function extendLockIx(l: Pick<LockRef, "address" | "beneficiary">, newEndTs: bigint, programId?: PublicKey): TransactionInstruction;
/** Beneficiary of a transferable lock, step 1. `null` cancels a proposal. */
export declare function proposeLockBeneficiaryIx(l: Pick<LockRef, "address" | "beneficiary">, newBeneficiary: PublicKey | null, programId?: PublicKey): TransactionInstruction;
/**
 * Step 2, signed by the new wallet. `seen` is the lock and its vault balance as they were shown to
 * that person: if it was claimed from or extended since, or its issuer took tokens out, the
 * program refuses. A higher balance is accepted.
 */
export declare function acceptLockBeneficiaryIx(lock: PublicKey, newBeneficiary: PublicKey, seen: Pick<LockAccount, "endTs" | "released"> & {
    vaultBalance: bigint;
}, programId?: PublicKey): TransactionInstruction;
/**
 * For a holder-rewards snapshot of `mint`: a token account that is a lock's vault counts as
 * held by that lock's beneficiary. `ownerData` holds the account data of every owner that is
 * an account of the deep-locker program (the caller checked the owning program). A holding is
 * only moved when the owner decodes as a `Lock` of this mint AND the token account is that
 * lock's own vault; anything else is returned unchanged, so it stays excluded as before.
 *
 * The beneficiary still has to pass the snapshot's own rules (a wallet that can sign, the
 * minimum holding): nothing is ever credited to an address nobody can sign for.
 */
export declare function lockedHoldingOwners<T extends {
    tokenAccount: string;
    owner: string;
}>(holdings: readonly T[], mint: PublicKey, ownerData: ReadonlyMap<string, Uint8Array | null | undefined>, programId?: PublicKey): {
    holdings: T[];
    moved: Map<string, string>;
};
/** The balance in a token account's data; 0 when the account does not exist. */
export declare function tokenAccountBalance(data: Uint8Array | null | undefined): bigint;
export interface LockQuote {
    /** What arrives. Show it, and sign with it as `minReceived`. */
    received: bigint;
    /**
     * What is sent. It is more than `received` when the token takes a transfer fee: warn when the gap
     * is large.
     */
    expected: bigint;
}
/**
 * Simulates `instructions` and returns what leaves `from` and what arrives in `to`: the creator's
 * account and the vault for a new lock (built with `minReceived: 0n`), the vault and the
 * destination for a claim (built with `ACCEPT_NOTHING`). Throws when the simulation fails.
 */
export declare function quoteLockReceived(connection: Connection, payer: PublicKey, instructions: TransactionInstruction[], from: PublicKey, to: PublicKey): Promise<LockQuote>;
export interface LockAccount extends LockSchedule {
    version: number;
    bump: number;
    vaultBump: number;
    transferable: boolean;
    creator: PublicKey;
    beneficiary: PublicKey;
    /** null: no hand-over proposed. */
    pendingBeneficiary: PublicKey | null;
    mint: PublicKey;
    tokenProgram: PublicKey;
    lockId: bigint;
    /** What the vault received at creation. */
    total: bigint;
    /** What claims really paid out of the vault, at most `total`. */
    released: bigint;
    createdAt: bigint;
    /** The end it was created with; part of the address (`lockPda`). */
    initialEndTs: bigint;
    /**
     * Since when the tokens were held without a break: `createdAt`, or later when the lock was
     * extended after it had ended. Show "Locked since" from this, never from `createdAt`.
     */
    lockedSince: bigint;
}
export declare const isTimeLock: (l: Pick<LockSchedule, "cliffTs" | "endTs">) => boolean;
export declare function decodeLock(data: Uint8Array): LockAccount;
type FieldType = "key" | "u64" | "i64" | "bool";
declare const EVENT_FIELDS: {
    readonly LockCreated: {
        readonly lock: "key";
        readonly creator: "key";
        readonly beneficiary: "key";
        readonly mint: "key";
        readonly amount: "u64";
        readonly startTs: "i64";
        readonly cliffTs: "i64";
        readonly endTs: "i64";
        readonly transferable: "bool";
        readonly feeLamports: "u64";
        readonly claimableNow: "u64";
        readonly releasedAtCliff: "u64";
    };
    readonly LockClaimed: {
        readonly lock: "key";
        readonly beneficiary: "key";
        readonly mint: "key";
        readonly amount: "u64";
        readonly released: "u64";
        readonly total: "u64";
    };
    readonly LockClosed: {
        readonly lock: "key";
        readonly creator: "key";
        readonly beneficiary: "key";
        readonly mint: "key";
    };
    readonly LockExtended: {
        readonly lock: "key";
        readonly oldEndTs: "i64";
        readonly newEndTs: "i64";
        readonly lockedSince: "i64";
    };
    readonly BeneficiaryProposed: {
        readonly lock: "key";
        readonly beneficiary: "key";
        readonly newBeneficiary: "key";
    };
    readonly BeneficiaryChanged: {
        readonly lock: "key";
        readonly oldBeneficiary: "key";
        readonly newBeneficiary: "key";
    };
};
type FieldValue = {
    key: PublicKey;
    u64: bigint;
    i64: bigint;
    bool: boolean;
};
type EventFields = typeof EVENT_FIELDS;
type EventData<N extends keyof EventFields> = {
    -readonly [F in keyof EventFields[N]]: EventFields[N][F] extends FieldType ? FieldValue[EventFields[N][F]] : never;
};
export type LockerEvent = {
    [N in keyof EventFields]: {
        name: N;
        data: EventData<N>;
    };
}[keyof EventFields];
/**
 * Decodes the bytes of one `Program data:` line; null when it is not a deep-locker event. The
 * caller must first check that deep-locker itself wrote the line (see tx-frames.ts).
 */
export declare function decodeLockerEvent(data: Uint8Array): LockerEvent | null;
export {};
