/**
 * Friends layer (owner request 2026-10-19, modelled on gomo): "friends" are mutual follows,
 * the wallets the signed-in user follows that follow them back (owner decision 2026-10-22). Their positions in a token (token page "Friends" tab), their trades
 * on the chart ("Friends" toggle), and who of them is online now ("Your circle").
 *
 * Privacy: a friend's trades and holdings are shown only when that friend's
 * `publicActivity` is on; online status only when their `onlineStatus` is "followers" (the
 * default; despite the stored name it means friends, never anyone else).
 */
import type { ProfileCard } from "./social.js";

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

/** Who may see that I am online: my friends ("followers", the default), or nobody. */
export type OnlineVisibility = "followers" | "nobody";
export const ONLINE_VISIBILITY: readonly OnlineVisibility[] = ["followers", "nobody"];

export type CircleStatus = "online" | "away";

export interface CircleFriend extends ProfileCard {
  /** Their privacy choice: when false, clients never show their trades or holdings. */
  publicActivity: boolean;
  /** null: offline, or they hide their online status (`onlineStatus: "nobody"`). */
  status: CircleStatus | null;
  /** Their last presence ping (ISO), only when `status` is set. */
  lastSeenAt: string | null;
}

export interface Circle {
  /** Online first, then away, then the rest in follow order (newest follow first). */
  friends: CircleFriend[];
  /** The viewer has more than CIRCLE_MAX friends (the oldest follows were left out). */
  truncated: boolean;
  asOf: string;
}

/** On "user#<friend>": one of the user's friends came online. */
export interface CircleEvent {
  type: "circle";
  wallet: string;
  status: CircleStatus;
  at: string;
}

// ── Friends in a token (main API) ───────────────────────────────────────────────────────
// POST /v1/tokens/:mint/friends {wallets: string[≤ TOKEN_FRIENDS_MAX]} → TokenFriends
//   The listed wallets that traded the token on DEEP (indexed trades, curve and DeepSwap) or
//   hold it now (their associated token account, read from chain), with their newest trade.
//   Clients send only friends whose `publicActivity` is on. 404 for an unknown or hidden token.
export const TOKEN_FRIENDS_MAX = 200;

export interface TokenFriend {
  wallet: string;
  buys: number;
  sells: number;
  /** Raw token units bought / sold on DEEP, decimal strings. */
  tokensBought: string;
  tokensSold: string;
  /**
   * The balance of the wallet's associated token account (raw units, decimal string), read
   * from chain; null when the read failed (see `errors`).
   */
  balance: string | null;
  /** The newest indexed trade in this token; null when it only holds (e.g. a transfer in). */
  lastTrade: {
    side: "buy" | "sell";
    /** Lamports, decimal string. */
    solAmount: string;
    tokenAmount: string;
    /** unix ms */
    timestamp: number;
    signature: string;
    venue: "curve" | "deepswap";
  } | null;
}

export interface TokenFriends {
  mint: string;
  /** Holders first (largest balance), then by newest trade. */
  friends: TokenFriend[];
  asOf: number;
  /** e.g. "rpc_unavailable", "balance_rpc_refused": balances are null then. */
  errors: string[];
}
