/**
 * The instructions of a lock and of a claim, for the web app and the phone app. A token's transfer hook is looked up here, right
 * before the wallet opens: its issuer can switch one on or change it long after a lock was made,
 * so nothing a page read earlier may decide which accounts the transfer needs.
 *
 * Both are simulated first (`quoteCreate`, `quoteClaim`). The page shows what would arrive, and the
 * amount it showed is what gets signed as the least that must arrive.
 */
import {
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import {
  PublicKey,
  type AccountMeta,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js";
import { lockNow, type LockView } from "./locker-words.js";
import { resolveTransferHookAccounts, type HookTransfer } from "./transfer-hook.js";
import {
  claimLockIx,
  ACCEPT_NOTHING,
  claimLockTransfer,
  createLockIx,
  createLockTransfer,
  createTimeLockIx,
  finalClaimLockIxs,
  lockPda,
  lockVaultPda,
  quoteLockReceived,
  type CreateLockArgs,
  type LockQuote,
  type LockSchedule,
} from "./locker.js";

/** Everything on one date, or released over time. */
export type LockKind = "date" | "vesting";

/** The least that must arrive. */
export type Minimum = bigint | typeof ACCEPT_NOTHING;

/** Close in the same transaction as the last claim only once the cluster is surely past the end. */
const CLOSE_MARGIN = 20n;

/** What the mint's hook needs now. Only Token-2022 mints can have one. */
async function hookAccounts(
  connection: Connection,
  tokenProgram: PublicKey,
  transfer: HookTransfer,
): Promise<AccountMeta[]> {
  if (!tokenProgram.equals(TOKEN_2022_PROGRAM_ID)) return [];
  try {
    return await resolveTransferHookAccounts(connection, [transfer], "confirmed");
  } catch (e) {
    console.error("[locker] transfer hook accounts", e);
    throw new Error(
      "This token's issuer runs a program on every transfer, and what it needs could not be read. Nothing was sent. Try again in a moment.",
      { cause: e },
    );
  }
}

export type CreateArgs = Omit<
  CreateLockArgs,
  keyof LockSchedule | "hookAccounts" | "tokenProgram"
> & { tokenProgram: PublicKey };

export async function createIxs(
  connection: Connection,
  args: CreateArgs,
  kind: LockKind,
  s: LockSchedule,
  now: bigint,
): Promise<TransactionInstruction[]> {
  const a = {
    ...args,
    hookAccounts: await hookAccounts(
      connection,
      args.tokenProgram,
      createLockTransfer({ ...args, endTs: s.endTs }),
    ),
  };
  return [
    kind === "date"
      ? createTimeLockIx({ ...a, now, unlockTs: s.endTs })
      : createLockIx({ ...a, ...s }),
  ];
}

/** What would leave the creator's account and what would arrive in the lock. Throws if it fails. */
export async function quoteCreate(
  connection: Connection,
  args: Omit<CreateArgs, "minReceived">,
  kind: LockKind,
  s: LockSchedule,
  now: bigint,
): Promise<LockQuote> {
  const ixs = await createIxs(connection, { ...args, minReceived: 0n }, kind, s, now);
  const vault = lockVaultPda(lockPda(args.creator, args.lockId, s.endTs));
  return quoteLockReceived(connection, args.creator, ixs, args.creatorToken, vault);
}

/** The receiver's own token account, where a claim is paid. */
const claimTarget = (l: LockView) =>
  getAssociatedTokenAddressSync(l.mint, l.beneficiary, true, l.tokenProgram);

/** What a claim would take out of the lock and what would arrive. Throws if it fails. */
export async function quoteClaim(
  connection: Connection,
  lock: LockView,
  now: bigint,
): Promise<LockQuote> {
  const ixs = await claimIxs(connection, lock, now, ACCEPT_NOTHING);
  const vault = lockVaultPda(new PublicKey(lock.address));
  return quoteLockReceived(connection, lock.beneficiary, ixs, vault, claimTarget(lock));
}

/** Pays into the receiver's own token account (made if missing); after the end it also closes. */
export async function claimIxs(
  connection: Connection,
  lock: LockView,
  now: bigint,
  minReceived: Minimum,
): Promise<TransactionInstruction[]> {
  const ref = { ...lock, address: new PublicKey(lock.address) };
  const owner = lock.beneficiary;
  const to = claimTarget(lock);
  const hook = await hookAccounts(
    connection,
    lock.tokenProgram,
    claimLockTransfer(ref, to, lockNow(lock, now).claimable),
  );
  return [
    createAssociatedTokenAccountIdempotentInstruction(
      owner,
      to,
      owner,
      lock.mint,
      lock.tokenProgram,
    ),
    ...(now >= lock.endTs + CLOSE_MARGIN
      ? finalClaimLockIxs(ref, to, minReceived, undefined, hook)
      : [claimLockIx(ref, to, minReceived, undefined, hook)]),
  ];
}

/**
 * The least that must arrive, as signed with a claim: what the quote showed. When nothing would
 * arrive, only someone who ticked the box for that may sign; null until then.
 */
export function claimMinimum(q: LockQuote, agreedToNothing: boolean): Minimum | null {
  if (q.received > 0n) return q.received;
  return agreedToNothing ? ACCEPT_NOTHING : null;
}
