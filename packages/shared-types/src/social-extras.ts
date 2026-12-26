/**
 * DEEP Social, wave 3b (docs/SOCIAL.md "Wave 3b"): prediction polls, referral links, group
 * chat extras. Same service, auth, safety rules and realtime as Phase 1 (social.ts).
 *
 * Defaults:
 *  - Polls pay POINTS only. Points have no money value, cannot be bought, sold or redeemed,
 *    and no fee is charged. They exist for leaderboards and badges.
 *  - Referral links TRACK who brought whom. They pay nothing: referral payouts remain for
 *    on-chain approved partners only (docs/REFERRALS.md).
 */
import type { QuoteScope } from "./quotes.js";
import type { ProfileCard } from "./social.js";

// ── Prediction polls ────────────────────────────────────────────────────────────────────
// One open poll per token at a time, created by the token's creator or a DEEP moderator, or
// automatically by the service when a curve crosses 50% depth ("Graduates within 24 h?").
// Resolution is automatic from chain state (graduation time) or by a moderator for free-text
// polls. Everyone with a profile may vote once; votes are final.
// GET  /v1/tokens/:mint/poll                 → Poll | null
// POST /v1/tokens/:mint/poll  CreatePoll     → Poll   (creator / moderator)
// POST /v1/polls/:id/vote {option}           → Poll   (one vote per wallet, final)
// POST /v1/polls/:id/resolve {option}        → Poll   (moderator; auto-resolved polls refuse)
// GET  /v1/polls/:id                         → Poll
// GET  /v1/me/points                         → Points
// Channel: "token:<mint>" gets {type:"poll", poll} on create, vote counts (throttled) and resolve.
export const POLL_OPTIONS_MAX = 4;
export const POLL_QUESTION_MAX = 120;
export const POLL_POINTS_WIN = 10;
/** Longest option label of a custom poll. */
export const POLL_OPTION_MAX = 40;
/** A custom poll stays open 1..POLL_HOURS_MAX hours. */
export const POLL_HOURS_MAX = 168;
/** Curve depth (tokens sold / curve supply, bps) at which the automatic poll opens. */
export const POLL_AUTO_DEPTH_BPS = 5_000;
/** The automatic poll: question, option ids and lifetime. */
export const POLL_AUTO = {
  question: "Graduates within 24 h?",
  options: [
    { id: "yes", label: "Yes" },
    { id: "no", label: "No" },
  ],
  hours: 24,
} as const;

export type PollKind = "graduation-24h" | "custom";
export type PollResolution = "chain" | "moderator" | "expired";
/** A custom poll still unresolved this many days after it closed expires without a result. */
export const POLL_EXPIRE_DAYS = 7;

export interface PollOption {
  id: string;
  label: string;
  votes: number;
}

export interface Poll {
  id: string;
  mint: string;
  kind: PollKind;
  question: string;
  options: PollOption[];
  /** Who opened it; "deep" for an automatic poll. */
  createdBy: ProfileCard | "deep";
  createdAt: string;
  /** When voting closes (ISO). */
  closesAt: string;
  /** Winning option id once resolved, else null. */
  resolvedOption: string | null;
  resolvedAt: string | null;
  /**
   * How the result was decided; null while open. "expired": a custom poll no moderator resolved
   * within POLL_EXPIRE_DAYS after it closed, closed without a result (no winner, no points).
   */
  resolution: PollResolution | null;
  /** Viewer-relative. */
  myVote: string | null;
  totalVotes: number;
}

export interface CreatePoll {
  question: string;
  options: string[];
  /** Hours until voting closes (1–168). */
  hours: number;
}

export interface Points {
  wallet: string;
  total: number;
  /** Newest first, at most 50. */
  history: { points: number; reason: "poll-win"; pollId: string; at: string }[];
}

/**
 * Published to "token:<mint>" when a poll opens, when its vote counts change (at most once
 * per 2 s per poll; the final count always follows) and when it resolves. `poll.myVote` is
 * null in an event (it is viewer-relative).
 */
export interface PollEvent {
  type: "poll";
  poll: Poll;
}
export type ExtrasRealtimeEvent = PollEvent;

/**
 * Errors of the poll routes ({error, reason?}): 400 invalid_poll (reason: question | options |
 * hours | option), 403 forbidden (not-creator | no-profile | muted | banned | auto-resolves),
 * 404 not_found, 409 poll_open (a poll is already open for the token) | closed (voting is
 * over) | already_voted | already_resolved.
 */
export type PollError = never;

// ── Referral links (tracking only; no payout) ───────────────────────────────────────────
// Every profile has a code (its username). A visitor who opens any DEEP link with
// `?ref=<code>` and later signs in to DEEP Social is attributed once, permanently, to that
// code, unless they are the referrer. Attribution is recorded off chain in the social DB and
// never touches fees, the fee vault or the 90/10 split.
// GET  /v1/me/referrals                      → ReferralStats
// POST /v1/referrals/claim {code}            → 204  (called by the client after sign-in when a
//                                                    ref code was captured; idempotent)
// GET  /v1/leaderboard/referrers?window=7d|30d|all → Page<ReferrerRow>  (public; a window
//                                                    counts attributions made in it; the page
//                                                    cursor is opaque)
// Trades of referred wallets are read from the main API's trade feed (GET /v1/trades/feed)
// by a worker with a durable cursor, so every count and sum is an exact total of indexed
// trades since the attribution, never an estimate. `asOf` says how far that reading got.
export type ReferralWindow = "7d" | "30d" | "all";
export const REFERRAL_WINDOWS: readonly ReferralWindow[] = ["7d", "30d", "all"];

export interface ReferralStats {
  code: string;
  /** Share link, e.g. https://deepliquidity.fun/?ref=alice */
  link: string;
  referred: number;
  /** Referred wallets that have traded at least once on DEEP (from the main API). */
  referredTraders: number;
  /**
   * Lamports traded by referred wallets on DEEP since attribution, as a decimal string: trades
   * of SOL-paired tokens only (`volumeScope`). A trade of a token on another quote (DEEP, USDC,
   * USDT) adds nothing here and still counts its wallet in `referredTraders`.
   */
  referredVolumeLamports: string;
  /** "sol-pairs": what `referredVolumeLamports` covers. Appended field (2026-11-29). */
  volumeScope?: QuoteScope;
  newest: { user: ProfileCard; at: string }[];
  /**
   * Block time (ISO) up to which the trades of referred wallets have been read from the main
   * API; null before the first read. Trades after it are not counted yet.
   */
  asOf: string | null;
}

export interface ReferrerRow {
  rank: number;
  user: ProfileCard;
  referred: number;
  referredTraders: number;
  /** Lamports, SOL-paired tokens only (see ReferralStats.referredVolumeLamports). */
  referredVolumeLamports: string;
}

// ── Followers leaderboard ───────────────────────────────────────────────────────────────
// GET /v1/leaderboard/followers?window=7d|30d|all&cursor&limit → Page<FollowerRow> (public).
// "all" ranks profiles by their followers now; 7d / 30d by the followers they gained in the
// window (follows made then that still stand). Ties: more followers, then wallet. The cursor is
// opaque. Same windows as the referrers board (REFERRAL_WINDOWS).
export interface FollowerRow {
  rank: number;
  user: ProfileCard;
  /** Followers now. */
  followers: number;
  /** Followers gained in the window ("all": equal to followers). */
  gained: number;
}

// ── Group chat extras (Conversation.kind = "group"; base contract in social-feed.ts) ────
// POST /v1/groups/:id/invite-link            → {url, expiresAt}   (admins; 7-day link)
// POST /v1/groups/join/:token                → Conversation       (anyone with a profile)
// POST /v1/groups/:id/mute {hours}           → 204                (member mutes the group;
//                                                                  0 unmutes; muted members
//                                                                  get no notification/push)
// An invite link is `${APP_URL}/groups/join/<token>`: the token is signed by the social API,
// names the group and the admin who made it, and works for GROUP_INVITE_DAYS days while that
// admin is still an admin. Joining needs a profile, no block between joiner and that admin,
// and a free seat (GROUP_MEMBERS_MAX). Errors: 403 forbidden (not-admin | not-member |
// blocked | dms-closed | dms-following-only | no-profile, with `wallet` naming the member
// when one is refused), 404 not_found, 409 group_full, 410 invite_expired, 400 invalid_invite.
export const GROUP_INVITE_DAYS = 7;
export const GROUP_MUTE_HOURS_MAX = 24 * 365;
export interface GroupInvite {
  url: string;
  expiresAt: string;
}

// ── Client settings that stay on the device (no server part) ────────────────────────────
export interface LivePreferences {
  /** Toasts and celebrations. */
  quiet: boolean;
  /** Sound effects on own confirmed trades and graduation; off by default. */
  sounds: boolean;
}
