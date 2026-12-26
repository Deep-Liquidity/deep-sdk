/**
 * DEEP Social, wave 3 (docs/SOCIAL.md "Wave 3"): trade theses on the chart, leaderboards,
 * streaks and computed badges, emoji reactions and the "You vs @name" comparison.
 *
 * Everything here is computed from indexed chain data (apps/api) or from rows the social
 * service stored after checking them. Nothing is self-reported except a post's text. Amounts
 * are lamports as decimal strings; a signed amount may start with "-". Times are ISO-8601
 * strings on the social API and unix ms on the main API, as in the rest of each contract.
 */
import type { TraderPosition, TraderReputation } from "./insights.js";
import type { QuoteScope } from "./quotes.js";
import type { Page, ProfileCard } from "./social.js";
export declare const THESES_MAX = 500;
/** The trade a thesis is about, as the indexer recorded it. */
export interface ThesisFacts {
    mint: string;
    signature: string;
    side: "buy" | "sell";
    venue: "curve" | "deepswap";
    /** Lamports: what a buy paid (fees included), what a sell received (net). */
    solAmount: string;
    /** Base units. */
    tokenAmount: string;
    /** ISO time of the trade (block time). */
    tradedAt: string;
}
/** A thesis as the chart shows it: the trade facts, who wrote it and where to open the post. */
export interface ThesisMarker extends ThesisFacts {
    postId: string;
    author: ProfileCard;
    /** The first 140 characters of the post body. */
    excerpt: string;
    /** ISO time the post was created. */
    createdAt: string;
}
export interface ThesisEvent {
    type: "thesis";
    thesis: ThesisMarker;
}
/**
 * The eight emoji a reaction may carry; anything else is 400 invalid_emoji. Each is one code
 * point from Unicode 6–9 with no variation selector or ZWJ, so every system font has it (🫡,
 * Unicode 14, drew as an empty box on Windows 10 and older phones and was replaced by 💯).
 */
export declare const REACTION_EMOJIS: readonly ["🔥", "🚀", "💎", "🐳", "😂", "👀", "💯", "💀"];
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];
/**
 * Emoji the picker used to offer → what they are now. The server still accepts an old one
 * (from a client built before the change) and stores and answers the new one.
 */
export declare const LEGACY_REACTION_EMOJIS: Readonly<Record<string, ReactionEmoji>>;
/** The current emoji for `e` (a legacy one mapped), or null when it is not a reaction emoji. */
export declare function normalizeReactionEmoji(e: string): ReactionEmoji | null;
export declare const REACTION_LOOKUP_MAX = 50;
export type ReactionTarget = 
/** A live trade (curve or DeepSwap), by its transaction signature; the server finds its token. */
{
    kind: "trade";
    signature: string;
}
/** A token-chat or DM message. */
 | {
    kind: "message";
    id: string;
} | {
    kind: "post";
    id: string;
};
export interface ReactionInput {
    target: ReactionTarget;
    emoji: ReactionEmoji;
}
export interface ReactionCounts {
    target: ReactionTarget;
    /** Emoji → number of wallets that reacted with it. Emoji with no reactions are absent. */
    counts: Partial<Record<ReactionEmoji, number>>;
    /** The signed-in viewer's own reactions on this target (empty when signed out). */
    mine: ReactionEmoji[];
}
export interface ReactionEvent {
    type: "reaction";
    target: ReactionTarget;
    emoji: ReactionEmoji;
    /** "add" or "remove"; `counts` is the target's whole count map after the change. */
    action: "add" | "remove";
    counts: Partial<Record<ReactionEmoji, number>>;
}
export type ComputedBadgeId = "streak" | "win-streak" | "early-graduations" | "creator-graduations";
export type BadgeTier = "bronze" | "silver" | "gold";
/**
 * The thresholds, defined once: the value a wallet must reach for each tier. apps/social
 * computes the badges with `computedBadges`; the UI only shows them.
 */
export declare const COMPUTED_BADGE_TIERS: Readonly<Record<ComputedBadgeId, {
    label: string;
    description: string;
    bronze: number;
    silver: number;
    gold: number;
}>>;
export interface ComputedBadge {
    id: ComputedBadgeId;
    /** Display copy from COMPUTED_BADGE_TIERS, so a client needs no table of its own. */
    label: string;
    description: string;
    tier: BadgeTier;
    /** The figure the tier rests on (days, positions or tokens). */
    value: number;
    /**
     * ISO time the tier's threshold was reached: the day the streak reached it, the close of the
     * position that reached it, the graduation that reached it. Null when the indexer does not
     * hold that time (a graduation before pools were indexed).
     */
    earnedAt: string | null;
}
export interface ProfileBadges {
    wallet: string;
    asOf: string;
    /** Consecutive UTC days ending today or yesterday with at least one trade. */
    streakDays: number;
    /** ISO day ("YYYY-MM-DD") the current streak started; null without a streak. */
    streakSince: string | null;
    /** Consecutive closed positions (newest first) with SOL out > SOL in. */
    winStreak: number;
    /** Tokens where the wallet bought in the first 100 trades and which graduated. */
    earlyGraduations: number;
    /** Tokens the wallet launched that graduated. */
    creatorGraduations: number;
    badges: ComputedBadge[];
    /**
     * What the figures rest on. "complete": every fact was read. "partial": the main API's
     * position list or day list was cut (long histories), or a graduation lookup failed, so a
     * figure may be lower than the truth, never higher.
     */
    coverage: {
        status: "complete" | "partial";
        /** Closed positions the win streak was computed over, and how many exist. */
        positionsRead: number;
        positionsTotal: number;
        /** Trade days read (newest first) and whether the list was cut. */
        daysRead: number;
        daysTruncated: boolean;
        /** Graduated tokens whose early-buy check could not be read. */
        graduationsUnchecked: number;
    };
    source: "indexer";
}
/** The main API's GET /v1/traders/:wallet/days: the UTC days a wallet traded on. */
export interface TraderDays {
    wallet: string;
    /** "YYYY-MM-DD" (UTC), newest first, at most `limit`. */
    days: string[];
    limit: number;
    /** True when the wallet traded on more days than `limit`. */
    truncated: boolean;
    source: "indexer";
}
/**
 * Consecutive UTC days with a trade, counted back from today (or from yesterday when today has
 * no trade yet: a streak is not broken until a whole UTC day passes without a trade). `days`
 * are "YYYY-MM-DD" strings in any order.
 */
export declare function tradeStreak(days: readonly string[], now: number): {
    days: number;
    since: string | null;
};
/**
 * Consecutive wins over closed positions, newest first. A position without a result (an
 * incomplete one: a sell exceeded the indexed buys) is skipped, not counted as a loss; a loss
 * or a break-even ends the streak.
 */
export declare function winStreak(closedNewestFirst: readonly Pick<TraderPosition, "result" | "closedAt">[]): {
    wins: number;
    /** closedAt (unix ms) of the position that made the streak `wins` long. */
    reachedAt: number[];
};
export declare function badgeTier(id: ComputedBadgeId, value: number): BadgeTier | null;
/**
 * The badge of one figure, or null under the bronze threshold. `reachedAt(n)` gives the ISO
 * time the figure reached n (the n-th day of the streak, the n-th win, the n-th graduation).
 */
export declare function computedBadge(id: ComputedBadgeId, value: number, reachedAt: (n: number) => string | null): ComputedBadge | null;
export type LeaderboardWindow = "7d" | "30d" | "all";
export declare const LEADERBOARD_WINDOWS: readonly LeaderboardWindow[];
export type TraderLeaderboardBy = "realized" | "winrate" | "volume";
export type HolderLeaderboardBy = "holdtime" | "size";
/** Closed, complete positions a wallet needs in the window to be ranked by win rate. */
export declare const LEADERBOARD_MIN_CLOSED_FOR_WINRATE = 5;
export interface TraderLeaderboardEntry {
    rank: number;
    wallet: string;
    /** Closed, complete positions in the window and their exact results. */
    closed: number;
    wins: number;
    losses: number;
    breakeven: number;
    /** wins × 10000 / closed, floor; null when nothing closed. */
    winRateBps: number | null;
    /** Σ SOL out − Σ SOL in of the closed positions, lamports, signed. */
    realized: string;
    /**
     * Trades in the window and their SOL volume, lamports (buys gross, sells net, as recorded):
     * trades of SOL-paired tokens only (LeaderboardCoverage.quoteScope).
     */
    trades: number;
    volume: string;
    tokensTraded: number;
    /** Positions closed in the window without a result (a sell exceeded the indexed buys). */
    excludedIncomplete: number;
    /** "partial" when the wallet's history was cut at the read limit or has unmatched sells. */
    coverage: "complete" | "partial";
}
export interface LeaderboardCoverage {
    /** Wallets with a trade in the window that were folded. */
    walletsScanned: number;
    /** Wallets with a trade in the window (before the scan cap). */
    walletsActive: number;
    /** At most this many wallets are scanned per snapshot (the most active first). */
    walletCap: number;
    /** Wallets left out as program-owned. */
    programOwned: number;
    /** Fills folded in total. */
    fillsRead: number;
    scope: string;
    /**
     * "sol-pairs": `realized`, `volume`, `trades`, `tokensTraded` and the win/loss counts of every
     * entry are over tokens paired with SOL only; a trade of a token on another quote (DEEP, USDC,
     * USDT) is in none of them. Appended field (2026-11-29).
     */
    quoteScope?: QuoteScope;
    /**
     * Fills of tokens on another quote that were read and left out, over all scanned wallets
     * (part of `fillsRead`). Absent on a snapshot computed before 2026-11-29.
     */
    otherQuoteFills?: number;
}
export interface TraderLeaderboard {
    window: LeaderboardWindow;
    by: TraderLeaderboardBy;
    /** unix ms the snapshot was computed. */
    asOf: number;
    /** First instant counted (null for "all") and the last. */
    from: number | null;
    to: number;
    entries: TraderLeaderboardEntry[];
    /** Entries that qualify for `by` (before paging). */
    total: number;
    offset: number;
    limit: number;
    minClosedForWinRate: number;
    coverage: LeaderboardCoverage;
    source: "indexer";
}
export interface HolderLeaderboardEntry {
    rank: number;
    wallet: string;
    /** Base units over all the wallet's token accounts (chain). */
    balance: string;
    /** balance / total supply, basis points, floor. */
    shareBps: number;
    /** unix ms of the wallet's first indexed buy; null when its tokens came by transfer. */
    firstBuyAt: number | null;
    /** now − firstBuyAt, seconds, floor; null without an indexed buy. */
    holdSeconds: number | null;
    buys: number;
    sells: number;
}
export interface HolderLeaderboard {
    mint: string;
    by: HolderLeaderboardBy;
    asOf: number;
    entries: HolderLeaderboardEntry[];
    total: number;
    offset: number;
    limit: number;
    /** Holders ranked (non-zero balance, not a vault or program-owned). */
    holders: number;
    /** Why the chain part is missing ("rpc_unavailable" | "rpc_refused"); entries are then empty. */
    error?: string;
    source: "indexer+chain";
}
export interface CreatorLeaderboardEntry {
    rank: number;
    wallet: string;
    launched: number;
    bonding: number;
    graduating: number;
    graduated: number;
    /** graduated × 10000 / launched, floor. */
    graduationRateBps: number;
}
export interface CreatorLeaderboard {
    window: LeaderboardWindow;
    asOf: number;
    from: number | null;
    to: number;
    entries: CreatorLeaderboardEntry[];
    total: number;
    offset: number;
    limit: number;
    /** Creators left out as program-owned. */
    programOwned: number;
    source: "indexer";
}
export interface TraderComparison {
    a: TraderReputation;
    b: TraderReputation;
    asOf: number;
    source: "indexer";
}
export type ThesisPage = Page<ThesisMarker>;
