/**
 * The two accounts Anchor's `#[event_cpi]` appends to an instruction: the program's
 * `["__event_authority"]` PDA and the program itself. With them a DEEP program emits every
 * event twice: as the `Program data:` log line, and as a self-CPI whose data the runtime keeps
 * in full (logs are cut at ~10 kB per transaction, docs/KNOWN_ISSUES.md IX-1). The
 * instructions that emit events take them AFTER their own accounts and BEFORE any remaining
 * accounts (a curve trade's referral account, a swap's referral and transfer-hook accounts,
 * `distribute`'s destinations).
 *
 * ALWAYS INCLUDED. The deployed programs require these accounts (an instruction without them
 * fails with Anchor's AccountNotEnoughKeys, 3005, on `event_authority`), so every function for an
 * event-emitting instruction appends them and nothing can turn that off: no option, no process
 * flag, no environment variable. Which instructions take them is read from the IDL (an
 * instruction's account list ends with `event_authority`, `program`); `test/idl-accounts.test.ts`
 * holds every one of them to it. Reading events needs nothing either: the decoders take CPI events
 * whenever a transaction carries them and read the log otherwise (`cpi-events.ts`).
 */
import { Buffer } from "buffer";
import { PublicKey, type AccountMeta } from "@solana/web3.js";

/** Anchor's event-authority seed (the same for every program). */
export const EVENT_AUTHORITY_SEED = "__event_authority";

/** The `["__event_authority"]` PDA of `programId`: the signer of its event self-CPIs. */
export function eventAuthorityPda(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from(EVENT_AUTHORITY_SEED)], programId)[0];
}

/** The two accounts `#[event_cpi]` appends: the event authority and the program, read-only. */
export function eventCpiMetas(programId: PublicKey): AccountMeta[] {
  return [
    { pubkey: eventAuthorityPda(programId), isSigner: false, isWritable: false },
    { pubkey: programId, isSigner: false, isWritable: false },
  ];
}

/**
 * Kept so code written for 0.1.x still compiles. The option does nothing: the event-CPI
 * accounts are always included, whatever is passed.
 */
export interface CpiEventsOption {
  /** @deprecated Ignored: the event-CPI accounts are always included. */
  cpiEvents?: boolean;
}

/**
 * @deprecated Does nothing. The event-CPI accounts are always included; there is no process
 * default to set. Kept so code written for 0.1.x still compiles; remove the call.
 */
export function setCpiEventsDefault(_on: boolean): void {
  // intentionally empty
}

/** @deprecated Always true: the event-CPI accounts are always included. */
export function cpiEventsDefault(): boolean {
  return true;
}

/**
 * @deprecated No function reads a flag any more. Still parses a config value the way it did
 * ("1", "true", "yes" and "on", any case, mean on), for code that calls it.
 */
export function cpiEventsFlag(value: string | boolean | undefined | null): boolean {
  if (typeof value === "boolean") return value;
  if (!value) return false;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

/** @deprecated Use `eventCpiMetas(programId)`; the second argument is ignored. */
export function eventCpiMetasIf(programId: PublicKey, _opt?: boolean): AccountMeta[] {
  return eventCpiMetas(programId);
}
