import { TransactionExpiredBlockheightExceededError, type Connection } from "@solana/web3.js";

/** The moment a client stops watching: the error says the outcome is unknown, not "failed". */
export const CONFIRM_OUTAGE_MESSAGE =
  "Lost contact with the network before this transaction was confirmed. It may still land: check your wallet activity before trying again.";

/** Thrown when the caller's `stopped` hook ends the wait. Says nothing about the transaction. */
export class ConfirmStoppedError extends Error {
  constructor() {
    super("Stopped watching this transaction. Its outcome is not known.");
    this.name = "ConfirmStoppedError";
  }
}

export type ConfirmConnection = Pick<Connection, "getSignatureStatuses" | "getBlockHeight">;

export type ConfirmByPollingOptions = {
  pollMs?: number;
  /** How many polls between block height reads. */
  heightEvery?: number;
  /**
   * Give up (CONFIRM_OUTAGE_MESSAGE) after this long with every read failing. `Infinity` never
   * gives up: the wait then ends only with the real result, the real expiry or `stopped`.
   */
  maxOutageMs?: number;
  /** While reads fail the wait between polls grows from `pollMs` up to this. */
  maxPollMs?: number;
  /** A read with no answer after this long counts as a failed read. */
  readTimeoutMs?: number;
  /** Reads failing for this long are "lost contact" (`onContact(true)`). */
  lostAfterMs?: number;
  /** Told `true` when contact is lost and `false` when a read works again. */
  onContact?: (lost: boolean) => void;
  /** Asked before every poll; `true` ends the wait with ConfirmStoppedError. */
  stopped?: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

/**
 * Waits for a signature to reach `confirmed` by polling over HTTP only. It replaces
 * Connection.confirmTransaction in the clients, whose result depends on a WebSocket: if the socket
 * cannot connect, a transaction that landed is reported as expired. Same result shape, and the
 * same expired error, as confirmTransaction.
 *
 * Three outcomes, never mixed up: a result (landed, with or without a chain error), expired
 * (the block height passed the blockhash's last valid height AND two history lookups found no
 * such signature: it can no longer land), and unknown (reads failing: keep polling, slower).
 */
export async function confirmByPolling(
  conn: ConfirmConnection,
  tx: { signature: string; lastValidBlockHeight: number },
  opts: ConfirmByPollingOptions = {},
): Promise<{ context: { slot: number }; value: { err: unknown } }> {
  const pollMs = opts.pollMs ?? 1_500;
  const heightEvery = opts.heightEvery ?? 3;
  const maxOutageMs = opts.maxOutageMs ?? 90_000;
  const maxPollMs = Math.max(pollMs, opts.maxPollMs ?? 15_000);
  const readTimeoutMs = opts.readTimeoutMs ?? 20_000;
  const lostAfterMs = opts.lostAfterMs ?? 6_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;

  /** A read that hangs must not hang the wait: it fails after `readTimeoutMs`. */
  const timed = <T>(p: Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("The network did not answer in time.")),
        readTimeoutMs,
      );
    });
    return Promise.race([p, late]).finally(() => clearTimeout(timer));
  };

  /** `seen`: the cluster has a record of it, final or not. */
  let seen = false;
  const landed = async (searchTransactionHistory: boolean) => {
    const st = (
      await timed(conn.getSignatureStatuses([tx.signature], { searchTransactionHistory }))
    ).value[0];
    seen = !!st;
    if (!st) return null;
    const reached =
      st.confirmationStatus === "confirmed" ||
      st.confirmationStatus === "finalized" ||
      st.confirmations === null;
    return reached ? { context: { slot: st.slot }, value: { err: st.err ?? null } } : null;
  };

  let lastGoodRead = now();
  let fails = 0;
  let lost = false;
  const contact = (isLost: boolean) => {
    if (lost === isLost) return;
    lost = isLost;
    opts.onContact?.(isLost);
  };
  for (let poll = 1; ; poll++) {
    if (opts.stopped?.()) throw new ConfirmStoppedError();
    try {
      const res = await landed(false);
      if (res) {
        contact(false);
        return res;
      }
      if (poll % heightEvery === 0) {
        const height = await timed(conn.getBlockHeight("confirmed"));
        if (height > tx.lastValidBlockHeight) {
          // The status may have landed between the two reads, or left the recent cache.
          const last = await landed(true);
          if (last) return last;
          let record = seen;
          // "Did not land" lets the user send again, so one empty answer is not enough (a node
          // a little behind the others has no record yet): ask a second time after a pause.
          await sleep(pollMs);
          const again = await landed(true);
          if (again) return again;
          record ||= seen;
          // a record that is not confirmed yet is not "no record": it can still be
          if (!record) throw new TransactionExpiredBlockheightExceededError(tx.signature);
        }
      }
      lastGoodRead = now();
      fails = 0;
      contact(false);
    } catch (e) {
      if (e instanceof TransactionExpiredBlockheightExceededError) throw e;
      fails++;
      const out = now() - lastGoodRead;
      if (out >= maxOutageMs) throw new Error(CONFIRM_OUTAGE_MESSAGE, { cause: e });
      if (out >= lostAfterMs) contact(true);
    }
    await sleep(fails ? Math.min(maxPollMs, Math.round(pollMs * 1.5 ** fails)) : pollMs);
  }
}
