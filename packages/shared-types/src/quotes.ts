/**
 * Quote assets: what a DEEP token's curve and graduation pool are priced in
 * (docs/MULTI_QUOTE.md). SOL is the built-in quote of every curve launched so far; DEEP is the
 * first token quote, USDC, USDT and ZEC (bridged, docs/ZEC_PAIR.md)
 * follow.
 *
 * Being listed here means: the off-chain stack knows how to read, format and price amounts in
 * this asset, and treats it as an approved quote when it recognises graduation pools. It does
 * NOT mean anyone can launch on it: see `launchable` and `launchOption`.
 *
 * Tokenized stocks are listed apart (`STOCK_QUOTE_ASSETS`, stock-quotes.ts). A server that must
 * know every quote uses `findAnyQuoteAsset`; a web page gets the stocks from GET /v1/stocks.
 *
 * Mirror: `DEEP_QUOTE_MINTS` in packages/sdk/src/quotes.ts (the published SDK cannot import
 * this package); apps/api/test/quote-registry.test.ts keeps the two in agreement.
 */

export type QuoteCluster = "mainnet-beta" | "devnet";

/**
 * Which pairs a cross-token lamport figure covers. "sol-pairs": only trades of tokens paired
 * with SOL are in the sums; trades of tokens on another quote (DEEP, USDC, USDT) are left out,
 * because amounts in different assets are never added up and the API applies no price to them
 * (docs/MULTI_QUOTE.md). Carried by every response whose volume or result is one lamport number
 * over many tokens (leaderboards, seasons, "My week", reputation, referral volume).
 */
export type QuoteScope = "sol-pairs";
export const SOL_PAIRS_SCOPE: QuoteScope = "sol-pairs";

/** Wrapped SOL: the mint a SOL quote has on a DeepSwap pool, and the quote id of SOL. */
export const SOL_QUOTE_MINT = "So11111111111111111111111111111111111111112";
export const SOL_QUOTE_DECIMALS = 9;

/** How the off-chain stack prices one base unit of a quote in USD (`/v1/price/:quote`). */
export type QuotePricing =
  /** Pyth SOL/USD. */
  | { kind: "pyth-sol" }
  /**
   * The quote's own DeepSwap graduation pool against SOL (reserves net of accrued fees, read
   * from chain), times Pyth SOL/USD.
   */
  | { kind: "sol-pool" }
  /**
   * The DeepSwap quote/SOL pool named by the asset's on-chain `QuoteConfig.sol_route_pool`
   * (reserves net of accrued fees), times Pyth SOL/USD. For an asset DEEP did not launch and
   * whose Pyth push account on Solana is not kept fresh (ZEC). No QuoteConfig on chain: no price.
   */
  | { kind: "route-pool" }
  /**
   * A USD stablecoin: 1 USD per whole unit, but only while Pyth's `<SYMBOL>/USD` feed (the
   * sponsored push account of `pythFeedId`) is within the depeg guard of 1.00; otherwise no
   * price at all (an error state, never a number).
   */
  | { kind: "usd-stable"; pythFeedId: string };

export interface QuoteAsset {
  /** Mint (base58). SOL is `SOL_QUOTE_MINT`. */
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  /** True for SOL itself (lamports, native balance); false for an SPL token quote. */
  native: boolean;
  pricing: QuotePricing;
  /**
   * The code flag per asset. False: the app shows the quote as a disabled
   * "Coming soon" launch option, even if a `QuoteConfig` for it appears on chain. True: the
   * app may offer it, but a token quote only once its on-chain `QuoteConfig` (deep-curve PDA
   * `["quote_config", mint]`) exists with `launches_enabled`, read from chain, never assumed
   * (`launchOption`). Trading, display and pricing of existing tokens and pools never depend
   * on this flag.
   */
  launchable: boolean;
  /** A tokenized stock (stock-quotes.ts): never in `QUOTE_ASSETS`. */
  stock?: true;
}

/** Four quick buy amounts, as decimal strings in whole units of the pay asset. */
export type QuickAmounts = readonly [string, string, string, string];

/**
 * A listed pair asset with what every surface shows for it. The one place these are written: the
 * web and phone apps, the bots and the API read them here (`pnpm check:stack` fails on a copy).
 */
export interface ListedQuoteAsset extends QuoteAsset {
  /** The quick buy amounts before a trader edits them. */
  quickBuy: QuickAmounts;
  /**
   * The official logo's file in `apps/web/src/assets/tokens/`. Null: no official file is bundled
   * (DEEP's comes with the token itself, from DEEP's storage).
   */
  logo: string | null;
}

const SOL: ListedQuoteAsset = {
  mint: SOL_QUOTE_MINT,
  symbol: "SOL",
  name: "Solana",
  decimals: SOL_QUOTE_DECIMALS,
  native: true,
  pricing: { kind: "pyth-sol" },
  launchable: true,
  quickBuy: ["0.1", "0.5", "1", "5"],
  logo: "sol.webp",
};

/** The official DEEP token (docs/DEEP_TOKEN.md "Status"). */
export const DEEP_QUOTE_MINT_MAINNET = "DpyVL7crxmDAgKuCZ6heGVkPzGAWyx7fkRDRrASadeep";

/** Circle's USDC on Solana. */
export const USDC_MINT_MAINNET = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/**
 * Pyth price feed ids (hex) of the stablecoins' USD feeds, used for the depeg guard only.
 * Their PriceUpdateV2 push accounts are `pythPushFeedAccount(id)` (packages/sdk).
 */
export const PYTH_USDC_USD_FEED_ID =
  "eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a";
export const PYTH_USDT_USD_FEED_ID =
  "2b89b9dc8fdf9f34709a5b106b472f0f39bb6ca9ce04b0fd7f2e971688e2e53b";

/**
 * ZEC on Solana: the bridged token minted by NEAR's OmniBridge (docs/ZEC_PAIR.md), not a coin
 * issued by DEEP or by the Zcash project. SPL Token, 8 decimals, no freeze authority (read from
 * mainnet 2026-12-22). Trades on Solana are public.
 */
export const ZEC_QUOTE_MINT_MAINNET = "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS";

/**
 * Approved quote assets per cluster, SOL first. Devnet is SOL only: no devnet DEEP mint is
 * documented, and the stablecoins are mainnet entries (a devnet entry needs a real devnet
 * mint and its QuoteConfig first). Public web files carry this list, so no stock is on it: those
 * are in stock-quotes.ts, for servers.
 */
export const QUOTE_ASSETS: Readonly<Record<QuoteCluster, readonly ListedQuoteAsset[]>> = {
  "mainnet-beta": [
    SOL,
    {
      mint: DEEP_QUOTE_MINT_MAINNET,
      symbol: "DEEP",
      name: "DEEP",
      decimals: 6,
      native: false,
      pricing: { kind: "sol-pool" },
      launchable: true,
      quickBuy: ["10000", "50000", "100000", "500000"],
      logo: null,
    },
    {
      mint: USDC_MINT_MAINNET,
      symbol: "USDC",
      name: "USD Coin",
      decimals: 6,
      native: false,
      pricing: { kind: "usd-stable", pythFeedId: PYTH_USDC_USD_FEED_ID },
      launchable: false,
      quickBuy: ["10", "50", "100", "500"],
      logo: "usdc.webp",
    },
    {
      mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
      symbol: "USDT",
      name: "Tether USD",
      decimals: 6,
      native: false,
      pricing: { kind: "usd-stable", pythFeedId: PYTH_USDT_USD_FEED_ID },
      launchable: false,
      quickBuy: ["10", "50", "100", "500"],
      logo: null,
    },
    {
      // Offered only once ZEC's QuoteConfig exists on chain with launches enabled (`launchOption`).
      mint: ZEC_QUOTE_MINT_MAINNET,
      symbol: "ZEC",
      name: "Zcash (bridged)",
      decimals: 8,
      native: false,
      pricing: { kind: "route-pool" },
      launchable: true,
      // 0.5 ZEC is about $380 and moves a new curve about 29%, so the steps are small
      quickBuy: ["0.005", "0.01", "0.05", "0.1"],
      logo: "zec.svg",
    },
  ],
  devnet: [SOL],
};

const clusterKey = (cluster: string): QuoteCluster =>
  cluster === "devnet" ? "devnet" : "mainnet-beta";

/** The approved quotes of `cluster` (anything but "devnet" reads as mainnet-beta). */
export function quoteAssets(cluster: string): readonly ListedQuoteAsset[] {
  return QUOTE_ASSETS[clusterKey(cluster)];
}

/**
 * The quote asset of `mint` on `cluster`, or null when it is not an approved quote. Accepts
 * "SOL" / "sol" and the symbol of any listed quote (case-insensitive) as well as its mint.
 */
export function findQuoteAsset(cluster: string, mintOrSymbol: string): ListedQuoteAsset | null {
  return pickQuote(quoteAssets(cluster), mintOrSymbol);
}

/** An asset of `list` by its mint or (case-insensitive) symbol. */
export function pickQuote<T extends QuoteAsset>(
  list: readonly T[],
  mintOrSymbol: string,
): T | null {
  const upper = mintOrSymbol.toUpperCase();
  return list.find((q) => q.mint === mintOrSymbol || q.symbol.toUpperCase() === upper) ?? null;
}

/** A listed asset by its mint on any cluster (mints are unique), or null. */
export function quoteAssetByMint(mint: string): ListedQuoteAsset | null {
  for (const list of Object.values(QUOTE_ASSETS)) {
    const q = list.find((x) => x.mint === mint);
    if (q) return q;
  }
  return null;
}

/** The quote of a token, SOL when the token states none (every curve launched before v4). */
export function tokenQuote(
  cluster: string,
  t: { quoteMint?: string | null; quoteDecimals?: number | null },
): QuoteAsset {
  if (!t.quoteMint || t.quoteMint === SOL_QUOTE_MINT) return SOL;
  const known = findQuoteAsset(cluster, t.quoteMint);
  if (known) return known;
  // Not in this build's registry (a newer quote): still show its amounts correctly.
  return {
    mint: t.quoteMint,
    symbol: t.quoteMint.slice(0, 4),
    name: t.quoteMint,
    decimals: t.quoteDecimals ?? SOL_QUOTE_DECIMALS,
    native: false,
    pricing: { kind: "sol-pool" },
    launchable: false,
  };
}

export const isSolQuote = (mint: string | null | undefined): boolean =>
  !mint || mint === SOL_QUOTE_MINT;

/**
 * How a launch form shows `quote`:
 * - "available": offer it (SOL; a token quote whose code flag is on and whose on-chain
 *   `QuoteConfig.launches_enabled` was read as true);
 * - "unavailable": code flag on, but the chain does not (yet) allow it, or it was not read
 *   (`onChainLaunchesEnabled` null): a disabled option;
 * - "coming-soon": the code flag is off (USDC, USDT): a disabled "Coming soon" option,
 *   whatever the chain says.
 */
export type QuoteLaunchState = "available" | "unavailable" | "coming-soon";

export function launchOption(
  quote: QuoteAsset,
  onChainLaunchesEnabled: boolean | null,
): QuoteLaunchState {
  if (!quote.launchable) return "coming-soon";
  if (quote.native) return "available";
  return onChainLaunchesEnabled === true ? "available" : "unavailable";
}

/** May a launch on `quote` be offered now? (`launchOption` is "available".) */
export function canLaunchOnQuote(
  quote: QuoteAsset,
  onChainLaunchesEnabled: boolean | null,
): boolean {
  return launchOption(quote, onChainLaunchesEnabled) === "available";
}

/** An exact price as an integer fraction (decimal strings): value = num / den. */
export interface PriceFraction {
  num: string;
  den: string;
}

/**
 * GET /v1/price/:quote (mint or symbol). SOL: Pyth SOL/USD. DEEP: its DeepSwap graduation
 * pool against SOL (chain reserves) times Pyth SOL/USD. ZEC: the route pool of its on-chain
 * `QuoteConfig` times Pyth SOL/USD (no QuoteConfig: 503, reason "QuoteNotOpen"). USDC / USDT: 1 USD while Pyth's feed
 * is within the depeg guard; otherwise the route answers 503 `price_unavailable` (reason
 * "Depegged"), never a number.
 */
export interface QuotePrice {
  mint: string;
  symbol: string;
  decimals: number;
  /** USD per WHOLE unit. Display only, never for amounts. */
  usd: number;
  /** Exact: micro-USD per base unit. */
  usdMicrosPerUnit: PriceFraction;
  /** Exact: lamports per base unit ({1,1} for SOL); null when SOL/USD could not be read. */
  lamportsPerUnit: PriceFraction | null;
  source: "pyth" | "deepswap-pool" | "usd-peg";
  /** Unix seconds of the Pyth reading. */
  publishTime: number;
  /** Stablecoins: distance of Pyth's feed from 1.00, bps. */
  pegDeviationBps?: number;
}
