/**
 * What happened to a lock, read from the instructions the cluster recorded and the token
 * transfers under them. Never from log events: a noisy token can push those out of the log
 * (docs/LOCKER.md "Events are a hint"). The indexer (apps/api) and the web app share it.
 */
import { PublicKey } from "@solana/web3.js";
import { discriminator } from "./constants.js";
import {
  DEEP_LOCKER_PROGRAM_ID,
  lockClaimableAtCreation,
  lockReleasedAtCliff,
  type LockSchedule,
} from "./locker.js";
import {
  frameDescendants,
  tokenBalances,
  tokenMove,
  txFrames,
  type RpcTransaction,
  type TxFrame,
} from "./tx-frames.js";

export type LockAct =
  /**
   * `amount`: what the lock received. `claimableNow`: what could be claimed at once (a vesting that
   * started in the past); null when the node has no block time. `releasedAtCliff`: what comes free
   * at once on the cliff date (everything, for a time lock).
   */
  | {
      name: "created";
      mint: string;
      amount: bigint;
      endTs: bigint;
      claimableNow: bigint | null;
      releasedAtCliff: bigint;
    }
  /** `amount`: what left the lock's account; null when the node did not record the transfer. */
  | { name: "claimed"; mint: string; amount: bigint | null }
  /**
   * `lockedSince`: since when the tokens were held without a break after it. It depends on the end
   * before, which the instruction doesn't name: null from `lockActs`, see `lockTerm`.
   */
  | { name: "extended"; endTs: bigint; lockedSince: bigint | null }
  /** `to` null: the offer was taken back. */
  | { name: "offered"; to: string | null }
  | { name: "handed"; to: string }
  | { name: "closed"; mint: string };

/** Each instruction, and where the lock sits in its accounts (programs/deep-locker/src/lib.rs). */
const NAMES = [
  ["create_lock", 4],
  ["claim", 1],
  ["close_lock", 0],
  ["extend_lock", 1],
  ["propose_beneficiary", 1],
  ["accept_beneficiary", 1],
] as const;
const IX = NAMES.map(([name, at]) => ({ name, at, disc: discriminator("global", name) }));

const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

/** The token transfers that ran under a claim. Without stack heights: until the next lock step. */
function under(frames: readonly TxFrame[], f: TxFrame, program: string): readonly TxFrame[] {
  const known = frameDescendants(frames, f);
  if (known) return known;
  const rest = frames.slice(f.index + 1).filter((x) => x.top === f.top);
  const next = rest.findIndex((x) => x.programId === program);
  return next < 0 ? rest : rest.slice(0, next);
}

/** Every locker instruction among `frames` that changes a lock, with the lock it names. */
function lockSteps(frames: readonly TxFrame[], program: string) {
  return frames.flatMap((f) => {
    if (f.programId !== program) return [];
    const ix = IX.find((x) => x.disc.every((b, i) => f.data[i] === b));
    const lock = ix && f.accounts[ix.at];
    return lock ? [{ f, name: ix.name, lock }] : [];
  });
}

/** The locks one successful transaction did something to, each once. */
export function locksIn(tx: RpcTransaction): string[] {
  const steps = lockSteps(txFrames(tx), DEEP_LOCKER_PROGRAM_ID.toBase58());
  return [...new Set(steps.map((x) => x.lock))];
}

/** What one successful transaction did to `lock`, in order. */
export function lockActs(tx: RpcTransaction, lock: string): LockAct[] {
  const program = DEEP_LOCKER_PROGRAM_ID.toBase58();
  const frames = txFrames(tx);
  const steps = lockSteps(frames, program).filter((x) => x.lock === lock);
  return steps.map(({ f, name }): LockAct => {
    const a = f.accounts;
    switch (name) {
      case "create_lock": {
        // lock_id 8, amount 16, min_received 24, start 32, cliff 40, end 48, transferable 56
        const v = view(f.data);
        const sent = v.getBigUint64(16, true);
        const s: LockSchedule = {
          startTs: v.getBigInt64(32, true),
          cliffTs: v.getBigInt64(40, true),
          endTs: v.getBigInt64(48, true),
        };
        // A token with a transfer fee delivers less than was sent: the balance afterwards says it.
        const held = steps.length === 1 ? tokenBalances(tx, a[5]!)?.post : undefined;
        const amount = held || sent;
        const at = tx.blockTime ?? null;
        return {
          name: "created",
          mint: a[2]!,
          amount,
          endTs: s.endTs,
          claimableNow: at === null ? null : lockClaimableAtCreation(amount, s, BigInt(at)),
          releasedAtCliff: lockReleasedAtCliff(amount, s),
        };
      }
      case "claim": {
        const out = under(frames, f, program).flatMap((x) => {
          const m = tokenMove(x);
          return m && m.source === a[3] ? [m.amount] : [];
        });
        return {
          name: "claimed",
          mint: a[2]!,
          amount: out.length ? out.reduce((s, v) => s + v, 0n) : null,
        };
      }
      case "close_lock":
        return { name: "closed", mint: a[2]! };
      case "extend_lock":
        return { name: "extended", endTs: view(f.data).getBigInt64(8, true), lockedSince: null };
      case "propose_beneficiary": {
        const to = new PublicKey(f.data.slice(8, 40));
        return { name: "offered", to: to.equals(PublicKey.default) ? null : to.toBase58() };
      }
      case "accept_beneficiary":
        return { name: "handed", to: a[0]! };
    }
  });
}

/** A lock's end, and since when it held its tokens without a break (null: not known). */
export interface LockTerm {
  endTs: bigint;
  lockedSince: bigint | null;
}

/**
 * The term after `act`, at block time `at` (seconds). The program's own rule: extending a lock that
 * had already ended starts it anew, because the tokens were free in between.
 */
export function lockTerm(
  before: LockTerm | null,
  act: LockAct,
  at: number | null,
): LockTerm | null {
  const t = at === null ? null : BigInt(at);
  if (act.name === "created") return { endTs: act.endTs, lockedSince: t };
  if (act.name !== "extended") return before;
  const lockedSince = !before || t === null ? null : t >= before.endTs ? t : before.lockedSince;
  return { endTs: act.endTs, lockedSince };
}

/** Claims the lock account counts but the list does not show, base units (0: none missing). */
export function unlisted(acts: readonly LockAct[], released: bigint): bigint {
  const seen = acts.reduce((s, x) => s + (x.name === "claimed" ? (x.amount ?? 0n) : 0n), 0n);
  return released > seen ? released - seen : 0n;
}
