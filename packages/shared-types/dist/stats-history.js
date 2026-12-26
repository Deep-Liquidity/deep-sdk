/**
 * Daily fee and reward series: GET /v1/stats/fees and GET /v1/stats/rewards.
 *
 * Exact sums of the indexed trades' own events per UTC day. Amounts are integer strings in base
 * units of the asset they are listed under; amounts of different assets are never added.
 */
/** The `days` query of both routes. "all" starts at the first day with an indexed fee. */
export const STATS_SERIES_WINDOWS = ["7", "30", "all"];
//# sourceMappingURL=stats-history.js.map