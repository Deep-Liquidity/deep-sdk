/**
 * On-chain referral share (docs/REFERRALS.md): a partner names its referral account on a
 * trade and receives a share of DEEP's OWN protocol fee (Config.referral_share_bps on the
 * curve, AmmConfig.referral_share_bps on DeepSwap V1 pools; 20% today, at most 50%). The
 * trader pays exactly the same with or without it. The referral payout is separate from the
 * fee vault's 90/10 split: only what is left of DEEP's fee reaches the vault.
 *
 * Partners create their accounts once (signed by the partner's own key), then pass
 * `referrer` to `buyIx` / `sellIx` / `cpmmSwapBaseInputIx` / `cpmmSwapBaseOutputIx`, and claim
 * whenever they like. Approved partners only (owner decision 2026-10-12): an account earns only
 * after the admin approves the partner. ONE approval covers both venues (owner decision
 * 2026-10-16): deep-curve's Config admin sets the curve `Referral.approved`
 * (`setCurveReferralApprovedIx`, a DEEP Pause safe transaction on mainnet), and a DeepSwap
 * referral vault earns only while its referrer's curve `Referral` is approved, so a partner
 * opens its curve referral even if it only routes pool swaps. A referral that is not usable
 * (unapproved included) is ignored on chain; it never fails a trade.
 */
import { NATIVE_MINT, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Buffer } from "buffer";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  type AccountMeta,
} from "@solana/web3.js";
import { DEEP_CURVE_PROGRAM_ID, discriminator } from "./constants.js";
import { eventCpiMetas } from "./event-cpi-accounts.js";
import { DEEP_AMM_PROGRAM_ID } from "./raydium-cpmm.js";

const enc = (s: string) => new TextEncoder().encode(s);
const disc = (name: string) => Buffer.from(discriminator("global", name));

// ── deep-curve (bonding-curve trades; the share accrues in lamports) ──

/** deep-curve `Referral` account size (8 + 32 + 1 + 1 + 8 + 8). */
export const CURVE_REFERRAL_SIZE = 58;

/** deep-curve PDA `["referral", referrer]`: the partner's accrued share in lamports. */
export function curveReferralPda(
  referrer: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync([enc("referral"), referrer.toBuffer()], programId)[0];
}

/** The writable remaining account a curve trade names to pay `referrer`. */
export function curveReferralMeta(
  referrer: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
): AccountMeta {
  return { pubkey: curveReferralPda(referrer, programId), isSigner: false, isWritable: true };
}

/** `init_referral`: signed by the referrer, which pays the rent. Once per referrer. */
export function initCurveReferralIx(referrer: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: referrer, isSigner: true, isWritable: true },
      { pubkey: curveReferralPda(referrer, programId), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: disc("init_referral"),
  });
}

/**
 * `set_referral_approved(referrer, approved)`: signed by the Config admin (the Squads vault on
 * mainnet). Only an approved referral earns; revoking never touches what it accrued.
 */
export function setCurveReferralApprovedIx(
  admin: PublicKey,
  referrer: PublicKey,
  approved: boolean,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
) {
  const data = Buffer.alloc(8 + 32 + 1);
  data.set(disc("set_referral_approved"), 0);
  data.set(referrer.toBuffer(), 8);
  data[40] = approved ? 1 : 0;
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: admin, isSigner: true, isWritable: false },
      {
        pubkey: PublicKey.findProgramAddressSync([enc("config")], programId)[0],
        isSigner: false,
        isWritable: false,
      },
      { pubkey: curveReferralPda(referrer, programId), isSigner: false, isWritable: true },
      ...eventCpiMetas(programId),
    ],
    data,
  });
}

/** `claim_referral`: everything above the account's rent minimum to the referrer. */
export function claimCurveReferralIx(
  referrer: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: referrer, isSigner: true, isWritable: true },
      { pubkey: curveReferralPda(referrer, programId), isSigner: false, isWritable: true },
      ...eventCpiMetas(programId),
    ],
    data: disc("claim_referral"),
  });
}

/** `close_referral`: every lamport (unclaimed share and rent) to the referrer. */
export function closeCurveReferralIx(referrer: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: referrer, isSigner: true, isWritable: true },
      { pubkey: curveReferralPda(referrer, programId), isSigner: false, isWritable: true },
    ],
    data: disc("close_referral"),
  });
}

export interface CurveReferralAccount {
  referrer: PublicKey;
  bump: number;
  /** Set by the Config admin; only an approved referral earns. */
  approved: boolean;
  earnedTotal: bigint;
  claimedTotal: bigint;
}

export function decodeCurveReferral(data: Uint8Array): CurveReferralAccount {
  const want = discriminator("account", "Referral");
  if (data.length < CURVE_REFERRAL_SIZE || !want.every((b, i) => data[i] === b))
    throw new Error("not a deep-curve Referral account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    referrer: new PublicKey(data.slice(8, 40)),
    bump: data[40]!,
    approved: data[41] === 1,
    earnedTotal: v.getBigUint64(42, true),
    claimedTotal: v.getBigUint64(50, true),
  };
}

// ── deep-amm (DeepSwap V1 swaps; the share accrues in the quote token) ──

/** deep-amm `ReferralVault` account size (8 + 32·3 + 1 + 1 + 8 + 8). */
export const AMM_REFERRAL_VAULT_SIZE = 122;

/** deep-amm PDA `["referral", referrer, quoteMint]`. */
export function ammReferralVaultPda(
  referrer: PublicKey,
  quoteMint: PublicKey = NATIVE_MINT,
  programId = DEEP_AMM_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc("referral"), referrer.toBuffer(), quoteMint.toBuffer()],
    programId,
  )[0];
}

/** deep-amm PDA `["referral_token", vault]`: the token account holding the share. */
export function ammReferralTokenPda(vault: PublicKey, programId = DEEP_AMM_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([enc("referral_token"), vault.toBuffer()], programId)[0];
}

/**
 * The three remaining accounts a V1 swap names to pay `referrer` (they go BEFORE any
 * transfer-hook accounts): the referral vault and its token account (writable), then the
 * referrer's deep-curve `Referral` (read-only), which carries the one approval for both venues.
 * `quoteMint` is the pool's quote token (SOL for TOKEN/SOL pools).
 */
export function ammReferralMetas(
  referrer: PublicKey,
  quoteMint: PublicKey = NATIVE_MINT,
  programId = DEEP_AMM_PROGRAM_ID,
  curveProgramId = DEEP_CURVE_PROGRAM_ID,
): AccountMeta[] {
  const vault = ammReferralVaultPda(referrer, quoteMint, programId);
  return [
    { pubkey: vault, isSigner: false, isWritable: true },
    { pubkey: ammReferralTokenPda(vault, programId), isSigner: false, isWritable: true },
    { pubkey: curveReferralPda(referrer, curveProgramId), isSigner: false, isWritable: false },
  ];
}

/** `init_referral_vault`: signed by the referrer (pays both rents), plain SPL Token mints only. */
export function initAmmReferralVaultIx(
  referrer: PublicKey,
  quoteMint: PublicKey = NATIVE_MINT,
  programId = DEEP_AMM_PROGRAM_ID,
) {
  const vault = ammReferralVaultPda(referrer, quoteMint, programId);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: referrer, isSigner: true, isWritable: true },
      { pubkey: quoteMint, isSigner: false, isWritable: false },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: ammReferralTokenPda(vault, programId), isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: disc("init_referral_vault"),
  });
}

function vaultPayoutIx(
  name: "claim_referral_vault" | "close_referral_vault",
  referrer: PublicKey,
  destination: PublicKey,
  quoteMint: PublicKey,
  programId: PublicKey,
) {
  const vault = ammReferralVaultPda(referrer, quoteMint, programId);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: referrer, isSigner: true, isWritable: name === "close_referral_vault" },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: ammReferralTokenPda(vault, programId), isSigner: false, isWritable: true },
      { pubkey: quoteMint, isSigner: false, isWritable: false },
      { pubkey: destination, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ...eventCpiMetas(programId),
    ],
    data: disc(name),
  });
}

/** `claim_referral_vault`: everything to `destination` (any token account of the quote mint). */
export function claimAmmReferralVaultIx(
  referrer: PublicKey,
  destination: PublicKey,
  quoteMint: PublicKey = NATIVE_MINT,
  programId = DEEP_AMM_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
) {
  return vaultPayoutIx("claim_referral_vault", referrer, destination, quoteMint, programId);
}

/** `close_referral_vault`: what is left to `destination`, every rent to the referrer. */
export function closeAmmReferralVaultIx(
  referrer: PublicKey,
  destination: PublicKey,
  quoteMint: PublicKey = NATIVE_MINT,
  programId = DEEP_AMM_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
) {
  return vaultPayoutIx("close_referral_vault", referrer, destination, quoteMint, programId);
}

export interface AmmReferralVaultAccount {
  referrer: PublicKey;
  mint: PublicKey;
  tokenAccount: PublicKey;
  bump: number;
  earnedTotal: bigint;
  claimedTotal: bigint;
}

export function decodeAmmReferralVault(data: Uint8Array): AmmReferralVaultAccount {
  const want = discriminator("account", "ReferralVault");
  if (data.length < AMM_REFERRAL_VAULT_SIZE || !want.every((b, i) => data[i] === b))
    throw new Error("not a deep-amm ReferralVault account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  return {
    referrer: new PublicKey(data.slice(8, 40)),
    mint: new PublicKey(data.slice(40, 72)),
    tokenAccount: new PublicKey(data.slice(72, 104)),
    bump: data[104]!,
    // byte 105: unused since 2026-10-16 (was the vault's own approval flag)
    earnedTotal: v.getBigUint64(106, true),
    claimedTotal: v.getBigUint64(114, true),
  };
}

/** deep-amm `update_amm_config` parameter code for `AmmConfig.referral_share_bps`. */
export const AMM_PARAM_REFERRAL_SHARE_BPS = 15;
