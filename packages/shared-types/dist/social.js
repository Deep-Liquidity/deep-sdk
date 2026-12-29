/** Usernames: 3–20 chars, [a-z0-9_], stored lowercase, unique. */
export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const BIO_MAX = 160;
export const DISPLAY_NAME_MAX = 40;
export const MESSAGE_MAX = 1000;
// ── Profiles & follows ──────────────────────────────────────────────────────────────────
// GET  /v1/me                         → Me
// PUT  /v1/me  ProfileUpdate          → Me
// GET  /v1/profiles/:handle           → Profile   (handle = username or wallet)
// GET  /v1/profiles/:handle/followers ?cursor → Page<ProfileCard>
// GET  /v1/profiles/:handle/following ?cursor → Page<ProfileCard>
// POST   /v1/follows/:wallet          → 204       DELETE /v1/follows/:wallet → 204
// GET  /v1/search/profiles?q=         → ProfileCard[]  (prefix match on username)
// GET  /v1/search?q=&types=&limit=    → SearchResults  (Phase 3: tokens, posts and profiles
//                                         in one call; see "Search" below)
// POST /v1/profiles/lookup {wallets}  → ProfileCard[]  (≤ PROFILE_LOOKUP_MAX wallets; only the
//                                         wallets with a profile, in the order given)
export const PROFILE_LOOKUP_MAX = 100;
// ── Search (Phase 3) ────────────────────────────────────────────────────────────────────
// GET /v1/search?q=<text>&types=tokens,posts,profiles&limit=<1…SEARCH_LIMIT_MAX> → SearchResults
//   q      1…SEARCH_QUERY_MAX characters (trimmed; a leading "@" or "$" is ignored; shorter
//          than SEARCH_QUERY_MIN → every group empty)
//   types  comma-separated SearchKind list; absent = all three. Unknown kinds → 400.
//   limit  per group, default SEARCH_LIMIT_DEFAULT.
// Anyone may call it (signed in: blocked people and their posts are left out). Tokens come
// from the main API's token list (name, symbol or a mint prefix), posts are live feed posts
// whose text contains `q` or whose author's username starts with it (banned authors left out),
// newest first, and profiles are the username prefix match of GET /v1/search/profiles.
export const SEARCH_KINDS = ["tokens", "posts", "profiles"];
export const SEARCH_QUERY_MIN = 2;
export const SEARCH_QUERY_MAX = 80;
export const SEARCH_LIMIT_DEFAULT = 5;
export const SEARCH_LIMIT_MAX = 20;
export const NOTIFICATION_PREF_KEYS = [
    "copyAlerts",
    "friendTrades",
    "seasonRank",
    "chatBusy",
    "calls",
    "callsPush",
];
export const DEFAULT_NOTIFICATION_PREFS = {
    copyAlerts: true,
    friendTrades: true,
    seasonRank: true,
    chatBusy: true,
    calls: true,
    callsPush: false,
};
/** The settings rows, in order, with the same words on the web and the phone. */
export const NOTIFICATION_PREF_ROWS = [
    {
        key: "copyAlerts",
        label: "Copy alerts",
        hint: "Trades by the people whose bell you turned on. Off keeps the bells but sends nothing.",
    },
    {
        key: "friendTrades",
        label: "Friend trades",
        hint: "When a friend (you follow each other) buys a token.",
    },
    {
        key: "seasonRank",
        label: "Season rank moves",
        hint: "When you move up on this season's traders board.",
    },
    {
        key: "chatBusy",
        label: "Busy chat",
        hint: "For creators: when the chat of a token you launched gets busy.",
    },
];
// ── Community terms and account deletion (App Store 1.2 and 5.1.1(v)) ───────────────────
// PUT    /v1/me/terms {version}  → Me    (version must equal COMMUNITY_TERMS_VERSION)
// DELETE /v1/me                  → 204   Deletes the signed-in wallet's DEEP Social account:
//   profile, avatar reference, bio, privacy settings, follows (both ways), blocks, mutes,
//   alerts, watches, push tokens, notifications and signals, sessions (all signed out), poll
//   votes' identity (counts stay), points, referral attribution both ways, group memberships
//   (admin passes to the next member), reactions, post-view records (view counts stay), and
//   voice room roles, and its calls with their results, board rows, and other people's
//   notifications about it (docs/SOCIAL.md). The wallet's messages, posts and comments stay in their rooms (other
//   people's conversations) but their author becomes "Deleted user" with no wallet link; the
//   wallet can sign in again later and start a fresh profile. On-chain data (trades, tokens) is
//   not DEEP Social data and is untouched. Moderation records (reports and bans) are kept for
//   abuse prevention, keyed by wallet.
export const COMMUNITY_TERMS_VERSION = 1;
/** Shown wherever an author's account was deleted. */
export const DELETED_USER_NAME = "Deleted user";
//# sourceMappingURL=social.js.map