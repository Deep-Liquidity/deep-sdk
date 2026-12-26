/**
 * Check a transaction a wallet signed against the one the app built, before the app
 * broadcasts it itself (sign-only wallets, phone wallets).
 *
 * Wallets legitimately rewrite a transaction before signing it: they set their own priority
 * fee / compute limit (OKX, Solflare, Backpack), append guard assertions (Phantom adds
 * Lighthouse instructions), swap in a newer recent blockhash, or return extra empty signature
 * slots (OKX). A byte-for-byte check refuses all of those, so real trades were blocked. This
 * check is semantic instead: every instruction the app built must still be there, in order,
 * unchanged, and the only additions allowed are the programs in `WALLET_ADDED_PROGRAMS`. The
 * fee payer and the set of signers must not change. Anything else is refused and nothing is
 * sent, with a compact list of what changed for the console.
 */
import { Transaction, VersionedTransaction, type AddressLookupTableAccount } from "@solana/web3.js";
/**
 * The ONLY programs a wallet may add instructions for. Keep this list short and explain every
 * entry; any other added instruction refuses the transaction.
 */
export declare const WALLET_ADDED_PROGRAMS: Readonly<Record<string, string>>;
/** Priority fee a wallet may set on its own, unless the app's own was already higher: 0.01 SOL. */
export declare const MAX_WALLET_PRIORITY_LAMPORTS = 10000000n;
interface IxView {
    programId: string;
    keys: {
        pubkey: string;
        isSigner: boolean;
        isWritable: boolean;
    }[];
    data: Uint8Array;
}
/** What the app built, captured before the wallet sees (and may mutate) the transaction. */
export interface TxSnapshot {
    payer: string;
    blockhash: string;
    signers: string[];
    /** The app's instructions without its compute-budget ones (a wallet may replace those). */
    ixs: IxView[];
    priorityLamports: bigint;
}
export interface SignedTxCheck {
    ok: boolean;
    /** One short line per difference that is not allowed ("added ix #3 <program>", ...). */
    problems: string[];
    /** Allowed additions, for the console ("ComputeBudget price 50000", "Lighthouse"). */
    allowed: string[];
    blockhashChanged: boolean;
    /** The bytes to broadcast: exactly what the wallet signed, one signature per required signer. */
    raw?: Uint8Array;
}
/** Capture what the app built. Call BEFORE handing the transaction to the wallet. */
export declare function snapshotTx(tx: Transaction | VersionedTransaction, lookupTables?: AddressLookupTableAccount[]): TxSnapshot;
/**
 * Compare what the wallet signed with the snapshot of what the app built. `ok` only when the
 * fee payer and signers are unchanged, every app instruction is present in order and
 * unchanged, and every added instruction belongs to `WALLET_ADDED_PROGRAMS` within its limits.
 */
export declare function checkSignedTx(expected: TxSnapshot, signed: Transaction | VersionedTransaction, lookupTables?: AddressLookupTableAccount[]): SignedTxCheck;
export {};
