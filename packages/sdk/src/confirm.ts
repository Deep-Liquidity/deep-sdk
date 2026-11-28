import { TransactionExpiredBlockheightExceededError, type Connection } from "@solana/web3.js";

/** The moment a client stops watching: the error says the outcome is unknown, not "failed". */
export const CONFIRM_OUTAGE_MESSAGE =
  "Lost contact with the network before this transaction was confirmed. It may still land: check your wallet activity before trying again.";

export type ConfirmConnection = Pick<Connection, "getSignatureStatuses" | "getBlockHeight">;

export type ConfirmByPollingOptions = {
  pollMs?: number;
  /** How many polls between block height reads. */
  heightEvery?: number;
  /** Give up after this long with every read failing. */
  maxOutageMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

/**
 * Waits for a signature to reach `confirmed` by polling over HTTP only. It replaces
 * Connection.confirmTransaction in the clients, whose result depends on a WebSocket: if the socket
 * cannot connect, a transaction that landed is reported as expired. Same result shape, and the
 * same expired error, as confirmTransaction.
 */
export async function confirmByPolling(
  conn: ConfirmConnection,
  tx: { signature: string; lastValidBlockHeight: number },
  opts: ConfirmByPollingOptions = {},
): Promise<{ context: { slot: number }; value: { err: unknown } }> {
  const pollMs = opts.pollMs ?? 1_500;
  const heightEvery = opts.heightEvery ?? 3;
  const maxOutageMs = opts.maxOutageMs ?? 90_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? Date.now;

  const landed = async (searchTransactionHistory: boolean) => {
    const st = (await conn.getSignatureStatuses([tx.signature], { searchTransactionHistory }))
      .value[0];
    if (!st) return null;
    const reached =
      st.confirmationStatus === "confirmed" ||
      st.confirmationStatus === "finalized" ||
      st.confirmations === null;
    return reached ? { context: { slot: st.slot }, value: { err: st.err ?? null } } : null;
  };

  let lastGoodRead = now();
  for (let poll = 1; ; poll++) {
    try {
      const res = await landed(false);
      if (res) return res;
      if (poll % heightEvery === 0) {
        const height = await conn.getBlockHeight("confirmed");
        if (height > tx.lastValidBlockHeight) {
          // The status may have landed between the two reads, or left the recent cache.
          const last = await landed(true);
          if (last) return last;
          throw new TransactionExpiredBlockheightExceededError(tx.signature);
        }
      }
      lastGoodRead = now();
    } catch (e) {
      if (e instanceof TransactionExpiredBlockheightExceededError) throw e;
      if (now() - lastGoodRead >= maxOutageMs)
        throw new Error(CONFIRM_OUTAGE_MESSAGE, { cause: e });
    }
    await sleep(pollMs);
  }
}
