import { type Connection } from "@solana/web3.js";
/** The moment a client stops watching: the error says the outcome is unknown, not "failed". */
export declare const CONFIRM_OUTAGE_MESSAGE = "Lost contact with the network before this transaction was confirmed. It may still land: check your wallet activity before trying again.";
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
export declare function confirmByPolling(conn: ConfirmConnection, tx: {
    signature: string;
    lastValidBlockHeight: number;
}, opts?: ConfirmByPollingOptions): Promise<{
    context: {
        slot: number;
    };
    value: {
        err: unknown;
    };
}>;
