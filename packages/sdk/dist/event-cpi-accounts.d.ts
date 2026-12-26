import { PublicKey, type AccountMeta } from "@solana/web3.js";
/** Anchor's event-authority seed (the same for every program). */
export declare const EVENT_AUTHORITY_SEED = "__event_authority";
/** The `["__event_authority"]` PDA of `programId`: the signer of its event self-CPIs. */
export declare function eventAuthorityPda(programId: PublicKey): PublicKey;
/** The two accounts `#[event_cpi]` appends: the event authority and the program, read-only. */
export declare function eventCpiMetas(programId: PublicKey): AccountMeta[];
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
export declare function setCpiEventsDefault(_on: boolean): void;
/** @deprecated Always true: the event-CPI accounts are always included. */
export declare function cpiEventsDefault(): boolean;
/**
 * @deprecated No function reads a flag any more. Still parses a config value the way it did
 * ("1", "true", "yes" and "on", any case, mean on), for code that calls it.
 */
export declare function cpiEventsFlag(value: string | boolean | undefined | null): boolean;
/** @deprecated Use `eventCpiMetas(programId)`; the second argument is ignored. */
export declare function eventCpiMetasIf(programId: PublicKey, _opt?: boolean): AccountMeta[];
