/**
 * A lock as every screen of DEEP says it (web app and phone app): what is held and due now, what the
 * token's issuer can still do, and the locker's own errors (docs/LOCKER.md fixes the words).
 */
import { LOCKER_ERRORS, lockClaimable, lockVestedAmount, } from "./locker.js";
/** 125 basis points: "1.25%". */
const pct = (bps) => `${(bps / 100).toFixed(bps >= 10_000 ? 0 : 2)}%`;
export function lockNow(l, now) {
    const due = lockClaimable(l, l.vault, now);
    const claimable = due < 0n ? 0n : due > l.vault ? l.vault : due;
    const phase = now >= l.endTs ? "ended" : now < l.cliffTs ? "waiting" : "releasing";
    return {
        phase,
        claimable,
        vested: lockVestedAmount(l.total, l, now),
        /** Still held back by the schedule. */
        locked: l.vault - claimable,
    };
}
const REFUSED = {
    InvalidMint: () => "This address is not a token.",
    NonTransferableMint: (s) => `${s} can't be moved between wallets, so it can't be locked.`,
    TokenStartsFrozen: (s) => `New ${s} accounts start frozen, and the lock's own account would too. Nothing could go in until the issuer changes that.`,
    UnsupportedMintExtension: (s) => `${s} uses a token feature the locker doesn't know, so we can't tell whether it could be paid out again.`,
};
function riskWarning(r, s) {
    switch (r.code) {
        case "take":
            return {
                id: "take",
                level: "take",
                text: `The issuer of ${s} can take or burn these tokens at any time, even while they are locked. The lock doesn't protect against that.`,
            };
        case "freeze":
            return {
                id: "freeze",
                level: "warn",
                text: `The issuer can freeze the lock's account. Frozen ${s} can't be claimed until the issuer unfreezes it.`,
            };
        case "fee":
            return {
                id: "fee",
                level: "warn",
                text: `${s} takes its own fee${r.bps > 0 ? ` of up to ${pct(r.bps)}` : ""} on every transfer: once going in, once when claimed.${r.authority ? " The issuer can raise it." : ""}`,
            };
        case "pause":
            return r.paused
                ? {
                    id: "pause",
                    level: "block",
                    text: `${s} is paused by its issuer. Nobody can move it until they resume it.`,
                }
                : {
                    id: "pause",
                    level: "warn",
                    text: `The issuer can pause ${s}. While it is paused, nothing can be claimed.`,
                };
        case "hook":
            return {
                id: "hook",
                level: "warn",
                text: r.program
                    ? `Every ${s} transfer runs a program outside DEEP. If that program refuses, a claim fails.`
                    : `The issuer can add a program that runs on every ${s} transfer. It could make a claim fail.`,
            };
        case "mint":
            return {
                id: "mint",
                level: "note",
                text: "More of this token can be created at any time.",
            };
        case "display":
            return {
                id: "display",
                level: "note",
                text: "The issuer can change the amount wallets show. The number of locked tokens stays the same.",
            };
    }
}
/** Everything to read before signing, and next to a lock: refusals, then `take`, then the rest. */
export function lockWarnings(p, symbol) {
    const out = p.risks.map((r) => riskWarning(r, symbol));
    if (p.refusal)
        out.push({ id: p.refusal, level: "block", text: REFUSED[p.refusal](symbol) });
    const rank = { block: 0, take: 1, warn: 2, note: 3 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
export const issuerCanTake = (p) => p.risks.some((r) => r.code === "take");
// ───────────── the program's errors ─────────────
export const LOCKER_ERROR_WORDS = {
    [LOCKER_ERRORS.ReceivedTooLittle]: "This token's transfer fee changed, so you would receive less. Nothing was sent. Check the new amount.",
    [LOCKER_ERRORS.VaultFrozen]: "The token's issuer has frozen this lock's account. Nothing can be claimed until the issuer unfreezes it.",
    [LOCKER_ERRORS.LockChanged]: "This lock changed since you opened the page. Nothing was sent. Look at it again first.",
};
// ───────────── said wherever locks are ─────────────
/** The trust that is left, in the words docs/LOCKER.md fixes for it. */
export const UPGRADE_NOTE = "DEEP can change this program. 2 of 3 signers must approve a change, and it then waits 48 hours before it takes effect. A changed program could change what happens to existing locks.";
/** Said on the lists, before signing and on "How locks work" until an outside audit exists. */
export const AUDIT_NOTE = "The locker has not been audited.";
/** An LP token has no issuer powers of its own; the tokens in its pool may. */
export const LP_NOTE = "The lock covers the LP, not the tokens in the pool: what their issuers can do, they can still do to the pool.";
//# sourceMappingURL=locker-words.js.map