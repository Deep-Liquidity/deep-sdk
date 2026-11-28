export const SEASON_DAY_MS = 86_400_000;
export const SEASON_LENGTH_MS = 7 * SEASON_DAY_MS;
/**
 * The default first season (a Monday, "YYYY-MM-DD"): seasons before it do not exist. The main
 * API's SEASONS_FIRST overrides it per deployment.
 */
export const DEFAULT_FIRST_SEASON = "2026-10-26";
/** Owner default 2026-10-22: 50 SOL traded in the season week to be prize-eligible. */
export const DEFAULT_SEASON_MIN_VOLUME_LAMPORTS = "50000000000";
/** Creators need this many graduations in the season to be prize-eligible (default). */
export const DEFAULT_SEASON_CREATOR_MIN_GRADUATED = 1;
/** Highest rank a prize may be set for. */
export const SEASON_MAX_PRIZE_RANK = 100;
export const SEASON_PRIZE_BOARDS = ["traders", "creators"];
/** Monday 00:00 UTC of the week containing `ms`. */
export function seasonStart(ms) {
    const d = new Date(ms);
    const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const dow = (new Date(midnight).getUTCDay() + 6) % 7; // Monday = 0
    return midnight - dow * SEASON_DAY_MS;
}
/** "YYYY-MM-DD" of a season's Monday. */
export const seasonIdOf = (ms) => new Date(seasonStart(ms)).toISOString().slice(0, 10);
/** The season's window [from, to) in unix ms, or null when `id` is not a Monday date. */
export function seasonWindow(id) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(id))
        return null;
    const from = Date.parse(`${id}T00:00:00Z`);
    if (!Number.isFinite(from) || seasonStart(from) !== from)
        return null;
    if (new Date(from).toISOString().slice(0, 10) !== id)
        return null;
    return { id, from, to: from + SEASON_LENGTH_MS };
}
/** "Oct 26 – Nov 2" (UTC), for cards and titles. */
export function seasonLabel(id) {
    const w = seasonWindow(id);
    if (!w)
        return id;
    const fmt = (ms) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    return `${fmt(w.from)} – ${fmt(w.to)}`;
}
/** The public rules in plain words (the season page shows these, nothing else). */
export function seasonRulesText(c) {
    const sol = (l) => {
        const v = BigInt(l);
        const whole = v / 1000000000n;
        const frac = (v % 1000000000n).toString().padStart(9, "0").replace(/0+$/, "");
        return frac ? `${whole}.${frac}` : `${whole}`;
    };
    const ord = (n) => (n === 1 ? "#1" : `#${n}`);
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
    lines.push(anyPrize
        ? "Prizes are paid by hand from DEEP's treasury after the season ends; each payment is shown with its transaction. DEEP may disqualify a wallet for abuse before paying."
        : "This season has no prizes: bragging rights only.", "Standings are frozen when the season ends. Results are past trades, not a forecast.");
    return lines;
}
//# sourceMappingURL=seasons.js.map