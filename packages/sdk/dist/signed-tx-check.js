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
import { ComputeBudgetProgram, PublicKey, Transaction, TransactionMessage, VersionedTransaction, } from "@solana/web3.js";
const COMPUTE_BUDGET = ComputeBudgetProgram.programId.toBase58();
/**
 * The ONLY programs a wallet may add instructions for. Keep this list short and explain every
 * entry; any other added instruction refuses the transaction.
 */
export const WALLET_ADDED_PROGRAMS = {
    // Compute budget: wallets set their own compute-unit limit and priority fee (OKX, Solflare,
    // Backpack, Phantom). Only the limit / price / heap / data-size kinds, and the total priority
    // fee is capped (see `maxPriorityLamports`), so a wallet cannot burn the user's SOL on fees.
    [COMPUTE_BUDGET]: "ComputeBudget",
    // Lighthouse (github.com/Jac0xb/lighthouse, verified executable on mainnet 2026-11-30):
    // Phantom's assertion instructions, which make the transaction fail if balances end up other
    // than the wallet simulated. They only check state; they move no funds.
    L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95: "Lighthouse",
    // SPL Memo v2 (verified executable on mainnet 2026-11-30): a note some wallets attach. It
    // moves no funds; any account it names must already sign (the signer check below).
    MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo",
};
/** Compute-budget instruction kinds a wallet may set (1 heap, 2 CU limit, 3 CU price, 4 data size). */
const ALLOWED_COMPUTE_BUDGET_KINDS = new Set([1, 2, 3, 4]);
/** Priority fee a wallet may set on its own, unless the app's own was already higher: 0.01 SOL. */
export const MAX_WALLET_PRIORITY_LAMPORTS = 10000000n;
const messageOf = (tx) => tx instanceof VersionedTransaction ? tx.message : tx.compileMessage();
function view(msg, lookupTables = []) {
    const decompiled = TransactionMessage.decompile(msg, {
        addressLookupTableAccounts: lookupTables,
    });
    const ixs = decompiled.instructions.map((ix) => ({
        programId: ix.programId.toBase58(),
        keys: ix.keys.map((k) => ({
            pubkey: k.pubkey.toBase58(),
            isSigner: k.isSigner,
            isWritable: k.isWritable,
        })),
        data: Uint8Array.from(ix.data),
    }));
    const signers = msg.staticAccountKeys
        .slice(0, msg.header.numRequiredSignatures)
        .map((k) => k.toBase58());
    return { payer: decompiled.payerKey.toBase58(), blockhash: msg.recentBlockhash, signers, ixs };
}
const u32 = (d, o) => BigInt(d[o] | (d[o + 1] << 8) | (d[o + 2] << 16)) + (BigInt(d[o + 3]) << 24n);
const u64 = (d, o) => u32(d, o) + (u32(d, o + 4) << 32n);
/** Priority fee in lamports the compute-budget instructions ask for (price × limit / 1e6). */
function priorityLamports(ixs) {
    let price = 0n;
    let limit = null;
    let others = 0n;
    for (const ix of ixs) {
        if (ix.programId !== COMPUTE_BUDGET) {
            others += 1n;
            continue;
        }
        if (ix.data[0] === 2 && ix.data.length >= 5)
            limit = u32(ix.data, 1);
        if (ix.data[0] === 3 && ix.data.length >= 9)
            price = u64(ix.data, 1);
    }
    // runtime default when no limit is set: 200k per instruction, at most 1.4M
    const cu = limit ?? (others * 200000n > 1400000n ? 1400000n : others * 200000n);
    return (price * cu + 999999n) / 1000000n;
}
/** Capture what the app built. Call BEFORE handing the transaction to the wallet. */
export function snapshotTx(tx, lookupTables) {
    const v = view(messageOf(tx), lookupTables);
    return {
        payer: v.payer,
        blockhash: v.blockhash,
        signers: v.signers,
        ixs: v.ixs.filter((ix) => ix.programId !== COMPUTE_BUDGET),
        priorityLamports: priorityLamports(v.ixs),
    };
}
const hex = (d) => Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("") +
    (d.length > 12 ? "…" : "");
const short = (k) => `${k.slice(0, 4)}…${k.slice(-4)}`;
const sameBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Why `got` differs from `want`, or null when it is the same instruction. */
function ixDiff(want, got) {
    if (want.programId !== got.programId)
        return `program ${short(want.programId)} -> ${short(got.programId)}`;
    if (!sameBytes(want.data, got.data))
        return `data ${hex(want.data)} -> ${hex(got.data)}`;
    if (want.keys.length !== got.keys.length)
        return `accounts ${want.keys.length} -> ${got.keys.length}`;
    for (let i = 0; i < want.keys.length; i++) {
        const w = want.keys[i];
        const g = got.keys[i];
        if (w.pubkey !== g.pubkey)
            return `account #${i} ${short(w.pubkey)} -> ${short(g.pubkey)}`;
        if (w.isSigner !== g.isSigner)
            return `account #${i} signer ${w.isSigner} -> ${g.isSigner}`;
        // a wallet's added instruction may make a shared account writable; never the reverse
        if (w.isWritable && !g.isWritable)
            return `account #${i} no longer writable`;
    }
    return null;
}
/** Wire bytes of `signed`: its message plus exactly one signature per required signer. */
function wireBytes(signed, msg, problems) {
    const required = msg.staticAccountKeys.slice(0, msg.header.numRequiredSignatures);
    const sigs = [];
    required.forEach((key, i) => {
        let sig;
        if (signed instanceof VersionedTransaction)
            sig = signed.signatures[i];
        else
            sig = signed.signatures.find((s) => s.publicKey.equals(key))?.signature;
        if (!sig || sig.length !== 64 || sig.every((b) => b === 0))
            problems.push(`missing signature for ${short(key.toBase58())}`);
        else
            sigs.push(Uint8Array.from(sig));
    });
    if (sigs.length !== required.length)
        return undefined;
    // extra empty slots (OKX) are dropped here: only the message's own signers are sent
    return new VersionedTransaction(msg, sigs).serialize();
}
/**
 * Compare what the wallet signed with the snapshot of what the app built. `ok` only when the
 * fee payer and signers are unchanged, every app instruction is present in order and
 * unchanged, and every added instruction belongs to `WALLET_ADDED_PROGRAMS` within its limits.
 */
export function checkSignedTx(expected, signed, lookupTables) {
    const problems = [];
    const allowed = [];
    let msg;
    let got;
    try {
        msg = messageOf(signed);
        got = view(msg, lookupTables);
    }
    catch (e) {
        return {
            ok: false,
            problems: [`unreadable signed transaction: ${e?.message ?? String(e)}`],
            allowed,
            blockhashChanged: false,
        };
    }
    if (got.payer !== expected.payer)
        problems.push(`fee payer ${short(expected.payer)} -> ${short(got.payer)}`);
    const want = new Set(expected.signers);
    const have = new Set(got.signers);
    for (const s of have)
        if (!want.has(s))
            problems.push(`added signer ${short(s)}`);
    for (const s of want)
        if (!have.has(s))
            problems.push(`removed signer ${short(s)}`);
    let next = 0;
    got.ixs.forEach((ix, i) => {
        const target = expected.ixs[next];
        if (target && ixDiff(target, ix) === null) {
            next += 1;
            return;
        }
        const name = WALLET_ADDED_PROGRAMS[ix.programId];
        if (name) {
            if (ix.programId === COMPUTE_BUDGET) {
                if (ix.keys.length || !ALLOWED_COMPUTE_BUDGET_KINDS.has(ix.data[0] ?? -1)) {
                    problems.push(`ix #${i} ComputeBudget kind ${ix.data[0]} not allowed`);
                    return;
                }
                allowed.push(`ix #${i} ComputeBudget ${hex(ix.data)}`);
            }
            else
                allowed.push(`ix #${i} ${name}`);
            return;
        }
        if (target && target.programId === ix.programId)
            problems.push(`changed ix #${i} (${short(ix.programId)}): ${ixDiff(target, ix)}`);
        else
            problems.push(`added ix #${i} program ${ix.programId} data ${hex(ix.data)}`);
    });
    for (; next < expected.ixs.length; next++)
        problems.push(`missing ix (${expected.ixs[next].programId} data ${hex(expected.ixs[next].data)})`);
    const fee = priorityLamports(got.ixs);
    const cap = expected.priorityLamports > MAX_WALLET_PRIORITY_LAMPORTS
        ? expected.priorityLamports
        : MAX_WALLET_PRIORITY_LAMPORTS;
    if (fee > cap)
        problems.push(`priority fee ${fee} lamports over the ${cap} cap`);
    const raw = problems.length ? undefined : wireBytes(signed, msg, problems);
    return {
        ok: problems.length === 0 && raw !== undefined,
        problems,
        allowed,
        blockhashChanged: got.blockhash !== expected.blockhash,
        ...(raw ? { raw } : {}),
    };
}
//# sourceMappingURL=signed-tx-check.js.map