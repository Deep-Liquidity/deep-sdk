/**
 * The start value of a token curve at launch (docs/MULTI_QUOTE.md 8): the program prices it with
 * the average of the quote's route pool. This mirrors what `create_token_v2` computes, so a
 * client can show the start, and refuse early, before the wallet is asked.
 */
import { quoteStartValue, startValueInBand } from "@deepliquidity/curve-math";
import { PublicKey } from "@solana/web3.js";
import { discriminator } from "./constants.js";

// ───────────── the route pool's observation account ─────────────

/** deep-amm states/oracle.rs, `#[repr(C, packed)]`. */
export const OBSERVATION_NUM = 100;
const OBS_LEN = 8 + 16 + 16;
export const OBSERVATION_STATE_SIZE = 8 + 1 + 2 + 32 + OBS_LEN * OBSERVATION_NUM + 8 * 4;

export interface Observation {
  blockTimestamp: bigint;
  cumulativeToken0PriceX32: bigint;
  cumulativeToken1PriceX32: bigint;
}
export interface ObservationState {
  initialized: boolean;
  observationIndex: number;
  poolId: PublicKey;
  observations: Observation[];
  lastUpdateTimestamp: bigint;
}

export function decodeObservationState(data: Uint8Array): ObservationState {
  if (data.length < OBSERVATION_STATE_SIZE)
    throw new Error("account too small for ObservationState");
  const d = discriminator("account", "ObservationState");
  for (let i = 0; i < 8; i++) if (data[i] !== d[i]) throw new Error("not an ObservationState");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u128 = (o: number) => v.getBigUint64(o, true) | (v.getBigUint64(o + 8, true) << 64n);
  const observations: Observation[] = [];
  for (let i = 0; i < OBSERVATION_NUM; i++) {
    const o = 43 + i * OBS_LEN;
    observations.push({
      blockTimestamp: v.getBigUint64(o, true),
      cumulativeToken0PriceX32: u128(o + 8),
      cumulativeToken1PriceX32: u128(o + 24),
    });
  }
  return {
    initialized: data[8] === 1,
    observationIndex: v.getUint16(9, true),
    poolId: new PublicKey(data.subarray(11, 43)),
    observations,
    lastUpdateTimestamp: v.getBigUint64(43 + OBS_LEN * OBSERVATION_NUM, true),
  };
}

// ───────────── the average the program reads ─────────────

/**
 * deep-curve's limits on the route pool's average: the shortest and longest window, and how old
 * the pool's last swap may be, seconds.
 */
export const MIN_TWAP_WINDOW_SECONDS = 900n;
export const MAX_TWAP_WINDOW_SECONDS = 3_600n;
export const MAX_TWAP_STALENESS_SECONDS = 3_600n;

/**
 * deep-curve `twap_sol_price_x32` (security review L-1): quote base units per lamport (Q32.32).
 * The window ends at the ring's last update and starts at the OLDEST finished slot (never the
 * current one) whose age at that update is within [900, 3600] s. Null where the program fails:
 * `stale` when `now` (the cluster clock) is more than 3600 s past the last update
 * (StaleRoutePool), otherwise NoTwap.
 */
export function programTwapX32(
  obs: ObservationState,
  wsolIsToken0: boolean,
  now?: bigint,
): { priceX32: bigint; windowSec: bigint } | null {
  return programTwap(obs, wsolIsToken0, now).twap;
}

export function programTwap(
  obs: ObservationState,
  wsolIsToken0: boolean,
  now?: bigint,
): { twap: { priceX32: bigint; windowSec: bigint } | null; stale: boolean } {
  const none = { twap: null, stale: false };
  if (!obs.initialized) return none;
  const n = obs.observations.length;
  const idx = obs.observationIndex;
  if (idx >= n) return none;
  const last = obs.lastUpdateTimestamp;
  if (now !== undefined && (last > now || now - last > MAX_TWAP_STALENESS_SECONDS))
    return { twap: null, stale: true };
  let start: { t: bigint; i: number } | null = null;
  for (let i = 0; i < n; i++) {
    if (i === idx) continue;
    const t = obs.observations[i]!.blockTimestamp;
    if (t === 0n || t > last) continue;
    const age = last - t;
    if (age < MIN_TWAP_WINDOW_SECONDS || age > MAX_TWAP_WINDOW_SECONDS) continue;
    if (!start || t < start.t) start = { t, i };
  }
  if (!start) return none;
  const cur = obs.observations[idx]!;
  const old = obs.observations[start.i]!;
  const window = last - start.t;
  const M = 1n << 128n;
  const diff = wsolIsToken0
    ? (((cur.cumulativeToken0PriceX32 - old.cumulativeToken0PriceX32) % M) + M) % M
    : (((cur.cumulativeToken1PriceX32 - old.cumulativeToken1PriceX32) % M) + M) % M;
  const priceX32 = diff / window;
  return { twap: priceX32 > 0n ? { priceX32, windowSec: window } : null, stale: false };
}

// ───────────── the start value ─────────────

/** deep-curve errors of a launch whose start value cannot be used (custom program error numbers). */
export const START_VALUE_ERRORS = {
  /** The route pool has no two swaps at least 900 s apart in the last hour. */
  NoTwap: 6049,
  /** No swap in the route pool within the last hour. */
  StaleRoutePool: 6056,
  /** More than 2x away from `QuoteConfig.initial_virtual_quote`. */
  StartValueOutOfBand: 6066,
  /** The route pool or its observation account was not passed. */
  RouteAccountsMissing: 6067,
} as const;

export type LaunchStartValue =
  | { ok: true; startValue: bigint; priceX32: bigint; windowSec: bigint }
  | {
      ok: false;
      reason: "NoTwap" | "StaleRoutePool" | "StartValueOutOfBand";
      /** Set when only the band refuses it. */
      startValue?: bigint;
    };

/**
 * What `create_token_v2` would start a curve at right now, or why it would refuse. `now` is the
 * cluster clock (unix seconds). The average moves with every swap in the route pool, so the
 * launch can land on a slightly different number: give a first buy its own `minOut` tolerance.
 */
export function launchStartValue(a: {
  /** `Config.initial_virtual_sol`, lamports. */
  initialVirtualSol: bigint;
  /** `QuoteConfig.initial_virtual_quote`: the reference the start must stay within 2x of. */
  reference: bigint;
  observation: ObservationState;
  /** Whether the route pool's token 0 is wrapped SOL. */
  wsolIsToken0: boolean;
  now: bigint;
}): LaunchStartValue {
  const { twap, stale } = programTwap(a.observation, a.wsolIsToken0, a.now);
  if (!twap) return { ok: false, reason: stale ? "StaleRoutePool" : "NoTwap" };
  const startValue = quoteStartValue(a.initialVirtualSol, twap.priceX32);
  if (!startValueInBand(startValue, a.reference))
    return { ok: false, reason: "StartValueOutOfBand", startValue };
  return { ok: true, startValue, ...twap };
}
