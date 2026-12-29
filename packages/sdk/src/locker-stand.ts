/**
 * What the open locks of one mint hold back together, for the lock badge (docs/LOCKER.md "Badge
 * rules"). One implementation for the API and the app, so a list and a token page can never
 * disagree.
 *
 * Held back by one lock = its vault balance − what its receiver could claim at this moment.
 * What a vesting has already released can leave at any time and does not count; neither does
 * anything in a lock that has ended. Always from live vault balances, never from `total`.
 */
import { isTimeLock, lockClaimable, type LockSchedule } from "./locker.js";

export interface StandLock extends LockSchedule {
  total: bigint;
  released: bigint;
  /** What its vault holds. */
  vault: bigint;
  createdAt: bigint;
}

export interface LockStanding {
  /** Base units the schedules still hold back. */
  locked: bigint;
  /** The earliest moment any of it is released. */
  next: bigint;
  /**
   * "until": one date frees everything. "from": the first of several releases. "now": some is
   * being released already, until `next`.
   */
  when: "until" | "from" | "now";
  /** The last date on which anything is still held. */
  end: bigint;
  /** When the newest of them was made. */
  last: bigint;
  count: number;
}

/** What one lock still holds back at `now`; zero from its end on. */
export function lockHeldBack(l: StandLock, now: bigint): bigint {
  if (now >= l.endTs) return 0n;
  const due = lockClaimable(l, l.vault, now);
  const claimable = due < 0n ? 0n : due > l.vault ? l.vault : due;
  return l.vault - claimable;
}

const least = (v: bigint[]) => v.reduce((a, b) => (b < a ? b : a));
const most = (v: bigint[]) => v.reduce((a, b) => (b > a ? b : a));

/** Null when the schedules hold nothing back any more. */
export function lockStanding(locks: readonly StandLock[], now: bigint): LockStanding | null {
  const live = locks.flatMap((l) => {
    const held = lockHeldBack(l, now);
    return held > 0n ? [{ l, held, releasing: now >= l.cliffTs }] : [];
  });
  if (!live.length) return null;
  const all = {
    locked: live.reduce((a, x) => a + x.held, 0n),
    end: most(live.map((x) => x.l.endTs)),
    last: most(live.map((x) => x.l.createdAt)),
    count: live.length,
  };
  const releasing = live.filter((x) => x.releasing).map((x) => x.l.endTs);
  if (releasing.length) return { ...all, next: least(releasing), when: "now" };
  const next = least(live.map((x) => x.l.cliffTs));
  const oneDate = live.every((x) => isTimeLock(x.l) && x.l.endTs === next);
  return { ...all, next, when: oneDate ? "until" : "from" };
}

/** `part` of `whole` in basis points, rounded down; 0 without a whole. Capped at 100%. */
export function lockedBps(part: bigint, whole: bigint): number {
  if (whole <= 0n || part <= 0n) return 0;
  const bps = (part * 10_000n) / whole;
  return bps > 10_000n ? 10_000 : Number(bps);
}
