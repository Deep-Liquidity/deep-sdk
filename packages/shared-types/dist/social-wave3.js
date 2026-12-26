// ── Theses (apps/social) ────────────────────────────────────────────────────────────────
//
// A post with a `trade` attachment is a THESIS. The social API checks the trade with the main
// API (GET /v1/trades/:signature): it must be a trade of the author's wallet in the attached
// mint, else the post is refused (400 rejected, reason "not-your-trade"). The facts below are
// then copied from the indexer, never from the client.
//
// GET /v1/tokens/:mint/theses ?from ?to ?limit → ThesisMarker[]   (from/to: unix ms, or unix
//   seconds: a value under 1e11 is read as seconds)
//   chart markers: theses on the token whose trade time lies in [from, to], oldest first.
// Realtime: {type: "thesis", thesis} on token:<mint> when a thesis is posted.
export const THESES_MAX = 500;
// ── Reactions (apps/social) ─────────────────────────────────────────────────────────────
//
// POST   /v1/reactions {target, emoji} → ReactionCounts   (signed in + profile; idempotent)
// DELETE /v1/reactions {target, emoji} → ReactionCounts
// POST   /v1/reactions/lookup {targets: ReactionTarget[]} → ReactionCounts[]   (≤ 50 targets;
//        `mine` is filled when signed in). One reaction per wallet per target per emoji.
// Realtime: {type: "reaction", ...} on token:<mint> (a trade, or a message in that token's
// chat), on dm:<id> (a DM message) or on post:<id> (a post).
/**
 * The eight emoji a reaction may carry; anything else is 400 invalid_emoji. Each is one code
 * point from Unicode 6–9 with no variation selector or ZWJ, so every system font has it (🫡,
 * Unicode 14, drew as an empty box on Windows 10 and older phones and was replaced by 💯).
 */
export const REACTION_EMOJIS = ["🔥", "🚀", "💎", "🐳", "😂", "👀", "💯", "💀"];
/**
 * Emoji the picker used to offer → what they are now. The server still accepts an old one
 * (from a client built before the change) and stores and answers the new one.
 */
export const LEGACY_REACTION_EMOJIS = { "🫡": "💯" };
/** The current emoji for `e` (a legacy one mapped), or null when it is not a reaction emoji. */
export function normalizeReactionEmoji(e) {
    if (REACTION_EMOJIS.includes(e))
        return e;
    return LEGACY_REACTION_EMOJIS[e] ?? null;
}
export const REACTION_LOOKUP_MAX = 50;
/**
 * The thresholds, defined once: the value a wallet must reach for each tier. apps/social
 * computes the badges with `computedBadges`; the UI only shows them.
 */
export const COMPUTED_BADGE_TIERS = {
    streak: {
        label: "Streak",
        description: "Consecutive UTC days with at least one trade",
        bronze: 3,
        silver: 7,
        gold: 30,
    },
    "win-streak": {
        label: "Win streak",
        description: "Consecutive closed positions with more SOL out than in",
        bronze: 3,
        silver: 5,
        gold: 10,
    },
    "early-graduations": {
        label: "Early",
        description: "Tokens bought in their first 100 trades that went on to graduate",
        bronze: 1,
        silver: 3,
        gold: 10,
    },
    "creator-graduations": {
        label: "Graduated launches",
        description: "Tokens this wallet launched that graduated to DeepSwap",
        bronze: 1,
        silver: 3,
        gold: 10,
    },
};
const DAY_MS = 86_400_000;
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
/**
 * Consecutive UTC days with a trade, counted back from today (or from yesterday when today has
 * no trade yet: a streak is not broken until a whole UTC day passes without a trade). `days`
 * are "YYYY-MM-DD" strings in any order.
 */
export function tradeStreak(days, now) {
    const set = new Set(days);
    const today = Math.floor(now / DAY_MS) * DAY_MS;
    let cursor = set.has(dayOf(today)) ? today : today - DAY_MS;
    let n = 0;
    let since = null;
    while (set.has(dayOf(cursor))) {
        n++;
        since = dayOf(cursor);
        cursor -= DAY_MS;
    }
    return { days: n, since };
}
/**
 * Consecutive wins over closed positions, newest first. A position without a result (an
 * incomplete one: a sell exceeded the indexed buys) is skipped, not counted as a loss; a loss
 * or a break-even ends the streak.
 */
export function winStreak(closedNewestFirst) {
    let wins = 0;
    const reachedAt = [];
    for (const p of closedNewestFirst) {
        if (p.result === null)
            continue;
        if (p.result !== "win")
            break;
        wins++;
        reachedAt.push(p.closedAt);
    }
    return { wins, reachedAt };
}
export function badgeTier(id, value) {
    const t = COMPUTED_BADGE_TIERS[id];
    if (value >= t.gold)
        return "gold";
    if (value >= t.silver)
        return "silver";
    if (value >= t.bronze)
        return "bronze";
    return null;
}
/**
 * The badge of one figure, or null under the bronze threshold. `reachedAt(n)` gives the ISO
 * time the figure reached n (the n-th day of the streak, the n-th win, the n-th graduation).
 */
export function computedBadge(id, value, reachedAt) {
    const tier = badgeTier(id, value);
    if (!tier)
        return null;
    const t = COMPUTED_BADGE_TIERS[id];
    return {
        id,
        label: t.label,
        description: t.description,
        tier,
        value,
        earnedAt: reachedAt(t[tier]),
    };
}
export const LEADERBOARD_WINDOWS = ["7d", "30d", "all"];
/** Closed, complete positions a wallet needs in the window to be ranked by win rate. */
export const LEADERBOARD_MIN_CLOSED_FOR_WINRATE = 5;
//# sourceMappingURL=social-wave3.js.map