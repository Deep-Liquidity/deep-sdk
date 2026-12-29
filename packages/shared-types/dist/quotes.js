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
export const SOL_PAIRS_SCOPE = "sol-pairs";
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
export const PYTH_USDC_USD_FEED_ID = "eaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a";
export const PYTH_USDT_USD_FEED_ID = "2b89b9dc8fdf9f34709a5b106b472f0f39bb6ca9ce04b0fd7f2e971688e2e53b";
/**
 * ZEC on Solana: the bridged token minted by NEAR's OmniBridge (docs/ZEC_PAIR.md), not a coin
 * issued by DEEP or by the Zcash project. SPL Token, 8 decimals, no freeze authority (read from
 * mainnet 2026-12-22). Trades on Solana are public.
 */
export const ZEC_QUOTE_MINT_MAINNET = "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS";
/** Mainnet. Empty: no narrative pair is open. */
export const NARRATIVE_PAIRS = [];
/** At most this many narrative pairs are open at a time (owner, 2026-12-26). */
export const MAX_NARRATIVE_PAIRS = 5;
/**
 * The deploy slot of the last mainnet deep-curve that starts a coin at the number stored in its
 * pair's QuoteConfig. Every later one works the start out at launch (docs/MULTI_QUOTE.md 8,
 * curve upgrade #28). On a narrative pair the stored number would start new coins at a wrong
 * value as soon as the main coin's price moves.
 */
export const LAST_STORED_START_SLOT_MAINNET = 474_642_434;
export const START_AT_LAUNCH_UPGRADE = null;
/** Why these narrative pairs may not go out; empty when they may (always, with no pair). */
export function narrativePairProblems(pairs = NARRATIVE_PAIRS, upgrade = START_AT_LAUNCH_UPGRADE) {
    if (!pairs.length)
        return [];
    const found = [];
    if (!upgrade)
        found.push("NARRATIVE_PAIRS is not empty, but START_AT_LAUNCH_UPGRADE says curve upgrade #28 is not executed: new coins would start at a wrong value");
    else if (!(upgrade.slot > LAST_STORED_START_SLOT_MAINNET) ||
        !/^[1-9A-HJ-NP-Za-km-z]{86,88}$/.test(upgrade.signature))
        found.push(`START_AT_LAUNCH_UPGRADE is not the executed upgrade: it needs its signature and a slot after ${LAST_STORED_START_SLOT_MAINNET}`);
    if (pairs.length > MAX_NARRATIVE_PAIRS)
        found.push(`${pairs.length} narrative pairs, and at most ${MAX_NARRATIVE_PAIRS} may be open`);
    for (const p of pairs)
        if (!/^20\d\d-\d\d-\d\d$/.test(p.checkedOn))
            found.push(`${p.symbol}: no day on which it passed the minimums (docs/NARRATIVE_PAIRS.md)`);
    return found;
}
/**
 * Approved quote assets per cluster, SOL first. Devnet is SOL only: no devnet DEEP mint is
 * documented, and the stablecoins are mainnet entries (a devnet entry needs a real devnet
 * mint and its QuoteConfig first). Public web files carry this list, so no stock is on it: those
 * are in stock-quotes.ts, for servers.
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
        // Narrative pairs (NARRATIVE_PAIRS above): priced through their own pool against SOL, logo from
        // DEEP's storage like DEEP's, offered once their on-chain QuoteConfig allows launches.
        ...(narrativePairProblems().length ? [] : NARRATIVE_PAIRS).map((p) => ({
            ...p,
            native: false,
            pricing: { kind: "sol-pool" },
            launchable: true,
            logo: null,
        })),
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
    return pickQuote(quoteAssets(cluster), mintOrSymbol);
}
/**
 * The well-known tokens Swap trades with each other through a router (docs/ANY_SWAP.md), in the
 * order the app lists them. Named one by one: a new pair asset does not join by being listed above.
 */
export const SWAP_TOKENS_MAINNET = [
    "SOL",
    "USDC",
    "USDT",
    "ZEC",
    "DEEP",
].map((s) => QUOTE_ASSETS["mainnet-beta"].find((q) => q.symbol === s));
/** An asset of `list` by its mint or (case-insensitive) symbol. */
export function pickQuote(list, mintOrSymbol) {
    const upper = mintOrSymbol.toUpperCase();
    return list.find((q) => q.mint === mintOrSymbol || q.symbol.toUpperCase() === upper) ?? null;
}
/** A listed asset by its mint on any cluster (mints are unique), or null. */
export function quoteAssetByMint(mint) {
    for (const list of Object.values(QUOTE_ASSETS)) {
        const q = list.find((x) => x.mint === mint);
        if (q)
            return q;
    }
    return null;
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