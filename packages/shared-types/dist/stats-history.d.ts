/**
 * Daily fee and reward series: GET /v1/stats/fees and GET /v1/stats/rewards.
 *
 * Exact sums of the indexed trades' own events per UTC day. Amounts are integer strings in base
 * units of the asset they are listed under; amounts of different assets are never added.
 */
/** The `days` query of both routes. "all" starts at the first day with an indexed fee. */
export declare const STATS_SERIES_WINDOWS: readonly ["7", "30", "all"];
export type StatsSeriesWindow = (typeof STATS_SERIES_WINDOWS)[number];
/** The asset a series is in. */
export interface StatsSeriesAsset {
    mint: string;
    symbol: string;
    decimals: number;
}
export interface StatsSeriesWindowInfo {
    days: StatsSeriesWindow;
    /** Always 86400: UTC days. */
    bucketSeconds: number;
    /** First and last day of the window (00:00 UTC, unix seconds). The last one is today, unfinished. */
    from: number;
    to: number;
    /**
     * How many assets with fees in the window are left out because they are not on DEEP's list of
     * pair assets (pools anyone opened between two other tokens). 0 = nothing is missing.
     */
    otherAssets: number;
    source: "indexer";
}
/** One UTC day of DEEP's trade fees in one asset, net of referral shares. */
export interface FeeSeriesDay {
    /** Day start (00:00 UTC), unix seconds. */
    time: number;
    /** Fees of bonding-curve trades. */
    curve: string;
    /** DEEP's part of DeepSwap swap fees, every pool. */
    deepSwap: string;
    /** curve + deepSwap. */
    total: string;
}
/** DEEP fees that no indexed trade event states, so they are not in the series. */
export type FeeSourceNotIncluded = "launchFees" | "migrationFees" | "createPoolFees" | "routingFees" | "botFees";
/** GET /v1/stats/fees */
export interface FeeSeries extends StatsSeriesWindowInfo {
    /** SOL first (always listed), then the other pair assets with fees in the window. */
    assets: (StatsSeriesAsset & {
        /** Sum of the listed days. */
        total: string;
        /** Every day of the window, oldest first, "0" when nothing was charged. */
        series: FeeSeriesDay[];
    })[];
    notIncluded: FeeSourceNotIncluded[];
}
/** One UTC day of reward fees in one asset, by who they go to. Charged, not claimed. */
export interface RewardSeriesDay {
    time: number;
    creatorRewards: string;
    holderRewards: string;
}
/** GET /v1/stats/rewards */
export interface RewardSeries extends StatsSeriesWindowInfo {
    assets: (StatsSeriesAsset & {
        creatorRewardsTotal: string;
        holderRewardsTotal: string;
        series: RewardSeriesDay[];
    })[];
}
