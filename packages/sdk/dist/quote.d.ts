import { PublicKey, TransactionInstruction, type AccountInfo } from "@solana/web3.js";
import { type CpiEventsOption } from "./event-cpi-accounts.js";
import { quoteConfigPda } from "./fee-vault.js";
/** BondingCurve v4 (token-quoted curves only): v3 (196 B) + quote_mint + rent_quote_spent. */
export declare const BONDING_CURVE_V4_SIZE = 236;
export declare const BONDING_CURVE_QUOTE_MINT_OFFSET = 196;
export declare const BONDING_CURVE_RENT_QUOTE_SPENT_OFFSET = 228;
/** QuoteConfig account size (fixed layout, docs/MULTI_QUOTE.md 1). */
export declare const QUOTE_CONFIG_SIZE = 182;
export declare const QUOTE_CONFIG_OFFSETS: {
    readonly version: 8;
    readonly bump: 9;
    readonly quoteMint: 10;
    readonly tokenProgram: 42;
    readonly decimals: 74;
    readonly launchesEnabled: 75;
    readonly initialVirtualQuote: 76;
    readonly solRoutePool: 84;
    readonly maxRentSlippageBps: 116;
    readonly issuerControlledOk: 118;
};
/** `QuoteConfig.issuer_controlled_ok` levels (3: a tokenized stock, docs/MULTI_QUOTE.md). */
export declare const ISSUER_CONTROL: {
    readonly None: 0;
    readonly Freeze: 1;
    readonly Full: 2;
    readonly Stock: 3;
};
/** deep-curve error codes of the token-quote graduation path (custom program error numbers). */
export declare const QUOTE_GRADUATION_ERRORS: {
    /**
     * Route pool has no observation 900-3600 s before its last update: it needs two swaps at
     * least 900 s apart within the last hour (or a SOL top-up of grad_rent).
     */
    readonly NoTwap: 6049;
    /**
     * `fund_graduation`: the migration fee left for the rent swap is 0, or the swap left grad_rent
     * short; send SOL to grad_rent. A migration fee that is merely too small for the swap fails
     * inside the swap instead, with deep-amm's `ExceededSlippage` (6005, the same number as
     * deep-curve's `AlreadyGraduated`), like a route pool too shallow for the TWAP bound.
     */
    readonly MigrationFeeBelowRent: 6050;
    /** QuoteConfig create/queue: `max_rent_slippage_bps` above 1000. Not raised by `fund_graduation`. */
    readonly RentSlippageAboveCap: 6051;
    readonly DistributorMissing: 6052;
    /** sweep_grad_rent between completion and graduation of a token curve. */
    readonly GradRentInUse: 6055;
    /**
     * Route pool's last update is more than an hour old: one swap refreshes it (then `NoTwap`),
     * a second swap at least 900 s later gives a window again (or top up grad_rent in SOL).
     */
    readonly StaleRoutePool: 6056;
    /**
     * The route pool's average is more than 2x away from `QuoteConfig.initial_virtual_quote`
     * (`route_price_in_band`): send the rent to grad_rent in SOL.
     */
    readonly RentPriceOutOfBand: 6068;
};
/** Program cap of `QuoteConfig.max_rent_slippage_bps` (10%). */
export declare const MAX_RENT_SLIPPAGE_BPS = 1000;
export interface QuoteConfigAccount {
    version: number;
    bump: number;
    quoteMint: PublicKey;
    tokenProgram: PublicKey;
    decimals: number;
    launchesEnabled: boolean;
    initialVirtualQuote: bigint;
    solRoutePool: PublicKey;
    maxRentSlippageBps: number;
    issuerControlledOk: number;
}
export declare function decodeQuoteConfig(data: Uint8Array): QuoteConfigAccount;
/** A curve account's quote mint: `PublicKey.default` (native SOL) for a v1-v3 curve. */
export declare function curveQuoteMint(data: Uint8Array): PublicKey;
/** Quote units `fund_graduation` already took out of a token curve's migration fee. */
export declare function curveRentQuoteSpent(data: Uint8Array): bigint;
/** `["quote_config", quoteMint]`: one definition, in fee-vault.ts (re-exported here). */
export { quoteConfigPda };
export declare function pendingQuoteConfigPda(quoteMint: PublicKey, programId?: PublicKey): PublicKey;
/** Per-curve PDA holding the SOL `fund_graduation` bought for the graduation rent. */
export declare function gradRentPda(mint: PublicKey, programId?: PublicKey): PublicKey;
/** deep-amm `PoolState::LEN` and `ObservationState::LEN` (pinned by deep-amm's layout tests). */
export declare const DEEP_AMM_POOL_STATE_LEN = 637;
export declare const DEEP_AMM_OBSERVATION_STATE_LEN = 4075;
/**
 * The account sizes whose rent-exempt minimums sum to what a token curve's graduation spends
 * on rent (mirror of deep-curve `graduation_rent_lamports`): PoolState, ObservationState, the LP
 * mint, the token's pool vault, the quote's pool vault (sized for the quote mint's Token-2022
 * account extensions), and the pool creator's LP, token and quote ATAs (the quote ATA plus
 * ImmutableOwner on Token-2022).
 */
export declare function graduationRentSizes(quoteMint: PublicKey, quoteMintAccount: {
    owner: PublicKey;
    data: Uint8Array;
}): number[];
/**
 * Lamports a token curve's graduation needs on `["grad_rent", mint]` (deep-curve
 * `graduation_rent_lamports`): the sum of the rent-exempt minimums of `graduationRentSizes`.
 * `fund_graduation` buys nothing once the PDA holds at least this much.
 */
export declare function graduationRentLamports(conn: {
    getMinimumBalanceForRentExemption(len: number): Promise<number>;
}, quoteMint: PublicKey, quoteMintAccount: {
    owner: PublicKey;
    data: Uint8Array;
}): Promise<bigint>;
/** Authority of a referrer's quote-token referral vaults. */
export declare function referralQuoteAuthorityPda(referrer: PublicKey, programId?: PublicKey): PublicKey;
export declare function referralQuoteVault(referrer: PublicKey, quoteMint: PublicKey, quoteTokenProgram?: PublicKey, programId?: PublicKey): PublicKey;
/** ATA(quote, curve): a token curve's quote vault. */
export declare function curveQuoteVault(mint: PublicKey, quoteMint: PublicKey, quoteTokenProgram?: PublicKey, programId?: PublicKey): PublicKey;
/** ATA(quote, fee vault): where a token curve's DEEP revenue goes. */
export declare function feeVaultQuoteAta(quoteMint: PublicKey, quoteTokenProgram?: PublicKey, programId?: PublicKey): PublicKey;
/**
 * ATA create-idempotent instruction (anyone may send it, `payer` pays the rent once). The
 * token-quote sweeps and `graduate_v2` need ATA(quote, fee vault) to exist; prepend this.
 */
export declare function createAtaIdempotentIx(payer: PublicKey, owner: PublicKey, mint: PublicKey, tokenProgram?: PublicKey): TransactionInstruction;
export interface QuoteConfigParamsArgs {
    launchesEnabled: boolean;
    initialVirtualQuote: bigint;
    solRoutePool: PublicKey;
    maxRentSlippageBps: number;
    issuerControlledOk: number;
}
/** deep-curve `PendingQuoteConfig`: disc | active | eta | queued_at | quote_mint | params (44) | bump. */
export declare const PENDING_QUOTE_CONFIG_SIZE: number;
export interface PendingQuoteConfigAccount {
    active: boolean;
    eta: bigint;
    queuedAt: bigint;
    quoteMint: PublicKey;
    params: QuoteConfigParamsArgs;
}
/** Decodes the single queued change of a QuoteConfig (`["pending_quote_config", mint]`). */
export declare function decodePendingQuoteConfig(data: Uint8Array): PendingQuoteConfigAccount;
/** ADMIN, no timelock: first creation of a quote's QuoteConfig. */
export declare function createQuoteConfigIx(admin: PublicKey, quoteMint: PublicKey, params: QuoteConfigParamsArgs, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
/** ADMIN: queue a change of an existing QuoteConfig (Config timelock). */
export declare function queueQuoteConfigUpdateIx(admin: PublicKey, quoteMint: PublicKey, params: QuoteConfigParamsArgs, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
/** PERMISSIONLESS after eta: apply the queued change (`solRoutePool` = the queued pool). */
export declare function applyQuoteConfigUpdateIx(quoteMint: PublicKey, solRoutePool: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
export declare function cancelQuoteConfigUpdateIx(admin: PublicKey, quoteMint: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
export interface CreateTokenV2Args extends CpiEventsOption {
    creator: PublicKey;
    mint: PublicKey;
    quoteMint: PublicKey;
    quoteTokenProgram?: PublicKey;
    name: string;
    symbol: string;
    uri: string;
    rewardModel?: number;
    rewardBps?: number;
    /** The launch fee is still SOL (Pyth SOL/USD), paid straight to the fee vault. */
    maxLaunchFeeLamports: bigint;
    /**
     * `QuoteConfig.solRoutePool`: the program prices the curve's start with this pool's average
     * (docs/MULTI_QUOTE.md 8). It and its observation account are appended, read-only; without
     * them the launch fails (`RouteAccountsMissing`). A program from before that change ignores
     * both.
     */
    solRoutePool: PublicKey;
    /**
     * Appends deep-amm's allow entry for the mint. A stock, or a mint with extensions deep-amm does
     * not take by itself, cannot launch without it (`QuoteNotSupportedByAmm`). Default: for every
     * Token-2022 quote.
     */
    stockQuote?: boolean;
    cpSwapProgramId?: PublicKey;
    programId?: PublicKey;
}
export declare function createTokenV2Ix(a: CreateTokenV2Args): TransactionInstruction;
export interface TradeV2Args extends CpiEventsOption {
    user: PublicKey;
    mint: PublicKey;
    quoteMint: PublicKey;
    quoteTokenProgram?: PublicKey;
    /** The user's quote token account; default its ATA. */
    userQuote?: PublicKey;
    /** buy: quote base units in. sell: token base units in. */
    amount: bigint;
    /** buy: min tokens out. sell: min quote base units out. */
    minOut: bigint;
    deadline: bigint;
    /** A partner's key: its `Referral` account and quote referral vault are appended. */
    referrer?: PublicKey;
    programId?: PublicKey;
}
export declare const buyV2Ix: (a: TradeV2Args) => TransactionInstruction;
export declare const sellV2Ix: (a: TradeV2Args) => TransactionInstruction;
export interface QuoteCurveArgs {
    mint: PublicKey;
    quoteMint: PublicKey;
    quoteTokenProgram?: PublicKey;
    programId?: PublicKey;
    /** @deprecated Ignored: the event-CPI accounts are always included. */
    cpiEvents?: boolean;
}
export declare function claimCreatorFeesV2Ix(a: QuoteCurveArgs & {
    creator: PublicKey;
    creatorQuote?: PublicKey;
}): TransactionInstruction;
/** PERMISSIONLESS. ATA(quote, fee vault) must exist (`createAtaIdempotentIx`). */
export declare function sweepProtocolFeesV2Ix(a: QuoteCurveArgs): TransactionInstruction;
/**
 * PERMISSIONLESS `sweep_quote_excess` (no signer; security review L-4): quote that sits in a
 * token curve's quote vault above everything it owes (real reserves - `rent_quote_spent` + the
 * unclaimed creator / holder / protocol counters; after graduation only the counters), e.g. a
 * direct transfer, moves to `ATA(quote, fee vault)` (must exist; anyone can create it). Refused
 * (`ZeroAmount`) when there is no excess.
 */
export declare function sweepQuoteExcessIx(a: QuoteCurveArgs): TransactionInstruction;
/** PERMISSIONLESS. Needs the (mint, quote) deep-rewards distributor. */
export declare function sweepHolderFeesV2Ix(a: QuoteCurveArgs & {
    rewardsProgramId?: PublicKey;
}): TransactionInstruction;
export declare function initReferralQuoteVaultIx(referrer: PublicKey, quoteMint: PublicKey, quoteTokenProgram?: PublicKey, programId?: PublicKey): TransactionInstruction;
export declare function claimReferralQuoteIx(a: {
    referrer: PublicKey;
    quoteMint: PublicKey;
    referrerQuote?: PublicKey;
    close?: boolean;
    quoteTokenProgram?: PublicKey;
    programId?: PublicKey;
    /** @deprecated Ignored: the event-CPI accounts are always included. */
    cpiEvents?: boolean;
}): TransactionInstruction;
/** The route pool's accounts `fund_graduation` swaps through (read them from its PoolState). */
export interface RoutePoolAccounts {
    pool: PublicKey;
    ammConfig: PublicKey;
    quoteVault: PublicKey;
    wsolVault: PublicKey;
    observation: PublicKey;
}
/** Reads a deep-amm PoolState's config, vaults and observation (raw offsets). */
export declare function decodeRoutePool(pool: PublicKey, data: Uint8Array, quoteMint: PublicKey): {
    pool: PublicKey;
    ammConfig: PublicKey;
    quoteVault: PublicKey;
    wsolVault: PublicKey;
    observation: PublicKey;
};
/**
 * PERMISSIONLESS: buys a completed token curve's graduation rent (send before `graduateV2Ix`).
 * The last account is the Config: the program checks the route pool's average against it
 * (`RentPriceOutOfBand`). When this fails, SOL sent to `gradRentPda` pays instead.
 */
export declare function fundGraduationIx(a: QuoteCurveArgs & {
    payer: PublicKey;
    route: RoutePoolAccounts;
    cpSwapProgramId?: PublicKey;
}): TransactionInstruction;
/**
 * Compute units for `fund_graduation` (a deep-amm `swap_base_output` CPI plus the temporary
 * WSOL account). Set explicitly so it never runs on the 200k default.
 */
export declare const FUND_GRADUATION_COMPUTE_UNITS = 400000;
/** fund_graduation plus the compute budget it needs (send before `graduateV2Ixs`). */
export declare function fundGraduationIxs(a: Parameters<typeof fundGraduationIx>[0]): TransactionInstruction[];
/**
 * PERMISSIONLESS `sweep_grad_rent` (no signer): moves every lamport on a curve's
 * `["grad_rent", mint]` PDA to the fee vault whenever nobody needs it: the curve is not complete
 * yet (security review L-3), it graduated, or it is SOL-quoted. Refused (`GradRentInUse`) only
 * between completion and graduation, while a token curve's PDA holds its graduation rent.
 */
export declare function sweepGradRentIx(mint: PublicKey, programId?: PublicKey, 
/** @deprecated Ignored: the event-CPI accounts are always included. */
_cpiEvents?: boolean): TransactionInstruction;
export interface GraduateV2Args extends QuoteCurveArgs {
    creator: PublicKey;
    rewardModel?: number;
    ammConfig: PublicKey;
    rewardsProgramId?: PublicKey;
    cpSwapProgramId?: PublicKey;
    createPoolFeeReceiver?: PublicKey;
    /**
     * Appends deep-amm's allow entry for the mint; default: for every Token-2022 quote. Pass
     * `quoteNeedsAmmEntry(quoteMint, account)` to leave it out where deep-amm takes the mint by
     * itself. A Holder token with the entry does not fit a legacy transaction: send a v0 one with a
     * lookup table (`graduationTableAddresses`). With an active transfer hook add its accounts too
     * (`withHookAccounts`).
     */
    stockQuote?: boolean;
}
/**
 * Whether deep-amm opens a pool with this mint only with its allow entry (`is_supported_mint`):
 * never for SPL Token, and for Token-2022 only when it carries an extension deep-amm does not take
 * by itself.
 */
export declare function quoteNeedsAmmEntry(mint: PublicKey, account: AccountInfo<Uint8Array>): boolean;
/** PERMISSIONLESS `graduate_v2` (no signer). A Holder token appends its (mint, quote) distributor. */
export declare function graduateV2Ix(a: GraduateV2Args): TransactionInstruction;
/** Compute units for `graduate_v2` (same budget as `graduate`). */
export declare const GRADUATE_V2_COMPUTE_UNITS = 400000;
/** graduate_v2 plus the compute budget it needs. Send `fundGraduationIx` in an earlier transaction. */
export declare function graduateV2Ixs(a: GraduateV2Args): TransactionInstruction[];
/**
 * What every `graduate_v2` of one quote names, whatever the token: the contents of the lookup
 * table DEEP keeps for a Token-2022 quote (docs/MULTI_QUOTE.md "The graduation lookup table").
 * deep-curve itself is left out: a transaction must name the program it calls directly.
 */
export declare function graduationTableAddresses(a: Omit<GraduateV2Args, "mint" | "creator" | "rewardModel" | "stockQuote">): PublicKey[];
