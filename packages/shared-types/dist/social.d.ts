/**
 * DEEP Social, Phase 1 (docs/SOCIAL.md): profiles, follows, token community chats, DMs,
 * blocks, reports, notifications. Served by `apps/social` at https://social.<DOMAIN>; live
 * updates come from Centrifugo at wss://social.<DOMAIN>/connection/websocket.
 *
 * Clients never publish to Centrifugo. Every write is a REST call to the social API, which
 * checks it (session, block list, holder gate, rate limit, link filter), stores it, and then
 * publishes it to the channel. Times are ISO-8601 strings, ids are opaque strings.
 */
import type { LinkedIdentity } from "./social-login.js";
import type { Comment, FeedEvent, Post } from "./social-feed.js";
import type { CircleEvent, OnlineVisibility } from "./social-friends.js";
import type { ExtrasRealtimeEvent } from "./social-extras.js";
import type { AuthorLevel, GrowthSignalEvent, SignalRealtimeEvent } from "./social-signals.js";
import type { VoiceRealtimeEvent } from "./social-voice.js";
import type { ProfileBadges, ReactionEvent, ThesisEvent } from "./social-wave3.js";
/** Usernames: 3–20 chars, [a-z0-9_], stored lowercase, unique. */
export declare const USERNAME_RE: RegExp;
export declare const BIO_MAX = 160;
export declare const DISPLAY_NAME_MAX = 40;
export declare const MESSAGE_MAX = 1000;
export interface AuthChallenge {
    nonce: string;
    message: string;
    expiresAt: string;
}
export interface AuthSession {
    token: string;
    wallet: string;
    expiresAt: string;
    /** Null until the user picks a username (PUT /v1/me). */
    profile: Profile | null;
}
export declare const PROFILE_LOOKUP_MAX = 100;
export interface ProfileCard {
    wallet: string;
    username: string;
    displayName: string | null;
    /** Always a URL on DEEP's IPFS gateway (image policy), or null. */
    avatarUrl: string | null;
}
export declare const SEARCH_KINDS: readonly ["tokens", "posts", "profiles"];
export type SearchKind = (typeof SEARCH_KINDS)[number];
export declare const SEARCH_QUERY_MIN = 2;
export declare const SEARCH_QUERY_MAX = 80;
export declare const SEARCH_LIMIT_DEFAULT = 5;
export declare const SEARCH_LIMIT_MAX = 20;
/** A token hit: the main API's facts; the full token is GET /v1/tokens/:mint on the main API. */
export interface SearchToken {
    mint: string;
    symbol: string;
    name: string;
    lifecycle: "bonding" | "graduating" | "graduated";
}
export interface SearchResults {
    /** The query as searched (trimmed, prefix stripped). */
    q: string;
    tokens: SearchToken[];
    posts: Post[];
    profiles: ProfileCard[];
    /**
     * Groups that were asked for but could not be answered right now (the main API's token list
     * did not load); their arrays are empty. Clients show "unavailable", not "no results".
     */
    unavailable: SearchKind[];
}
export interface Profile extends ProfileCard {
    bio: string | null;
    followers: number;
    following: number;
    /** Viewer-relative; false when signed out. */
    followedByMe: boolean;
    followsMe: boolean;
    blockedByMe: boolean;
    /** Owner's privacy choice; when false clients must not show this wallet's trades. */
    publicActivity: boolean;
    createdAt: string;
    /**
     * Wave 3: the computed badges (social-wave3.ts) when the service has them cached; absent
     * while they are being computed (GET /v1/profiles/:handle/badges waits for them).
     */
    badges?: ProfileBadges;
    /** Live feed posts by this wallet (token-social.ts). */
    posts?: number;
    /**
     * Rank on the 30-day trader leaderboard by realized result (main API snapshot); null when
     * not ranked; absent while the ranking is unavailable (token-social.ts).
     */
    rank?: number | null;
}
export interface PrivacySettings {
    /** Who may open a DM with me. */
    dms: "everyone" | "following" | "nobody";
    publicActivity: boolean;
    /**
     * Who sees that I am online in their circle (social-friends.ts): the people who follow me
     * (default) or nobody.
     */
    onlineStatus: OnlineVisibility;
}
/**
 * Per-kind notification opt-outs, each on by default (owner request 2026-10-22). A kind turned
 * off is not produced for this account at all (no in-app signal, no push): copy alerts (the
 * per-trader bells stay as they are; this switches them all off), a friend's buy, a season rank
 * move and a busy chat on a token this account created (docs/GROWTH.md "Notifications").
 * Stored on the account with the privacy settings.
 */
export interface NotificationPrefs {
    copyAlerts: boolean;
    friendTrades: boolean;
    seasonRank: boolean;
    chatBusy: boolean;
}
export declare const NOTIFICATION_PREF_KEYS: readonly ["copyAlerts", "friendTrades", "seasonRank", "chatBusy"];
export declare const DEFAULT_NOTIFICATION_PREFS: Readonly<NotificationPrefs>;
/** The settings rows, in order, with the same words on the web and the phone. */
export declare const NOTIFICATION_PREF_ROWS: readonly {
    key: keyof NotificationPrefs;
    label: string;
    hint: string;
}[];
/** A DEEP moderator's role (ADMIN_ROLES): viewer reads the queues, operator+ acts. */
export type ModRole = "viewer" | "operator" | "admin";
export interface Me extends Profile {
    privacy: PrivacySettings;
    /** Present only when this wallet is a DEEP moderator (read from config on every request). */
    role?: ModRole;
    /**
     * The community terms version this wallet accepted, and when; null until accepted. Posting,
     * messaging, commenting, reacting and joining voice need the CURRENT version
     * (`COMMUNITY_TERMS_VERSION`); otherwise the API answers 403 `{error:"forbidden",
     * reason:"terms"}` (App Store guideline 1.2: users agree to terms before posting).
     */
    termsVersion?: number | null;
    termsAcceptedAt?: string | null;
    /** Sign-in methods linked to this account (social-login.ts). */
    identities?: LinkedIdentity[];
    /** False for an account without a wallet (social-login.ts): token features need one. */
    walletLinked?: boolean;
    /**
     * The per-kind notification opt-outs (PUT /v1/me {notifications}); absent from a server
     * built before them, which means every kind is on (DEFAULT_NOTIFICATION_PREFS).
     */
    notifications?: NotificationPrefs;
}
export declare const COMMUNITY_TERMS_VERSION = 1;
/** Shown wherever an author's account was deleted. */
export declare const DELETED_USER_NAME = "Deleted user";
export interface ProfileUpdate {
    username?: string;
    displayName?: string | null;
    bio?: string | null;
    /** Must be a DEEP IPFS gateway URL (upload via the main API first); anything else → 400. */
    avatarUrl?: string | null;
    privacy?: Partial<PrivacySettings>;
    /** Per-kind notification opt-outs; a kind left out is unchanged. */
    notifications?: Partial<NotificationPrefs>;
}
export type Attachment = 
/** A token card: clients load live data from the main API by mint (never a snapshot). */
{
    kind: "token";
    mint: string;
}
/** A trade: clients load it from the main API by signature. */
 | {
    kind: "trade";
    signature: string;
    mint: string;
};
export interface Message {
    id: string;
    /** "token:<mint>" or "dm:<conversationId>". */
    room: string;
    /**
     * Token chats: `level` is the author's verified holder level in the token (social-signals.ts),
     * when one is cached (refreshed about every 60 s; absent while unknown). A system message
     * (`system` set) has an author with an empty wallet and the display name "DEEP".
     */
    author: ProfileCard & {
        level?: AuthorLevel;
    };
    body: string;
    attachments: Attachment[];
    /** Id of the message this replies to, or null. */
    replyTo: string | null;
    createdAt: string;
    /** Set when a moderator removed it; body is "" then. */
    deletedAt: string | null;
    /** Token chats only: author held the token or traded it when posting ("holder" badge). */
    holder?: boolean;
    /** Token chats only: author is the token's creator. */
    creator?: boolean;
    /**
     * The http(s) URLs in `body` that clients may render as clickable links (DEEP hosts and the
     * short allowlist), exactly as they appear in the body. Any other URL stays plain text.
     */
    links?: string[];
    /** Token chats: a message DEEP posted itself (graduation milestones); not a user's. */
    system?: "graduation" | "near-graduation";
}
export interface SendMessage {
    body: string;
    attachments?: Attachment[];
    replyTo?: string | null;
    /** Client-generated id (uuid); the same id twice stores one message (idempotent). */
    clientId: string;
}
export interface Page<T> {
    items: T[];
    /** Pass back as ?cursor= for the next (older) page; null at the end. */
    cursor: string | null;
}
export interface TokenCommunity {
    mint: string;
    members: number;
    messages24h: number;
    /** Signed-in viewer: may post, and if not, why. */
    canPost: PostGate;
}
export type PostGate = {
    ok: true;
} | {
    ok: false;
    /** "wallet_required": an account without a linked wallet (social-login.ts). */
    reason: "signed-out" | "no-profile" | "not-holder" | "muted" | "banned" | "wallet_required";
};
export interface Conversation {
    id: string;
    kind: "direct" | "group";
    members: ProfileCard[];
    lastMessage: Message | null;
    unread: number;
    updatedAt: string;
}
export type ReportTarget = {
    kind: "message";
    id: string;
} | {
    kind: "profile";
    wallet: string;
}
/** A participant of a token's voice room (social-voice.ts). */
 | {
    kind: "voice";
    mint: string;
    wallet: string;
}
/** A feed post or a comment on one (social-feed.ts, wave 3). */
 | {
    kind: "post";
    id: string;
} | {
    kind: "comment";
    id: string;
};
export interface ReportInput {
    target: ReportTarget;
    reason: "spam" | "scam" | "abuse" | "impersonation" | "other";
    note?: string;
}
export type ReportAction = "dismiss" | "delete-message" | "mute-24h" | "ban";
/**
 * One entry of the admin queue: GET /v1/admin/reports ?status=open|resolved|all ?cursor
 * → Page<AdminReport> (newest first; default status "open").
 */
export interface AdminReport {
    id: string;
    target: ReportTarget;
    reason: ReportInput["reason"];
    note: string | null;
    reporter: string;
    createdAt: string;
    status: "open" | "resolved";
    action: ReportAction | null;
    resolvedBy: string | null;
    resolvedAt: string | null;
    /** The reported message (kind "message"), as stored, including a removed one's empty body. */
    message?: Message | null;
    /** The reported profile (kind "profile" or "voice"), or the reported item's author. */
    profile?: ProfileCard | null;
    /** The reported post (kind "post"), as stored, including a removed one's empty body. */
    post?: Post | null;
    /** The reported comment (kind "comment"), as stored. */
    comment?: Comment | null;
    /** The reporter's card, when the reporter has a profile (absent on an older server). */
    reporterProfile?: ProfileCard | null;
}
export interface Notification {
    id: string;
    /** "like" and "comment" (wave 3) point at a post: room "post:<id>", messageId the comment. */
    kind: "follow" | "dm" | "mention" | "reply" | "like" | "comment" | "group-invite";
    actor: ProfileCard;
    /** Room/message the notification points at, when any ("post:<id>" for feed notifications). */
    room: string | null;
    messageId: string | null;
    createdAt: string;
    read: boolean;
}
export interface RealtimeToken {
    url: string;
    token: string;
    expiresAt: string;
    /**
     * Signed in: the user's own channel (`user#<wallet>`; for an account id without a wallet,
     * `user#acct_<…>`, since a ":" would read as a Centrifugo namespace). Absent when anonymous.
     */
    userChannel?: string;
}
/** What the server publishes into a channel. */
export type RealtimeEvent = {
    type: "message";
    message: Message;
} | {
    type: "message-deleted";
    room: string;
    id: string;
} | {
    type: "notification";
    notification: Notification;
} | {
    type: "read";
    room: string;
    wallet: string;
    messageId: string;
}
/** Signals (social-signals.ts): graduation events on token:*, signals on user#*. */
 | SignalRealtimeEvent
/** Voice rooms (social-voice.ts): on token:*. */
 | VoiceRealtimeEvent
/** Feed (social-feed.ts): comments and likes on post:<id>. */
 | FeedEvent
/** Wave 3 (social-wave3.ts): a thesis on token:*, reactions on token:*, dm:* and post:*. */
 | ThesisEvent | ReactionEvent
/** Wave 3b (social-extras.ts): polls on token:*. */
 | ExtrasRealtimeEvent
/** Friends (social-friends.ts): someone the user follows came online, on user#*. */
 | CircleEvent
/** Growth (social-signals.ts): growth signals on user#*, ignored by older clients. */
 | GrowthSignalEvent;
