// ───────────── DEEP Social insights: trader reputation and the creator dashboard ─────────────
//
// GET /v1/traders/:wallet/reputation  → TraderReputation
// GET /v1/creators/:creator/dashboard → CreatorDashboard
//
// Every figure is an exact integer sum of indexed DEEP events (curve trades and graduation-pool
// swaps) or a chain read, labelled with the window it covers and the number of trades behind
// it. Nothing is estimated or extrapolated: when the indexer holds only part of a wallet's
// history the response says so in `coverage`. Amounts are lamports as decimal strings; a
// signed amount (a realized result) may start with "-". See docs/INSIGHTS.md.
export {};
//# sourceMappingURL=insights.js.map