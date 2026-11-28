import { PublicKey, TransactionInstruction, type AccountMeta } from "@solana/web3.js";
/** deep-curve `Referral` account size (8 + 32 + 1 + 1 + 8 + 8). */
export declare const CURVE_REFERRAL_SIZE = 58;
/** deep-curve PDA `["referral", referrer]`: the partner's accrued share in lamports. */
export declare function curveReferralPda(referrer: PublicKey, programId?: PublicKey): PublicKey;
/** The writable remaining account a curve trade names to pay `referrer`. */
export declare function curveReferralMeta(referrer: PublicKey, programId?: PublicKey): AccountMeta;
/** `init_referral`: signed by the referrer, which pays the rent. Once per referrer. */
export declare function initCurveReferralIx(referrer: PublicKey, programId?: PublicKey): TransactionInstruction;
/**
 * `set_referral_approved(referrer, approved)`: signed by the Config admin (the Squads vault on
 * mainnet). Only an approved referral earns; revoking never touches what it accrued.
 */
export declare function setCurveReferralApprovedIx(admin: PublicKey, referrer: PublicKey, approved: boolean, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
/** `claim_referral`: everything above the account's rent minimum to the referrer. */
export declare function claimCurveReferralIx(referrer: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
/** `close_referral`: every lamport (unclaimed share and rent) to the referrer. */
export declare function closeCurveReferralIx(referrer: PublicKey, programId?: PublicKey): TransactionInstruction;
export interface CurveReferralAccount {
    referrer: PublicKey;
    bump: number;
    /** Set by the Config admin; only an approved referral earns. */
    approved: boolean;
    earnedTotal: bigint;
    claimedTotal: bigint;
}
export declare function decodeCurveReferral(data: Uint8Array): CurveReferralAccount;
/** deep-amm `ReferralVault` account size (8 + 32·3 + 1 + 1 + 8 + 8). */
export declare const AMM_REFERRAL_VAULT_SIZE = 122;
/** deep-amm PDA `["referral", referrer, quoteMint]`. */
export declare function ammReferralVaultPda(referrer: PublicKey, quoteMint?: PublicKey, programId?: PublicKey): PublicKey;
/** deep-amm PDA `["referral_token", vault]`: the token account holding the share. */
export declare function ammReferralTokenPda(vault: PublicKey, programId?: PublicKey): PublicKey;
/**
 * The three remaining accounts a V1 swap names to pay `referrer` (they go BEFORE any
 * transfer-hook accounts): the referral vault and its token account (writable), then the
 * referrer's deep-curve `Referral` (read-only), which carries the one approval for both venues.
 * `quoteMint` is the pool's quote token (SOL for TOKEN/SOL pools).
 */
export declare function ammReferralMetas(referrer: PublicKey, quoteMint?: PublicKey, programId?: PublicKey, curveProgramId?: PublicKey): AccountMeta[];
/** `init_referral_vault`: signed by the referrer (pays both rents), plain SPL Token mints only. */
export declare function initAmmReferralVaultIx(referrer: PublicKey, quoteMint?: PublicKey, programId?: PublicKey): TransactionInstruction;
/** `claim_referral_vault`: everything to `destination` (any token account of the quote mint). */
export declare function claimAmmReferralVaultIx(referrer: PublicKey, destination: PublicKey, quoteMint?: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
/** `close_referral_vault`: what is left to `destination`, every rent to the referrer. */
export declare function closeAmmReferralVaultIx(referrer: PublicKey, destination: PublicKey, quoteMint?: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
export interface AmmReferralVaultAccount {
    referrer: PublicKey;
    mint: PublicKey;
    tokenAccount: PublicKey;
    bump: number;
    earnedTotal: bigint;
    claimedTotal: bigint;
}
export declare function decodeAmmReferralVault(data: Uint8Array): AmmReferralVaultAccount;
/** deep-amm `update_amm_config` parameter code for `AmmConfig.referral_share_bps`. */
export declare const AMM_PARAM_REFERRAL_SHARE_BPS = 15;
