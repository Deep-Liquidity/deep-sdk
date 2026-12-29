/**
 * deep-locker: time locks and linear vesting for tokens and LP tokens (programs/deep-locker;
 * docs/LOCKER.md).
 *
 * Live on Solana mainnet since 2026-12-25. Not audited.
 *
 * Account order mirrors the `#[derive(Accounts)]` structs in programs/deep-locker/src/lib.rs
 * (pinned by fixtures/locker-vectors.json and programs/deep-locker/tests/vectors.rs).
 */
import { Buffer } from "buffer";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  type AccountMeta,
  type Connection,
} from "@solana/web3.js";
import { discriminator } from "./constants.js";
import { cpmmAuthority, DEEP_AMM_PROGRAM_ID } from "./raydium-cpmm.js";
import { feeVaultPda } from "./fee-vault.js";
import { withHookAccounts, type HookTransfer } from "./transfer-hook.js";

/** The locker's program id (mainnet). */
export const DEEP_LOCKER_PROGRAM_ID = new PublicKey("DXm7s11SivWZWULcAP8BaBhYiEYd4gwypxb8xvLr8WJ7");
/** True for a real program id. It was false before the launch, while the id was a placeholder. */
export const LOCKER_CONFIGURED = !isPlaceholderId(DEEP_LOCKER_PROGRAM_ID.toBase58());

/** The stand-in id spells "placeholder"; a real key never will. */
export function isPlaceholderId(id: string): boolean {
  return /P1aceho1der/.test(id);
}

/** Flat fee per new lock: 0.144 SOL, no percentage. */
export const LOCK_FEE_LAMPORTS = 144_000_000n;
/**
 * Longest time a lock may still have to run when created or extended: 30 calendar years
 * (30 × 365 + 8 leap days).
 */
export const MAX_LOCK_SECONDS = 946_771_200n;
/** How long ago a vesting may have started when it is recorded: 2 years (731 days). */
export const MAX_START_AGE_SECONDS = 63_158_400n;
/** `Lock` account size, and the offsets for `memcmp` filters. */
export const LOCK_ACCOUNT_SIZE = 260;
export const LOCK_CREATOR_OFFSET = 12;
export const LOCK_BENEFICIARY_OFFSET = 44;
export const LOCK_MINT_OFFSET = 108;

/** LockerError codes (append-only in the program). */
export const LOCKER_ERRORS = {
  Unauthorized: 6000,
  ZeroAmount: 6001,
  InvalidSchedule: 6002,
  /** No longer raised: freezable tokens are accepted (`lockRisks` warns about them). */
  MintHasFreezeAuthority: 6003,
  UnsupportedMintExtension: 6004,
  BeneficiaryCannotSign: 6005,
  AmountMismatch: 6006,
  InvalidFeeVault: 6007,
  InvalidMint: 6008,
  NothingToClaim: 6009,
  LockNotEnded: 6010,
  VaultNotEmpty: 6011,
  NotATimeLock: 6012,
  CannotShorten: 6013,
  NotTransferable: 6014,
  LockChanged: 6015,
  Overflow: 6016,
  NonTransferableMint: 6017,
  TokenStartsFrozen: 6018,
  HookAccountsMissing: 6019,
  VaultFrozen: 6020,
  ReceivedTooLittle: 6021,
} as const;

const enc = new TextEncoder();

// ───────────── encoding ─────────────

function int64(v: bigint, signed: boolean): Uint8Array {
  const [min, max] = signed ? [-(1n << 63n), 1n << 63n] : [0n, 1n << 64n];
  if (v < min || v >= max) throw new RangeError(`${signed ? "i64" : "u64"} out of range`);
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt.asUintN(64, v), true);
  return b;
}
const u64 = (v: bigint) => int64(v, false);
const i64 = (v: bigint) => int64(v, true);

const m = (pubkey: PublicKey, isSigner: boolean, isWritable: boolean): AccountMeta => ({
  pubkey,
  isSigner,
  isWritable,
});
const make = (name: string, args: Uint8Array[], keys: AccountMeta[], programId: PublicKey) =>
  new TransactionInstruction({
    programId,
    keys,
    data: Buffer.concat([discriminator("global", name), ...args].map((p) => Buffer.from(p))),
  });

// ───────────── PDAs ─────────────

/**
 * A lock's address. `initialEndTs` is the end the lock was CREATED with, not the one an extension
 * gave it: it makes the address single-use, so one address is one lock forever.
 */
export function lockPda(
  creator: PublicKey,
  lockId: bigint,
  initialEndTs: bigint,
  programId = DEEP_LOCKER_PROGRAM_ID,
): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc.encode("lock"), creator.toBytes(), u64(lockId), i64(initialEndTs)],
    programId,
  )[0];
}

/** The lock's own token vault. */
export function lockVaultPda(lock: PublicKey, programId = DEEP_LOCKER_PROGRAM_ID): PublicKey {
  return PublicKey.findProgramAddressSync([enc.encode("lock_vault"), lock.toBytes()], programId)[0];
}

// ───────────── math (mirrors programs/deep-locker/src/math.rs) ─────────────

export interface LockSchedule {
  startTs: bigint;
  cliffTs: bigint;
  endTs: bigint;
}

export function lockEndIsValid(endTs: bigint, now: bigint): boolean {
  return endTs > now && endTs <= now + MAX_LOCK_SECONDS;
}

export function lockScheduleIsValid(s: LockSchedule, now: bigint): boolean {
  return (
    s.startTs >= 0n &&
    now - s.startTs <= MAX_START_AGE_SECONDS &&
    s.startTs <= s.cliffTs &&
    s.cliffTs <= s.endTs &&
    lockEndIsValid(s.endTs, now)
  );
}

/** 0 before the cliff, everything from the end on, linear and rounded down in between. */
export function lockVestedAmount(total: bigint, s: LockSchedule, now: bigint): bigint {
  if (now >= s.endTs) return total;
  if (now < s.cliffTs) return 0n;
  return (total * (now - s.startTs)) / (s.endTs - s.startTs);
}

/**
 * What the beneficiary could take at once if a lock of `amount` were created `now`: show it before
 * signing and next to the lock. Above zero only for a vesting that starts in the past.
 */
export function lockClaimableAtCreation(amount: bigint, s: LockSchedule, now: bigint): bigint {
  return lockClaimable({ ...s, total: amount, released: 0n }, amount, now);
}

/**
 * What becomes free at once on the cliff date (everything, for a time lock). While the cliff is
 * ahead, show it: "{x}% is released at once on {cliff}".
 */
export function lockReleasedAtCliff(total: bigint, s: LockSchedule): bigint {
  return lockVestedAmount(total, s, s.cliffTs);
}

/**
 * What `claim` takes out of the vault at `now`; from the end on, the whole vault balance. Before
 * it never more than the vault holds: a token's issuer may have taken some. A token with a
 * transfer fee delivers less than this to the beneficiary. For wrapped SOL the program syncs the
 * vault first, so plain SOL sent to it can make the last claim pay more than `vaultBalance` read
 * before.
 */
export function lockClaimable(
  l: LockSchedule & { total: bigint; released: bigint },
  vaultBalance: bigint,
  now: bigint,
): bigint {
  if (now >= l.endTs) return vaultBalance;
  const due = lockVestedAmount(l.total, l, now) - l.released;
  // `released` runs ahead when a lock is extended after a claim: nothing is due yet
  if (due <= 0n) return 0n;
  return due < vaultBalance ? due : vaultBalance;
}

// ───────────── what a token's issuer can still do ─────────────

/**
 * A power the token's issuer keeps over locked tokens. The locker accepts these tokens, so a
 * page must show every entry BEFORE the user signs, and next to any lock badge.
 */
export type LockRisk =
  /** The issuer can freeze the vault: no claim until it is unfrozen. */
  | { code: "freeze"; authority: PublicKey }
  /** The issuer can take or burn the locked tokens at any time. The lock does not protect them. */
  | { code: "take"; authority: PublicKey }
  /**
   * Transfers cost a fee: once on the way in, once on the way out. `bps` and `maximumFee` are the
   * higher of the current and the scheduled value. With an `authority` they can still go up.
   */
  | { code: "fee"; authority: PublicKey | null; bps: number; maximumFee: bigint }
  /** The issuer can stop all transfers of the token, claims included. */
  | { code: "pause"; authority: PublicKey | null; paused: boolean }
  /** Transfers run a program outside DEEP that can refuse them. `program` null: none set yet. */
  | { code: "hook"; authority: PublicKey | null; program: PublicKey | null }
  /** More of the token can be made at any time: the locked share of the supply can shrink. */
  | { code: "mint"; authority: PublicKey }
  /**
   * The issuer can change the amount wallets display (interest-bearing or scaled amount). The
   * number of base units in the lock does not change.
   */
  | { code: "display"; authority: PublicKey };

/** Why `create_lock` would refuse the token (names from LOCKER_ERRORS). */
export type LockRefusal =
  "InvalidMint" | "NonTransferableMint" | "TokenStartsFrozen" | "UnsupportedMintExtension";

/** A mint account as read from chain (`AccountInfo` fits). */
export interface MintAccountData {
  owner: PublicKey;
  data: Uint8Array;
}

/** spl-token-2022 `ExtensionType` numbers with a meaning here. */
const EXT = {
  fee: 1,
  defaultState: 6,
  nonTransferable: 9,
  interest: 10,
  delegate: 12,
  hook: 14,
  scaled: 25,
  pausable: 26,
};
/** Mirrors `extension_is_known` in lib.rs (non-transferable has its own refusal). */
const KNOWN_MINT_EXTENSIONS: ReadonlySet<number> = new Set([
  1, 3, 4, 6, 10, 12, 14, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26,
]);
const MINT_SIZE = 82;
/** Token-2022 pads a mint with extensions to a token account's length, then one type byte. */
const ACCOUNT_TYPE_OFFSET = 165;

/** The mint's extensions by type number, or null when the account is not a mint. */
function mintExtensions(mint: MintAccountData): Map<number, Uint8Array> | null {
  const { owner, data } = mint;
  const is2022 = owner.equals(TOKEN_2022_PROGRAM_ID);
  if (!is2022 && !owner.equals(TOKEN_PROGRAM_ID)) return null;
  if (data.length < MINT_SIZE || data[45] !== 1) return null;
  const out = new Map<number, Uint8Array>();
  if (data.length === MINT_SIZE) return out;
  if (!is2022 || data[ACCOUNT_TYPE_OFFSET] !== 1) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let o = ACCOUNT_TYPE_OFFSET + 1; o + 4 <= data.length;) {
    const type = v.getUint16(o, true);
    if (type === 0) break;
    const end = o + 4 + v.getUint16(o + 2, true);
    if (end > data.length) return null;
    out.set(type, data.subarray(o + 4, end));
    o = end;
  }
  return out;
}

/** An optional key: Token-2022 writes "none" as 32 zero bytes. */
function optionalKey(d: Uint8Array, o: number): PublicKey | null {
  const k = new PublicKey(d.slice(o, o + 32));
  return k.equals(PublicKey.default) ? null : k;
}

/**
 * Every power the issuer of `mint` keeps over locked tokens, from the mint account's data alone.
 * Empty: none. Throws when the account is not a mint, so a failed read never looks harmless.
 *
 * DeepSwap's own authority is no "mint" risk: it makes LP tokens only for liquidity paid in.
 */
export function lockRisks(mint: MintAccountData): LockRisk[] {
  const ext = mintExtensions(mint);
  if (!ext) throw new Error("not a mint account");
  const risks: LockRisk[] = [];
  const base = new DataView(mint.data.buffer, mint.data.byteOffset, mint.data.byteLength);
  if (base.getUint32(46, true) === 1)
    risks.push({ code: "freeze", authority: new PublicKey(mint.data.slice(50, 82)) });
  const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

  const delegate = ext.get(EXT.delegate);
  const taker = delegate && optionalKey(delegate, 0);
  if (taker) risks.push({ code: "take", authority: taker });

  const fee = ext.get(EXT.fee);
  if (fee) {
    // authority 32, withdraw authority 32, withheld 8, then twice: epoch 8, maximum 8, bps 2
    const v = view(fee);
    const authority = optionalKey(fee, 0);
    const bps = Math.max(v.getUint16(88, true), v.getUint16(106, true));
    const [older, newer] = [v.getBigUint64(80, true), v.getBigUint64(98, true)];
    const maximumFee = older > newer ? older : newer;
    if (authority || (bps > 0 && maximumFee > 0n))
      risks.push({ code: "fee", authority, bps, maximumFee });
  }

  const pausable = ext.get(EXT.pausable);
  if (pausable) {
    const authority = optionalKey(pausable, 0);
    const paused = pausable[32] !== 0;
    if (authority || paused) risks.push({ code: "pause", authority, paused });
  }

  const hook = ext.get(EXT.hook);
  if (hook) {
    const authority = optionalKey(hook, 0);
    const program = optionalKey(hook, 32);
    if (authority || program) risks.push({ code: "hook", authority, program });
  }

  if (base.getUint32(0, true) === 1) {
    const authority = new PublicKey(mint.data.slice(4, 36));
    if (!authority.equals(cpmmAuthority(DEEP_AMM_PROGRAM_ID)))
      risks.push({ code: "mint", authority });
  }
  for (const type of [EXT.interest, EXT.scaled]) {
    const d = ext.get(type);
    const authority = d && optionalKey(d, 0);
    if (authority) risks.push({ code: "display", authority });
  }
  return risks;
}

/** Why the locker would refuse this token, or null when it can be locked. */
export function lockRefusal(mint: MintAccountData): LockRefusal | null {
  const ext = mintExtensions(mint);
  if (!ext) return "InvalidMint";
  if (ext.has(EXT.nonTransferable)) return "NonTransferableMint";
  for (const type of ext.keys())
    if (!KNOWN_MINT_EXTENSIONS.has(type)) return "UnsupportedMintExtension";
  // AccountState::Frozen = 2
  if (ext.get(EXT.defaultState)?.[0] === 2) return "TokenStartsFrozen";
  return null;
}

// ───────────── instructions ─────────────

export interface CreateLockArgs extends LockSchedule {
  /** Signs, owns the tokens, pays the fee and the rent (which returns to it). */
  creator: PublicKey;
  beneficiary: PublicKey;
  mint: PublicKey;
  creatorToken: PublicKey;
  /** The mint's token program (default SPL Token). LP mints use SPL Token. */
  tokenProgram?: PublicKey;
  lockId: bigint;
  /** Leaves the creator's account; with a transfer fee the lock holds less (`Lock.total`). */
  amount: bigint;
  /**
   * The least that must arrive in the vault: `quoteLockReceived` of the simulation the user was
   * shown. If the issuer raises the transfer fee before the transaction lands, it is refused.
   */
  minReceived: bigint;
  /** Whether the beneficiary may hand the lock over later. Cannot be changed. */
  transferable: boolean;
  /**
   * Only for a token with a "hook" risk: `await resolveTransferHookAccounts(connection,
   * [createLockTransfer(args)])` (transfer-hook.ts).
   */
  hookAccounts?: AccountMeta[];
}

/**
 * The transfer `create_lock` makes, to resolve a transfer hook's accounts. The vault does not
 * exist yet, so its token-account data is given for hooks that read the destination.
 */
export function createLockTransfer(
  a: Pick<CreateLockArgs, "creator" | "mint" | "creatorToken" | "lockId" | "amount" | "endTs">,
  programId = DEEP_LOCKER_PROGRAM_ID,
): HookTransfer {
  const lock = lockPda(a.creator, a.lockId, a.endTs, programId);
  // SPL account layout: mint 0, owner 32, amount 64, state 108 (1 = initialized)
  const vault = new Uint8Array(165);
  vault.set(a.mint.toBytes(), 0);
  vault.set(lock.toBytes(), 32);
  vault.set(u64(a.amount), 64);
  vault[108] = 1;
  return {
    mint: a.mint,
    source: a.creatorToken,
    destination: lockVaultPda(lock, programId),
    authority: a.creator,
    amount: a.amount,
    newDestinationData: vault,
  };
}

/** The transfer `claim` makes; `amount` = `lockClaimable(...)`. */
export function claimLockTransfer(
  l: Pick<LockRef, "address" | "mint">,
  destination: PublicKey,
  amount: bigint,
  programId = DEEP_LOCKER_PROGRAM_ID,
): HookTransfer {
  return {
    mint: l.mint,
    source: lockVaultPda(l.address, programId),
    destination,
    authority: l.address,
    amount,
  };
}

export function createLockIx(
  a: CreateLockArgs,
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  const lock = lockPda(a.creator, a.lockId, a.endTs, programId);
  const ix = make(
    "create_lock",
    [
      u64(a.lockId),
      u64(a.amount),
      u64(a.minReceived),
      i64(a.startTs),
      i64(a.cliffTs),
      i64(a.endTs),
      Uint8Array.of(a.transferable ? 1 : 0),
    ],
    [
      m(a.creator, true, true),
      m(a.beneficiary, false, false),
      m(a.mint, false, false),
      m(a.creatorToken, false, true),
      m(lock, false, true),
      m(lockVaultPda(lock, programId), false, true),
      m(feeVaultPda(), false, true),
      m(a.tokenProgram ?? TOKEN_PROGRAM_ID, false, false),
      m(SystemProgram.programId, false, false),
    ],
    programId,
  );
  return withHookAccounts(ix, a.hookAccounts);
}

/** A time lock: nothing until `unlockTs`, then everything. */
export function createTimeLockIx(
  a: Omit<CreateLockArgs, keyof LockSchedule> & { now: bigint; unlockTs: bigint },
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  const { now, unlockTs, ...rest } = a;
  return createLockIx({ ...rest, startTs: now, cliffTs: unlockTs, endTs: unlockTs }, programId);
}

/** What the claim, close and hand-over instructions need of a lock. */
export type LockRef = Pick<LockAccount, "creator" | "beneficiary" | "mint" | "tokenProgram"> & {
  address: PublicKey;
};

/**
 * In place of a `minReceived`: the claim goes through even when nothing arrives, and still uses up
 * what is due. Never sign it without the user's clear yes.
 */
export const ACCEPT_NOTHING = "accept-nothing";

/**
 * Beneficiary: pays what is released into `destination` (a token account it owns), or fails when
 * less than `minReceived` would arrive. `minReceived` is `quoteLockReceived(...).received` of the
 * simulation the user was shown; 0n throws. `ACCEPT_NOTHING` is for the simulation itself, and for
 * a user who agreed to empty a lock whose token now takes everything as its fee. `hookAccounts`
 * only for a token with a "hook" risk: resolve them for `claimLockTransfer(...)`.
 */
export function claimLockIx(
  l: LockRef,
  destination: PublicKey,
  minReceived: bigint | typeof ACCEPT_NOTHING,
  programId = DEEP_LOCKER_PROGRAM_ID,
  hookAccounts?: AccountMeta[],
): TransactionInstruction {
  if (minReceived === 0n)
    throw new RangeError("minReceived is 0: pass the quoted amount, or ACCEPT_NOTHING");
  const ix = make(
    "claim",
    [u64(minReceived === ACCEPT_NOTHING ? 0n : minReceived)],
    [
      m(l.beneficiary, true, false),
      m(l.address, false, true),
      m(l.mint, false, false),
      m(lockVaultPda(l.address, programId), false, true),
      m(destination, false, true),
      m(l.tokenProgram, false, false),
    ],
    programId,
  );
  return withHookAccounts(ix, hookAccounts);
}

/** Anyone, after the end and once the vault is empty: returns the rent to the creator. */
export function closeLockIx(
  l: LockRef,
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  return make(
    "close_lock",
    [],
    [
      m(l.address, false, true),
      m(lockVaultPda(l.address, programId), false, true),
      m(l.mint, false, true),
      m(l.creator, false, true),
      m(l.tokenProgram, false, false),
    ],
    programId,
  );
}

/** The last claim: drains the vault and closes both accounts in one transaction. */
export function finalClaimLockIxs(
  l: LockRef,
  destination: PublicKey,
  minReceived: bigint | typeof ACCEPT_NOTHING,
  programId = DEEP_LOCKER_PROGRAM_ID,
  hookAccounts?: AccountMeta[],
): TransactionInstruction[] {
  return [
    claimLockIx(l, destination, minReceived, programId, hookAccounts),
    closeLockIx(l, programId),
  ];
}

const beneficiaryKeys = (l: Pick<LockRef, "address" | "beneficiary">) => [
  m(l.beneficiary, true, false),
  m(l.address, false, true),
];

/** Beneficiary of a time lock: a later end, never an earlier one. */
export function extendLockIx(
  l: Pick<LockRef, "address" | "beneficiary">,
  newEndTs: bigint,
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  return make(
    "extend_lock",
    [i64(newEndTs)],
    [...beneficiaryKeys(l), m(lockVaultPda(l.address, programId), false, false)],
    programId,
  );
}

/** Beneficiary of a transferable lock, step 1. `null` cancels a proposal. */
export function proposeLockBeneficiaryIx(
  l: Pick<LockRef, "address" | "beneficiary">,
  newBeneficiary: PublicKey | null,
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  const key = newBeneficiary ?? PublicKey.default;
  return make("propose_beneficiary", [key.toBytes()], beneficiaryKeys(l), programId);
}

/**
 * Step 2, signed by the new wallet. `seen` is the lock and its vault balance as they were shown to
 * that person: if it was claimed from or extended since, or its issuer took tokens out, the
 * program refuses. A higher balance is accepted.
 */
export function acceptLockBeneficiaryIx(
  lock: PublicKey,
  newBeneficiary: PublicKey,
  seen: Pick<LockAccount, "endTs" | "released"> & { vaultBalance: bigint },
  programId = DEEP_LOCKER_PROGRAM_ID,
): TransactionInstruction {
  return make(
    "accept_beneficiary",
    [i64(seen.endTs), u64(seen.released), u64(seen.vaultBalance)],
    [
      m(newBeneficiary, true, false),
      m(lock, false, true),
      m(lockVaultPda(lock, programId), false, false),
    ],
    programId,
  );
}

// ───────────── holder rewards while locked (docs/LOCKER_V2.md section 2) ─────────────

/**
 * For a holder-rewards snapshot of `mint`: a token account that is a lock's vault counts as
 * held by that lock's beneficiary. `ownerData` holds the account data of every owner that is
 * an account of the deep-locker program (the caller checked the owning program). A holding is
 * only moved when the owner decodes as a `Lock` of this mint AND the token account is that
 * lock's own vault; anything else is returned unchanged, so it stays excluded as before.
 *
 * The beneficiary still has to pass the snapshot's own rules (a wallet that can sign, the
 * minimum holding): nothing is ever credited to an address nobody can sign for.
 */
export function lockedHoldingOwners<T extends { tokenAccount: string; owner: string }>(
  holdings: readonly T[],
  mint: PublicKey,
  ownerData: ReadonlyMap<string, Uint8Array | null | undefined>,
  programId = DEEP_LOCKER_PROGRAM_ID,
): { holdings: T[]; moved: Map<string, string> } {
  const moved = new Map<string, string>();
  const beneficiaryOf = new Map<string, string | null>();
  const out = holdings.map((h) => {
    const data = ownerData.get(h.owner);
    if (!data) return h;
    let beneficiary = beneficiaryOf.get(h.owner);
    if (beneficiary === undefined) {
      beneficiary = null;
      try {
        const lock = decodeLock(data);
        if (lock.mint.equals(mint)) beneficiary = lock.beneficiary.toBase58();
      } catch {
        // not a Lock: leave it excluded
      }
      beneficiaryOf.set(h.owner, beneficiary);
    }
    if (
      beneficiary === null ||
      lockVaultPda(new PublicKey(h.owner), programId).toBase58() !== h.tokenAccount
    )
      return h;
    moved.set(h.owner, beneficiary);
    return { ...h, owner: beneficiary };
  });
  return { holdings: out, moved };
}

// ───────────── what will arrive ─────────────

/** The balance in a token account's data; 0 when the account does not exist. */
export function tokenAccountBalance(data: Uint8Array | null | undefined): bigint {
  if (!data) return 0n;
  if (data.length < 165) throw new Error("not a token account");
  return new DataView(data.buffer, data.byteOffset, data.byteLength).getBigUint64(64, true);
}

export interface LockQuote {
  /** What arrives. Show it, and sign with it as `minReceived`. */
  received: bigint;
  /**
   * What is sent. It is more than `received` when the token takes a transfer fee: warn when the gap
   * is large.
   */
  expected: bigint;
}

/**
 * Simulates `instructions` and returns what leaves `from` and what arrives in `to`: the creator's
 * account and the vault for a new lock (built with `minReceived: 0n`), the vault and the
 * destination for a claim (built with `ACCEPT_NOTHING`). Throws when the simulation fails.
 */
export async function quoteLockReceived(
  connection: Connection,
  payer: PublicKey,
  instructions: TransactionInstruction[],
  from: PublicKey,
  to: PublicKey,
): Promise<LockQuote> {
  const before = await connection.getMultipleAccountsInfo([from, to]);
  const message = new TransactionMessage({
    payerKey: payer,
    // replaced by the node
    recentBlockhash: PublicKey.default.toBase58(),
    instructions,
  }).compileToV0Message();
  const { value } = await connection.simulateTransaction(new VersionedTransaction(message), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    accounts: { encoding: "base64", addresses: [from.toBase58(), to.toBase58()] },
  });
  if (value.err) throw new Error(`the simulation failed: ${JSON.stringify(value.err)}`);
  const [source, target] = value.accounts ?? [];
  if (!target) throw new Error("the simulation did not return the token account");
  // the last claim also closes the vault: no account, or one without data
  const rest = source ? Buffer.from(source.data[0]!, "base64") : null;
  const sent =
    tokenAccountBalance(before[0]?.data) - tokenAccountBalance(rest?.length ? rest : null);
  const received =
    tokenAccountBalance(Buffer.from(target.data[0]!, "base64")) -
    tokenAccountBalance(before[1]?.data);
  // Wrapped SOL has no fee, but SOL wrapped in the same transaction, or sent to the vault plainly,
  // arrives without having been in `from` before.
  return { received, expected: sent > received ? sent : received };
}

// ───────────── decoder ─────────────

export interface LockAccount extends LockSchedule {
  version: number;
  bump: number;
  vaultBump: number;
  transferable: boolean;
  creator: PublicKey;
  beneficiary: PublicKey;
  /** null: no hand-over proposed. */
  pendingBeneficiary: PublicKey | null;
  mint: PublicKey;
  tokenProgram: PublicKey;
  lockId: bigint;
  /** What the vault received at creation. */
  total: bigint;
  /** What claims really paid out of the vault, at most `total`. */
  released: bigint;
  createdAt: bigint;
  /** The end it was created with; part of the address (`lockPda`). */
  initialEndTs: bigint;
  /**
   * Since when the tokens were held without a break: `createdAt`, or later when the lock was
   * extended after it had ended. Show "Locked since" from this, never from `createdAt`.
   */
  lockedSince: bigint;
}

export const isTimeLock = (l: Pick<LockSchedule, "cliffTs" | "endTs">) => l.cliffTs === l.endTs;

export function decodeLock(data: Uint8Array): LockAccount {
  const disc = discriminator("account", "Lock");
  if (data.length < LOCK_ACCOUNT_SIZE || !disc.every((b, i) => data[i] === b))
    throw new Error("not a Lock account");
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (o: number) => new PublicKey(data.slice(o, o + 32));
  const pending = key(76);
  return {
    version: data[8]!,
    bump: data[9]!,
    vaultBump: data[10]!,
    transferable: data[11] !== 0,
    creator: key(LOCK_CREATOR_OFFSET),
    beneficiary: key(LOCK_BENEFICIARY_OFFSET),
    pendingBeneficiary: pending.equals(PublicKey.default) ? null : pending,
    mint: key(LOCK_MINT_OFFSET),
    tokenProgram: key(140),
    lockId: v.getBigUint64(172, true),
    total: v.getBigUint64(180, true),
    released: v.getBigUint64(188, true),
    createdAt: v.getBigInt64(196, true),
    startTs: v.getBigInt64(204, true),
    cliffTs: v.getBigInt64(212, true),
    endTs: v.getBigInt64(220, true),
    initialEndTs: v.getBigInt64(228, true),
    lockedSince: v.getBigInt64(236, true),
  };
}

// ───────────── events ─────────────

type FieldType = "key" | "u64" | "i64" | "bool";
const EVENT_FIELDS = {
  LockCreated: {
    lock: "key",
    creator: "key",
    beneficiary: "key",
    mint: "key",
    amount: "u64",
    startTs: "i64",
    cliffTs: "i64",
    endTs: "i64",
    transferable: "bool",
    feeLamports: "u64",
    claimableNow: "u64",
    releasedAtCliff: "u64",
  },
  LockClaimed: {
    lock: "key",
    beneficiary: "key",
    mint: "key",
    amount: "u64",
    released: "u64",
    total: "u64",
  },
  LockClosed: { lock: "key", creator: "key", beneficiary: "key", mint: "key" },
  LockExtended: { lock: "key", oldEndTs: "i64", newEndTs: "i64", lockedSince: "i64" },
  BeneficiaryProposed: { lock: "key", beneficiary: "key", newBeneficiary: "key" },
  BeneficiaryChanged: { lock: "key", oldBeneficiary: "key", newBeneficiary: "key" },
} as const satisfies Record<string, Record<string, FieldType>>;

type FieldValue = { key: PublicKey; u64: bigint; i64: bigint; bool: boolean };
type EventFields = typeof EVENT_FIELDS;
type EventData<N extends keyof EventFields> = {
  -readonly [F in keyof EventFields[N]]: EventFields[N][F] extends FieldType
    ? FieldValue[EventFields[N][F]]
    : never;
};
export type LockerEvent = {
  [N in keyof EventFields]: { name: N; data: EventData<N> };
}[keyof EventFields];

/**
 * Decodes the bytes of one `Program data:` line; null when it is not a deep-locker event. The
 * caller must first check that deep-locker itself wrote the line (see tx-frames.ts).
 */
export function decodeLockerEvent(data: Uint8Array): LockerEvent | null {
  for (const [name, fields] of Object.entries(EVENT_FIELDS)) {
    if (!discriminator("event", name).every((b, i) => data[i] === b)) continue;
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out: Record<string, PublicKey | bigint | boolean> = {};
    let o = 8;
    for (const [field, type] of Object.entries(fields) as [string, FieldType][]) {
      const size = type === "key" ? 32 : type === "bool" ? 1 : 8;
      if (o + size > data.length) return null;
      if (type === "key") out[field] = new PublicKey(data.slice(o, o + 32));
      else if (type === "bool") out[field] = data[o] !== 0;
      else out[field] = type === "u64" ? v.getBigUint64(o, true) : v.getBigInt64(o, true);
      o += size;
    }
    return { name, data: out } as unknown as LockerEvent;
  }
  return null;
}
