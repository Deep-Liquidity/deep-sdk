/** Where a piece of data came from. UI must label anything that is not "chain" or "indexer". */
export type DataSource = "chain" | "indexer" | "mock";
/**
 * `short`: the pair token was taken out and trading is stopped; the curve can be refilled.
 * `stuck`: sold out, but the pair token's issuer or DeepSwap does not let its pool open.
 * Both can be closed from `closesAt` (null: the pair token is paused, so the wait has not begun).
 * `closed`: it will never trade again; holders swap their tokens for a share of what is left.
 */
export type CurveHalt = {
    state: "short" | "stuck";
    /** unix ms */
    since: number;
    /** unix ms */
    closesAt: number | null;
} | {
    state: "closed";
};
export type TokenLifecycle = "bonding" | "graduating" | "graduated";
export type DiscoveryCategory = "new" | "bonding" | "going-deep" | "near-graduation" | "graduated" | "trending" | "recent";
/**
 * DEEP V1 reward model of a token: chosen at `create_token`, stored on its bonding curve
 * (`BondingCurve.reward_model`: 0 standard, 1 creator, 2 holder) and never changed afterwards.
 */
export type RewardModelId = "standard" | "creator" | "holder";
export declare const REWARD_MODEL_IDS: readonly RewardModelId[];
/** The fee terms a bonding curve snapshotted at launch, basis points, read from its account. */
export interface CurveFeeSnapshot {
    /** DEEP's fee on a buy (`BondingCurve.protocol_fee_bps`). */
    buyProtocolFeeBps: number;
    /** DEEP's fee on a sell (`sell_protocol_fee_bps`; equals the buy rate on a pre-v3 curve). */
    sellProtocolFeeBps: number;
    /**
     * The curve's reward rate on both sides, on top of the protocol fee
     * (`BondingCurve.creator_fee_bps`): to the creator for a standard / creator token, to the
     * holder vault for a holder token.
     */
    rewardBps: number;
}
export interface TokenSocials {
    website?: string;
    /** X (Twitter) profile URL. */
    x?: string;
    telegram?: string;
    discord?: string;
}
/** Token summary as served by the API / mock adapter. Amounts are decimal strings of integers. */
export interface TokenSummary {
    mint: string;
    name: string;
    symbol: string;
    description: string;
    imageUrl?: string;
    creator: string;
    createdAt: number;
    decimals: number;
    /**
     * The asset the curve and its graduation pool are priced in (docs/MULTI_QUOTE.md): its mint,
     * `SOL_QUOTE_MINT` for SOL. Every "sol" amount of this token (reserves, volume, trades,
     * fees) is in base units of this quote, whatever the field is called. Absent on older API
     * builds and mock data: read it as SOL (`tokenQuote`).
     */
    quoteMint?: string;
    /** Decimals of `quoteMint` (9 for SOL). Absent with `quoteMint`. */
    quoteDecimals?: number;
    lifecycle: TokenLifecycle;
    /**
     * The curve is halted because its pair token was taken out of it (stock pairs only,
     * docs/MULTI_QUOTE.md "Stocks as a curve pair"). Absent on every other token. A closed curve
     * keeps `lifecycle: "graduating"`: read `halt` first. Appended field.
     */
    halt?: CurveHalt;
    /** Curve state, integer strings (quote base units / token base units). */
    virtualSolReserves: string;
    virtualTokenReserves: string;
    realSolReserves: string;
    realTokenReserves: string;
    curveSupply: string;
    /** Supply minted at launch (base units). Fixed: burns do not change it; see currentSupply. */
    tokenTotalSupply: string;
    /**
     * The mint's supply on chain now (base units): the launch supply minus every token burned
     * since (and plus any minted, which a DEEP launch cannot do once its mint authority is
     * renounced). Read from the mint account by the indexer on every reconciliation pass (about
     * every 2 minutes) and kept only from a newer slot. Absent until the first read; the launch
     * supply is exact until then. Market cap is price × this supply (supplyNow); it is never
     * liquidity. Appended field.
     */
    currentSupply?: string;
    /** 24h volume in lamports. */
    volume24h: string;
    /**
     * DeepSwap pool SOL reserves (lamports) once graduated: after the latest indexed swap,
     * or as seeded at graduation before any swap.
     */
    poolSolLiquidity?: string;
    /** DeepSwap pool token reserves (base units), same source as poolSolLiquidity. */
    poolTokenReserves?: string;
    /** DeepSwap pool created at graduation, if known. */
    poolAddress?: string;
    priceChange24hBps: number;
    trades24h: number;
    socials: TokenSocials;
    /** Off-chain Metaplex JSON URI recorded on chain at creation (creator-controlled). */
    metadataUri?: string;
    source: DataSource;
    /** Set when DEEP moderation hid this token from listings (on-chain it still exists). */
    moderation?: {
        hidden: true;
        reason: string;
    };
    /** Where `socials` came from (API only; see TokenLinksState). Absent on mock data. */
    linksSource?: LinksSource;
    /** When the creator last signed a links update, unix ms; null when linksSource is "metadata". */
    linksUpdatedAt?: number | null;
    /** DEEP moderation hid this token's links (socials is then empty). */
    linksHidden?: true;
    /**
     * This is the DEEP platform's own token (DEEP), as set by a DEEP operator. At most one mint
     * carries it at a time; look-alikes never do. Absent on mock data.
     */
    official?: true;
    /**
     * The token's reward model, from its on-chain curve account (v3) or its creation event.
     * Absent while the curve account still has the pre-V1 layout (it stores no model) and on
     * tokens whose curve has not been read yet. Appended field.
     */
    rewardModel?: RewardModelId;
    /**
     * The token's own reward rate, basis points per side: what its creator chose at launch
     * (0 for a standard token), charged on the curve and on its DeepSwap graduation pool. From
     * the creation event (`TokenCreated.reward_bps`) and then from the curve account, which wins;
     * equal to `curveFees.rewardBps` once that is known. Absent on tokens created before the
     * event carried it whose curve has not been read yet. Appended field.
     */
    rewardBps?: number;
    /**
     * The curve's own fee snapshot, read from its account. Absent until the curve has been read
     * from chain. Appended field.
     */
    curveFees?: CurveFeeSnapshot;
}
/**
 * The supply market cap is computed with, base units: the mint's current on-chain supply
 * (`currentSupply`, burns deducted) when the API has read it, else the launch supply, which is
 * exact until the first burn. Never the curve or pool reserves: market cap is not liquidity.
 */
export declare function supplyNow(t: Pick<TokenSummary, "currentSupply" | "tokenTotalSupply">): bigint;
export type TradeSide = "buy" | "sell";
export interface Trade {
    signature: string;
    mint: string;
    side: TradeSide;
    trader: string;
    solAmount: string;
    tokenAmount: string;
    timestamp: number;
    source: DataSource;
    /** A swap of a DEEP pool upkeep wallet: only in a lookup of that wallet or signature. */
    upkeep?: true;
}
export interface Candle {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
    /** Real SOL in the curve (or pool) at candle close, SOL. Absent when unknown. */
    liquidity?: number;
}
export type Timeframe = "1m" | "5m" | "15m" | "1h" | "4h" | "24h" | "7d";
export declare const TIMEFRAMES: Timeframe[];
/**
 * Seconds candles, served by the two candle routes next to `Timeframe`. They are kept out of
 * `Timeframe` / `TIMEFRAMES` on purpose: those lists are what existing apps render as timeframe
 * pills. A seconds series is bounded: it covers a recent window only (`SECONDS_CANDLE_WINDOW`).
 * Appended.
 */
export type SecondsTimeframe = "1s" | "5s" | "15s" | "30s";
export declare const SECOND_TIMEFRAMES: SecondsTimeframe[];
/** Every `tf` the candle routes accept: the minute-and-up timeframes, then the seconds ones. */
export type CandleTimeframe = Timeframe | SecondsTimeframe;
export declare const CANDLE_TIMEFRAMES: CandleTimeframe[];
export declare function isSecondsTimeframe(tf: CandleTimeframe): tf is SecondsTimeframe;
/** Bucket width of every candle timeframe, seconds. `Candle.time` is a multiple of it. */
export declare const CANDLE_TIMEFRAME_SECONDS: Record<CandleTimeframe, number>;
/**
 * How far back a seconds series reaches, seconds: the API builds it from the trades of this
 * window only (ending now), so an older trade is never in a seconds response. Use a minute
 * timeframe for anything older.
 */
export declare const SECONDS_CANDLE_WINDOW: Record<SecondsTimeframe, number>;
/** Most candles one candle response holds (`limit` maximum), any timeframe. */
export declare const MAX_CANDLE_LIMIT = 1000;
/** `limit` when the request names none: a seconds timeframe (the others: MAX_CANDLE_LIMIT). */
export declare const DEFAULT_SECONDS_CANDLE_LIMIT = 300;
/**
 * The `data` of a `trades:<mint>` WebSocket frame: the Trade plus what a chart needs to move
 * its forming candle without waiting for the next candle request. Appended, all optional (an
 * older API build sends a plain Trade).
 */
export interface LiveTrade extends Trade {
    /**
     * Spot price right after this trade, in the token's pair asset per whole token: the number
     * the API's candles are built from (`Candle.close` of the bucket this trade is the last of).
     * Absent when the token's creation has not been indexed yet.
     */
    price?: number;
    /** Slot of the transaction. Order trades by (slot, index); `timestamp` is whole seconds. */
    slot?: number;
    /** Event index within the transaction. */
    index?: number;
}
export interface PoolSummary {
    address: string;
    mint: string;
    symbol: string;
    /**
     * "pending": graduated, liquidity released to the migration authority, pool not yet registered.
     * "external": the pool account is owned by an AMM program other than DEEP's (devnet tokens
     * graduated before deep-amm was deployed); set from the on-chain owner, never assumed.
     */
    provider: "deepswap" | "pending" | "external" | "mock";
    /**
     * The pool's quote (SOL_QUOTE_MINT for SOL): `solReserves`, volumes, fees and tvl are in its
     * base units. Absent on older API builds: SOL. Appended field.
     */
    quoteMint?: string;
    solReserves: string;
    tokenReserves: string;
    lpSupply: string;
    lpLockedBps: number;
    volume24h: string;
    /**
     * Total DeepSwap trade fees over 24h, lamports (= lpFees24h + protocolFees24h). The creator
     * fee is charged on top and is NOT included: see creatorFees24h.
     */
    fees24h: string;
    /** Graduation time (or creation time if unknown), unix ms. */
    createdAt: number;
    source: DataSource;
    /** Token name / image (from the token's metadata), when known. */
    name?: string;
    imageUrl?: string;
    /** Graduation time, unix ms (absent if not indexed). */
    graduatedAt?: number;
    /** 24h trade fees that stay in the pool for LPs, lamports. */
    lpFees24h?: string;
    /**
     * 24h protocol (+ fund) share of the trade fee, lamports: DEEP's protocol fee plus the
     * AmmConfig fund fee (fundFees24h), which is 0 under DEEP V1.
     * Net of `referralFees24h`.
     */
    protocolFees24h?: string;
    /**
     * 24h referral shares the pool's swaps paid to approved partners out of DEEP's protocol fee
     * (docs/REFERRALS.md), lamports. Not part of protocolFees24h: fees24h = lpFees24h +
     * protocolFees24h + referralFees24h. Appended field; "0" while no swap names a referrer.
     */
    referralFees24h?: string;
    /**
     * 24h AmmConfig fund-fee part of the trade fee, lamports (0 under DEEP V1; legacy devnet
     * config only). Part of protocolFees24h, never added to it. Field renamed 2026-10-13.
     */
    fundFees24h?: string;
    /**
     * 24h creator fees, lamports: charged on top of the trade fee, so not part of fees24h,
     * lpFees24h or protocolFees24h. The pool's creator and DEEP share it when it is settled on
     * chain (AmmConfig.creator_fee_share_rate). Traders paid fees24h + creatorFees24h in total.
     * 0 for swaps indexed before it was recorded.
     *
     * The name is too narrow under DEEP V1 and is kept for existing consumers: it also counts a
     * V1 pool's reward fees whoever receives them, so on a Holder Rewards pool it is money paid
     * to the token's holders. Prefer creatorRewardFees24h / holderRewardFees24h.
     */
    creatorFees24h?: string;
    /**
     * DEEP V1 Creator Rewards pool: its 24h reward fees (= rewardFees24h), 100% the reward
     * recipient's, lamports. "0" on any other pool. Absent until the pool's fee terms are read.
     */
    creatorRewardFees24h?: string;
    /**
     * DEEP V1 Holder Rewards pool: its 24h reward fees (= rewardFees24h), paid to the token's
     * holder vault for its holders, lamports. "0" on any other pool. Absent until the pool's
     * fee terms are read.
     */
    holderRewardFees24h?: string;
    /**
     * Indexed TVL in lamports: the pool's SOL reserves × 2 (a constant-product pool holds equal
     * value on both sides at its own price). An estimate of pool value, never a market cap.
     */
    tvl?: string;
    /** Price change over 24h, basis points, from indexed trades. */
    priceChange24hBps?: number;
    /** Spot price after the latest indexed state, SOL per whole token. */
    priceSol?: number;
    /** LP state verified on chain; null when it could not be read (RPC error / pool missing). */
    lp?: PoolLpStatus | null;
    /**
     * 24h reward fees of DEEP V1 swaps, lamports: the pool's own reward rate, 100% its reward
     * recipient's (`fees.rewardRecipient`). A PART of creatorFees24h (which also counts a legacy
     * pool's creator fee, shared with DEEP), never added to it. "0" on a legacy pool. Appended
     * field; absent from older API versions.
     */
    rewardFees24h?: string;
    /**
     * The pool's own fee terms, read from its PoolState and AmmConfig (see PairFees). Absent until
     * the pair indexer has read the pool.
     */
    fees?: PairFees;
}
/** One side of a pool's fee, millionths (per 1e6) of the amount it is charged on. */
export interface PairSideFees {
    /** Stays in the pool for liquidity providers. */
    lp: number;
    /** DEEP's part (on a legacy pool: the protocol and fund shares of the trade fee). */
    protocol: number;
    /**
     * DEEP V1: the pool's own reward rate, 100% its reward recipient's. Legacy: the creator fee
     * when the pool has it enabled (shared with DEEP when it is settled).
     */
    reward: number;
    /** lp + protocol + reward: what a trader pays on this side. */
    total: number;
}
/**
 * A DeepSwap pool's own fee terms, read from its PoolState and its AmmConfig (SDK
 * `cpmmPoolFeeRates`). The fee model, reward model, reward rate, recipient and quote token are
 * fixed at pool creation; the LP and DEEP rates are the AmmConfig's and can change.
 */
export interface PairFees {
    /**
     * "legacy": upstream cp-swap semantics (trade fee on the input, optional creator fee), both
     * sides equal. "v1": DEEP V1, side-dependent, every part taken in the quote token.
     */
    feeModel: "legacy" | "v1";
    /** A swap whose INPUT is the quote token (on a legacy pool: any swap). */
    buy: PairSideFees;
    /** A swap whose OUTPUT is the quote token (on a legacy pool: the same as `buy`). */
    sell: PairSideFees;
    /** V1 only: who the reward part is for. Absent on a legacy pool. */
    rewardModel?: RewardModelId;
    /**
     * V1 only: the address the reward part is paid to (`PoolState.pool_creator`): the token's or
     * pool's creator, or the token's deep-rewards holder vault for a holder pool.
     */
    rewardRecipient?: string;
    /** V1 only: the mint every fee part is taken in (SOL's wrapped mint on a TOKEN/SOL pool). */
    quoteMint?: string;
}
/** 24h fees of a DEEP V1 pair, base units of `mint` (the pool's quote token). */
export interface PairFees24h {
    mint: string;
    lp: string;
    /** DEEP's protocol fee, net of `referral`. */
    protocol: string;
    reward: string;
    /** Referral shares paid out of DEEP's protocol fee (docs/REFERRALS.md); absent when none. */
    referral?: string;
}
/**
 * On-chain LP state of a graduation pool.
 * - `poolLpSupply`: the pool account's `lp_supply` (LP units the pool counts as outstanding,
 *   including the units cp-swap locks at creation and never mints).
 * - `lpMintSupply`: the LP mint's circulating SPL supply (what holders could redeem).
 * - `lockedBps` = (poolLpSupply − lpMintSupply) / poolLpSupply: the share of pool liquidity
 *   that nobody holds LP tokens for, i.e. permanently locked.
 * - `burned`: lpMintSupply is 0, so every LP token minted at graduation was burned.
 */
export interface PoolLpStatus {
    /** The AMM program that owns the pool account. */
    program: string;
    lpMint: string;
    poolLpSupply: string;
    lpMintSupply: string;
    lockedBps: number;
    burned: boolean;
    /** Pool reserves read from its vaults (net of accrued fees), lamports / base units. */
    solReserves: string;
    tokenReserves: string;
    slot: number;
    checkedAt: number;
}
/** GET /v1/price/sol: the on-chain Pyth SOL/USD PriceUpdateV2 account. */
export interface SolPrice {
    usd: number;
    /** Confidence interval, USD. */
    conf: number;
    /** Pyth publish time, unix seconds. */
    publishTime: number;
    /** vs the recorded sample nearest 24h ago; null until 24h of samples exist. */
    change24hPct: number | null;
    source: "pyth";
}
/** GET /v1/stats: protocol-wide totals computed from indexed events. Lamports as strings. */
/**
 * ProtocolStats over the tokens of ONE non-SOL quote, in that quote's base units
 * (docs/MULTI_QUOTE.md). Amounts in different assets never add up, so every lamport field of
 * ProtocolStats counts SOL-quoted tokens only and each other quote is reported here.
 */
export interface QuoteStats24h {
    quoteMint: string;
    quoteDecimals: number;
    tokens: number;
    trades24h: number;
    curveVolume24h: string;
    poolVolume24h: string;
    /** Net of curveReferralFees24h, like ProtocolStats.curveProtocolFees24h. */
    curveProtocolFees24h: string;
    curveReferralFees24h: string;
    curveCreatorFees24h: string;
    curveHolderFees24h: string;
    poolLpFees24h: string;
    /** Net of poolReferralFees24h. */
    poolProtocolFees24h: string;
    poolReferralFees24h: string;
    poolCreatorFees24h: string;
    poolRewardFees24h: string;
    /** Σ over this quote's graduation pools of quote reserves × 2. */
    poolTvl: string;
    /** Σ real quote reserves held by its bonding curves that have not graduated. */
    lockedInCurves: string;
}
export interface ProtocolStats {
    tokens: number;
    bonding: number;
    graduating: number;
    graduated: number;
    /** Curve + DeepSwap trades in the last 24h. */
    trades24h: number;
    curveTrades24h: number;
    poolTrades24h: number;
    curveVolume24h: string;
    poolVolume24h: string;
    /** DEEP's protocol fees of bonding-curve trades in 24h, net of `curveReferralFees24h`. */
    curveProtocolFees24h: string;
    /**
     * Referral shares curve trades paid to approved partners out of DEEP's protocol fee in 24h
     * (docs/REFERRALS.md), lamports. Appended field; "0" while no trade names a referrer.
     */
    curveReferralFees24h?: string;
    /**
     * Reward fees taken by bonding-curve trades in 24h that go to token creators / to holder
     * vaults (TradeEvent.creator_fee / holder_fee), lamports. Appended fields.
     */
    curveCreatorFees24h?: string;
    curveHolderFees24h?: string;
    poolLpFees24h: string;
    /**
     * DEEP's (+ fund) share of DeepSwap trade fees in 24h, net of `poolReferralFees24h`. Excludes
     * its share of creator fees.
     */
    poolProtocolFees24h: string;
    /** Referral shares DeepSwap swaps paid out of DEEP's protocol fee in 24h. Appended field. */
    poolReferralFees24h?: string;
    /**
     * The AmmConfig fund-fee part of poolProtocolFees24h, lamports (0 under DEEP V1). Field renamed 2026-10-13.
     */
    poolFundFees24h?: string;
    /**
     * DeepSwap creator fees in 24h (see PoolSummary.creatorFees24h): on top of, and not part
     * of, poolLpFees24h and poolProtocolFees24h. Undivided: the creator/DEEP split happens at
     * settlement.
     */
    poolCreatorFees24h?: string;
    /**
     * The part of poolCreatorFees24h charged by DEEP V1 swaps: each pool's own reward rate, 100%
     * its reward recipient's (never shared with DEEP). Appended field.
     */
    poolRewardFees24h?: string;
    /** Σ over DeepSwap pools of SOL reserves × 2 (see PoolSummary.tvl). */
    poolTvl: string;
    /** Σ real SOL reserves held by bonding curves that have not graduated. */
    solLockedInCurves: string;
    /**
     * Every lamport and trade-count field above counts SOL-quoted tokens only (the token counts
     * count every token). Tokens on another quote (DEEP, USDC, USDT) are reported here per quote
     * mint, in that quote's base units. Absent while no token uses another quote. Appended field.
     */
    byQuote?: Record<string, QuoteStats24h>;
    /** unix ms when computed. */
    asOf: number;
    source: "indexer";
}
/** One side of DeepPairsSummary: how many accounts were summed, what they hold, as of which slot. */
export interface DeepPairsHolding {
    count: number;
    /** DEEP, base units. */
    amount: string;
    /** The newest indexed state among the accounts summed; null when there is none. */
    slot: number | null;
}
/**
 * GET /v1/deep-pairs/summary: the DEEP that DEEP's own programs hold as a pairing asset right
 * now (docs/DEEP_PAIRS_STORY.md). `curves`: the real DEEP reserves of bonding curves priced in
 * DEEP that have not graduated. `pools`: the DEEP side of every DeepSwap pool that has DEEP as
 * one of its two tokens (reserves net of accrued fees), graduation pools included. A graduated
 * token's DEEP is counted once, in its pool. Both move with every trade; neither is a price, a
 * value in dollars or a promise. Amounts are base units of `mint` as strings.
 */
export interface DeepPairsSummary {
    /** DEEP's mint on this cluster, from the quote registry. */
    mint: string;
    symbol: string;
    decimals: number;
    curves: DeepPairsHolding;
    pools: DeepPairsHolding;
    /** curves.amount + pools.amount. */
    total: string;
    /** The newer of the two slots; null when nothing was summed. */
    slot: number | null;
    /** unix ms when computed. */
    asOf: number;
    source: "indexer";
}
export interface TokenHolder {
    owner: string;
    tokenAccount: string;
    /** base units */
    amount: string;
    /** Share of total supply, basis points. */
    shareBps: number;
    /** Program-owned accounts: the bonding-curve vault or an AMM pool vault. */
    label: "bonding-curve" | "pool" | null;
}
export interface TokenLinks {
    twitter: string | null;
    telegram: string | null;
    website: string | null;
    discord: string | null;
}
/** Where a token's displayed image comes from; DEEP's storage is the only place it is loaded from. */
export type TokenImageSource = "deep" | "ipfs" | "none";
/** GET /v1/tokens/:mint/stats */
export interface TokenStats {
    mint: string;
    creator: string;
    /** unix ms */
    createdAt: number;
    /** SOL per whole token, from the latest indexed state. */
    priceSol: number;
    /** Highest/lowest post-trade spot price over 24h (incl. the price entering the window). */
    high24h: number | null;
    low24h: number | null;
    /** Lamports. total = curve + pool. */
    volume24h: {
        total: string;
        curve: string;
        pool: string;
    };
    buyVolume24h: string;
    sellVolume24h: string;
    trades24h: number;
    buys24h: number;
    sells24h: number;
    holders: {
        /** Token accounts with a non-zero balance; null when the RPC refused the query. */
        count: number | null;
        /**
         * Distinct owners with a non-zero balance, NOT counting the bonding curve's vault or a
         * DeepSwap pool's vault (they appear in `top` with a label). This is the holder count.
         */
        owners: number | null;
        top: TokenHolder[] | null;
        asOf: number;
        error?: string;
    };
    /** Sanitized fields from the token's metadata JSON (fetched server-side). */
    metadata: {
        description: string | null;
        /** Always a URL on DEEP's storage (its IPFS gateway), or null: never a creator's host. */
        image: string | null;
        /**
         * Why there is (no) image. "deep": the metadata names an object on DEEP's storage. "ipfs":
         * it names an IPFS CID elsewhere that DEEP's node holds, shown through DEEP's gateway.
         * "none": no image, or one hosted somewhere DEEP does not load images from.
         */
        imageSource: TokenImageSource;
        links: TokenLinks;
        /** "uri": fetched from the metadata URI; "indexer": stored copy; "none": unavailable. */
        source: "uri" | "indexer" | "none";
    };
    source: "indexer";
    /** Where metadata.links came from: the metadata JSON, or a links update the creator signed. */
    linksSource?: LinksSource;
    /** When the creator last signed a links update, unix ms; null when linksSource is "metadata". */
    linksUpdatedAt?: number | null;
    /** DEEP moderation hid this token's links (metadata.links are then all null). */
    linksHidden?: true;
}
/** A wallet's trade with its venue. GET /v1/traders/:wallet/trades */
export interface TraderTrade extends Trade {
    venue: "curve" | "deepswap";
    symbol: string | null;
    name: string | null;
}
/** GET /v1/network: live cluster info read from RPC by the API. */
export interface NetworkInfo {
    cluster: string;
    slot: number;
    blockHeight: number;
    epoch: number;
    slotIndex: number;
    slotsInEpoch: number;
    /** Transactions per second over the sampled window (incl. votes); null without samples. */
    tps: number | null;
    /** Non-vote transactions per second; null without samples. */
    nonVoteTps: number | null;
    /** Seconds covered by the performance samples. */
    sampleSeconds: number;
    /** getEpochInfo round trip measured by the API server, ms. */
    rpcLatencyMs: number;
    asOf: number;
}
/** Uptime Kuma heartbeat states. */
export type MonitorState = "up" | "down" | "pending" | "maintenance";
export interface MonitorStatus {
    id: number;
    name: string;
    group: string;
    /** From the latest heartbeat; null when there is none. */
    state: MonitorState | null;
    /** Latest ping, ms. */
    pingMs: number | null;
    /** 0..1 */
    uptime24h: number | null;
    /** 0..1; null when the status page does not publish it. */
    uptime30d: number | null;
    /** Oldest first. */
    heartbeats: {
        state: MonitorState;
        time: number;
        pingMs: number | null;
    }[];
}
export interface ProgramStatus {
    name: "deep-curve" | "deep-amm" | "deep-rewards";
    programId: string;
    deployed: boolean;
    upgradeAuthority: string | null;
    lastDeploySlot: number | null;
    /** Executable hash recorded for the release. */
    releaseHash: string;
    /** solana-verify hash of the deployed ProgramData, computed live (cached); null if unread. */
    deployedHash: string | null;
    /** deployedHash === releaseHash; null when deployedHash is unknown. */
    matchesRelease: boolean | null;
}
export interface StatusIncident {
    title: string;
    content: string;
    style: string;
    createdAt: number | null;
    updatedAt: number | null;
}
/**
 * How the DEEP API reaches Solana. `degraded`: the main RPC endpoint is out of quota or failing
 * and a backup answers; `down`: the last call got no answer from any endpoint. The worst state
 * any API instance saw in the last minute. Never names an endpoint or a provider.
 */
export interface RpcHealth {
    state: "ok" | "degraded" | "down";
    /** unix ms the state began; null while ok. */
    since: number | null;
}
/** GET /v1/status */
export interface ServiceStatus {
    title: string;
    monitors: MonitorStatus[];
    incident: StatusIncident | null;
    maintenance: {
        id: number;
        title: string;
        description: string;
        status: string;
    }[];
    programs: ProgramStatus[] | null;
    programsError?: string;
    /** Absent when the API has no RPC connection. */
    rpc?: RpcHealth;
    asOf: number;
}
/** A DEEP multisig proposal that still needs attention (GET /v1/governance). */
export interface GovernanceProposal {
    /** Squads transaction index (decimal string: a u64). */
    index: string;
    /** Squads proposal status, or "no-proposal" for a transaction not yet proposed. */
    status: string;
    /** unix seconds the status was entered; null while executing or before a proposal exists */
    statusAt: number | null;
    approvals: number;
    rejections: number;
    kind: "vault" | "config" | "batch" | "unknown";
    /** What the transaction does, e.g. the programs and instructions it calls. */
    summary: string;
    /** A later config change made it stale: it can no longer execute. */
    stale: boolean;
    /** unix seconds the time lock releases it (approved proposals only). */
    executableAt: number | null;
}
/**
 * GET /v1/governance: the DEEP Squads multisig as the API watches it, so anyone can see a
 * pending proposal before its time lock releases. `enabled` is
 * false when the API watches no multisig on this cluster; everything else is then null.
 */
export interface GovernanceStatus {
    enabled: boolean;
    /** The watch's last poll failed; `pending` may be stale. */
    failing: boolean;
    /** unix ms of the last successful poll. */
    lastRunAt: number | null;
    cluster: string | null;
    multisig: string | null;
    threshold: number | null;
    timeLockSeconds: number | null;
    pending: GovernanceProposal[];
    asOf: number;
}
/** Token-2022 extensions on a mint, by their spl-token `ExtensionType` name (e.g. "TransferFeeConfig"). */
export type MintExtension = string;
export interface PairToken {
    mint: string;
    /** From the mint's metadata; a shortened mint address when it has none. */
    symbol: string;
    name?: string;
    imageUrl?: string;
    decimals: number;
    tokenProgram: "spl-token" | "token-2022";
    /** Token-2022 only; empty for SPL Token mints. */
    extensions: MintExtension[];
    /** Mint has a freeze authority (the issuer can freeze holders' accounts, pool vaults included). */
    freezable: boolean;
    /**
     * Token-2022 ScaledUiAmount multiplier in effect now (1 when the mint has none). Balances,
     * reserves and volumes are raw; a displayed amount is raw × multiplier and a displayed price
     * per token is the raw price ÷ multiplier (issuers use it for splits and dividends).
     */
    uiMultiplier: number;
    /** Where symbol/name came from. "none": the mint has no readable metadata. */
    metadataSource: "deep" | "metaplex" | "token-2022" | "none";
    /**
     * Set when the mint's TransferHook extension points at a program (an ACTIVE hook). deep-amm
     * does not forward hook accounts yet, so such a pool cannot move this token: the UI blocks
     * trading and pool creation for it (docs/STOCK_PAIRS.md).
     */
    transferHookProgram?: string;
}
export interface PairSummary {
    /** Pool account address. */
    address: string;
    /** "graduation": created by deep-curve at graduation. "user": created by anyone via deep-amm. */
    kind: "graduation" | "user";
    token0: PairToken;
    token1: PairToken;
    /** Vault balances net of accrued protocol/fund/creator fees, base units. Chain wins. */
    reserve0: string;
    reserve1: string;
    lpMint: string;
    /** The pool account's lp_supply, LP base units. */
    lpSupply: string;
    ammConfig: string;
    /** Trade fee, millionths of the input, from the pool's AmmConfig. */
    tradeFeeRate: number;
    /** Share of the trade fee that does not go to LPs (protocol + fund), millionths. */
    protocolShareRate: number;
    /** Pool creator, when the creation transaction was indexed. */
    creator?: string;
    /** Unix seconds from which swaps are allowed (cp-swap open_time). */
    openTime: number;
    /** Creation time, unix ms (first seen time when the creation was not indexed). */
    createdAt: number;
    /** token1 per whole token0 at the current reserves. Presentation only. */
    price: number;
    /** 24h volume on each side, base units (sum of that token's amounts across swaps). */
    volume24h0: string;
    volume24h1: string;
    trades24h: number;
    priceChange24hBps: number;
    /** Slot of the reserves read. */
    slot: number;
    source: DataSource;
    /**
     * The pool's own fee per side with its LP / DEEP / reward parts (see PairFees). Appended
     * field: absent on a pair stored before it was indexed (until its next refresh); then
     * `tradeFeeRate` is all that is known.
     */
    fees?: PairFees;
    /**
     * DEEP V1 pools only: the LP, DEEP and reward fees of the last 24h, summed from each swap's
     * `SwapFeesV1` event (exact, in the quote token). Absent on a legacy pool, whose fees are on
     * the input token of each swap.
     */
    fees24h?: PairFees24h;
}
export interface PairTrade {
    signature: string;
    /** Event index within the transaction. */
    index: number;
    pair: string;
    trader: string;
    /** True when token0 went in and token1 came out. */
    zeroForOne: boolean;
    /** Amounts that moved, base units, without Token-2022 transfer fees. */
    amount0: string;
    amount1: string;
    /**
     * Legacy pool: the trade fee, charged on the input token, base units. DEEP V1 pool (`v1`
     * present): the LP + DEEP parts, in the pool's quote token (see `v1`).
     */
    fee: string;
    /** token1 per whole token0 after the swap. */
    price: number;
    slot: number;
    timestamp: number;
    source: DataSource;
    /**
     * DEEP V1 swaps only: the exact fee parts from the swap's `SwapFeesV1` event, all in the
     * pool's quote token (`feeMint`). On a sell the quote amount is already net of all three.
     */
    v1?: {
        /** True when the input was the quote token (the fee came off the input). */
        isBuy: boolean;
        feeMint: string;
        lpFee: string;
        protocolFee: string;
        rewardFee: string;
        rewardModel: RewardModelId;
    };
}
/**
 * GET /v1/pairs                         → PairSummary[]
 * GET /v1/pairs/:address                → PairSummary (404 when not a deep-amm pool)
 * GET /v1/pairs/:address/trades         → PairTrade[] (newest first)
 * GET /v1/pairs/:address/candles?tf=1m  → Candle[] (price = token1 per token0; volume in token1)
 *   `tf` is a CandleTimeframe; `limit` (1..MAX_CANDLE_LIMIT) keeps the newest candles.
 */
export type PairsApi = never;
/**
 * One bucket of DeepSwap pool TVL history.
 * GET /v1/stats/tvl?days=30            → TvlPoint[] (all DeepSwap graduation pools)
 * GET /v1/pools/:address/tvl?days=30   → TvlPoint[] (one pool; 404 when unknown)
 *
 * Buckets are hourly for `days` ≤ 7 and daily (UTC) otherwise, oldest first, ending with the
 * bucket that contains "now". Buckets before the first pool existed are left out, so the
 * series can be shorter than the window (or empty).
 *
 * Limit: history is rebuilt from the graduation seed and each indexed swap's reserves, so a
 * past bucket does not show liquidity added or removed outside swaps. Only the last bucket,
 * which is the current reconciled value (the same one as ProtocolStats.poolTvl), does.
 */
export interface TvlPoint {
    /** Bucket start, unix seconds. */
    time: number;
    /** TVL at the end of the bucket, lamports: SOL reserves × 2 (see PoolSummary.tvl). */
    tvl: string;
}
/** One bucket of DEEP's activity history (GET /v1/stats/history). Lamports as strings. */
export interface ProtocolHistoryBucket {
    /** Bucket start, unix seconds. */
    time: number;
    /** Bonding-curve trades in the bucket. */
    curveTrades: number;
    /** DeepSwap graduation-pool swaps in the bucket. */
    poolTrades: number;
    /** SOL traded on bonding curves, lamports. */
    curveVolume: string;
    /** SOL traded in DeepSwap graduation pools, lamports. */
    poolVolume: string;
    /** Tokens launched (TokenCreated) in the bucket. */
    launches: number;
    /** Tokens graduated (Graduated) in the bucket. */
    graduations: number;
}
/**
 * GET /v1/stats/history?days=30: DEEP's trades, volume, launches and graduations per time
 * bucket, exact sums of the indexed events (the same ones ProtocolStats sums over 24h).
 *
 * Buckets are hourly for `days` ≤ 7 and daily (UTC) otherwise, as in TvlPoint; the window is
 * the `days` ending with the bucket that contains "now", and EVERY bucket of the window is
 * listed, oldest first, zero when nothing happened (so `days=1` is the last 24 hours, hour by
 * hour). Orphan trades (ones whose launch is not indexed yet) count as trades.
 */
export interface ProtocolHistory {
    days: number;
    bucketSeconds: number;
    /** First bucket start of the window, unix seconds. */
    from: number;
    /** Last bucket start of the window (the bucket that contains "now"), unix seconds. */
    to: number;
    buckets: ProtocolHistoryBucket[];
    source: "indexer";
}
/** A token the wallet launched, as named in its history. */
export interface CreatorHistoryToken {
    mint: string;
    symbol: string;
    name: string;
    /**
     * The token's quote (SOL_QUOTE_MINT for SOL): this token's bucket amounts are in its base
     * units. Never add amounts of tokens with different quotes. Appended field.
     */
    quoteMint?: string;
    quoteDecimals?: number;
}
/**
 * One token's indexed trading in one time bucket. Every amount is lamports as a decimal string
 * and an exact sum of indexed events, never an estimate. Only buckets with at least one trade
 * are listed: a (bucket, token) that is missing had no trades.
 */
export interface CreatorHistoryBucket {
    /** Bucket start, unix seconds. */
    time: number;
    mint: string;
    /** Trades in the bucket, curve and DeepSwap together. */
    trades: number;
    /** SOL volume on the bonding curve. */
    curveVolume: string;
    /** SOL volume in the token's DeepSwap graduation pool. */
    poolVolume: string;
    /** Curve reward fees paid to the creator (TradeEvent.creator_fee). 0 on a Holder Rewards token. */
    curveCreatorFees: string;
    /**
     * DeepSwap V1 reward fees of the token's graduation pool, counted only when that pool's reward
     * goes to this creator (a Creator Rewards pool): 100% the creator's.
     */
    poolCreatorFees: string;
    /**
     * The creator fee charged by a legacy (pre-V1, devnet only) graduation pool, GROSS: the
     * creator and DEEP share it when it is settled on chain, so it is not the creator's income
     * and is never added to the two fields above.
     */
    poolLegacyCreatorFees: string;
}
/**
 * GET /v1/creators/:creator/history?days=30: fees earned and volume of the tokens a wallet
 * launched, per token and time bucket.
 *
 * Buckets are hourly for `days` ≤ 7 and daily (UTC) otherwise, as in TvlPoint. The window is
 * the `days` ending with the bucket that contains "now": `from` and `to` are its first and last
 * bucket starts. Fees are what the trades charged for the creator (accrued on the curve and
 * pool accounts), whether or not they were claimed. Reward fees of pools the wallet opened
 * itself with `initialize_v1` (not graduation pools) are not part of this series.
 */
export interface CreatorHistory {
    creator: string;
    days: number;
    bucketSeconds: number;
    /** First bucket start of the window, unix seconds. */
    from: number;
    /** Last bucket start of the window (the bucket that contains "now"), unix seconds. */
    to: number;
    /** Every token the wallet launched, oldest first, including ones without a trade in the window. */
    tokens: CreatorHistoryToken[];
    /** Oldest first, then by mint. */
    buckets: CreatorHistoryBucket[];
    source: "indexer";
}
/**
 * "metadata": the links in the token's Metaplex JSON (as uploaded at launch).
 * "creator": a links update the creator signed with the wallet that created the token; it
 * replaces the metadata links as a whole (a null slot removes that link).
 */
export type LinksSource = "metadata" | "creator";
/**
 * POST /v1/tokens/:mint/links. The signed text is `buildLinksMessage` from @deep/sdk over
 * { mint, cluster, links, issuedAt, nonce }; see docs/ARCHITECTURE.md.
 */
export interface UpdateTokenLinksRequest {
    /** Full https URLs (handles already expanded) or null. */
    links: TokenLinks;
    /** Canonical ISO time (toISOString), within ±5 min of the server clock. */
    issuedAt: string;
    /** 32 lowercase hex characters, single use. */
    nonce: string;
    /** ed25519 signature over the message's UTF-8 bytes, base58. */
    signature: string;
    /** The signing wallet, base58; must be the token's creator as recorded on chain. */
    publicKey: string;
}
export interface UpdateTokenLinksResponse {
    mint: string;
    links: TokenLinks;
    linksSource: "creator";
    linksUpdatedAt: number;
}
/**
 * Error codes of POST /v1/tokens/:mint/links ({ error, field? }):
 * 400 invalid_body | invalid_link (field) | bad_issued_at | stale_message,
 * 401 bad_signature, 403 not_creator | links_hidden, 404 not_found,
 * 409 nonce_used | superseded, 413 body too large, 429 rate limited,
 * 503 rpc_unavailable | chain_read_failed.
 */
export type UpdateTokenLinksError = "invalid_body" | "invalid_link" | "bad_issued_at" | "stale_message" | "bad_signature" | "not_creator" | "links_hidden" | "not_found" | "nonce_used" | "superseded" | "rpc_unavailable" | "chain_read_failed";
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
/** The DEEP fee vault as the public API reports it: totals and timing. */
export interface FeeVaultStatus {
    source: "chain";
    cluster: string;
    feeVault: string;
    feeVaultWsol: string;
    initialized: boolean;
    vaultLamports: string;
    vaultWsol: string;
    pendingRevenue: string;
    minDistributeLamports: string;
    /** All DEEP revenue distributed so far, lamports. */
    baseTotal: string;
    distributions: number;
    lastDistributeAt: number | null;
    nextDistributionAt: string;
    /** Latest distributions, newest first: when and how much DEEP revenue was distributed. */
    history: {
        signature: string;
        index: number;
        slot: number;
        timestamp: number;
        base: string;
    }[];
}
/** One deep-curve `sweep_holder_fees` (HolderFeesSwept event), as indexed. */
export interface HolderFeeSweep {
    signature: string;
    /** Event index within the transaction's fee events. */
    index: number;
    slot: number;
    /** Unix seconds (block time). */
    timestamp: number;
    mint: string;
    /** deep-rewards PDA ["holder_vault", mint] that received the lamports. */
    holderVault: string;
    /** Lamports moved, decimal string. */
    amount: string;
}
/**
 * Every token launched on DEEP gets a mint address that ends in this (base58, exact case)
 * whenever a pre-ground keypair is available. The one place the suffix is written.
 */
export declare const VANITY_MINT_SUFFIX = "deep";
/** A pre-ground mint keypair from `POST /v1/launch/mint`. Handed out once, never again. */
export interface VanityMint {
    /** The mint address (base58); ends in `VANITY_MINT_SUFFIX`. */
    mint: string;
    /** The 64-byte ed25519 secret key (seed + public key), base58. It only signs `create_token`. */
    secretKey: string;
}
/** `vanity` is null when no keypair is ready: the launch then uses an ordinary random mint. */
export interface VanityMintResponse {
    vanity: VanityMint | null;
}
/**
 * DEEP's own token per cluster (the mainnet DEEP token, mint
 * `DpyVL7crxmDAgKuCZ6heGVkPzGAWyx7fkRDRrASadeep`). The app and the bots label it "Official DEEP
 * token"; nothing else is ever labelled official. Devnet has none.
 */
export declare const OFFICIAL_TOKEN_MINTS: Readonly<Record<"mainnet-beta" | "devnet", readonly string[]>>;
export declare function isOfficialToken(cluster: string, mint: string): boolean;
export * from "./seasons.js";
export * from "./growth.js";
export * from "./quotes.js";
export * from "./stats-history.js";
