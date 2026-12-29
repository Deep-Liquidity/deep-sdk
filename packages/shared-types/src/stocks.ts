// ───────────── Tokenized stock pairs (docs/STOCK_PAIRS.md) ─────────────
//
// A curated, cluster-keyed allowlist: only mints listed here are presented as stocks. Devnet
// lists DEEP's own TEST stocks (no value, not securities). Mainnet lists real issuer mints,
// each verified read-only on mainnet RPC, and is served only where DEEP's API has stocks on.
import type { PairSummary } from "./index.js";
import { USDC_MINT_MAINNET, type QuoteAsset } from "./quotes.js";
import { STOCK_LIST_BACKPACK } from "./stocks-backpack.js";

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

const TEST_ISSUER: StockIssuer = {
  name: "DEEP devnet test issuer",
  structure:
    "Test token created by DEEP on devnet. Not a security, no claim on any share, no value.",
  eligibility: "Devnet testing only.",
};
const XSTOCKS: StockIssuer = {
  name: "xStocks (Backed)",
  structure: "Tracker certificate; no shareholder rights.",
  eligibility: "Issuer excludes US persons and residents of Canada, the UK and Australia.",
  url: "https://docs.xstocks.fi/developers",
};
/** Issuer documents read 2026-12-22 (docs/STOCK_TRADING.md "The issuer"). */
export const BACKPACK_ISSUER_NAME = "Backpack Securities";
const BACKPACK: StockIssuer = {
  name: BACKPACK_ISSUER_NAME,
  structure:
    "Tokenized claim on a vehicle that holds the underlying shares; no shareholder or voting rights. Buying one here may give you no right to redeem it with the issuer.",
  eligibility:
    "Issuer: not for US persons, and not available in the UK, the UAE, Japan or mainland China. Other limits can apply where you live.",
  url: "https://backpack.exchange",
};
const ONDO: StockIssuer = {
  name: "Ondo Global Markets",
  structure: "Note with economic exposure only; no shareholder rights.",
  eligibility: "Issuer excludes US persons; KYC to mint and redeem.",
  url: "https://ondo.finance/ondo-stocks",
};

const FEED = {
  TSLA: {
    pythFeedId: "16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1",
    pythAccount: "E8WFH8brgP58arcuW2wwsPHiomYrSvrgWTsRLZLAEZUQ",
  },
  NVDA: {
    pythFeedId: "b1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593",
    pythAccount: "2w1Tg1XTZbUib7srfRoStJ4v5JXVsK7roQEGMsMaGZFC",
  },
  SPY: {
    pythFeedId: "19e09bb805456ada3979a7d1cbb4b6d63babc3a0f8e8a9509f68afa5c4c11cd5",
    pythAccount: "9owhtgrdLiUMAH9JKxYFt5pUY4Luy4EzzLhdcWPVuDyy",
  },
} as const;

// Created by packages/sdk/scripts/devnet-test-stocks.ts on 2026-10-05.
// Separate constants per cluster so a single-cluster bundle (the mainnet web app) can import
// only its own list and tree-shake the other (the `@__PURE__` call lets a bundler drop it:
// the `...FEED.X` spreads would otherwise count as possible side effects).
export const STOCK_REGISTRY_DEVNET: readonly StockListing[] = /* @__PURE__ */ Object.freeze([
  {
    mint: "Hkzvca71JuFQrJnJQfpp79ko49xgx8g6hpuGwdjihtYb",
    symbol: "tTSLA",
    underlying: "TSLA",
    company: "Tesla",
    issuer: TEST_ISSUER,
    ...FEED.TSLA,
    test: true,
  },
  {
    mint: "EBmUwSxuxia4rzfSSUKiqkHb4zraNK26SHfEZitett8Y",
    symbol: "tNVDA",
    underlying: "NVDA",
    company: "NVIDIA",
    issuer: TEST_ISSUER,
    ...FEED.NVDA,
    test: true,
  },
  {
    mint: "D2ijNtVFZdN3LALuCUeWYa9w326UjVAHAjmCXRiuoFa8",
    symbol: "tSPY",
    underlying: "SPY",
    company: "SPDR S&P 500 ETF",
    issuer: TEST_ISSUER,
    ...FEED.SPY,
    test: true,
  },
]);

// Backpack Securities: the generated, checked list (stocks-backpack.ts). The rest verified on
// mainnet RPC 2026-10-05: Token-2022, freeze authority, TransferHook program null. The whole
// list is a pure call so a bundle that does not use it (the web app) drops it.
export const STOCK_REGISTRY_MAINNET: readonly StockListing[] = /* @__PURE__ */ (() => [
  ...STOCK_LIST_BACKPACK.map(([mint, symbol, company, pythFeedId, pythAccount]): StockListing => ({
    mint,
    symbol,
    underlying: symbol,
    company,
    issuer: BACKPACK,
    ...(pythFeedId && pythAccount ? { pythFeedId, pythAccount } : {}),
    test: false,
  })),
  {
    mint: "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB",
    symbol: "TSLAx",
    underlying: "TSLA",
    company: "Tesla",
    issuer: XSTOCKS,
    ...FEED.TSLA,
    test: false,
  },
  {
    mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh",
    symbol: "NVDAx",
    underlying: "NVDA",
    company: "NVIDIA",
    issuer: XSTOCKS,
    ...FEED.NVDA,
    test: false,
  },
  {
    mint: "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W",
    symbol: "SPYx",
    underlying: "SPY",
    company: "SPDR S&P 500 ETF",
    issuer: XSTOCKS,
    ...FEED.SPY,
    test: false,
  },
  {
    mint: "gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo",
    symbol: "NVDAon",
    underlying: "NVDA",
    company: "NVIDIA",
    issuer: ONDO,
    ...FEED.NVDA,
    test: false,
  },
])();

export const STOCK_REGISTRY: Record<StockCluster, readonly StockListing[]> = {
  devnet: STOCK_REGISTRY_DEVNET,
  mainnet: STOCK_REGISTRY_MAINNET,
};

/** Quote tokens stock pairs are priced in. */
export const STOCK_QUOTES_DEVNET: readonly StockQuote[] = /* @__PURE__ */ Object.freeze([
  { mint: "AicW4cTqbzHf9AhRtuq5TpAE263Ybt6WzXxfBUyJT8CZ", symbol: "tUSDC", test: true },
]);
export const STOCK_QUOTES_MAINNET: readonly StockQuote[] = [
  { mint: USDC_MINT_MAINNET, symbol: "USDC", test: false },
];
export const STOCK_QUOTES: Record<StockCluster, readonly StockQuote[]> = {
  devnet: STOCK_QUOTES_DEVNET,
  mainnet: STOCK_QUOTES_MAINNET,
};

/** "devnet" | "mainnet" for a cluster name; null for localnet or anything unknown. */
export function stockCluster(cluster: string): StockCluster | null {
  if (cluster === "devnet") return "devnet";
  if (cluster === "mainnet" || cluster === "mainnet-beta") return "mainnet";
  return null;
}


/** Who finds the route of a stock trade. */
export type StockRouter = "jupiter" | "routerhouse";
/** DEEP's fee on a routed stock trade, bps of the SOL leg (rounded up). Same as the trade bot. */
export const STOCK_ROUTE_FEE_BPS = 100;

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


export function stockListing(cluster: string, mint: string): StockListing | undefined {
  const c = stockCluster(cluster);
  return c ? STOCK_REGISTRY[c].find((s) => s.mint === mint) : undefined;
}

export function stockQuote(cluster: string, mint: string): StockQuote | undefined {
  const c = stockCluster(cluster);
  return c ? STOCK_QUOTES[c].find((q) => q.mint === mint) : undefined;
}

