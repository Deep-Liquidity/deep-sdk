import type { PairSummary } from "./index.js";
import { type QuoteAsset } from "./quotes.js";
export type StockCluster = "devnet" | "mainnet";
export interface StockIssuer {
    /** Display name. */
    name: string;
    /** What the token is, in the issuer's own terms. */
    structure: string;
    /** Who may hold it according to the issuer (not a DEEP statement). */
    eligibility: string;
    /** Issuer documentation. */
    url?: string;
}
export interface StockListing {
    mint: string;
    /** The token's symbol as its mint metadata states it. */
    symbol: string;
    /** Underlying ticker, e.g. "TSLA". */
    underlying: string;
    /** Underlying company / fund name. */
    company: string;
    issuer: StockIssuer;
    /** Pyth "Equity.US.<X>/USD" feed id (hex) for the reference price. */
    pythFeedId?: string;
    /** Its push-oracle PriceUpdateV2 account (shard 0), read over RPC. Never Hermes. */
    pythAccount?: string;
    /** DEEP's devnet TEST stock: no value, not a security. */
    test: boolean;
}
export interface StockQuote {
    mint: string;
    symbol: string;
    /** DEEP's own devnet test quote token (no value). */
    test: boolean;
}
/** Issuer documents read 2026-12-22 (docs/STOCK_TRADING.md "The issuer"). */
export declare const BACKPACK_ISSUER_NAME = "Backpack Securities";
export declare const STOCK_REGISTRY_DEVNET: readonly StockListing[];
export declare const STOCK_REGISTRY_MAINNET: readonly StockListing[];
export declare const STOCK_REGISTRY: Record<StockCluster, readonly StockListing[]>;
/** Quote tokens stock pairs are priced in. */
export declare const STOCK_QUOTES_DEVNET: readonly StockQuote[];
export declare const STOCK_QUOTES_MAINNET: readonly StockQuote[];
export declare const STOCK_QUOTES: Record<StockCluster, readonly StockQuote[]>;
/** "devnet" | "mainnet" for a cluster name; null for localnet or anything unknown. */
export declare function stockCluster(cluster: string): StockCluster | null;
/** Who finds the route of a stock trade. */
export type StockRouter = "jupiter" | "routerhouse";
/** DEEP's fee on a routed stock trade, bps of the SOL leg (rounded up). Same as the trade bot. */
export declare const STOCK_ROUTE_FEE_BPS = 100;
/** What GET /v1/stocks answers. */
export interface StocksResponse {
    cluster: string;
    enabled: boolean;
    mode: "test" | "live" | "off";
    /** "" or "off", nothing more (phone apps already installed read this field). */
    reason: "" | "off";
    listings: StockListing[];
    quotes: StockQuote[];
    /** Indexed DeepSwap pairs with a listed stock on one side (empty when off). */
    pairs: PairSummary[];
    /** The listed stocks a token can be launched against (empty when off). */
    launchQuotes: QuoteAsset[];
    /** Who routes a trade; only while stocks trade. An older server sends none: Jupiter. */
    router?: StockRouter;
    /** Listed stocks the router can't trade now, by mint, with the reason for the visitor. */
    closed?: Record<string, string>;
}
export declare function stockListing(cluster: string, mint: string): StockListing | undefined;
export declare function stockQuote(cluster: string, mint: string): StockQuote | undefined;
