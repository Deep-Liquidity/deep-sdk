// ── Wallet portfolio (docs/INSIGHTS.md "Portfolio") ─────────────────────────────────────────
// GET /v1/traders/:wallet/portfolio
//   A wallet's DEEP tokens and DeepSwap LP positions with their value now, the cost of what it
//   still holds, and its realised and unrealised result, from two sources only: the wallet's
//   own indexed trades (curve trades and swaps in each token's graduation pool) and its token
//   accounts on chain.
//
//   Every amount is an exact integer (decimal string) in base units of the token's PAIR ASSET
//   (`quoteMint`: lamports on a SOL pair, DEEP / USDC / USDT base units otherwise). Amounts in
//   different pair assets are never added together: totals are per pair asset (`totals`), and
//   a SOL figure exists only where the pair asset's exact SOL rate was read (`rate`).
//
//   Cost method: FIFO (`costMethod`), the same book as GET /v1/tokens/:mint/position/:wallet,
//   so a token's row here and its "Your position" card agree to the base unit. A buy adds a
//   lot at what it paid, fees included; a sell uses up the oldest lots first.
//   Tokens that arrived by transfer have NO cost basis: they are valued (`value`) but are in
//   no result (`transferredIn`, `costedTokens`). Tokens sent away leave at cost: neither
//   profit nor loss.
//
//   Estimates, labelled so by every client: `value` and `unrealized` (held tokens at the
//   current spot price, before fees and price impact). A value is never liquidity.
export {};
//# sourceMappingURL=portfolio.js.map