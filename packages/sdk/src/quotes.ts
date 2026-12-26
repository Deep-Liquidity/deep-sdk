/**
 * Approved quote assets (docs/MULTI_QUOTE.md): what a DEEP token's curve and graduation pool
 * can be priced in. SOL (WSOL on a pool) is the built-in quote; DEEP, USDC, USDT,
 * ZEC (bridged, 8 decimals) are the listed token quotes on mainnet; devnet has SOL only. Tokenized
 * stocks are not in it.
 *
 * Mirror of `QUOTE_ASSETS` in @deepliquidity/shared-types (this published package cannot depend on
 * it); apps/api/test/quote-registry.test.ts keeps the two in agreement. Listing a mint here
 * lets readers recognise its graduation pools and swaps; whether a launch on it is possible
 * is decided on chain by its deep-curve `QuoteConfig`.
 */
import { NATIVE_MINT } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";

/** Approved quote mints per cluster, in priority order (SOL first). */
export const DEEP_QUOTE_MINTS: Readonly<Record<"mainnet-beta" | "devnet", readonly PublicKey[]>> = {
  "mainnet-beta": [
    NATIVE_MINT,
    new PublicKey("DpyVL7crxmDAgKuCZ6heGVkPzGAWyx7fkRDRrASadeep"), // DEEP
    new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), // USDC
    new PublicKey("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"), // USDT
    new PublicKey("A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS"), // ZEC (OmniBridge)
  ],
  devnet: [NATIVE_MINT],
};

/**
 * Every approved quote mint of every cluster, SOL first. The default of the pure helpers
 * that take no cluster (`isGraduationPool`, `toPoolSwap`): a mainnet-only mint does not
 * exist on devnet, so accepting it there changes nothing.
 */
export const ALL_QUOTE_MINTS: readonly PublicKey[] = (() => {
  const out: PublicKey[] = [];
  for (const list of Object.values(DEEP_QUOTE_MINTS))
    for (const m of list) if (!out.some((x) => x.equals(m))) out.push(m);
  return out;
})();

export const isQuoteMint = (mint: PublicKey, quotes: readonly PublicKey[] = ALL_QUOTE_MINTS) =>
  quotes.some((q) => q.equals(mint));

/**
 * The quote side of a pair of mints by priority (SOL first, then the registry order), or
 * null when neither is an approved quote. Readers that know better (a V1 swap's
 * `SwapFeesV1.quoteMint`, a token's indexed quote) should use that instead: a pair of two
 * approved quotes is ambiguous by mints alone.
 */
export function pairQuoteMint(
  mint0: PublicKey,
  mint1: PublicKey,
  quotes: readonly PublicKey[] = ALL_QUOTE_MINTS,
): PublicKey | null {
  for (const q of quotes) if (q.equals(mint0) || q.equals(mint1)) return q;
  return null;
}
