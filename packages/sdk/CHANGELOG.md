# Changelog

## 0.2.0: token pairs (multi-quote curves)

For the deep-curve, deep-amm and deep-rewards release that adds token pairs: a token can launch
on an approved quote asset (DEEP first) instead of SOL. SOL curves and every existing call work
as before, with one change to every account list (next paragraph).

Account lists: two required accounts on every event-emitting instruction

- The programs record each event as an event self-CPI as well as a log line, and for that every
  event-emitting instruction ends with two read-only accounts: `event_authority` (the program's
  `["__event_authority"]` PDA) and `program` (the program id), after the instruction's own
  accounts and before any remaining accounts. They are required: without them the instruction
  fails with `AccountNotEnoughKeys` (3005).
- Every function of this SDK that builds such an instruction always includes them. There is
  nothing to switch on.
- Instructions built by 0.1.x do not carry them and are rejected. Upgrade to 0.2.0; if you build
  instructions yourself, append `eventCpiMetas(programId)` (see the IDLs for which instructions
  end with the pair).
- Deprecated, accepted and ignored so existing code compiles: the `cpiEvents` option and
  trailing argument of the functions, `setCpiEventsDefault`, `cpiEventsDefault` (always `true`),
  `cpiEventsFlag` and `eventCpiMetasIf`.

Added

- `QuoteConfig`: `quoteConfigPda(mint)`, `decodeQuoteConfig(data)` (fixed 182-byte layout).
- Admin instructions: `createQuoteConfigIx`, `queueQuoteConfigUpdateIx`,
  `applyQuoteConfigUpdateIx`, `cancelQuoteConfigUpdateIx`; `pendingQuoteConfigPda`,
  `decodePendingQuoteConfig`.
- Token-quoted curve instructions (the SOL `createTokenIx`, `buyIx`, `sellIx` and
  `graduateIxs` are unchanged): `createTokenV2Ix`, `buyV2Ix`, `sellV2Ix`,
  `claimCreatorFeesV2Ix`, `sweepProtocolFeesV2Ix`, `sweepHolderFeesV2Ix`, `sweepQuoteExcessIx`,
  `initReferralQuoteVaultIx`, `claimReferralQuoteIx`.
- Graduation of a token-quoted curve: `fundGraduationIx` / `fundGraduationIxs` (the rent bought
  in SOL through the quote's route pool into `gradRentPda(mint)`), `graduateV2Ix` /
  `graduateV2Ixs`, `sweepGradRentIx`; `QUOTE_GRADUATION_ERRORS` (6049-6052, 6055, 6056),
  `MAX_RENT_SLIPPAGE_BPS` (1,000).
- `decodeBondingCurve(data).quoteMint` / `.rentQuoteSpent` (v4 layout, 236 bytes: `quote_mint`
  at 196, `rent_quote_spent` at 228; v1–v3 read as SOL); `curveQuoteMint`,
  `curveRentQuoteSpent`, `curveQuoteVault`, `feeVaultQuoteAta`.
- Per-mint fee split: `distributeTokenIx(mint)`, `splitterMintPda(mint)`, `decodeSplitterMint`.
- Events decode the appended `quoteMint`; new events `GraduationFunded`, `GradRentSwept`,
  `QuoteExcessSwept`, `TokenRevenueDistributed`.

Changed

- `isGraduationPool` accepts a graduation pool on any approved quote (it ignored non-SOL pools).
- `toPoolSwap` reads a swap's direction from the pool's quote side, not from WSOL.

Event layout (for integrators with their own decoders)

- The upgraded deep-curve appends `quote_mint: Pubkey` (32 bytes) to `TokenCreated`,
  `TradeEvent`, `CurveCompleted`, `CreatorFeesClaimed`, `ProtocolFeesSwept`,
  `HolderFeesSwept`, `Graduated` and `ReferralFee`, on SOL curves too (the default key
  `11111111111111111111111111111111` means SOL). No existing field moves.
- This SDK, including 0.1.3, is length-tolerant: 0.1.3 keeps decoding every event and simply
  does not show `quoteMint`.
- Strict decoders break: Rust `try_from_slice` / `borsh::from_slice` on the old structs, or a
  generated client that rejects trailing bytes, fails on every post-upgrade event. Regenerate
  from the new IDLs (`idl/`) or decode the prefix only.

Unchanged

- Every SOL-curve instruction's name, arguments and own accounts (in the same order), and
  every layout offset. The only change to an existing instruction is the two event accounts
  above.

## 0.1.3

- Integrator-fee helpers.

## 0.1.2

- Events rebuilt from truncated logs, official token constants, wallet-wide rewards types.
