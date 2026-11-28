import { PublicKey } from "@solana/web3.js";
/** Approved quote mints per cluster, in priority order (SOL first). */
export declare const DEEP_QUOTE_MINTS: Readonly<Record<"mainnet-beta" | "devnet", readonly PublicKey[]>>;
/**
 * Every approved quote mint of every cluster, SOL first. The default of the pure helpers
 * that take no cluster (`isGraduationPool`, `toPoolSwap`): a mainnet-only mint does not
 * exist on devnet, so accepting it there changes nothing.
 */
export declare const ALL_QUOTE_MINTS: readonly PublicKey[];
export declare const isQuoteMint: (mint: PublicKey, quotes?: readonly PublicKey[]) => boolean;
/**
 * The quote side of a pair of mints by priority (SOL first, then the registry order), or
 * null when neither is an approved quote. Readers that know better (a V1 swap's
 * `SwapFeesV1.quoteMint`, a token's indexed quote) should use that instead: a pair of two
 * approved quotes is ambiguous by mints alone.
 */
export declare function pairQuoteMint(mint0: PublicKey, mint1: PublicKey, quotes?: readonly PublicKey[]): PublicKey | null;
