// ── Your circle (social) ────────────────────────────────────────────────────────────────
// GET social /v1/me/circle → Circle   (signed in; a wallet without a profile follows no one)
//   The viewer's friends (mutual follows; newest follow first, at most CIRCLE_MAX), each with their
//   privacy choices and, when they share it, whether they are online now or away.
// Live: when a friend comes online, the service publishes CircleEvent on each of their
//   friends' "user#<wallet>" channels (at most CIRCLE_FANOUT_MAX per change);
//   "away" and "offline" are time-outs, so clients also refetch the circle every minute.
/** People read per circle (the newest follows). */
export const CIRCLE_MAX = 500;
/** Friends told live when someone comes online; the rest see it on their next refetch. */
export const CIRCLE_FANOUT_MAX = 1_000;
/** Online: a presence ping within the last 2 minutes (as GET /v1/presence counts). */
export const CIRCLE_ONLINE_MS = 2 * 60_000;
/** Away: the last ping was 2 to 15 minutes ago. Older: offline (status null). */
export const CIRCLE_AWAY_MS = 15 * 60_000;
export const ONLINE_VISIBILITY = ["followers", "nobody"];
// ── Friends in a token (main API) ───────────────────────────────────────────────────────
// POST /v1/tokens/:mint/friends {wallets: string[≤ TOKEN_FRIENDS_MAX]} → TokenFriends
//   The listed wallets that traded the token on DEEP (indexed trades, curve and DeepSwap) or
//   hold it now (their associated token account, read from chain), with their newest trade.
//   Clients send only friends whose `publicActivity` is on. 404 for an unknown or hidden token.
export const TOKEN_FRIENDS_MAX = 200;
//# sourceMappingURL=social-friends.js.map