/**
 * Growth (docs/GROWTH.md, owner request 2026-10-22): invite links, follow suggestions, public
 * token community previews and live voice rooms. Served by apps/social; every figure is a
 * stored row or the main API's indexer, never an estimate.
 *
 *   GET /v1/profiles/:handle/referrals   → PublicReferralCounter   (public)
 *   GET /v1/me/suggestions               → FollowSuggestions       (signed in)
 *   GET /v1/voice/live ?limit            → LiveVoiceRooms          (public)
 *   GET /v1/tokens/:mint/preview         → TokenCommunityPreview   (public, read-only)
 *   GET /v1/share/u/:handle              → HTML (Open Graph) for link-preview bots
 */
import type { Message, ProfileCard } from "./social.js";
import type { VoiceRoomState } from "./social-voice.js";
/**
 * A profile's public invite counter. Referral links track and pay nothing (docs/SOCIAL.md
 * "Referral links"); the on-chain partner share (docs/REFERRALS.md) is a separate program
 * that pays approved partners only. So there is no "earned" figure here: none is real.
 */
export interface PublicReferralCounter {
    username: string;
    /** Wallets and accounts that signed up through this profile's link (attributed). */
    invited: number;
    /** Of them, wallets with an indexed trade since they were attributed. */
    invitedTraders: number;
    /** The link to share (the profile's code is its username). */
    /** null for an account without a wallet: its link would credit nobody. */
    link: string | null;
}
export interface FollowSuggestion {
    user: ProfileCard;
    /** Why: the board it comes from and its place there. */
    reason: {
        board: "traders-30d" | "creators-30d";
        rank: number;
    };
}
export interface FollowSuggestions {
    traders: FollowSuggestion[];
    creators: FollowSuggestion[];
    /** unix ms the boards were read. */
    asOf: number;
}
export interface LiveVoiceRoom {
    mint: string;
    /** The token's creator, who hosts it. */
    host: ProfileCard | null;
    /** unix ms the host went live. */
    startedAt: number;
}
export interface LiveVoiceRooms {
    rooms: LiveVoiceRoom[];
    asOf: number;
}
/** What anyone may read about a token's community without signing in. */
export interface TokenCommunityPreview {
    mint: string;
    /** Newest last, at most 30; blocked or deleted authors render as the API does elsewhere. */
    messages: Message[];
    /** The voice room now (who is speaking); null when voice is off. */
    voice: VoiceRoomState | null;
    counts: {
        posts: number;
        messages: number;
        activeNow: number;
    };
    asOf: number;
}
