/**
 * Build a token launch on SOL or on an approved pair token (DEEP, ZEC, …) and SIMULATE it on
 * mainnet. Nothing is signed or sent: the mint is a throwaway public key.
 *
 *   npx tsx examples/create-token.ts [--pair <quote mint>] [--uri <metadata uri>] \
 *     [--payer <public key>] [--rpc <url>]
 *
 * --pair defaults to SOL. A pair token needs a QuoteConfig with launches enabled, which this reads
 * from the chain, together with the pool the program prices the curve's start with.
 */
import { ComputeBudgetProgram, Keypair, PublicKey } from "@solana/web3.js";
import {
  configPda,
  cpmmObservation,
  createTokenIx,
  createTokenV2Ix,
  decodeConfig,
  decodeCpmmPoolState,
  decodeObservationState,
  decodePriceUpdateV2,
  decodeQuoteConfig,
  DEEP_AMM_PROGRAM_ID,
  launchFeeLimitLamports,
  launchStartValue,
  NATIVE_MINT,
  PYTH_SOL_USD_PRICE_UPDATE,
  quoteConfigPda,
  quoteLaunchFeeLamports,
} from "@deepliquidity/sdk";
import { args, connect, fundedKey, nowSec, simulate, sol } from "./_shared.js";

const a = args({
  pair: { type: "string", default: NATIVE_MINT.toBase58() },
  uri: { type: "string", default: "https://example.com/metadata.json" },
});
const conn = await connect(a.rpc);
const quoteMint = new PublicKey(a.pair!);
const read = async (key: PublicKey, what: string) => {
  const acc = await conn.getAccountInfo(key);
  if (!acc) throw new Error(`${what} not found: ${key.toBase58()}`);
  return acc;
};

// 1. The launch fee is a USD amount, charged in SOL at the Pyth price: allow 2% of movement.
const config = decodeConfig((await read(configPda(), "Config")).data);
const price = decodePriceUpdateV2((await read(PYTH_SOL_USD_PRICE_UPDATE, "Pyth price")).data);
const maxLaunchFeeLamports = launchFeeLimitLamports(
  quoteLaunchFeeLamports(price, config.launchFeeUsdCents),
);
console.log(`launch fee at most ${sol(maxLaunchFeeLamports)}`);

const creator = a.payer
  ? new PublicKey(a.payer)
  : await fundedKey(
      conn,
      [config.admin, config.migrationAuthority],
      maxLaunchFeeLamports + 50_000_000n,
    );
const mint = Keypair.generate().publicKey; // a real launch signs with the mint's key too
const token = {
  creator,
  mint,
  name: "Example",
  symbol: "EXMPL",
  uri: a.uri!,
  maxLaunchFeeLamports,
};

// 2. A SOL launch needs nothing more. A pair launch names the QuoteConfig's own route pool.
let launch;
if (quoteMint.equals(NATIVE_MINT)) launch = createTokenIx(token);
else {
  const quote = decodeQuoteConfig((await read(quoteConfigPda(quoteMint), "QuoteConfig")).data);
  if (!quote.launchesEnabled) throw new Error("launches on this pair are off");
  const pool = decodeCpmmPoolState((await read(quote.solRoutePool, "route pool")).data);
  const observation = await read(
    cpmmObservation(DEEP_AMM_PROGRAM_ID, quote.solRoutePool),
    "price history",
  );
  // What the start would be by the pool's average, or why the launch would be refused.
  const start = launchStartValue({
    initialVirtualSol: config.initialVirtualSol,
    reference: quote.initialVirtualQuote,
    observation: decodeObservationState(observation.data),
    wsolIsToken0: pool.token0Mint.equals(NATIVE_MINT),
    now: nowSec(),
  });
  console.log(
    start.ok
      ? `starting reserve by the pool's average: ${start.startValue} base units`
      : `the pool's average cannot price a start now: ${start.reason}`,
  );
  launch = createTokenV2Ix({
    ...token,
    quoteMint,
    quoteTokenProgram: quote.tokenProgram,
    solRoutePool: quote.solRoutePool,
  });
}

// 3. Simulate.
const r = await simulate(conn, creator, [
  ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
  launch,
]);
if (r.err) process.exitCode = 1;
