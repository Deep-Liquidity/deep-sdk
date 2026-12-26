import { PublicKey } from "@solana/web3.js";
/** deep-amm states/oracle.rs, `#[repr(C, packed)]`. */
export declare const OBSERVATION_NUM = 100;
export declare const OBSERVATION_STATE_SIZE: number;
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
export declare function decodeObservationState(data: Uint8Array): ObservationState;
/**
 * deep-curve's limits on the route pool's average: the shortest and longest window, and how old
 * the pool's last swap may be, seconds.
 */
export declare const MIN_TWAP_WINDOW_SECONDS = 900n;
export declare const MAX_TWAP_WINDOW_SECONDS = 3600n;
export declare const MAX_TWAP_STALENESS_SECONDS = 3600n;
/**
 * deep-curve `twap_sol_price_x32` (security review L-1): quote base units per lamport (Q32.32).
 * The window ends at the ring's last update and starts at the OLDEST finished slot (never the
 * current one) whose age at that update is within [900, 3600] s. Null where the program fails:
 * `stale` when `now` (the cluster clock) is more than 3600 s past the last update
 * (StaleRoutePool), otherwise NoTwap.
 */
export declare function programTwapX32(obs: ObservationState, wsolIsToken0: boolean, now?: bigint): {
    priceX32: bigint;
    windowSec: bigint;
} | null;
export declare function programTwap(obs: ObservationState, wsolIsToken0: boolean, now?: bigint): {
    twap: {
        priceX32: bigint;
        windowSec: bigint;
    } | null;
    stale: boolean;
};
/** deep-curve errors of a launch whose start value cannot be used (custom program error numbers). */
export declare const START_VALUE_ERRORS: {
    /** The route pool has no two swaps at least 900 s apart in the last hour. */
    readonly NoTwap: 6049;
    /** No swap in the route pool within the last hour. */
    readonly StaleRoutePool: 6056;
    /** More than 2x away from `QuoteConfig.initial_virtual_quote`. */
    readonly StartValueOutOfBand: 6066;
    /** The route pool or its observation account was not passed. */
    readonly RouteAccountsMissing: 6067;
};
export type LaunchStartValue = {
    ok: true;
    startValue: bigint;
    priceX32: bigint;
    windowSec: bigint;
} | {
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
export declare function launchStartValue(a: {
    /** `Config.initial_virtual_sol`, lamports. */
    initialVirtualSol: bigint;
    /** `QuoteConfig.initial_virtual_quote`: the reference the start must stay within 2x of. */
    reference: bigint;
    observation: ObservationState;
    /** Whether the route pool's token 0 is wrapped SOL. */
    wsolIsToken0: boolean;
    now: bigint;
}): LaunchStartValue;
