// ── Holder levels ───────────────────────────────────────────────────────────────────────
/**
 * Badge tiers, defined in this one place (apps/social computes them with `holderBadges`; the
 * UI only shows them). Thresholds are part of the contract: change them here only.
 */
export const HOLDER_TIERS = {
    /** Rank 1..10 among the token's holders. */
    top10Rank: 10,
    /** Rank 11..100 (a top-10 holder carries "top10" only). */
    top100Rank: 100,
    /** At least 1% of the token's total supply (basis points). */
    whaleShareBps: 100,
    /** Held at least this many days since the first indexed buy... */
    diamondDays: 30,
    /** ...and sold at most this share of what the wallet bought (basis points, 10% = 1000). */
    diamondMaxSoldBps: 1_000,
    /** The wallet's first buy was among the token's first N indexed trades. */
    earlyTrades: 100,
};
/** Display order (most significant first) with a short label and what it means. */
export const HOLDER_BADGES = [
    { id: "creator", label: "Creator", description: "Launched this token" },
    { id: "top10", label: "Top 10", description: "One of the 10 largest holders" },
    { id: "top100", label: "Top 100", description: "One of the 100 largest holders" },
    { id: "whale", label: "Whale", description: "Holds at least 1% of the supply" },
    {
        id: "diamond",
        label: "Diamond hands",
        description: "Held for 30 days or more and sold at most 10% of what they bought",
    },
    { id: "early", label: "Early", description: "Bought in the token's first 100 trades" },
];
const DAY_MS = 86_400_000;
/** The badges a position earns at time `now` (unix ms), in HOLDER_BADGES order. */
export function holderBadges(p, now) {
    const out = new Set();
    const holds = p.balance !== null && BigInt(p.balance) > 0n && !p.excluded;
    if (p.creator)
        out.add("creator");
    if (holds && p.rank !== null) {
        if (p.rank <= HOLDER_TIERS.top10Rank)
            out.add("top10");
        else if (p.rank <= HOLDER_TIERS.top100Rank)
            out.add("top100");
    }
    if (holds && p.shareBps !== null && p.shareBps >= HOLDER_TIERS.whaleShareBps)
        out.add("whale");
    if (holds && p.firstBuyAt !== null && now - p.firstBuyAt >= HOLDER_TIERS.diamondDays * DAY_MS) {
        const bought = BigInt(p.tokensBought);
        const sold = BigInt(p.tokensSold);
        if (bought > 0n && sold * 10000n <= bought * BigInt(HOLDER_TIERS.diamondMaxSoldBps))
            out.add("diamond");
    }
    if (holds && p.firstBuyTradeNumber !== null && p.firstBuyTradeNumber <= HOLDER_TIERS.earlyTrades)
        out.add("early");
    return HOLDER_BADGES.map((b) => b.id).filter((id) => out.has(id));
}
/** The HolderLevel view of a position. */
export function holderLevel(p, now) {
    return {
        mint: p.mint,
        wallet: p.wallet,
        balance: p.balance,
        rank: p.rank,
        holders: p.holders,
        shareBps: p.shareBps,
        firstAcquiredAt: p.firstBuyAt === null ? null : new Date(p.firstBuyAt).toISOString(),
        holdDays: p.firstBuyAt === null ? null : Math.max(0, Math.floor((now - p.firstBuyAt) / DAY_MS)),
        creator: p.creator,
        badges: holderBadges(p, now),
        partial: p.holdersAsOf === null,
        asOf: new Date(now).toISOString(),
    };
}
/** Most copy alerts a follower gets per rolling hour; the rest are summed into one digest. */
export const COPY_ALERTS_PER_HOUR = 30;
export const GROWTH_SIGNAL_KINDS = [
    "friend-trade",
    "season-rank",
    "chat-busy",
];
export const ALERT_SIGNAL_KINDS = ["price-alert"];
/** Rate limits and thresholds of the growth signals. */
export const FRIEND_TRADES_PER_HOUR = 5;
/** A friend's buys of one token notify once per this window. */
export const FRIEND_TRADE_REPEAT_MS = 6 * 3_600_000;
/** "You moved up": at least this many places, at most once per window per wallet. */
export const SEASON_RANK_MIN_MOVE = 3;
export const SEASON_RANK_REPEAT_MS = 12 * 3_600_000;
/** "Your token's chat is busy": this many live messages from this many people in the window. */
export const CHAT_BUSY_MIN_MESSAGES = 20;
export const CHAT_BUSY_MIN_AUTHORS = 5;
export const CHAT_BUSY_WINDOW_MS = 15 * 60_000;
/** At most once per token per window. */
export const CHAT_BUSY_REPEAT_MS = 6 * 3_600_000;
/** Curve depth (tokens sold / curve supply) at which "near-graduation" fires, basis points. */
export const NEAR_GRADUATION_DEPTH_BPS = 9_000;
//# sourceMappingURL=social-signals.js.map