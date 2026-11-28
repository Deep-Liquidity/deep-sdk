/**
 * DEEP Social admin API (apps/social routes/admin.ts; docs/SOCIAL.md "Admin console: Social").
 * Moderators are ADMIN_ROLES wallets signed in with the same SIWS session as the rest of social;
 * the role is read from config on every call. Nothing here is public: Caddy serves /v1/admin/*
 * to ADMIN_API_ALLOW only, and the admin console (admin.<domain>/admin/social) is the one client.
 *
 *   GET  /v1/admin/me                                viewer    AdminMe
 *   GET  /v1/admin/health                            viewer    AdminHealth
 *   GET  /v1/admin/users/:handleOrWallet             viewer    AdminUser
 *   GET  /v1/admin/users/:handleOrWallet/activity    viewer    AdminUserActivity (last 20 each)
 *   POST /v1/admin/users/:handleOrWallet/ban         operator  {reason} → AdminUser
 *   POST /v1/admin/users/:handleOrWallet/unban       admin     {reason} → AdminUser
 *   POST /v1/admin/voice/:mint/end                   operator  204 (409 not_live, 503 voice_disabled)
 *   GET  /v1/admin/referrals/week                    viewer    AdminReferralsWeek
 */
import type { LiveVoiceRoom } from "./growth.js";
import type { Post } from "./social-feed.js";
import type { LoginProvider } from "./social-login.js";
import type { AdminReport, Message, ModRole, Profile, ProfileCard } from "./social.js";
export interface AdminMe {
    wallet: string;
    role: ModRole;
    /** BAN_IDENTITIES=on: an account ban also bans the account's sign-in identities. */
    identityBansEnabled: boolean;
}
/** A banned sign-in identity as the admin API shows it: the hash, never the subject. */
export interface BannedIdentity {
    provider: LoginProvider;
    subjectHash: string;
    reason: string | null;
    createdAt: string;
}
/**
 * One sign-in method of an account, for moderators. `hint` is a masked form of what the owner
 * recognises it by ("j***@g***.com", "@h***", "…1234"); the subject itself is never sent.
 */
export interface AdminIdentity {
    provider: LoginProvider;
    hint: string;
    /** SHA-256 of "<provider>\n<subject>": the key of the banned-identities list. */
    subjectHash: string;
    linkedAt: string;
    /** On the banned-identities list now. */
    banned: boolean;
}
export type AdminModerationAction = "mute" | "ban" | "unban" | "delete-message" | "dismiss";
/** One moderation record (the account's history, newest first). */
export interface AdminModerationEntry {
    id: string;
    action: AdminModerationAction;
    /** End of a mute, or null. */
    until: string | null;
    /** The reason a moderator typed (admin bans and unbans); null for report actions. */
    reason: string | null;
    reportId: string | null;
    messageId: string | null;
    /** The moderator's wallet. */
    by: string;
    createdAt: string;
}
export interface AdminStanding {
    banned: boolean;
    mutedUntil: string | null;
}
/** GET /v1/admin/users/:handleOrWallet */
export interface AdminUser {
    profile: Profile;
    /** The account's own moderator role, when it is one (such accounts cannot be banned). */
    role: ModRole | null;
    identities: AdminIdentity[];
    standing: AdminStanding;
    history: AdminModerationEntry[];
    /** Reports this account filed (newest first, at most 20). */
    reportsBy: AdminReport[];
    /** Reports about this account or its content (newest first, at most 20). */
    reportsAbout: AdminReport[];
}
/** GET /v1/admin/users/:handleOrWallet/activity: the last 20 live posts and token-chat messages. */
export interface AdminUserActivity {
    posts: Post[];
    messages: Message[];
}
/** GET /v1/admin/health: what the social service can count about itself right now. */
export interface AdminHealth {
    /** The readiness check (store, and Valkey when configured) passed. */
    ready: boolean;
    presence: {
        /** Clients online in the last 2 minutes. */
        online: number;
        /** Token pages with someone on them. */
        tokenPages: number;
    };
    /** Signals created in the last hour by status, plus the pending ones the sweep is retrying. */
    signals: {
        sent: number;
        pending: number;
        suppressed: number;
        /** Pending for longer than the retry delay (delivery failed so far; retried every sweep). */
        retrying: number;
        /** unix ms: the start of the hour window. */
        since: number;
    };
    liveRooms: LiveVoiceRoom[];
    /** Open reports, capped at 100 (the queue pages the rest). */
    openReports: number;
    asOf: number;
}
/** GET /v1/admin/referrals/week: sign-ups attributed to each referrer this week (Monday 00:00 UTC). */
export interface AdminReferralsWeek {
    from: number;
    to: number;
    referrers: {
        referrer: ProfileCard;
        /** Wallets attributed to this referrer in the window. */
        invited: number;
        /** Of those, wallets with at least one indexed trade since their attribution. */
        traders: number;
    }[];
    asOf: number;
}
export interface AdminBanInput {
    reason: string;
}
