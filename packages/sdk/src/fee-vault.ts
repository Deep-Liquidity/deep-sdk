/**
 * The DEEP fee vault: the deep-curve PDA ["fee_vault"], the one program-owned account that
 * receives every DEEP fee (curve protocol and launch fees, the migration-fee remainder,
 * DeepSwap protocol fees and the create-pool fee), and the token accounts it holds.
 */
import { getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import { DEEP_CURVE_PROGRAM_ID } from "./constants.js";

const enc = new TextEncoder();

/** System-owned, data-less PDA that receives all DEEP revenue. */
export function feeVaultPda(programId = DEEP_CURVE_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([enc.encode("fee_vault")], programId)[0];
}
/** The vault's WSOL ATA: DeepSwap protocol fees and the create-pool fee arrive here. */
export function feeVaultWsolAta(programId = DEEP_CURVE_PROGRAM_ID): PublicKey {
  return getAssociatedTokenAddressSync(NATIVE_MINT, feeVaultPda(programId), true);
}
/** An approved quote asset's QuoteConfig, PDA ["quote_config", mint] (exists = approved). */
export function quoteConfigPda(mint: PublicKey, programId = DEEP_CURVE_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc.encode("quote_config"), mint.toBytes()],
    programId,
  )[0];
}
/** The fee vault's ATA for `mint`: where DEEP revenue in that token waits. */
export function feeVaultTokenAta(
  mint: PublicKey,
  tokenProgram = TOKEN_PROGRAM_ID,
  programId = DEEP_CURVE_PROGRAM_ID,
): PublicKey {
  return getAssociatedTokenAddressSync(mint, feeVaultPda(programId), true, tokenProgram);
}

/**
 * The fee vault of deep-curve 7czUR…CDtA, the same on every cluster (one program id). deep-amm
 * compiles it in (env DEEP_FEE_VAULT) as the only possible AmmConfig protocol owner, and its
 * WSOL ATA as the create-pool fee receiver (DEEP_AMM_CREATE_POOL_FEE_RECEIVER).
 */
export const DEEP_FEE_VAULT = new PublicKey("8a2XakVBzdMRJ6gMY6u8mvebzJGgbmG6nVBVPB8uwBVZ");
export const DEEP_FEE_VAULT_WSOL = new PublicKey("EcnANJ5kYr7a8LpiH4ETkSGD3r7SDdicUn9ttf5MWCir");
