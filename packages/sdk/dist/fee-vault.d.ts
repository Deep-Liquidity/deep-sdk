import { PublicKey } from "@solana/web3.js";
/** System-owned, data-less PDA that receives all DEEP revenue. */
export declare function feeVaultPda(programId?: PublicKey): PublicKey;
/** The vault's WSOL ATA: DeepSwap protocol fees and the create-pool fee arrive here. */
export declare function feeVaultWsolAta(programId?: PublicKey): PublicKey;
/** An approved quote asset's QuoteConfig, PDA ["quote_config", mint] (exists = approved). */
export declare function quoteConfigPda(mint: PublicKey, programId?: PublicKey): PublicKey;
/** The fee vault's ATA for `mint`: where DEEP revenue in that token waits. */
export declare function feeVaultTokenAta(mint: PublicKey, tokenProgram?: PublicKey, programId?: PublicKey): PublicKey;
/**
 * The fee vault of deep-curve 7czUR…CDtA, the same on every cluster (one program id). deep-amm
 * compiles it in (env DEEP_FEE_VAULT) as the only possible AmmConfig protocol owner, and its
 * WSOL ATA as the create-pool fee receiver (DEEP_AMM_CREATE_POOL_FEE_RECEIVER).
 */
export declare const DEEP_FEE_VAULT: PublicKey;
export declare const DEEP_FEE_VAULT_WSOL: PublicKey;
