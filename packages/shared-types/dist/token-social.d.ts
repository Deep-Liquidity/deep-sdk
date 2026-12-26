/**
 * Token page social layer: trader faces on the
 * chart, order flow, top traders with results, token facts, swaps as social cards, presence,
 * post views. Every figure comes from the chain or DEEP's indexer; results are exact integer
 * math from a wallet's own trades.
 *
 * Main API (apps/api) unless marked "social".
 */
import type { ProfileCard } from "./social.js";
export interface ChartTrade {
    signature: string;
    /** Event index inside the transaction. */
    index: number;
    trader: string;
    side: "buy" | "sell";
    /** Lamports, decimal string. */
    solAmount: string;
    tokenAmount: string;
    /** Price in lamports per whole token (decimal string), as the indexer derived it. */
    priceLamports: string;
    timestamp: number;
    venue: "curve" | "deepswap";
    /** The token's creator made this trade ("DEV" marker). */
    creator: boolean;
}
export interface ChartTrades {
    mint: string;
    from: number;
    to: number;
    trades: ChartTrade[];
    /** More trades exist in the window than `limit` returned (the oldest were left out). */
    truncated: boolean;
}
export interface OrderFlow {
    mint: string;
    window: "1h" | "24h" | "7d";
    buys: number;
    sells: number;
    /** Lamports, decimal strings. */
    buySol: string;
    sellSol: string;
    /** buySol − sellSol, signed decimal string. */
    netSol: string;
    /** buySol / sellSol × 10 000, null when there were no sells. */
    buySellRatioBps: number | null;
    asOf: number;
}
export interface TokenTrader {
    rank: number;
    wallet: string;
    buys: number;
    sells: number;
    /** Lamports, decimal strings. */
    solIn: string;
    solOut: string;
    /** solOut − cost of the sold tokens; signed; null when complete is false. */
    realized: string | null;
    /**
     * Value of the bought tokens still held on chain at the current price − their cost; signed;
     * null when unknown (incomplete history, no price, or no chain balance).
     */
    unrealized: string | null;
    /** (realized + unrealized) / cost of the tokens still accounted for × 10 000; null when unknown. */
    returnBps: number | null;
    /** The chain balance when it was read (`chainBalance`), else the indexed fills' net. */
    tokensHeld: string;
    creator: boolean;
    complete: boolean;
    /** The wallet's balance of this token on chain at `balancesAsOf`; null when the read failed. */
    chainBalance: string | null;
    /** Bought tokens no longer on chain (sent away or burned), base units; "0" when none. */
    transferredOut: string;
    /** FIFO cost of `transferredOut`, lamports: excluded from the result and from the return. */
    transferredOutCost: string;
    /** Tokens on chain beyond the indexed fills (received by transfer, unknown cost), base units. */
    transferredIn: string;
    /** "transfers": tokens moved in or out by transfer, so the result covers the traded tokens only. */
    pnlPartial: "transfers" | null;
}
export interface TokenTraders {
    mint: string;
    by: "result" | "volume";
    priceLamports: string | null;
    asOf: number;
    /** When the chain balances were read, unix ms; null when they could not be. */
    balancesAsOf: number | null;
    /** Why there are no chain balances ("rpc_unavailable", "rpc_refused"); absent when read. */
    balancesError?: string;
    traders: TokenTrader[];
}
export interface Position {
    mint: string;
    wallet: string;
    buys: number;
    sells: number;
    /** Lamports paid by its buys / received by its sells, as recorded (decimal strings). */
    solIn: string;
    solOut: string;
    /** Base units held: the chain balance, or the indexed fills' net without one. */
    tokensHeld: string;
    /** Base units on chain (all the wallet's token accounts of this mint); null when not read. */
    chainBalance: string | null;
    /** Bought tokens no longer on chain (sent away or burned): left the lots at cost. */
    transferredOut: string;
    /** FIFO cost of `transferredOut`, lamports: neither profit nor loss. */
    transferredOutCost: string;
    /** Tokens on chain beyond the fills (received by transfer): no known cost, never in a result. */
    transferredIn: string;
    /** "transfers" when tokens moved in or out by transfer: the result covers traded tokens only. */
    pnlPartial: "transfers" | null;
    /** Base units still held whose FIFO cost is known (0 when the history is incomplete). */
    costedTokens: string;
    /** Lamports: the FIFO cost of `costedTokens`; null when the history is incomplete. */
    costBasis: string | null;
    /** Average buy price: SOL in × 10^decimals / tokens bought, lamports per whole token (floor). */
    avgEntryLamports: string | null;
    /** Current spot price, lamports per whole token (floor); null without a price. */
    priceLamports: string | null;
    /** `tokensHeld` at spot, lamports (floor); null without a price. */
    valueSol: string | null;
    /** SOL out − FIFO cost of the sold tokens, signed lamports; null when incomplete. */
    realized: string | null;
    /** realized × 10 000 / cost of the sold tokens; null when unknown or nothing sold. */
    realizedBps: number | null;
    /** costedTokens at spot − costBasis, signed lamports (estimate); null when unknown. */
    unrealized: string | null;
    /** unrealized × 10 000 / costBasis; null when unknown or no cost. */
    unrealizedBps: number | null;
    /** (realized + unrealized) × 10 000 / (SOL in − transferredOutCost), as on top traders. */
    returnBps: number | null;
    /**
     * false when the wallet sold more than its indexed buys gave it (tokens came another way
     * first) or its history is longer than the computation reads: no results then.
     */
    complete: boolean;
    asOf: number;
    /** Failed reads (e.g. "chain_balance_rpc_refused"); the figures they feed are null. */
    errors: string[];
}
export interface TokenFacts {
    mint: string;
    createdAt: number;
    /** Whole-unit supply as a decimal string (raw / 10^decimals, exact). */
    supply: string | null;
    decimals: number | null;
    /** Mint authority and freeze authority are both null on chain. */
    mintRenounced: boolean | null;
    freezeRenounced: boolean | null;
    creator: string;
    /** The creator's current token balance (raw, decimal string) and share of supply. */
    creatorBalance: string | null;
    creatorShareBps: number | null;
    /**
     * The chain balance decides when it was read: 0 → "sold-all" (indexed sells cover indexed
     * buys), "never-held" (never bought) or "moved" (tokens left the wallet without a DEEP sell,
     * e.g. a transfer); > 0 → "holding" (no sells) or "sold-some". When the balance read failed:
     * from the creator's indexed trades alone (never "moved"). "moved" was added 2026-10-18.
     */
    creatorStatus: "holding" | "sold-some" | "sold-all" | "never-held" | "moved" | null;
    /** Graduated tokens: the DeepSwap pool and its two-sided liquidity in lamports. */
    pool: string | null;
    liquiditySol: string | null;
    errors: string[];
}
export interface TokenCounts {
    mint: string;
    posts: number;
    messages: number;
    /** Wallets with a token chat message, post or reaction in the last 15 minutes. */
    activeNow: number;
}
export interface Presence {
    online: number;
    asOf: number;
}
export interface Holding {
    mint: string;
    symbol: string | null;
    name: string | null;
    imageUrl: string | null;
    /** Raw balance, decimal string, from chain. */
    balance: string;
    decimals: number;
    /**
     * balance × current price, decimal string, in base units of the token's QUOTE asset
     * (`quoteMint`): lamports only for a SOL-quoted token, DEEP base units for a DEEP pair. The
     * name is kept for older clients. Null when no price.
     */
    valueSol: string | null;
    /** The token's quote mint (wrapped SOL for a SOL pair). Appended 2026-11-29; absent: SOL. */
    quoteMint?: string;
    /** Decimals of `quoteMint` (9 for SOL). Absent: 9. */
    quoteDecimals?: number;
}
export interface Holdings {
    wallet: string;
    /** Only DEEP tokens (launched on Deep Curve). */
    items: Holding[];
    /**
     * Σ `valueSol` of the SOL-quoted holdings only, lamports. Holdings of tokens on another quote
     * are summed per quote in `totalByQuote` and never added here (until 2026-11-29 their quote
     * base units were added in as if they were lamports).
     */
    totalSol: string;
    /**
     * Σ `valueSol` of the holdings on each other quote, keyed by quote mint, in that quote's base
     * units. Absent when the wallet holds no such token. Appended field.
     */
    totalByQuote?: Record<string, {
        quoteDecimals: number;
        value: string;
    }>;
    asOf: number;
    error?: string;
}
/** Re-exported for clients that build face markers. */
export type ChartFace = ChartTrade & {
    profile?: ProfileCard | null;
};
/**
 * creator: the wallet that launched the token · curve: the bonding curve's vault · pool: a
 * DeepSwap pool vault · burned: the incinerator (tokens nobody can move) · deep: another DEEP
 * program account (holder-rewards vault, fee vault, graduation payer) · holder: anyone else.
 */
export type BubbleLabel = "creator" | "curve" | "pool" | "burned" | "deep" | "holder";
export interface Bubble {
    owner: string;
    /** Raw balance summed over the owner's token accounts, decimal string. */
    amount: string;
    /** amount × 10 000 / supply now (floor). */
    shareBps: number;
    label: BubbleLabel;
}
/**
 * A connection the indexer saw between two bubbles: a transfer of this token or of SOL
 * between them, or a common wallet that funded both. Only ever from indexed transactions.
 */
export interface BubbleLink {
    a: string;
    b: string;
    kind: "token-transfer" | "sol-transfer" | "shared-funder";
}
export interface TokenBubbleMap {
    mint: string;
    /**
     * The supply now (burns deducted; the launch supply until the first burn), raw base units
     * (decimal string): the denominator of every share, as in the token stats and holder board.
     */
    supply: string;
    decimals: number;
    /**
     * Distinct owners with a balance, program accounts (curve, pool, burned, deep) left out;
     * null when the read failed.
     */
    holders: number | null;
    /** Largest first, at most `limit`. Empty when the read failed (see `error`). */
    bubbles: Bubble[];
    /**
     * Σ share of the 10 largest wallets ("creator" and "holder" bubbles), bps: "Top 10 hold X%".
     * Supply held by the curve, pools, burned or DEEP program accounts is not counted. Null when
     * the read failed.
     */
    top10ShareBps: number | null;
    /**
     * "not-tracked": the indexer does not record token or SOL transfers between wallets yet, so
     * `links` is empty and clients say "clusters: not tracked yet". Never invented.
     */
    clusters: "tracked" | "not-tracked";
    links: BubbleLink[];
    asOf: number;
    /** rpc_unavailable | rpc_refused: the chain read failed; nothing is guessed. */
    error?: string;
}
/** One non-SOL quote's part of the directory volumes, in its base units (decimal strings). */
export interface DirectoryQuoteVolume {
    quoteMint: string;
    quoteDecimals: number;
    /** Lifetime volume of curve trades + graduation-pool swaps of this quote's tokens. */
    totalVolume: string;
    /** The same over the last 24 h. */
    volume24h: string;
}
export interface TokensDirectoryStats {
    /** Tokens launched on Deep Curve (indexed TokenCreated). */
    launched: number;
    /**
     * Lifetime volume of curve trades + graduation-pool swaps, lamports, of SOL-quoted tokens
     * (amounts in other quotes are never added to lamports; per quote in ProtocolStats.byQuote).
     */
    totalVolume: string;
    /** The same over the last 24 h, lamports: SOL-quoted tokens only, like `totalVolume`. */
    volume24h: string;
    /**
     * `totalVolume` and `volume24h` of the tokens on each other quote (DEEP, USDC, USDT), keyed by
     * quote mint, in that quote's base units (`quoteDecimals` decimals). Never part of the two
     * lamport fields above: amounts in different assets are not added up, and no price is applied.
     * Absent while no token uses another quote. Appended field (2026-11-29).
     */
    volumeByQuote?: Record<string, DirectoryQuoteVolume>;
    /**
     * Σ creatorEarned over every SOL-quoted Creator Rewards token (moderation-hidden ones
     * included), lamports: what trades paid to creators as their reward.
     */
    creatorRewards: string;
    /** The same Σ per non-SOL quote mint, in its base units. Absent without such tokens. */
    creatorRewardsByQuote?: Record<string, string>;
    /**
     * Per Creator Rewards token (reward model "creator"), in the token's quote (lamports for
     * SOL; see TokenSummary.quoteMint): the reward fee its indexed
     * curve trades (TradeEvent.creator_fee) and graduation-pool swaps (the V1 reward fee) paid
     * to its creator. Standard and Holder Rewards tokens are absent, as are hidden tokens.
     */
    creatorEarned: Record<string, string>;
    asOf: number;
}
