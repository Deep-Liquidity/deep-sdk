# Changelog

## 0.4.0: the token locker

The deep-curve release that 0.3.0 prepared for is live on mainnet since 2026-12-27: where the 0.3.0
notes below say "the next release", they mean that one.

0.3.0 was never published to npm. 0.4.0 holds everything listed under 0.3.1 and 0.3.0 below. A
minor version: it adds a program and new exports, and takes nothing away from 0.3.1.

Added

- **deep-locker** (`DXm7s11SivWZWULcAP8BaBhYiEYd4gwypxb8xvLr8WJ7`, on mainnet since 2026-12-25, not
  audited): time locks and vesting for tokens and DeepSwap LP tokens. From the index and by path
  (`/locker`, `/locker-stand`, `/locker-history`, `/locker-send`, `/locker-words`,
  `/locker-facts`):
  - `DEEP_LOCKER_PROGRAM_ID`, `lockPda`, `lockVaultPda`, `LOCK_FEE_LAMPORTS`, `LOCKER_ERRORS`.
  - `createLockIx`, `createTimeLockIx`, `claimLockIx`, `closeLockIx`, `finalClaimLockIxs`,
    `extendLockIx`, `proposeLockBeneficiaryIx`, `acceptLockBeneficiaryIx`; `createIxs`,
    `claimIxs`, `quoteCreate`, `quoteClaim`, `quoteLockReceived` (simulate, then sign what was
    shown as the least that must arrive).
  - `decodeLock`, `decodeLockerEvent`, `lockVestedAmount`, `lockClaimable`, `lockRisks`,
    `lockRefusal`, `lockStanding`, `lockedBps`, `locksIn`, `lockActs`.
  - The words DEEP's own screens and bots use for a lock (`locker-words`, `locker-facts`).
- `sendSigned(connection, raw, options)`: broadcast a signed transaction and always get its
  signature, also when the RPC's answer is lost. It throws only when the node tested the transaction
  and refused it, so a trade that did go out is never taken for one that did not. `signatureOf` and
  `refusedBeforeSend` are the parts of it.
- `confirmByPolling`: `stopped` ends the wait with `ConfirmStoppedError`, `onContact` tells when the
  network stops answering, `maxOutageMs: Infinity` never gives up. A transaction the network has seen
  but not confirmed yet is no longer reported as expired.
- `@deepliquidity/shared-types` 0.4.0 adds the shapes of the DEEP API's lock answers (`LockSummary`,
  `LockPage`, `LockEvent`, `LockHistory`, `LockOne`, `MintLockStanding`, `LockStandings`,
  `LockFilter`, `LockSort`) and of Calls on DEEP Social (`Call`, `CallResult`, `CallPage`,
  `CallFeed`, `CallHorizon`, `CallBoard`, `CallBoards`, `CallEligibility`, `CallCreate`,
  `CallRealtimeEvent`, `CallNotice`).
- The README names all four program ids and the three IDL files.

Not in this version: an IDL file for deep-locker. The functions above are pinned to the program's
account structs by its own test vectors.

## 0.3.1: public instruction set only

Everything in 0.3.0 below, plus one change. 0.3.0 was not published: go from 0.2.0 straight to 0.3.1.

- Internal fee-accounting helpers are no longer part of the public package: the instructions,
  account decoders, events and maths that only DEEP's own fee keeper and admin use. Trading,
  launching, liquidity, rewards and referrals are unchanged.
- Still there, now from their own module: `feeVaultPda`, `feeVaultWsolAta`, `feeVaultTokenAta`,
  `quoteConfigPda`, `DEEP_FEE_VAULT`, `DEEP_FEE_VAULT_WSOL`, and the launch and fee error codes
  (`DEEP_CURVE_ERR_*`, `DEEP_AMM_ERR_*`, `DEEP_AMM_PROTOCOL_FEE_RATE_V1`).
- `decodeFeeEvent` / `parseFeeEventsFromLogs` return `LaunchFeeCharged`, `ProtocolFeesSwept`,
  `HolderFeesSwept` and `VaultTokensWithdrawn`.
- The three IDL files list the public instruction set, with the accounts, events, types and
  errors it uses.
- `@deepliquidity/shared-types`: the fee vault status type is named `FeeVaultStatus`.
- `@deepliquidity/curve-math`: curve, DeepSwap and start-value maths only.

## 0.3.0: ready for the next deep-curve release (not published; part of 0.3.1 and 0.4.0)

Works with the programs live today and with the next deep-curve release. Install it before that
release.

What stops with 0.2.0 when the release is live (custom program error numbers):

| With 0.2.0                                                            | Then                          |
| --------------------------------------------------------------------- | ----------------------------- |
| `createTokenV2Ix` (a launch on a token pair)                          | `RouteAccountsMissing` (6067) |
| `fundGraduationIx` / `fundGraduationIxs` (graduation of such a curve) | `RouteAccountsMissing` (6067) |
| SOL launches; every buy, sell, swap and claim; reading any account    | no change                     |

To update

- **Breaking for launches on a token pair:** `createTokenV2Ix` needs `solRoutePool`
  (`decodeQuoteConfig(data).solRoutePool`) and appends that pool and its observation account. The
  next release prices a new curve's start with that pool's average. The program live today ignores
  both accounts. `createTokenIx` (SOL) does not change.
- Such a launch can then also fail with `NoTwap` (6049: the pool needs two swaps at least 900 s
  apart in the last hour), `StaleRoutePool` (6056: no swap in the last hour) or
  `StartValueOutOfBand` (6066: more than 2x away from the QuoteConfig's reference).
  `launchStartValue` returns the start a launch would get now, or that reason
  (`START_VALUE_ERRORS`). The start moves with the pool: give a first buy in the same transaction
  its own `minOut` tolerance.
- `fundGraduationIx` appends the Config: the next release refuses a route pool whose average is more
  than 2x away from the QuoteConfig's reference (`RentPriceOutOfBand`, 6068). No change in how you
  call it.
- `@deepliquidity/shared-types` holds the public API's types only. Types of DEEP's own console and server
  checks are gone (`Admin*`, `RevenueDistribution`, `OfficialToken`, `LegalSignoff`, `stocksGate`
  and a few more).

Added

- `DEEP_QUOTE_MINTS` / `ALL_QUOTE_MINTS` list ZEC bridged to Solana
  (`A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS`, 8 decimals), so readers recognise its pools.
- `decodeObservationState`, `programTwap`, `programTwapX32`; in `@deepliquidity/curve-math`:
  `quoteStartValue`, `startValueInBand`, `START_VALUE_BAND`.
- `routedTradeIxs`, `quoteRoutedTrade` and the functions around them: buy or sell a token-pair coin
  with SOL in one transaction, through the pair's own SOL pool.
- `checkSignedTx` / `snapshotTx`: check that a wallet returned the transaction you gave it, apart
  from the priority-fee instructions wallets add.
- `MAX_SUPPORTED_TX_VERSION`: pass it to `getTransaction`, so version 1 transactions are read too.
- `formatUnits(amount, decimals, maxFraction)`: base units as text, integer math only; a non-zero
  amount never reads as 0.
- Reads and instructions for a token-pair curve that cannot go on (`shortMarkPda`, `curvePool`,
  `markCurveShortIx`, `windDownCurveIx`, `exitCurveIx`, …) and their events. They belong to the
  next release and to tokenized stocks as a pair, which are not live.
- `createQuoteConfigIx`, `queueQuoteConfigUpdateIx` and `applyQuoteConfigUpdateIx` append deep-amm's
  allow entry of the mint; `createTokenV2Ix` and `graduateV2Ix` do so for every Token-2022 quote.
- `windDownReadyAt` also needs the mark's `kind`: a shortage keeps the class it was marked with.
  `exitCurveIx`'s `userQuote` may be another wallet's account (`InvalidExitAccount`, 6069).
- `examples/create-token.ts`: a launch on SOL or on a pair token, simulated on mainnet.
- The IDLs are those of the next release. Every instruction, account and event of the programs live
  today is in them unchanged, apart from the extra accounts above.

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
- Events decode the appended `quoteMint`; new events `GraduationFunded`, `GradRentSwept`,
  `QuoteExcessSwept`.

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
