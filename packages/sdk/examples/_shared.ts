/**
 * Shared helpers for the examples. Every example builds real transactions and SIMULATES them on
 * mainnet (`simulateTransaction` with sigVerify off). Nothing is signed or sent, so no keypair is
 * ever needed: `--payer <PUBLIC KEY>` picks whose account the simulation runs as.
 *
 * Common flags: --rpc <RPC URL> (default: SOLANA_RPC_URL env, else the public mainnet-beta
 * endpoint; listing every curve or pool needs an RPC that serves getProgramAccounts) ·
 * --payer <base58 public key>
 */
import {
  clusterApiUrl,
  Connection,
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { parseArgs, type ParseArgsConfig } from "node:util";
import {
  clusterFromGenesisHash,
  DEEP_AMM_PROGRAM_ID,
  DEEP_CURVE_PROGRAM_ID,
  parseAmmSwapEventsChecked,
  parseEventsFromLogsChecked,
  parseFeeEventsFromLogsChecked,
  readAmmTransaction,
  readCurveTransaction,
  rpcTransactionFromResponse,
  type AmmTxRead,
  type ChainReader,
  type CurveTxRead,
  MAX_SUPPORTED_TX_VERSION,
} from "@deepliquidity/sdk";

export function args<T extends NonNullable<ParseArgsConfig["options"]>>(options: T) {
  return parseArgs({
    options: { rpc: { type: "string" }, payer: { type: "string" }, ...options },
    allowPositionals: false,
  }).values;
}

/**
 * A connection to the cluster the DEEP programs run on: mainnet-beta by default. A devnet RPC
 * passed with --rpc is accepted for local testing; any other cluster is refused.
 */
export async function connect(rpc?: string): Promise<Connection> {
  const conn = new Connection(rpc ?? process.env.SOLANA_RPC_URL ?? clusterApiUrl("mainnet-beta"), {
    commitment: "confirmed",
  });
  const cluster = clusterFromGenesisHash(await conn.getGenesisHash());
  if (cluster !== "mainnet-beta" && cluster !== "devnet")
    throw new Error(`expected a mainnet-beta RPC, got ${cluster}`);
  return conn;
}

export const sol = (lamports: bigint) => `${(Number(lamports) / 1e9).toFixed(9)} SOL`;
export const nowSec = () => BigInt(Math.floor(Date.now() / 1000));
export const json = (v: unknown) =>
  JSON.stringify(
    v,
    (_k, x) => (typeof x === "bigint" ? x.toString() : x instanceof PublicKey ? x.toBase58() : x),
    2,
  );

/** Compute units per top-level instruction, from the "consumed N of M" log lines at depth 1. */
export function unitsPerInstruction(logs: readonly string[]): { program: string; units: number }[] {
  const out: { program: string; units: number }[] = [];
  let depth = 0;
  for (const l of logs) {
    if (/^Program \w+ invoke \[\d+\]$/.test(l)) depth++;
    const m = /^Program (\w+) consumed (\d+) of \d+ compute units$/.exec(l);
    if (m && depth === 1) out.push({ program: m[1]!, units: Number(m[2]) });
    if (/^Program \w+ (success|failed)/.test(l)) depth--;
  }
  return out;
}

const NAMES: Record<string, string> = {
  [DEEP_CURVE_PROGRAM_ID.toBase58()]: "deep-curve",
  [DEEP_AMM_PROGRAM_ID.toBase58()]: "deep-amm",
  ComputeBudget111111111111111111111111111111: "compute-budget",
  "11111111111111111111111111111111": "system",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "spl-token",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "associated-token",
};

/**
 * Simulates `ixs` as a v0 transaction paid by `payer` (no signature: sigVerify off, the
 * blockhash is replaced by the RPC). Prints the result, compute units and decoded DEEP events.
 */
export async function simulate(conn: Connection, payer: PublicKey, ixs: TransactionInstruction[]) {
  const { blockhash } = await conn.getLatestBlockhash();
  const msg = new TransactionMessage({
    payerKey: payer,
    recentBlockhash: blockhash,
    instructions: ixs,
  });
  const tx = new VersionedTransaction(msg.compileToV0Message());
  console.log(
    `\nsimulating ${ixs.length} instruction(s) as ${payer.toBase58()} (not signed, not sent)`,
  );
  const r = await conn.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  const logs = r.value.logs ?? [];
  console.log(`  result: ${r.value.err ? `ERROR ${JSON.stringify(r.value.err)}` : "success"}`);
  console.log(`  compute units: ${r.value.unitsConsumed} total`);
  for (const u of unitsPerInstruction(logs))
    console.log(`    ${(NAMES[u.program] ?? u.program).padEnd(18)} ${u.units}`);
  // A simulation returns only its log, so a truncated one cannot be rebuilt here: the checked
  // parsers read the reliable part (before the "Log truncated" marker) and say if more is lost.
  // A CONFIRMED transaction is read in full with readDeepTransaction (below).
  const curve = parseEventsFromLogsChecked(logs);
  const curveEvents = curve.events.map((e) => e.event);
  const feeEvents = parseFeeEventsFromLogsChecked(logs).events;
  const swaps = parseAmmSwapEventsChecked(logs).events.map((s) => s.event);
  for (const e of [...feeEvents, ...curveEvents]) console.log(`  event ${e.name}: ${json(e)}`);
  for (const s of swaps) console.log(`  event SwapEvent: ${json(s)}`);
  if (curve.truncated)
    console.log("  LOG TRUNCATED: the events above are only the first part of what was emitted");
  if (r.value.err) console.log("  logs:\n    " + logs.slice(-12).join("\n    "));
  return { err: r.value.err, units: r.value.unitsConsumed, logs, curveEvents, swaps };
}

/** The first of `candidates` holding at least `lamports` (to pay for a simulated transaction). */
export async function fundedKey(conn: Connection, candidates: PublicKey[], lamports: bigint) {
  for (const k of candidates) if (BigInt(await conn.getBalance(k)) >= lamports) return k;
  throw new Error("no funded payer found: pass --payer <public key holding SOL>");
}

/**
 * The chain reads the SDK's truncation-safe readers need (`readCurveTransaction`,
 * `readAmmTransaction`), over a web3.js connection. They are made only for a transaction whose
 * log the runtime truncated.
 */
export function chainReader(conn: Connection): ChainReader {
  return {
    async account(address) {
      const acc = await conn.getAccountInfo(new PublicKey(address), "confirmed");
      return acc ? { data: acc.data, owner: acc.owner.toBase58() } : null;
    },
    // the newest successful transaction of `address` before `before`: where a sell or a swap
    // whose starting reserves the truncated transaction does not show takes them from
    async previousTransaction(address, before) {
      const key = new PublicKey(address);
      let cursor = before;
      for (;;) {
        const page = await conn.getSignaturesForAddress(key, { before: cursor, limit: 20 });
        const ok = page.find((s) => !s.err);
        if (ok) {
          const tx = await conn.getTransaction(ok.signature, {
            commitment: "confirmed",
            maxSupportedTransactionVersion: MAX_SUPPORTED_TX_VERSION,
          });
          // listed but not served yet: a failed read, never "no earlier transaction"
          if (!tx) throw new Error(`transaction ${ok.signature} is not available yet`);
          return { signature: ok.signature, tx: rpcTransactionFromResponse(tx) };
        }
        const last = page[page.length - 1];
        if (!last || page.length < 20) return null;
        cursor = last.signature;
      }
    },
  };
}

/** A confirmed transaction's DEEP events, read with the truncation-safe readers. */
export interface DeepTxRead {
  /** deep-curve events (TokenCreated, TradeEvent, CurveCompleted, Graduated) and fee events. */
  curve: CurveTxRead;
  /** DeepSwap swaps. */
  amm: AmmTxRead;
}

/**
 * Reads one confirmed transaction's deep-curve and DeepSwap events, complete even when Solana
 * truncated its log (a bundled launch with several buys can lose its last events). Returns
 * null for a failed transaction (it changed nothing) and throws when the RPC does not serve it.
 *
 * Check each part's `status` before using its events: `unreadable` means the log was truncated
 * and the SDK could not rebuild and prove what it lost, so that part carries NO events (`reason`
 * says why). Report it; never treat it as "nothing happened".
 */
export async function readDeepTransaction(
  conn: Connection,
  signature: string,
  reader: ChainReader = chainReader(conn),
): Promise<DeepTxRead | null> {
  const res = await conn.getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: MAX_SUPPORTED_TX_VERSION,
  });
  if (!res) throw new Error(`transaction ${signature} is not available (yet)`);
  if (res.meta?.err) return null;
  const tx = rpcTransactionFromResponse(res);
  return {
    curve: await readCurveTransaction(tx, signature, reader),
    amm: await readAmmTransaction(tx, signature, reader),
  };
}
