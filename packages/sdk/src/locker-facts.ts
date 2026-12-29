/**
 * A token's lock facts in words, for the bots (docs/LOCKER_LAUNCH.md step 8.4): what its open
 * locks hold back, until when, and whose locks they are. Read from DEEP's API, whose index holds
 * the lock accounts and their vault balances (GET /v1/locks/standing, GET /v1/locks), with the
 * same sums as the app's badge (locker-stand.ts). Also importable as `@deepliquidity/sdk/locker-facts`.
 *
 * Wording follows docs/LOCKER.md "Badge rules": the share and the first date, never a bare
 * "Locked"; "locked until" only when one date frees everything; nothing in an ended lock
 * counts; a Token-2022 mint gets no percentage, because its issuer may hold powers over locked
 * tokens. An answer that is missing, malformed or older than `maxAgeMs` is "not read": never an
 * earlier value, and never "nothing is locked".
 */
import { isTimeLock } from "./locker.js";
import { lockedBps, lockHeldBack } from "./locker-stand.js";

/** The locker has had no outside review: every surface that states lock facts says so. */
export const LOCKER_NOT_AUDITED = "The locker has not been audited.";
/** What a bot prints when the lock data could not be read. */
export const LOCKS_NOT_READ = "not read";
/** An index read older than this is not shown as the present state. */
export const LOCK_FACTS_MAX_AGE_MS = 60 * 60_000;
/** Locks listed one by one at most (the soonest to end first). */
export const LOCK_FACTS_ROWS = 3;

export interface LockFactRow {
  address: string;
  /** Who made the lock. */
  creator: string;
  /** The wallet that can claim. */
  beneficiary: string;
  /** Base units its dates still hold back now. */
  held: bigint;
  /** One date frees everything (a time lock); false: it releases over time (a vesting). */
  timeLock: boolean;
  cliffTs: number;
  endTs: number;
}

export interface TokenLockFacts {
  mint: string;
  /** Base units the open locks hold back together. */
  locked: bigint;
  /** Unix seconds: the earliest moment any of it is released. */
  next: number;
  when: "until" | "from" | "now";
  /** Locks that still hold something back. */
  count: number;
  /** A classic SPL token: its issuer cannot take tokens out of a lock. */
  plain: boolean;
  /** Unix ms of the index's last full read of the chain. */
  asOf: number;
  /** The soonest-ending locks; null when the list was not asked for or could not be read. */
  rows: LockFactRow[] | null;
}

export type LockFactsRead =
  | { state: "not_read" }
  /** Read, and no open lock holds anything back. */
  | { state: "none"; asOf: number }
  | { state: "locked"; facts: TokenLockFacts };

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const UNITS = /^\d{1,39}$/;
const sec = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const units = (v: unknown): bigint | null =>
  typeof v === "string" && UNITS.test(v) ? BigInt(v) : null;
const NOT_READ: LockFactsRead = { state: "not_read" };

/**
 * GET /v1/locks/standing?mints=<mint> as facts. `open: false` (the index has not read the locks),
 * a body of another shape, another mint's entry or a read older than `maxAgeMs`: not read.
 */
export function parseLockStanding(
  body: unknown,
  mint: string,
  nowMs: number,
  maxAgeMs = LOCK_FACTS_MAX_AGE_MS,
): LockFactsRead {
  if (!body || typeof body !== "object") return NOT_READ;
  const b = body as { open?: unknown; asOf?: unknown; standings?: unknown; partial?: unknown };
  if (b.open !== true || !sec(b.asOf) || !Array.isArray(b.standings)) return NOT_READ;
  if (nowMs - b.asOf > maxAgeMs) return NOT_READ;
  const s = (b.standings as unknown[]).find(
    (x) => !!x && typeof x === "object" && (x as { mint?: unknown }).mint === mint,
  ) as Record<string, unknown> | undefined;
  // an incomplete answer that lacks the mint does not say "nothing locked"
  if (!s) return b.partial === true ? NOT_READ : { state: "none", asOf: b.asOf };
  const locked = units(s.locked);
  const when = s.when;
  if (
    locked === null ||
    !sec(s.next) ||
    !sec(s.count) ||
    (when !== "until" && when !== "from" && when !== "now") ||
    typeof s.plain !== "boolean"
  )
    return NOT_READ;
  if (locked === 0n || s.count === 0) return { state: "none", asOf: b.asOf };
  return {
    state: "locked",
    facts: {
      mint,
      locked,
      next: s.next,
      when,
      count: s.count,
      plain: s.plain,
      asOf: b.asOf,
      rows: null,
    },
  };
}

/**
 * GET /v1/locks?mint=<mint>&sort=end as rows: the locks that still hold something back at
 * `nowSec`, soonest end first. Null when the answer cannot be used.
 */
export function parseLockRows(
  body: unknown,
  mint: string,
  nowSec: number,
  max = LOCK_FACTS_ROWS,
): LockFactRow[] | null {
  if (!body || typeof body !== "object") return null;
  const b = body as { open?: unknown; locks?: unknown };
  if (b.open !== true || !Array.isArray(b.locks)) return null;
  const rows: LockFactRow[] = [];
  for (const x of b.locks as unknown[]) {
    if (!x || typeof x !== "object") return null;
    const l = x as Record<string, unknown>;
    const total = units(l.total);
    const released = units(l.released);
    const vault = units(l.vault);
    if (
      l.mint !== mint ||
      typeof l.address !== "string" ||
      !ADDRESS.test(l.address) ||
      typeof l.creator !== "string" ||
      !ADDRESS.test(l.creator) ||
      typeof l.beneficiary !== "string" ||
      !ADDRESS.test(l.beneficiary) ||
      total === null ||
      released === null ||
      vault === null ||
      !sec(l.startTs) ||
      !sec(l.cliffTs) ||
      !sec(l.endTs) ||
      !sec(l.createdAt)
    )
      return null;
    const schedule = {
      startTs: BigInt(l.startTs),
      cliffTs: BigInt(l.cliffTs),
      endTs: BigInt(l.endTs),
    };
    const held = lockHeldBack(
      { ...schedule, total, released, vault, createdAt: BigInt(l.createdAt) },
      BigInt(nowSec),
    );
    if (held <= 0n) continue;
    rows.push({
      address: l.address,
      creator: l.creator,
      beneficiary: l.beneficiary,
      held,
      timeLock: isTimeLock(schedule),
      cliffTs: l.cliffTs,
      endTs: l.endTs,
    });
  }
  return rows.sort((a, b) => a.endTs - b.endTs).slice(0, max);
}

export interface ReadLockFactsOptions {
  /** Also read the single locks (who made them, who receives). */
  rows?: boolean;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
  /** Unix ms now (tests). */
  now?: () => number;
  maxAgeMs?: number;
}

/** A token's lock facts from the DEEP API. Never throws: every failure is "not read". */
export async function readTokenLockFacts(
  apiUrl: string,
  mint: string,
  o: ReadLockFactsOptions = {},
): Promise<LockFactsRead> {
  if (!ADDRESS.test(mint)) return NOT_READ;
  const now = (o.now ?? Date.now)();
  const get = async (path: string): Promise<unknown> => {
    try {
      const res = await (o.fetchFn ?? fetch)(`${apiUrl}${path}`, {
        headers: { accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(o.timeoutMs ?? 4_000),
      });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const read = parseLockStanding(
    await get(`/v1/locks/standing?mints=${mint}`),
    mint,
    now,
    o.maxAgeMs,
  );
  if (read.state !== "locked" || !o.rows) return read;
  const rows = parseLockRows(
    await get(`/v1/locks?mint=${mint}&sort=end&order=asc&limit=100`),
    mint,
    Math.floor(now / 1000),
  );
  return { state: "locked", facts: { ...read.facts, rows } };
}

const DAY = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
});
/** "Jan 31, 2027 (UTC)": the dates of a lock are the cluster's clock, shown in UTC and saying so. */
export const lockDay = (unixSec: number) => `${DAY.format(new Date(unixSec * 1000))} (UTC)`;

/** Basis points as a share: "36%" from 1% up (rounded down), "0.36%" below, never "0%". */
export function lockShareText(bps: number): string {
  if (bps < 1) return "under 0.01%";
  if (bps >= 100) return `${Math.floor(bps / 100)}%`;
  return `0.${String(bps).padStart(2, "0").replace(/0$/, "")}%`;
}

/**
 * The value after a "Locks" label: "36% of supply locked until Jan 31, 2027 (UTC)". Plain text
 * (escape it for HTML). Null: nothing is locked, so no line. `supply` is the mint's supply now, in base units;
 * without one no share can be stated and the line says so.
 */
export function lockFactLine(read: LockFactsRead, supply: bigint): string | null {
  if (read.state === "none") return null;
  if (read.state === "not_read" || supply <= 0n) return LOCKS_NOT_READ;
  const f = read.facts;
  if (!f.plain) return "yes, but its issuer may still have powers over locked tokens";
  const share = `${lockShareText(lockedBps(f.locked, supply))} of supply`;
  const next = lockDay(f.next);
  if (f.when === "until") return `${share} locked until ${next}`;
  if (f.when === "from") return `${share} locked, first release ${next}`;
  return f.count === 1
    ? `${share} locked, releasing until ${next}`
    : `${share} locked, releasing now`;
}

export interface LockRowWords {
  /** Base units of the token as text with its symbol: "1.2M PEED". */
  amount: (units: bigint) => string;
  /** An address, shortened. */
  short: (address: string) => string;
  /** The token's creator, to name a lock that pays the creator. */
  tokenCreator?: string | undefined;
}

/** One lock in words: "1.2M PEED locked until Jan 31, 2027 (UTC) · by AbCd…wxyz for the token's creator". */
export function lockRowLine(r: LockFactRow, nowSec: number, w: LockRowWords): string {
  const what = r.timeLock
    ? `locked until ${lockDay(r.endTs)}`
    : nowSec < r.cliffTs
      ? `held back, first release ${lockDay(r.cliffTs)}, releasing until ${lockDay(r.endTs)}`
      : `still held back, releasing until ${lockDay(r.endTs)}`;
  const receiver =
    r.beneficiary === w.tokenCreator
      ? "the token's creator"
      : r.beneficiary === r.creator
        ? "the same wallet"
        : w.short(r.beneficiary);
  return `${w.amount(r.held)} ${what} · made by ${w.short(r.creator)}, receiver: ${receiver}`;
}

/** The single locks under the one line; empty when they were not read. */
export function lockRowLines(f: TokenLockFacts, nowSec: number, w: LockRowWords): string[] {
  if (!f.rows) return [];
  const lines = f.rows.map((r) => lockRowLine(r, nowSec, w));
  const more = f.count - f.rows.length;
  return more > 0 ? [...lines, `and ${more} more lock${more === 1 ? "" : "s"}`] : lines;
}
