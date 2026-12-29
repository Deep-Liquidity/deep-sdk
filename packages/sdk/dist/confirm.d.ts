import { type Connection } from "@solana/web3.js";
/** The moment a client stops watching: the error says the outcome is unknown, not "failed". */
export declare const CONFIRM_OUTAGE_MESSAGE = "Lost contact with the network before this transaction was confirmed. It may still land: check your wallet activity before trying again.";
/** Thrown when the caller's `stopped` hook ends the wait. Says nothing about the transaction. */
export declare class ConfirmStoppedError extends Error {
    constructor();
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
