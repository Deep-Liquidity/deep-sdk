/**
 * Weekly seasons (docs/SEASONS.md). A season runs from Monday
 * 00:00 UTC to the next Monday 00:00 UTC. Its boards use the existing leaderboard metrics over
 * that window; at the end the standings are frozen into a stored snapshot and stay browsable.
 *
 * Prizes are optional, set by DEEP per season and per board (rank → lamports), and paid by hand
 * from the treasury; each payout is shown with its transaction signature. No program change and no funds held by this feature. The follower count is never
 * a season board (it can be gamed).
 *
 * Main API host (traders, creators, prizes, payouts):
 *   GET /v1/seasons                                   → SeasonList
 *   GET /v1/seasons/:id/traders ?offset ?limit        → SeasonTraderBoard   (:id or "current")
 *   GET /v1/seasons/:id/creators ?offset ?limit       → SeasonCreatorBoard
 *   GET /v1/seasons/:id/wallets/:wallet               → SeasonStanding
 *   GET /v1/traders/:wallet/week ?season              → TraderWeek ("My week")
 * Social host (referrers: who brought traders in; bragging rights only):
 *   GET /v1/seasons/:id/referrers ?offset ?limit      → SeasonReferrerBoard
 */
import type { QuoteScope } from "./quotes.js";
import type { ProfileCard } from "./social.js";

export const SEASON_DAY_MS = 86_400_000;
export const SEASON_LENGTH_MS = 7 * SEASON_DAY_MS;

/**
 * The default first season (a Monday, "YYYY-MM-DD"): seasons before it do not exist. The main
 * API's SEASONS_FIRST overrides it per deployment.
 */
export const DEFAULT_FIRST_SEASON = "2026-10-26";

/** 50 SOL traded in the season week to be prize-eligible. */
export const DEFAULT_SEASON_MIN_VOLUME_LAMPORTS = "50000000000";
/** Creators need this many graduations in the season to be prize-eligible (default). */
export const DEFAULT_SEASON_CREATOR_MIN_GRADUATED = 1;
/** Highest rank a prize may be set for. */
export const SEASON_MAX_PRIZE_RANK = 100;

export type SeasonBoardKind = "traders" | "creators" | "referrers";
/** Boards a prize can be set on (the main API's). Referrers are bragging rights only. */
export type SeasonPrizeBoard = "traders" | "creators";
export const SEASON_PRIZE_BOARDS: readonly SeasonPrizeBoard[] = ["traders", "creators"];

/** Monday 00:00 UTC of the week containing `ms`. */
export function seasonStart(ms: number): number {
  const d = new Date(ms);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dow = (new Date(midnight).getUTCDay() + 6) % 7; // Monday = 0
  return midnight - dow * SEASON_DAY_MS;
}

/** "YYYY-MM-DD" of a season's Monday. */
export const seasonIdOf = (ms: number) => new Date(seasonStart(ms)).toISOString().slice(0, 10);

/** The season's window [from, to) in unix ms, or null when `id` is not a Monday date. */
export function seasonWindow(id: string): { id: string; from: number; to: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null;
  const from = Date.parse(`${id}T00:00:00Z`);
  if (!Number.isFinite(from) || seasonStart(from) !== from) return null;
  if (new Date(from).toISOString().slice(0, 10) !== id) return null;
  return { id, from, to: from + SEASON_LENGTH_MS };
}

/** "Oct 26 – Nov 2" (UTC), for cards and titles. */
export function seasonLabel(id: string): string {
  const w = seasonWindow(id);
  if (!w) return id;
  const fmt = (ms: number) =>
    new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${fmt(w.from)} – ${fmt(w.to)}`;
}

export type SeasonStatus = "upcoming" | "live" | "final";

export interface SeasonInfo {
  /** "YYYY-MM-DD" of its Monday. */
  id: string;
  /** unix ms, inclusive. */
  from: number;
  /** unix ms, exclusive (the next Monday 00:00 UTC). */
  to: number;
  status: SeasonStatus;
  /** When the standings were frozen (final seasons), unix ms. */
  frozenAt: number | null;
}

export interface SeasonPrize {
  /** Prize rank: 1 = the best prize-eligible entry on the board. */
  rank: number;
  /** Lamports, decimal string. */
  lamports: string;
}

export interface SeasonPayout {
  board: SeasonPrizeBoard;
  rank: number;
  wallet: string;
  lamports: string;
  /** The treasury transaction that paid it (verified on chain when recorded). */
  signature: string;
  /** unix ms */
  paidAt: number;
}

export interface SeasonRules {
  /** Lamports traded in the season (self-trades excluded) to be prize-eligible. */
  minVolumeLamports: string;
  /** Graduations in the season a creator needs to be prize-eligible. */
  creatorMinGraduated: number;
  /** The rules in plain words, in the order the public page shows them. */
  text: string[];
}

/** Why an entry is on the board but cannot win a prize. */
export type SeasonIneligible = "below_minimum" | "disqualified";

interface SeasonEntryBase {
  /** Place on the board (every entry, eligible or not). */
  rank: number;
  wallet: string;
  eligible: boolean;
  ineligible?: SeasonIneligible;
  /** Place among prize-eligible entries; null when not eligible. */
  prizeRank: number | null;
  /** Lamports of the prize set for `prizeRank`, or null. */
  prize: string | null;
  /** Set once DEEP recorded the payout. */
  payout: { signature: string; paidAt: number } | null;
}

export interface SeasonTraderEntry extends SeasonEntryBase {
  /** Σ SOL out − Σ SOL in of positions closed in the season, lamports, signed. */
  realized: string;
  closed: number;
  wins: number;
  losses: number;
  trades: number;
  /** Lamports traded in the season (buys gross, sells net), self-trades excluded. */
  volume: string;
  /** Fills left out as self-trades (bought and sold the same token in one transaction). */
  selfTrades: number;
  coverage: "complete" | "partial";
}

export interface SeasonCreatorEntry extends SeasonEntryBase {
  /** Launches in the season and their state when the board was computed. */
  launched: number;
  bonding: number;
  graduating: number;
  graduated: number;
  graduationRateBps: number;
}

interface SeasonBoardBase<E> {
  season: SeasonInfo;
  board: SeasonPrizeBoard;
  /** When the standings were computed (live: up to 5 min old; final: the freeze). */
  asOf: number;
  entries: E[];
  total: number;
  offset: number;
  limit: number;
  rules: SeasonRules;
  /** Prizes set for this board; empty = bragging rights only. */
  prizes: SeasonPrize[];
  /**
   * Traders board: "sol-pairs". `realized`, `volume` and `trades` of every entry, and the
   * `minVolumeLamports` prize minimum, count trades of tokens paired with SOL only; a trade of a
   * token on another quote (DEEP, USDC, USDT) is in none of them. Absent on the creators board
   * (it has no amounts). Appended field (2026-11-29).
   */
  quoteScope?: QuoteScope;
  source: "indexer";
}

export type SeasonTraderBoard = SeasonBoardBase<SeasonTraderEntry>;
export type SeasonCreatorBoard = SeasonBoardBase<SeasonCreatorEntry>;

export interface SeasonList {
  current: SeasonInfo;
  /** Newest first: the current season (unless upcoming) and every final one. */
  seasons: SeasonInfo[];
}

export interface SeasonStanding {
  season: SeasonInfo;
  wallet: string;
  asOf: number;
  traders: { entry: SeasonTraderEntry | null; total: number };
  creators: { entry: SeasonCreatorEntry | null; total: number };
}

/** "My week": a wallet's realized result in one season, by UTC day. */
export interface TraderWeek {
  wallet: string;
  season: SeasonInfo;
  asOf: number;
  realized: string;
  closed: number;
  wins: number;
  losses: number;
  trades: number;
  volume: string;
  /** Seven UTC days Monday→Sunday: realized of the positions closed that day. */
  days: { day: string; realized: string; closed: number }[];
  coverage: "complete" | "partial";
  /**
   * "sol-pairs": `realized`, `volume`, `trades`, `closed`, `wins`, `losses` and `days` are over
   * tokens paired with SOL only (lamports). Appended field (2026-11-29).
   */
  quoteScope?: QuoteScope;
  /**
   * The wallet's trades of tokens on another quote (DEEP, USDC, USDT) up to the end of the
   * season that were read and left out of every figure above (the fold reads the wallet's whole
   * history, so this is not limited to the season's days). Appended field.
   */
  otherQuoteTrades?: number;
  source: "indexer";
}

export interface SeasonReferrerEntry {
  rank: number;
  user: ProfileCard;
  /** Wallets this profile brought in (attributed) during the season. */
  invited: number;
  /** Referred wallets (any time) that traded during the season. */
  activeTraders: number;
  /**
   * Their indexed volume during the season, lamports: trades of SOL-paired tokens only
   * (SeasonReferrerBoard.volumeScope). A trade of a token on another quote still counts its
   * trader in `activeTraders`.
   */
  volumeLamports: string;
}

export interface SeasonReferrerBoard {
  season: SeasonInfo;
  board: "referrers";
  asOf: number;
  entries: SeasonReferrerEntry[];
  offset: number;
  limit: number;
  /** Referral links pay nothing; this board is bragging rights only. */
  prizes: [];
  /** "sol-pairs": what `volumeLamports` covers. Appended field (2026-11-29). */
  volumeScope?: QuoteScope;
}


export interface SeasonConfig {
  minVolumeLamports: string;
  creatorMinGraduated: number;
  prizes: Record<SeasonPrizeBoard, SeasonPrize[]>;
  /** null: the defaults (nothing stored for this season). */
  updatedAt: number | null;
  updatedBy: string | null;
}


/** The public rules in plain words (the season page shows these, nothing else). */
export function seasonRulesText(
  c: Pick<SeasonConfig, "minVolumeLamports" | "creatorMinGraduated" | "prizes">,
): string[] {
  const sol = (l: string) => {
    const v = BigInt(l);
    const whole = v / 1_000_000_000n;
    const frac = (v % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
    return frac ? `${whole}.${frac}` : `${whole}`;
  };
  const ord = (n: number) => (n === 1 ? "#1" : `#${n}`);
  const lines = [
    "A season runs from Monday 00:00 UTC to the next Monday 00:00 UTC.",
    "Traders are ranked by realized result: SOL out minus SOL in of the positions they closed this week, from DEEP's indexer.",
    "Creators are ranked by launches that graduated this week.",
    `Trade at least ${sol(c.minVolumeLamports)} SOL this week to qualify for a trader prize.`,
    ...(c.creatorMinGraduated > 0
      ? [
          `Creators need at least ${c.creatorMinGraduated} graduated launch${c.creatorMinGraduated === 1 ? "" : "es"} this week to qualify.`,
        ]
      : []),
    "Buying and selling the same token in one transaction is a self-trade: it does not count.",
  ];
  for (const board of SEASON_PRIZE_BOARDS) {
    const who = board === "traders" ? "trader" : "creator";
    for (const p of [...c.prizes[board]].sort((a, b) => a.rank - b.rank))
      lines.push(`${ord(p.rank)} ${who} wins ${sol(p.lamports)} SOL, paid by DEEP.`);
  }
  const anyPrize = SEASON_PRIZE_BOARDS.some((b) => c.prizes[b].length > 0);
  lines.push(
    anyPrize
      ? "Prizes are paid by hand from DEEP's treasury after the season ends; each payment is shown with its transaction. DEEP may disqualify a wallet for abuse before paying."
      : "This season has no prizes: bragging rights only.",
    "Standings are frozen when the season ends. Results are past trades, not a forecast.",
  );
  return lines;
}
