/**
 * Multi-quote curves (docs/MULTI_QUOTE.md): a curve quoted in an approved SPL token (DEEP
 * first) instead of native SOL. Functions for the token-quote instructions of deep-curve
 * (`programs/deep-curve/src/quote.rs`), the QuoteConfig decoder and the PDAs.
 *
 * SOL curves keep their instructions (`createTokenIx`, `buyIx`, …) unchanged. A token-quoted
 * curve uses the `*V2` functions here; the program refuses the other kind (`WrongQuote`).
 * `decodeBondingCurve(data).quoteMint` tells which one a curve is. Like every event-emitting
 * instruction, these always include the two event-CPI accounts (`event-cpi-accounts.ts`).
 */
import { Buffer } from "buffer";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  ExtensionType,
  getAccountLen,
  getAccountTypeOfMintType,
  getAssociatedTokenAddressSync,
  getExtensionTypes,
  NATIVE_MINT,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  unpackMint,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  TransactionInstruction,
  type AccountInfo,
  type AccountMeta,
} from "@solana/web3.js";
import { DEEP_CURVE_PROGRAM_ID, discriminator, TOKEN_METADATA_PROGRAM_ID } from "./constants.js";
import { eventCpiMetas, type CpiEventsOption } from "./event-cpi-accounts.js";
import { PYTH_SOL_USD_PRICE_UPDATE } from "./pyth.js";
import { curveReferralPda } from "./referral.js";
import { DEEP_REWARDS_PROGRAM_ID, distributorPda, holderVaultPda } from "./rewards.js";
import { feeVaultPda, feeVaultWsolAta, quoteConfigPda } from "./fee-vault.js";
import {
  cpmmAuthority,
  cpmmLpMint,
  cpmmObservation,
  cpmmVault,
  DEEP_AMM_PROGRAM_ID,
  sortMints,
} from "./raydium-cpmm.js";
import { cpmmMintSupported } from "./cpmm-token2022.js";
import { deepAmmPermissionPda, deepAmmSupportMintPda } from "./deep-amm.js";
import { graduationPayerPda, graduationPoolPda, rewardRecipientAddress } from "./lifecycle.js";

const enc = new TextEncoder();
const pda = (seeds: Uint8Array[], programId: PublicKey) =>
  PublicKey.findProgramAddressSync(seeds, programId)[0];
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false): AccountMeta => ({
  pubkey,
  isSigner,
  isWritable,
});
const u64le = (v: bigint) => {
  if (v < 0n || v >= 1n << 64n) throw new RangeError("u64 out of range");
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(v);
  return b;
};
const i64le = (v: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(v);
  return b;
};
const u16le = (v: number) => {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(v);
  return b;
};
const str = (s: string) => {
  const d = Buffer.from(enc.encode(s));
  const l = Buffer.alloc(4);
  l.writeUInt32LE(d.length);
  return Buffer.concat([l, d]);
};
const ixData = (name: string, ...parts: Uint8Array[]) =>
  Buffer.concat([Buffer.from(discriminator("global", name)), ...parts]);

// ───────────── layout ─────────────

/** BondingCurve v4 (token-quoted curves only): v3 (196 B) + quote_mint + rent_quote_spent. */
export const BONDING_CURVE_V4_SIZE = 236;
export const BONDING_CURVE_QUOTE_MINT_OFFSET = 196;
export const BONDING_CURVE_RENT_QUOTE_SPENT_OFFSET = 228;

/** QuoteConfig account size (fixed layout, docs/MULTI_QUOTE.md 1). */
export const QUOTE_CONFIG_SIZE = 182;
export const QUOTE_CONFIG_OFFSETS = {
  version: 8,
  bump: 9,
  quoteMint: 10,
  tokenProgram: 42,
  decimals: 74,
  launchesEnabled: 75,
  initialVirtualQuote: 76,
  solRoutePool: 84,
  maxRentSlippageBps: 116,
  issuerControlledOk: 118,
} as const;

/** `QuoteConfig.issuer_controlled_ok` levels (3: a tokenized stock, docs/MULTI_QUOTE.md). */
export const ISSUER_CONTROL = { None: 0, Freeze: 1, Full: 2, Stock: 3 } as const;

/** deep-curve error codes of the token-quote graduation path (custom program error numbers). */
export const QUOTE_GRADUATION_ERRORS = {
  /**
   * Route pool has no observation 900-3600 s before its last update: it needs two swaps at
   * least 900 s apart within the last hour (or a SOL top-up of grad_rent).
   */
  NoTwap: 6049,
  /**
   * `fund_graduation`: the migration fee left for the rent swap is 0, or the swap left grad_rent
   * short; send SOL to grad_rent. A migration fee that is merely too small for the swap fails
   * inside the swap instead, with deep-amm's `ExceededSlippage` (6005, the same number as
   * deep-curve's `AlreadyGraduated`), like a route pool too shallow for the TWAP bound.
   */
  MigrationFeeBelowRent: 6050,
  /** QuoteConfig create/queue: `max_rent_slippage_bps` above 1000. Not raised by `fund_graduation`. */
  RentSlippageAboveCap: 6051,
  DistributorMissing: 6052,
  /** sweep_grad_rent between completion and graduation of a token curve. */
  GradRentInUse: 6055,
  /**
   * Route pool's last update is more than an hour old: one swap refreshes it (then `NoTwap`),
   * a second swap at least 900 s later gives a window again (or top up grad_rent in SOL).
   */
  StaleRoutePool: 6056,
  /**
   * The route pool's average is more than 2x away from `QuoteConfig.initial_virtual_quote`
   * (`route_price_in_band`): send the rent to grad_rent in SOL.
   */
  RentPriceOutOfBand: 6068,
} as const;

/** Program cap of `QuoteConfig.max_rent_slippage_bps` (10%). */
export const MAX_RENT_SLIPPAGE_BPS = 1_000;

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

export function decodeQuoteConfig(data: Uint8Array): QuoteConfigAccount {
  if (data.length < QUOTE_CONFIG_SIZE) throw new Error("account too small for QuoteConfig");
  const disc = discriminator("account", "QuoteConfig");
  for (let i = 0; i < 8; i++) if (data[i] !== disc[i]) throw new Error("not a QuoteConfig account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const O = QUOTE_CONFIG_OFFSETS;
  const pk = (o: number) => new PublicKey(data.slice(o, o + 32));
  return {
    version: data[O.version]!,
    bump: data[O.bump]!,
    quoteMint: pk(O.quoteMint),
    tokenProgram: pk(O.tokenProgram),
    decimals: data[O.decimals]!,
    launchesEnabled: data[O.launchesEnabled] === 1,
    initialVirtualQuote: v.getBigUint64(O.initialVirtualQuote, true),
    solRoutePool: pk(O.solRoutePool),
    maxRentSlippageBps: v.getUint16(O.maxRentSlippageBps, true),
    issuerControlledOk: data[O.issuerControlledOk]!,
  };
}

/** A curve account's quote mint: `PublicKey.default` (native SOL) for a v1-v3 curve. */
export function curveQuoteMint(data: Uint8Array): PublicKey {
  if (data.length < BONDING_CURVE_V4_SIZE) return PublicKey.default;
  return new PublicKey(
    data.slice(BONDING_CURVE_QUOTE_MINT_OFFSET, BONDING_CURVE_QUOTE_MINT_OFFSET + 32),
  );
}

/** Quote units `fund_graduation` already took out of a token curve's migration fee. */
export function curveRentQuoteSpent(data: Uint8Array): bigint {
  if (data.length < BONDING_CURVE_V4_SIZE) return 0n;
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(
    BONDING_CURVE_RENT_QUOTE_SPENT_OFFSET,
    true,
  );
}

// ───────────── PDAs ─────────────

const curvePdaOf = (mint: PublicKey, pid: PublicKey) =>
  pda([enc.encode("curve"), mint.toBytes()], pid);
const configPdaOf = (pid: PublicKey) => pda([enc.encode("config")], pid);

/** `["quote_config", quoteMint]`: one definition, in fee-vault.ts (re-exported here). */
export { quoteConfigPda };
export function pendingQuoteConfigPda(quoteMint: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return pda([enc.encode("pending_quote_config"), quoteMint.toBytes()], programId);
}
/** Per-curve PDA holding the SOL `fund_graduation` bought for the graduation rent. */
export function gradRentPda(mint: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return pda([enc.encode("grad_rent"), mint.toBytes()], programId);
}
/** deep-amm `PoolState::LEN` and `ObservationState::LEN` (pinned by deep-amm's layout tests). */
export const DEEP_AMM_POOL_STATE_LEN = 637;
export const DEEP_AMM_OBSERVATION_STATE_LEN = 4075;
const SPL_MINT_LEN = 82;
const SPL_TOKEN_ACCOUNT_LEN = 165;

/**
 * The account sizes whose rent-exempt minimums sum to what a token curve's graduation spends
 * on rent (mirror of deep-curve `graduation_rent_lamports`): PoolState, ObservationState, the LP
 * mint, the token's pool vault, the quote's pool vault (sized for the quote mint's Token-2022
 * account extensions), and the pool creator's LP, token and quote ATAs (the quote ATA plus
 * ImmutableOwner on Token-2022).
 */
export function graduationRentSizes(
  quoteMint: PublicKey,
  quoteMintAccount: { owner: PublicKey; data: Uint8Array },
): number[] {
  let quoteVault = SPL_TOKEN_ACCOUNT_LEN;
  let quoteAta = SPL_TOKEN_ACCOUNT_LEN;
  if (quoteMintAccount.owner.equals(TOKEN_2022_PROGRAM_ID)) {
    const m = unpackMint(
      quoteMint,
      {
        ...quoteMintAccount,
        data: Buffer.from(quoteMintAccount.data),
        executable: false,
        lamports: 0,
      },
      TOKEN_2022_PROGRAM_ID,
    );
    const exts = getExtensionTypes(m.tlvData)
      .map(getAccountTypeOfMintType)
      // a confidential balance is opt-in: Token-2022 does not make room for it at creation
      .filter(
        (t) => t !== ExtensionType.Uninitialized && t !== ExtensionType.ConfidentialTransferAccount,
      );
    quoteVault = getAccountLen(exts);
    quoteAta = getAccountLen(
      exts.includes(ExtensionType.ImmutableOwner) ? exts : [...exts, ExtensionType.ImmutableOwner],
    );
  }
  return [
    DEEP_AMM_POOL_STATE_LEN,
    DEEP_AMM_OBSERVATION_STATE_LEN,
    SPL_MINT_LEN,
    SPL_TOKEN_ACCOUNT_LEN, // pool vault of the launched token
    quoteVault, // pool vault of the quote
    SPL_TOKEN_ACCOUNT_LEN, // pool creator's LP ATA
    SPL_TOKEN_ACCOUNT_LEN, // pool creator's token ATA
    quoteAta, // pool creator's quote ATA
  ];
}

/**
 * Lamports a token curve's graduation needs on `["grad_rent", mint]` (deep-curve
 * `graduation_rent_lamports`): the sum of the rent-exempt minimums of `graduationRentSizes`.
 * `fund_graduation` buys nothing once the PDA holds at least this much.
 */
export async function graduationRentLamports(
  conn: { getMinimumBalanceForRentExemption(len: number): Promise<number> },
  quoteMint: PublicKey,
  quoteMintAccount: { owner: PublicKey; data: Uint8Array },
): Promise<bigint> {
  const sizes = graduationRentSizes(quoteMint, quoteMintAccount);
  const rent = new Map<number, bigint>();
  for (const len of new Set(sizes))
    rent.set(len, BigInt(await conn.getMinimumBalanceForRentExemption(len)));
  return sizes.reduce((a, len) => a + rent.get(len)!, 0n);
}

/** Authority of a referrer's quote-token referral vaults. */
export function referralQuoteAuthorityPda(referrer: PublicKey, programId = DEEP_CURVE_PROGRAM_ID) {
  return pda([enc.encode("referral_quote"), referrer.toBytes()], programId);
}
export function referralQuoteVault(
  referrer: PublicKey,
  quoteMint: PublicKey,
  quoteTokenProgram = TOKEN_PROGRAM_ID,
  programId = DEEP_CURVE_PROGRAM_ID,
) {
  return getAssociatedTokenAddressSync(
    quoteMint,
    referralQuoteAuthorityPda(referrer, programId),
    true,
    quoteTokenProgram,
  );
}
/** ATA(quote, curve): a token curve's quote vault. */
export function curveQuoteVault(
  mint: PublicKey,
  quoteMint: PublicKey,
  quoteTokenProgram = TOKEN_PROGRAM_ID,
  programId = DEEP_CURVE_PROGRAM_ID,
) {
  return getAssociatedTokenAddressSync(
    quoteMint,
    curvePdaOf(mint, programId),
    true,
    quoteTokenProgram,
  );
}
/** ATA(quote, fee vault): where a token curve's DEEP revenue goes. */
export function feeVaultQuoteAta(
  quoteMint: PublicKey,
  quoteTokenProgram = TOKEN_PROGRAM_ID,
  programId = DEEP_CURVE_PROGRAM_ID,
) {
  return getAssociatedTokenAddressSync(quoteMint, feeVaultPda(programId), true, quoteTokenProgram);
}

/**
 * ATA create-idempotent instruction (anyone may send it, `payer` pays the rent once). The
 * token-quote sweeps and `graduate_v2` need ATA(quote, fee vault) to exist; prepend this.
 */
export function createAtaIdempotentIx(
  payer: PublicKey,
  owner: PublicKey,
  mint: PublicKey,
  tokenProgram = TOKEN_PROGRAM_ID,
): TransactionInstruction {
  return new TransactionInstruction({
    programId: ASSOCIATED_TOKEN_PROGRAM_ID,
    keys: [
      meta(payer, true, true),
      meta(getAssociatedTokenAddressSync(mint, owner, true, tokenProgram), true),
      meta(owner),
      meta(mint),
      meta(SystemProgram.programId),
      meta(tokenProgram),
    ],
    data: Buffer.from([1]),
  });
}

// ───────────── QuoteConfig admin ─────────────

export interface QuoteConfigParamsArgs {
  launchesEnabled: boolean;
  initialVirtualQuote: bigint;
  solRoutePool: PublicKey;
  maxRentSlippageBps: number;
  issuerControlledOk: number;
}

function encodeQuoteParams(p: QuoteConfigParamsArgs): Buffer {
  return Buffer.concat([
    Buffer.from([p.launchesEnabled ? 1 : 0]),
    u64le(p.initialVirtualQuote),
    p.solRoutePool.toBuffer(),
    u16le(p.maxRentSlippageBps),
    Buffer.from([p.issuerControlledOk]),
  ]);
}

/** deep-curve `PendingQuoteConfig`: disc | active | eta | queued_at | quote_mint | params (44) | bump. */
export const PENDING_QUOTE_CONFIG_SIZE = 8 + 1 + 8 + 8 + 32 + 44 + 1;

export interface PendingQuoteConfigAccount {
  active: boolean;
  eta: bigint;
  queuedAt: bigint;
  quoteMint: PublicKey;
  params: QuoteConfigParamsArgs;
}

/** Decodes the single queued change of a QuoteConfig (`["pending_quote_config", mint]`). */
export function decodePendingQuoteConfig(data: Uint8Array): PendingQuoteConfigAccount {
  if (data.length < PENDING_QUOTE_CONFIG_SIZE)
    throw new Error("account too small for PendingQuoteConfig");
  const disc = discriminator("account", "PendingQuoteConfig");
  for (let i = 0; i < 8; i++)
    if (data[i] !== disc[i]) throw new Error("not a PendingQuoteConfig account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const p = 8 + 1 + 8 + 8 + 32;
  return {
    active: data[8] === 1,
    eta: v.getBigInt64(9, true),
    queuedAt: v.getBigInt64(17, true),
    quoteMint: new PublicKey(data.slice(25, 57)),
    params: {
      launchesEnabled: data[p] === 1,
      initialVirtualQuote: v.getBigUint64(p + 1, true),
      solRoutePool: new PublicKey(data.slice(p + 9, p + 41)),
      maxRentSlippageBps: v.getUint16(p + 41, true),
      issuerControlledOk: data[p + 43]!,
    },
  };
}

/**
 * deep-amm's allow entry of the quote mint, read-only. The program needs it for a mint with
 * extensions deep-amm does not take by itself, and ignores it otherwise (it may not exist).
 */
const ammEntry = (quoteMint: PublicKey, cpSwapProgramId?: PublicKey) =>
  meta(deepAmmSupportMintPda(quoteMint, cpSwapProgramId));

/** ADMIN, no timelock: first creation of a quote's QuoteConfig. */
export function createQuoteConfigIx(
  admin: PublicKey,
  quoteMint: PublicKey,
  params: QuoteConfigParamsArgs,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(admin, true, true),
      meta(configPdaOf(programId)),
      meta(quoteMint),
      meta(quoteConfigPda(quoteMint, programId), true),
      meta(params.solRoutePool),
      meta(SystemProgram.programId),
      ...eventCpiMetas(programId),
      ammEntry(quoteMint),
    ],
    data: ixData("create_quote_config", encodeQuoteParams(params)),
  });
}

/** ADMIN: queue a change of an existing QuoteConfig (Config timelock). */
export function queueQuoteConfigUpdateIx(
  admin: PublicKey,
  quoteMint: PublicKey,
  params: QuoteConfigParamsArgs,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(admin, true, true),
      meta(configPdaOf(programId)),
      meta(quoteMint),
      meta(quoteConfigPda(quoteMint, programId)),
      meta(pendingQuoteConfigPda(quoteMint, programId), true),
      meta(params.solRoutePool),
      meta(SystemProgram.programId),
      ...eventCpiMetas(programId),
      ammEntry(quoteMint),
    ],
    data: ixData("queue_quote_config_update", encodeQuoteParams(params)),
  });
}

/** PERMISSIONLESS after eta: apply the queued change (`solRoutePool` = the queued pool). */
export function applyQuoteConfigUpdateIx(
  quoteMint: PublicKey,
  solRoutePool: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(configPdaOf(programId)),
      meta(quoteMint),
      meta(quoteConfigPda(quoteMint, programId), true),
      meta(pendingQuoteConfigPda(quoteMint, programId), true),
      meta(solRoutePool),
      ...eventCpiMetas(programId),
      ammEntry(quoteMint),
    ],
    data: ixData("apply_quote_config_update"),
  });
}

export function cancelQuoteConfigUpdateIx(
  admin: PublicKey,
  quoteMint: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(admin, false, true),
      meta(configPdaOf(programId)),
      meta(pendingQuoteConfigPda(quoteMint, programId), true),
      ...eventCpiMetas(programId),
    ],
    data: ixData("cancel_quote_config_update"),
  });
}

// ───────────── launch and trades ─────────────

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

export function createTokenV2Ix(a: CreateTokenV2Args): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const curve = curvePdaOf(a.mint, pid);
  const metadata = pda(
    [enc.encode("metadata"), TOKEN_METADATA_PROGRAM_ID.toBytes(), a.mint.toBytes()],
    TOKEN_METADATA_PROGRAM_ID,
  );
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.creator, true, true),
      meta(configPdaOf(pid)),
      meta(quoteConfigPda(a.quoteMint, pid)),
      meta(a.quoteMint),
      meta(a.mint, true, true),
      meta(curve, true),
      meta(getAssociatedTokenAddressSync(a.mint, curve, true), true),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(metadata, true),
      meta(PYTH_SOL_USD_PRICE_UPDATE),
      meta(feeVaultPda(pid), true),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(TOKEN_METADATA_PROGRAM_ID),
      meta(SystemProgram.programId),
      meta(SYSVAR_RENT_PUBKEY),
      ...eventCpiMetas(pid),
      meta(a.solRoutePool),
      meta(cpmmObservation(a.cpSwapProgramId ?? DEEP_AMM_PROGRAM_ID, a.solRoutePool)),
      ...((a.stockQuote ?? qtp.equals(TOKEN_2022_PROGRAM_ID))
        ? [ammEntry(a.quoteMint, a.cpSwapProgramId)]
        : []),
    ],
    data: ixData(
      "create_token_v2",
      str(a.name),
      str(a.symbol),
      str(a.uri),
      Buffer.from([a.rewardModel ?? 0]),
      u16le(a.rewardBps ?? 0),
      u64le(a.maxLaunchFeeLamports),
    ),
  });
}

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

function tradeV2Ix(name: "buy_v2" | "sell_v2", a: TradeV2Args): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const curve = curvePdaOf(a.mint, pid);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.user, true, true),
      meta(configPdaOf(pid)),
      meta(a.mint),
      meta(curve, true),
      meta(getAssociatedTokenAddressSync(a.mint, curve, true), true),
      meta(getAssociatedTokenAddressSync(a.mint, a.user, true), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(a.userQuote ?? getAssociatedTokenAddressSync(a.quoteMint, a.user, true, qtp), true),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
      ...(a.referrer
        ? [
            meta(curveReferralPda(a.referrer, pid), true),
            meta(referralQuoteVault(a.referrer, a.quoteMint, qtp, pid), true),
          ]
        : []),
    ],
    data: ixData(name, u64le(a.amount), u64le(a.minOut), i64le(a.deadline)),
  });
}

export const buyV2Ix = (a: TradeV2Args) => tradeV2Ix("buy_v2", a);
export const sellV2Ix = (a: TradeV2Args) => tradeV2Ix("sell_v2", a);

// ───────────── claims and sweeps ─────────────

export interface QuoteCurveArgs {
  mint: PublicKey;
  quoteMint: PublicKey;
  quoteTokenProgram?: PublicKey;
  programId?: PublicKey;
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  cpiEvents?: boolean;
}

export function claimCreatorFeesV2Ix(
  a: QuoteCurveArgs & { creator: PublicKey; creatorQuote?: PublicKey },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.creator, false, true),
      meta(curvePdaOf(a.mint, pid), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(
        a.creatorQuote ?? getAssociatedTokenAddressSync(a.quoteMint, a.creator, true, qtp),
        true,
      ),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("claim_creator_fees_v2"),
  });
}

/** PERMISSIONLESS. ATA(quote, fee vault) must exist (`createAtaIdempotentIx`). */
export function sweepProtocolFeesV2Ix(a: QuoteCurveArgs): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curvePdaOf(a.mint, pid), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(feeVaultPda(pid)),
      meta(feeVaultQuoteAta(a.quoteMint, qtp, pid), true),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("sweep_protocol_fees_v2"),
  });
}

/**
 * PERMISSIONLESS `sweep_quote_excess` (no signer; security review L-4): quote that sits in a
 * token curve's quote vault above everything it owes (real reserves - `rent_quote_spent` + the
 * unclaimed creator / holder / protocol counters; after graduation only the counters), e.g. a
 * direct transfer, moves to `ATA(quote, fee vault)` (must exist; anyone can create it). Refused
 * (`ZeroAmount`) when there is no excess.
 */
export function sweepQuoteExcessIx(a: QuoteCurveArgs): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curvePdaOf(a.mint, pid)),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(feeVaultPda(pid)),
      meta(feeVaultQuoteAta(a.quoteMint, qtp, pid), true),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("sweep_quote_excess"),
  });
}

/** PERMISSIONLESS. Needs the (mint, quote) deep-rewards distributor. */
export function sweepHolderFeesV2Ix(
  a: QuoteCurveArgs & { rewardsProgramId?: PublicKey },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const rp = a.rewardsProgramId ?? DEEP_REWARDS_PROGRAM_ID;
  const hv = holderVaultPda(a.mint, rp);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(curvePdaOf(a.mint, pid), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(hv),
      meta(distributorPda(a.mint, a.quoteMint, rp)),
      meta(getAssociatedTokenAddressSync(a.quoteMint, hv, true, qtp), true),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("sweep_holder_fees_v2"),
  });
}

export function initReferralQuoteVaultIx(
  referrer: PublicKey,
  quoteMint: PublicKey,
  quoteTokenProgram = TOKEN_PROGRAM_ID,
  programId = DEEP_CURVE_PROGRAM_ID,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(referrer, true, true),
      meta(referralQuoteAuthorityPda(referrer, programId)),
      meta(quoteConfigPda(quoteMint, programId)),
      meta(quoteMint),
      meta(referralQuoteVault(referrer, quoteMint, quoteTokenProgram, programId), true),
      meta(quoteTokenProgram),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
    ],
    data: ixData("init_referral_quote_vault"),
  });
}

export function claimReferralQuoteIx(a: {
  referrer: PublicKey;
  quoteMint: PublicKey;
  referrerQuote?: PublicKey;
  close?: boolean;
  quoteTokenProgram?: PublicKey;
  programId?: PublicKey;
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  cpiEvents?: boolean;
}): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.referrer, true, true),
      meta(referralQuoteAuthorityPda(a.referrer, pid)),
      meta(a.quoteMint),
      meta(referralQuoteVault(a.referrer, a.quoteMint, qtp, pid), true),
      meta(
        a.referrerQuote ?? getAssociatedTokenAddressSync(a.quoteMint, a.referrer, true, qtp),
        true,
      ),
      meta(qtp),
      ...eventCpiMetas(pid),
    ],
    data: ixData("claim_referral_quote", Buffer.from([a.close ? 1 : 0])),
  });
}

// ───────────── graduation ─────────────

/** The route pool's accounts `fund_graduation` swaps through (read them from its PoolState). */
export interface RoutePoolAccounts {
  pool: PublicKey;
  ammConfig: PublicKey;
  quoteVault: PublicKey;
  wsolVault: PublicKey;
  observation: PublicKey;
}

/** Reads a deep-amm PoolState's config, vaults and observation (raw offsets). */
export function decodeRoutePool(pool: PublicKey, data: Uint8Array, quoteMint: PublicKey) {
  const pk = (o: number) => new PublicKey(data.slice(o, o + 32));
  const m0 = pk(168);
  const quoteIs0 = m0.equals(quoteMint);
  const v0 = pk(72);
  const v1 = pk(104);
  return {
    pool,
    ammConfig: pk(8),
    quoteVault: quoteIs0 ? v0 : v1,
    wsolVault: quoteIs0 ? v1 : v0,
    observation: pk(296),
  } satisfies RoutePoolAccounts;
}

/**
 * PERMISSIONLESS: buys a completed token curve's graduation rent (send before `graduateV2Ix`).
 * The last account is the Config: the program checks the route pool's average against it
 * (`RentPriceOutOfBand`). When this fails, SOL sent to `gradRentPda` pays instead.
 */
export function fundGraduationIx(
  a: QuoteCurveArgs & { payer: PublicKey; route: RoutePoolAccounts; cpSwapProgramId?: PublicKey },
): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const cp = a.cpSwapProgramId ?? DEEP_AMM_PROGRAM_ID;
  const gr = gradRentPda(a.mint, pid);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(a.payer, true, true),
      meta(curvePdaOf(a.mint, pid), true),
      meta(quoteConfigPda(a.quoteMint, pid)),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(gr, true),
      meta(getAssociatedTokenAddressSync(NATIVE_MINT, gr, true), true),
      meta(NATIVE_MINT),
      meta(a.route.pool, true),
      meta(a.route.ammConfig),
      meta(cpmmAuthority(cp)),
      meta(a.route.quoteVault, true),
      meta(a.route.wsolVault, true),
      meta(a.route.observation, true),
      meta(PublicKey.findProgramAddressSync([enc.encode("__event_authority")], cp)[0]),
      meta(cp),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
      meta(configPdaOf(pid)),
    ],
    data: ixData("fund_graduation"),
  });
}

/**
 * Compute units for `fund_graduation` (a deep-amm `swap_base_output` CPI plus the temporary
 * WSOL account). Set explicitly so it never runs on the 200k default.
 */
export const FUND_GRADUATION_COMPUTE_UNITS = 400_000;

/** fund_graduation plus the compute budget it needs (send before `graduateV2Ixs`). */
export function fundGraduationIxs(
  a: Parameters<typeof fundGraduationIx>[0],
): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: FUND_GRADUATION_COMPUTE_UNITS }),
    fundGraduationIx(a),
  ];
}

/**
 * PERMISSIONLESS `sweep_grad_rent` (no signer): moves every lamport on a curve's
 * `["grad_rent", mint]` PDA to the fee vault whenever nobody needs it: the curve is not complete
 * yet (security review L-3), it graduated, or it is SOL-quoted. Refused (`GradRentInUse`) only
 * between completion and graduation, while a token curve's PDA holds its graduation rent.
 */
export function sweepGradRentIx(
  mint: PublicKey,
  programId = DEEP_CURVE_PROGRAM_ID,
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  _cpiEvents?: boolean,
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      meta(curvePdaOf(mint, programId)),
      meta(gradRentPda(mint, programId), true),
      meta(feeVaultPda(programId), true),
      meta(SystemProgram.programId),
      ...eventCpiMetas(programId),
    ],
    data: ixData("sweep_grad_rent"),
  });
}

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
export function quoteNeedsAmmEntry(mint: PublicKey, account: AccountInfo<Uint8Array>): boolean {
  if (!account.owner.equals(TOKEN_2022_PROGRAM_ID)) return false;
  const data = Buffer.from(account.data);
  const m = unpackMint(mint, { ...account, data }, TOKEN_2022_PROGRAM_ID);
  return !cpmmMintSupported({
    tokenProgram: TOKEN_2022_PROGRAM_ID,
    extensions: getExtensionTypes(m.tlvData),
    supportMintInitialized: false,
  });
}

/** PERMISSIONLESS `graduate_v2` (no signer). A Holder token appends its (mint, quote) distributor. */
export function graduateV2Ix(a: GraduateV2Args): TransactionInstruction {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const qtp = a.quoteTokenProgram ?? TOKEN_PROGRAM_ID;
  const cp = a.cpSwapProgramId ?? DEEP_AMM_PROGRAM_ID;
  const rp = a.rewardsProgramId ?? DEEP_REWARDS_PROGRAM_ID;
  const rewardModel = a.rewardModel ?? 0;
  const curve = curvePdaOf(a.mint, pid);
  const poolCreator = graduationPayerPda(pid);
  const poolState = graduationPoolPda(a.mint, pid);
  const lpMint = cpmmLpMint(cp, poolState);
  const [m0, m1] = sortMints(a.mint, a.quoteMint);
  return new TransactionInstruction({
    programId: pid,
    keys: [
      meta(configPdaOf(pid)),
      meta(feeVaultPda(pid), true),
      meta(feeVaultQuoteAta(a.quoteMint, qtp, pid), true),
      meta(a.mint, true),
      meta(curve, true),
      meta(getAssociatedTokenAddressSync(a.mint, curve, true), true),
      meta(a.quoteMint),
      meta(curveQuoteVault(a.mint, a.quoteMint, qtp, pid), true),
      meta(
        rewardRecipientAddress({
          mint: a.mint,
          creator: a.creator,
          rewardModel,
          rewardsProgramId: rp,
        }),
      ),
      meta(poolCreator, true),
      meta(gradRentPda(a.mint, pid), true),
      meta(getAssociatedTokenAddressSync(a.mint, poolCreator, true), true),
      meta(getAssociatedTokenAddressSync(a.quoteMint, poolCreator, true, qtp), true),
      meta(poolState, true),
      // the deep-amm accounts (a nested account struct on chain)
      meta(a.ammConfig),
      meta(deepAmmPermissionPda(poolCreator, cp)),
      meta(cpmmAuthority(cp)),
      meta(lpMint, true),
      meta(cpmmVault(cp, poolState, m0), true),
      meta(cpmmVault(cp, poolState, m1), true),
      meta(a.createPoolFeeReceiver ?? feeVaultWsolAta(pid), true),
      meta(cpmmObservation(cp, poolState), true),
      meta(getAssociatedTokenAddressSync(lpMint, poolCreator, true), true),
      meta(cp),
      meta(TOKEN_PROGRAM_ID),
      meta(qtp),
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      meta(SystemProgram.programId),
      ...eventCpiMetas(pid),
      ...(rewardModel === 2 ? [meta(distributorPda(a.mint, a.quoteMint, rp))] : []),
      ...((a.stockQuote ?? qtp.equals(TOKEN_2022_PROGRAM_ID)) ? [ammEntry(a.quoteMint, cp)] : []),
    ],
    data: ixData("graduate_v2"),
  });
}

/** Compute units for `graduate_v2` (same budget as `graduate`). */
export const GRADUATE_V2_COMPUTE_UNITS = 400_000;

/** graduate_v2 plus the compute budget it needs. Send `fundGraduationIx` in an earlier transaction. */
export function graduateV2Ixs(a: GraduateV2Args): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: GRADUATE_V2_COMPUTE_UNITS }),
    graduateV2Ix(a),
  ];
}

/**
 * What every `graduate_v2` of one quote names, whatever the token: the contents of the lookup
 * table DEEP keeps for a Token-2022 quote (docs/MULTI_QUOTE.md "The graduation lookup table").
 * deep-curve itself is left out: a transaction must name the program it calls directly.
 */
export function graduationTableAddresses(
  a: Omit<GraduateV2Args, "mint" | "creator" | "rewardModel" | "stockQuote">,
): PublicKey[] {
  const pid = a.programId ?? DEEP_CURVE_PROGRAM_ID;
  const of = (n: number) => {
    const key = new PublicKey(new Uint8Array(32).fill(n));
    return graduateV2Ix({ ...a, mint: key, creator: key, rewardModel: 2, stockQuote: true }).keys;
  };
  const other = new Set(of(2).map((k) => k.pubkey.toBase58()));
  const shared = of(1).flatMap(({ pubkey }) => {
    const k = pubkey.toBase58();
    return other.has(k) && !pubkey.equals(pid) ? [k] : [];
  });
  return [...new Set(shared)].map((k) => new PublicKey(k));
}
