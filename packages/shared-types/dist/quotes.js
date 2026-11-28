/**
 * Quote assets: what a DEEP token's curve and graduation pool are priced in
 * (docs/MULTI_QUOTE.md). SOL is the built-in quote of every curve launched so far; DEEP is the
 * first token quote (owner decision 2026-11-24), USDC and USDT follow.
 *
 * Being listed here means: the off-chain stack knows how to read, format and price amounts in
 * this asset, and treats it as an approved quote when it recognises graduation pools. It does
 * NOT mean anyone can launch on it: see `launchable` and `launchOption`.
 *
 * Mirror: `DEEP_QUOTE_MINTS` in packages/sdk/src/quotes.ts (the published SDK cannot import
 * this package); apps/api/test/quote-registry.test.ts keeps the two in agreement.
 */
/** Wrapped SOL: the mint a SOL quote has on a DeepSwap pool, and the quote id of SOL. */
export const SOL_QUOTE_MINT = "So11111111111111111111111111111111111111112";
export const SOL_QUOTE_DECIMALS = 9;
const SOL = {
    mint: SOL_QUOTE_MINT,
    symbol: "SOL",
    name: "Solana",
    decimals: SOL_QUOTE_DECIMALS,
    native: true,
    pricing: { kind: "pyth-sol" },
    launchable: true,
};
/** The official DEEP token (docs/DEEP_TOKEN.md "Status"). */
export const DEEP_QUOTE_MINT_MAINNET = "DpyVL7crxmDAgKuCZ6heGVkPzGAWyx7fkRDRrASadeep";
/**
 * Pyth price feed ids (hex) of the stablecoins' USD feeds, used for the depeg guard only.
 * Their PriceUpdateV2 push accounts are `pythPushFeedAccount(id)` (packages/sdk).
 */
export const PYTH_USDC_USD_FEED_ID = "eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a";
export const PYTH_USDT_USD_FEED_ID = "2b89b9dc8fdf9f34709a5b106b472f0f39bb6ca9ce04b0fd7f2e971688e2e53b";
/**
 * Approved quote assets per cluster, SOL first. Devnet is SOL only: no devnet DEEP mint is
 * documented, and the stablecoins are mainnet entries (a devnet entry needs a real devnet
 * mint and its QuoteConfig first).
 */
export const QUOTE_ASSETS = {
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
        },
        {
            mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
            symbol: "USDC",
            name: "USD Coin",
            decimals: 6,
            native: false,
            pricing: { kind: "usd-stable", pythFeedId: PYTH_USDC_USD_FEED_ID },
            launchable: false,
        },
        {
            mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
            symbol: "USDT",
            name: "USDT",
            decimals: 6,
            native: false,
            pricing: { kind: "usd-stable", pythFeedId: PYTH_USDT_USD_FEED_ID },
            launchable: false,
        },
    ],
    devnet: [SOL],
};
const clusterKey = (cluster) => cluster === "devnet" ? "devnet" : "mainnet-beta";
/** The approved quotes of `cluster` (anything but "devnet" reads as mainnet-beta). */
export function quoteAssets(cluster) {
    return QUOTE_ASSETS[clusterKey(cluster)];
}
/**
 * The quote asset of `mint` on `cluster`, or null when it is not an approved quote. Accepts
 * "SOL" / "sol" and the symbol of any listed quote (case-insensitive) as well as its mint.
 */
export function findQuoteAsset(cluster, mintOrSymbol) {
    const list = quoteAssets(cluster);
    const upper = mintOrSymbol.toUpperCase();
    return list.find((q) => q.mint === mintOrSymbol || q.symbol.toUpperCase() === upper) ?? null;
}
/** The quote of a token, SOL when the token states none (every curve launched before v4). */
export function tokenQuote(cluster, t) {
    if (!t.quoteMint || t.quoteMint === SOL_QUOTE_MINT)
        return SOL;
    const known = findQuoteAsset(cluster, t.quoteMint);
    if (known)
        return known;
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
export const isSolQuote = (mint) => !mint || mint === SOL_QUOTE_MINT;
export function launchOption(quote, onChainLaunchesEnabled) {
    if (!quote.launchable)
        return "coming-soon";
    if (quote.native)
        return "available";
    return onChainLaunchesEnabled === true ? "available" : "unavailable";
}
/** May a launch on `quote` be offered now? (`launchOption` is "available".) */
export function canLaunchOnQuote(quote, onChainLaunchesEnabled) {
    return launchOption(quote, onChainLaunchesEnabled) === "available";
}
//# sourceMappingURL=quotes.js.map