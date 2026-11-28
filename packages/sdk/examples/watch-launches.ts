/**
 * Detect launches, trades, curve completion, graduation and DeepSwap swaps: `onLogs`
 * subscriptions on both programs, decoded with the SDK. Read-only.
 *
 *   pnpm --filter @deep/sdk exec tsx examples/watch-launches.ts [--seconds 60] [--backfill 10] [--rpc <url>] [--ws <url>]
 *
 * --backfill N first decodes the last N transactions of each program (getSignaturesForAddress +
 * getTransaction), so there is output even when nothing happens during the watch window.
 * Event → meaning:
 *   TokenCreated      new launch (mint, creator, name/symbol/uri, supplies)
 *   LaunchFeeCharged  the launch fee taken in the same create_token (lamports, Pyth price used)
 *   TradeEvent        curve buy/sell with post-trade reserves (progress = sold / curve supply)
 *   CurveCompleted    every curve token sold: trading on the curve is over, `graduate` is next
 *   Graduated         DeepSwap pool created at graduationPoolPda(mint), LP burned
 *   SwapEvent         deep-amm swap; graduation pools are the ones isGraduationPool() accepts
 *
 * Truncated logs: Solana keeps about 10 kB of log per transaction and replaces the rest with
 * "Log truncated", so a bundled launch (create + several buys) loses its last events. Every
 * transaction is therefore read with the SDK's truncation-safe readers (`readCurveTransaction`,
 * `readAmmTransaction`): a complete log is decoded as it is; a truncated one is fetched, and
 * what its log lost is rebuilt from the instructions and balances and proved against the chain
 * (printed with "rebuilt"). A truncated transaction that cannot be rebuilt and proved is
 * `unreadable`: it is REPORTED, never skipped silently, because events are missing from it.
 */
import { PublicKey, type Logs } from "@solana/web3.js";
import {
  DEEP_AMM_PROGRAM_ID,
  DEEP_CURVE_PROGRAM_ID,
  graduationPoolPda,
  logsTruncated,
  NATIVE_MINT,
  parseAmmSwapEventsWithSource,
  parseEventsFromLogs,
  parseFeeEventsFromLogs,
  type AmmTxRead,
  type CurveTxRead,
  type DeepEvent,
} from "@deepliquidity/sdk";
import { args, chainReader, connect, readDeepTransaction } from "./_shared.js";

const a = args({
  seconds: { type: "string", default: "60" },
  backfill: { type: "string", default: "10" },
  ws: { type: "string" },
});
const conn = await connect(a.rpc);
const reader = chainReader(conn);

function describe(e: DeepEvent): string {
  switch (e.name) {
    case "TokenCreated":
      return `NEW LAUNCH ${e.symbol} "${e.tokenName}" mint ${e.mint} by ${e.creator}, uri ${e.uri}`;
    case "TradeEvent": {
      const sold = Number(e.realTokenReserves);
      return (
        `${e.isBuy ? "BUY " : "SELL"} ${e.mint.slice(0, 8)}… ${e.tokenAmount} tokens for ${e.solAmount} lamports ` +
        `(fees ${e.protocolFee}+${e.creatorFee}) · ${sold} tokens left on the curve`
      );
    }
    case "CurveCompleted":
      return `CURVE COMPLETE ${e.mint}: ${e.realSolReserves} lamports raised, graduation next`;
    case "Graduated":
      return (
        `GRADUATED ${e.mint}: DeepSwap pool ${graduationPoolPda(new PublicKey(e.mint)).toBase58()} ` +
        `seeded with ${e.lpSol} lamports + ${e.lpTokens} tokens, ${e.burnedTokens} burned, migration fee ${e.migrationFee}`
      );
    default:
      return `${e.name} ${JSON.stringify(e, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`;
  }
}

const rebuilt = (r?: true) => (r ? " (rebuilt: log truncated)" : "");

/** Prints a transaction's deep-curve events; an unreadable read is reported, not skipped. */
function printCurve(at: string, read: CurveTxRead) {
  if (read.status === "unreadable") {
    // the log was truncated and what it lost could not be rebuilt and proved: the read carries
    // NO events, so do not store or count anything from this transaction; look at it by hand
    console.log(`${at} UNREADABLE deep-curve transaction: events are missing (${read.reason})`);
    return;
  }
  for (const f of read.feeEvents)
    if (f.name === "LaunchFeeCharged")
      console.log(
        f.event?.name === "LaunchFeeCharged"
          ? `${at} launch fee ${f.event.lamports} lamports ($${(f.event.usdCents / 100).toFixed(2)})`
          : // rebuilt: the fee was charged, but the oracle price it quoted is not on chain any more
            `${at} launch fee charged${rebuilt(f.reconstructed)}`,
      );
  for (const { event, reconstructed } of read.events)
    console.log(`${at} ${describe(event)}${rebuilt(reconstructed)}`);
}

/** Prints a transaction's DeepSwap swaps; an unreadable read is reported, not skipped. */
function printAmm(at: string, read: AmmTxRead) {
  if (read.status === "unreadable") {
    console.log(`${at} UNREADABLE DeepSwap transaction: swaps are missing (${read.reason})`);
    return;
  }
  for (const { event: s, reconstructed } of read.swaps) {
    const solIn = s.inputMint.equals(NATIVE_MINT);
    console.log(
      `${at} DEEPSWAP pool ${s.poolId.toBase58().slice(0, 8)}… ` +
        `${s.inputAmount} ${solIn ? "lamports" : s.inputMint.toBase58().slice(0, 6) + "…"} → ` +
        `${s.outputAmount} ${s.outputMint.equals(NATIVE_MINT) ? "lamports" : s.outputMint.toBase58().slice(0, 6) + "…"} ` +
        `(trade fee ${s.tradeFee}, creator fee ${s.creatorFee})${rebuilt(reconstructed)}`,
    );
  }
}

/**
 * Reads one confirmed transaction with the truncation-safe readers and prints the events of
 * `programs`. A transaction the RPC does not serve (yet) is retried, then reported.
 */
async function readAndPrint(sig: string, source: string, programs: ("curve" | "amm")[]) {
  const at = `[${source}] ${sig.slice(0, 10)}…`;
  for (let attempt = 1; ; attempt++) {
    try {
      const read = await readDeepTransaction(conn, sig, reader);
      if (!read) return; // the transaction failed: it changed nothing and emitted nothing
      if (programs.includes("curve")) printCurve(at, read.curve);
      if (programs.includes("amm")) printAmm(at, read.amm);
      return;
    } catch (e) {
      if (attempt === 3) {
        console.log(`${at} NOT READ: ${(e as Error).message.slice(0, 80)}`);
        return;
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

// 1. Backfill: the last N transactions of each program, oldest first.
for (const program of [DEEP_CURVE_PROGRAM_ID, DEEP_AMM_PROGRAM_ID]) {
  const sigs = await conn.getSignaturesForAddress(program, { limit: Number(a.backfill) });
  for (const s of sigs.reverse()) {
    if (s.err) continue; // failed transactions emit nothing that happened
    await new Promise((r) => setTimeout(r, 400)); // public RPCs rate-limit getTransaction
    await readAndPrint(s.signature, `slot ${s.slot}`, [
      program.equals(DEEP_CURVE_PROGRAM_ID) ? "curve" : "amm",
    ]);
  }
}

// 2. Live: logs subscriptions ("confirmed"). A failed transaction's logs arrive with err set.
// A complete log is decoded as it arrives (exactly what the readers return for it, with no RPC
// call); a truncated one is fetched and read in full. A transaction that touches both programs
// arrives once per subscription, so each subscription prints only its own program's events.
const live = a.ws
  ? new (await import("@solana/web3.js")).Connection(conn.rpcEndpoint, { wsEndpoint: a.ws })
  : conn;
const onLogs = (program: "curve" | "amm") => (l: Logs) => {
  if (l.err) return;
  const at = `[live] ${l.signature.slice(0, 10)}…`;
  if (logsTruncated(l.logs)) return void readAndPrint(l.signature, "live", [program]);
  if (program === "curve")
    printCurve(at, {
      status: "complete",
      truncated: false,
      events: parseEventsFromLogs(l.logs),
      feeEvents: parseFeeEventsFromLogs(l.logs).map((event, index) => ({
        index,
        name: event.name,
        event,
      })),
    });
  else
    printAmm(at, {
      status: "complete",
      truncated: false,
      swaps: parseAmmSwapEventsWithSource(l.logs),
    });
};
const subs = [
  live.onLogs(DEEP_CURVE_PROGRAM_ID, onLogs("curve"), "confirmed"),
  live.onLogs(DEEP_AMM_PROGRAM_ID, onLogs("amm"), "confirmed"),
];
console.log(`\nwatching deep-curve and deep-amm logs for ${a.seconds}s…`);
await new Promise((r) => setTimeout(r, Number(a.seconds) * 1000));
await Promise.all(subs.map((id) => live.removeOnLogsListener(id)));
console.log("done");
process.exit(0);
