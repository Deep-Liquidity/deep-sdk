import type { Connection, SendOptions } from "@solana/web3.js";

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let out = "";
  for (; n > 0n; n /= 58n) out = ALPHABET[Number(n % 58n)] + out;
  for (const b of bytes) {
    if (b !== 0) break;
    out = `1${out}`;
  }
  return out;
}

/** The signature of a signed, serialized transaction: its first one, the fee payer's. */
export function signatureOf(raw: Uint8Array): string {
  const count = raw[0] ?? 0;
  const first = raw.subarray(1, 65);
  // more than 127 signatures can't fit in a transaction, so the count is always one byte
  if (count === 0 || count > 127 || first.length !== 64 || first.every((b) => b === 0))
    throw new Error("The transaction is not signed.");
  return base58(first);
}

/**
 * True when an error from sending proves that nothing was sent: the node tested the transaction and
 * refused it. Everything else (no answer, a 504, "already processed", a blockhash this node does not
 * know) can come after another node took it.
 */
export function refusedBeforeSend(e: unknown): boolean {
  const text = e instanceof Error ? e.message : String(e);
  if (/already been processed|AlreadyProcessed|blockhash ?not ?found/i.test(text)) return false;
  return /simulation failed|signature verification fail/i.test(text);
}

/**
 * Broadcasts a signed transaction and returns its signature, which is known before it is sent. An
 * error that leaves the outcome open is not thrown: the caller goes on to confirm the signature, so a
 * trade that did go out is never called "not sent" and offered a second time.
 */
export async function sendSigned(
  conn: Pick<Connection, "sendRawTransaction">,
  raw: Uint8Array,
  options?: SendOptions,
): Promise<string> {
  const signature = signatureOf(raw);
  try {
    return await conn.sendRawTransaction(raw, options);
  } catch (e) {
    if (refusedBeforeSend(e)) throw e;
    console.warn("[tx] no clear answer to the send; checking the signature instead:", e);
    return signature;
  }
}
