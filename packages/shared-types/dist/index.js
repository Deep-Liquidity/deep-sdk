import { DEEP_QUOTE_MINT_MAINNET } from "./quotes.js";
export const REWARD_MODEL_IDS = ["standard", "creator", "holder"];
/**
 * The supply market cap is computed with, base units: the mint's current on-chain supply
 * (`currentSupply`, burns deducted) when the API has read it, else the launch supply, which is
 * exact until the first burn. Never the curve or pool reserves: market cap is not liquidity.
 */
export function supplyNow(t) {
    return BigInt(t.currentSupply ?? t.tokenTotalSupply);
}
export const TIMEFRAMES = ["1m", "5m", "15m", "1h", "4h", "24h", "7d"];
export const SECOND_TIMEFRAMES = ["1s", "5s", "15s", "30s"];
export const CANDLE_TIMEFRAMES = [...TIMEFRAMES, ...SECOND_TIMEFRAMES];
export function isSecondsTimeframe(tf) {
    return SECOND_TIMEFRAMES.includes(tf);
}
/** Bucket width of every candle timeframe, seconds. `Candle.time` is a multiple of it. */
export const CANDLE_TIMEFRAME_SECONDS = {
    "1s": 1,
    "5s": 5,
    "15s": 15,
    "30s": 30,
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3_600,
    "4h": 14_400,
    "24h": 86_400,
    "7d": 604_800,
};
/**
 * How far back a seconds series reaches, seconds: the API builds it from the trades of this
 * window only (ending now), so an older trade is never in a seconds response. Use a minute
 * timeframe for anything older.
 */
export const SECONDS_CANDLE_WINDOW = {
    "1s": 3_600,
    "5s": 14_400,
    "15s": 28_800,
    "30s": 43_200,
};
/** Most candles one candle response holds (`limit` maximum), any timeframe. */
export const MAX_CANDLE_LIMIT = 1_000;
/** `limit` when the request names none: a seconds timeframe (the others: MAX_CANDLE_LIMIT). */
export const DEFAULT_SECONDS_CANDLE_LIMIT = 300;
export * from "./stocks.js";
export * from "./rewards.js";
export * from "./social.js";
export * from "./social-feed.js";
export * from "./insights.js";
export * from "./social-signals.js";
export * from "./social-voice.js";
export * from "./social-wave3.js";
export * from "./social-extras.js";
export * from "./token-social.js";
export * from "./token-safety.js";
export * from "./portfolio.js";
export * from "./locks.js";
export * from "./social-friends.js";
export * from "./social-login.js";
export * from "./social-calls.js";
/**
 * Every token launched on DEEP gets a mint address that ends in this (base58, exact case)
 * whenever a pre-ground keypair is available. The one place the suffix is written.
 */
export const VANITY_MINT_SUFFIX = "deep";
/**
 * DEEP's own token per cluster (the mainnet DEEP token, mint
 * `DpyVL7crxmDAgKuCZ6heGVkPzGAWyx7fkRDRrASadeep`). The app and the bots label it "Official DEEP
 * token"; nothing else is ever labelled official. Devnet has none.
 */
export const OFFICIAL_TOKEN_MINTS = {
    "mainnet-beta": [DEEP_QUOTE_MINT_MAINNET],
    devnet: [],
};
export function isOfficialToken(cluster, mint) {
    const list = OFFICIAL_TOKEN_MINTS[cluster];
    return !!list && list.includes(mint);
}
export * from "./seasons.js";
export * from "./growth.js";
export * from "./quotes.js";
export * from "./stats-history.js";
//# sourceMappingURL=index.js.map