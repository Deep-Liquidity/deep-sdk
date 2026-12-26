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
export declare const POLL_OPTIONS_MAX = 4;
export declare const POLL_QUESTION_MAX = 120;
export declare const POLL_POINTS_WIN = 10;
/** Longest option label of a custom poll. */
export declare const POLL_OPTION_MAX = 40;
/** A custom poll stays open 1..POLL_HOURS_MAX hours. */
export declare const POLL_HOURS_MAX = 168;
/** Curve depth (tokens sold / curve supply, bps) at which the automatic poll opens. */
export declare const POLL_AUTO_DEPTH_BPS = 5000;
/** The automatic poll: question, option ids and lifetime. */
export declare const POLL_AUTO: {
    readonly question: "Graduates within 24 h?";
    readonly options: readonly [{
        readonly id: "yes";
        readonly label: "Yes";
    }, {
        readonly id: "no";
        readonly label: "No";
    }];
    readonly hours: 24;
};
export type PollKind = "graduation-24h" | "custom";
export type PollResolution = "chain" | "moderator" | "expired";
/** A custom poll still unresolved this many days after it closed expires without a result. */
export declare const POLL_EXPIRE_DAYS = 7;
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
    history: {
        points: number;
        reason: "poll-win";
        pollId: string;
        at: string;
    }[];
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
export type ReferralWindow = "7d" | "30d" | "all";
export declare const REFERRAL_WINDOWS: readonly ReferralWindow[];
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
    newest: {
        user: ProfileCard;
        at: string;
    }[];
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
export interface FollowerRow {
    rank: number;
    user: ProfileCard;
    /** Followers now. */
    followers: number;
    /** Followers gained in the window ("all": equal to followers). */
    gained: number;
}
export declare const GROUP_INVITE_DAYS = 7;
export declare const GROUP_MUTE_HOURS_MAX: number;
export interface GroupInvite {
    url: string;
    expiresAt: string;
}
export interface LivePreferences {
    /** Toasts and celebrations. */
    quiet: boolean;
    /** Sound effects on own confirmed trades and graduation; off by default. */
    sounds: boolean;
}
