import type { Connection, SendOptions } from "@solana/web3.js";
/** The signature of a signed, serialized transaction: its first one, the fee payer's. */
export declare function signatureOf(raw: Uint8Array): string;
/**
 * True when an error from sending proves that nothing was sent: the node tested the transaction and
 * refused it. Everything else (no answer, a 504, "already processed", a blockhash this node does not
 * know) can come after another node took it.
 */
export declare function refusedBeforeSend(e: unknown): boolean;
/**
 * Broadcasts a signed transaction and returns its signature, which is known before it is sent. An
 * error that leaves the outcome open is not thrown: the caller goes on to confirm the signature, so a
 * trade that did go out is never called "not sent" and offered a second time.
 */
export declare function sendSigned(conn: Pick<Connection, "sendRawTransaction">, raw: Uint8Array, options?: SendOptions): Promise<string>;
