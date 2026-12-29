# Integrating DEEP (trading terminals, aggregators, indexers)

Everything a terminal, aggregator, screener or indexer needs to support DEEP's launchpad
(**deep-curve**) and DEX (**DeepSwap**, the **deep-amm** program) without asking us: addresses,
byte layouts, events, the exact fee maths, errors, compute budgets, runnable examples and the
public HTTP API.

> **Status.** deep-curve, deep-amm (DeepSwap) and deep-rewards (Holder Rewards) are **live on
> Solana mainnet since 2026-10-08**, with the **DEEP V1 fee model** (per-side DEEP fees, a
> reward model and rate chosen per token and per pool). Every mainnet pool is V1. Not audited.
> Compute units and example results were measured before the mainnet launch with the same
> instruction logic (sections 10 and 11).
>
> The token locker (deep-locker, `DXm7s11SivWZWULcAP8BaBhYiEYd4gwypxb8xvLr8WJ7`) is on mainnet since
> 2026-12-25, not audited. This guide does not cover it yet: its functions are in `@deepliquidity/sdk` 0.4.0
> (the package README, "Token locker").

Where the numbers come from: program ids, PDAs and decoders from `@deepliquidity/sdk`; byte layouts,
instruction account lists and error codes generated from the IDLs of all three programs; fee
maths from `@deepliquidity/curve-math`, which mirrors the programs; configuration values from the mainnet
accounts at initialisation (read the accounts for the current ones).

## 1. Packages, IDLs and API

| What                   | Where                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------- |
| TypeScript SDK         | `@deepliquidity/sdk` (PDAs, instructions, account + event decoders, quotes)                                                  |
| Curve maths            | `@deepliquidity/curve-math` (BigInt, bit-for-bit with the Rust program)                                                      |
| API types              | `@deepliquidity/shared-types`                                                                                                |
| Anchor IDLs (spec 0.1) | `idl/deep_curve.json`, `idl/deep_amm.json`, `idl/deep_rewards.json`; in the npm package `<sdk>/idl/deep_curve.json` |
| HTTP API               | `https://api.deepliquidity.fun/v1/…`, OpenAPI 3.1 at `GET /v1/openapi.json`                                         |

The packages are on npm: `npm install @deepliquidity/sdk @deepliquidity/curve-math` (and
`@deepliquidity/shared-types` for the API types).

### Social and seasons endpoints (public reads, 2026-10-22)

The weekly seasons, share cards and pages, community previews and invite counters are public
reads: no key, no sign-in, except where a line says so. Every figure is the chain or DEEP's
indexer; a card is drawn only from facts the chain confirms. The same list is on the docs host under
Developers ("Social & seasons API") and, for the main API, in `GET /v1/openapi.json`. No admin
route is public.

**Main API** (`https://api.deepliquidity.fun`):

| Route                                   | Answer                                                                    |
| --------------------------------------- | ------------------------------------------------------------------------- |
| `GET /v1/seasons`                       | Weekly seasons: the current one and every past one                        |
| `GET /v1/seasons/:id/traders`           | Season board: traders by realized result (`:id` is a Monday or `current`) |
| `GET /v1/seasons/:id/creators`          | Season board: creators by graduations                                     |
| `GET /v1/seasons/:id/wallets/:wallet`   | One wallet's place on a season's boards                                   |
| `GET /v1/traders/:wallet/week`          | My week: a wallet's realized result in a season, by UTC day               |
| `GET /v1/cards/trade/:file`             | Share card of one trade (`<signature>.png`)                               |
| `GET /v1/cards/token/:file`             | Share card of a token (`<mint>.png`)                                      |
| `GET /v1/cards/week/:file`              | My week card (`<wallet>.png`): a season's realized result by day          |
| `GET /v1/cards/season/:id/:board/:file` | Season rank card (`<wallet>.png`): a wallet's place on a season board     |
| `GET /v1/share/t/:signature`            | Share page of a verified trade (Open Graph), then the token's page        |
| `GET /v1/share/token/:mint`             | Share page of a token (Open Graph), for link-preview bots                 |
| `GET /v1/share/c/:mint`                 | Share page of a token's public community preview (chat, voice, chart)     |
| `GET /v1/share/week/:wallet`            | Share page of a My week card, then the sharer's profile (`?ref=`)         |
| `GET /v1/share/season/:id`              | Share page of a season (with `?wallet&board`: that wallet's rank card)    |

**DEEP Social** (`https://social.deepliquidity.fun`, mainnet only):

| Route                                | Answer                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------- |
| `GET /v1/auth/providers`             | The sign-in methods this server has configured; the wallet always works |
| `GET /v1/profiles/:handle/referrals` | Public invite counter ("Invited N")                                     |
| `GET /v1/me/suggestions`             | Top traders and creators to follow (30-day boards); signed in           |
| `GET /v1/voice/live`                 | Voice rooms live now                                                    |
| `GET /v1/tokens/:mint/preview`       | A token's community, read-only, no sign-in                              |
| `GET /v1/seasons/:id/referrers`      | The season's referrers board (bragging rights only)                     |
| `GET /v1/share/u/:handle`            | Open Graph page of a profile for link-preview bots                      |

There is no on-chain Anchor IDL account for either program; the repository files are the
source. They are checked against live on-chain accounts: every account of every IDL type has
the IDL's size and decodes to the same values with the IDL layout and with the SDK, and the same
holds for the events in recent transactions.

## 2. Addresses (mainnet-beta)

| Account                                 | Address                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| deep-curve program                      | `7czURwVLkQpcF1HVhhZU5GGzvPA8YniogZY1BhZHCDtA`                                               |
| deep-amm (DeepSwap) program             | `HCrCy6bzHhZ1b6bXwQAucEFkKXyzYMh3hgAR8UPrYSEP`                                               |
| deep-rewards program (Holder Rewards)   | `4z2KpxUcdNFXFpzxKtcmTv6aDMqE4CMLCdbYExLYeDE2`                                               |
| deep-curve Config (`["config"]`)        | `66TKkpLt9XJxALWGkR5vE7z1nAWVFiwtLGZhg79HPn62`                                               |
| deep-curve Treasury (`["treasury"]`)    | `GqxLdYqarHucFdko8GGGBESNzdWzFGSe76ympb6Le6Kh`                                               |
| deep-curve PendingConfig                | `2pUiest4kgcheWQsD8w8r5H8wJDSZrfwWPBQF9carmBR` (exists only while a config change is queued) |
| DEEP fee vault (`["fee_vault"]`, V1)    | `8a2XakVBzdMRJ6gMY6u8mvebzJGgbmG6nVBVPB8uwBVZ`                                               |
| fee vault WSOL ATA (create-pool fee)    | `EcnANJ5kYr7a8LpiH4ETkSGD3r7SDdicUn9ttf5MWCir`                                               |
| DeepSwap AmmConfig (V1, #0)             | `8UY49GiUH4jR9RkUYTCHPpuKu5WQsFaf6KCTeUxQojoS`                                               |
| deep-rewards RewardsConfig              | `DikxkBAbVjkB3oT4Qhr7RjUFRXNDmVspXUXivY2etSer`                                               |
| deep-amm vault/LP authority             | `9Ed3EyFMgN3q2SbAJPcPNp6aDacgRGF5RyFT7smVSn8o`                                               |
| Pyth SOL/USD PriceUpdateV2 (launch fee) | `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`                                               |
| Pyth receiver program (its owner)       | `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`                                                |
| Metaplex Token Metadata                 | `metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s`                                                |

The SDK exports these as `DEEP_CURVE_PROGRAM_ID`, `DEEP_AMM_PROGRAM_ID`, `configPda()`,
`treasuryPda()`, `pendingConfigPda()`, `cpmmAuthority(DEEP_AMM_PROGRAM_ID)`,
`PYTH_SOL_USD_PRICE_UPDATE`, `PYTH_RECEIVER_PROGRAM_ID`, `TOKEN_METADATA_PROGRAM_ID` and
`rewardsConfigPda()`. Mainnet started at V1, so its only AmmConfig is the V1 config #0. The
graduation AmmConfig is read from `Config.raydium_amm_config`, never hard-coded.

## 3. PDAs and seeds

| Account                            | Program    | Seeds                                                       | SDK                                |
| ---------------------------------- | ---------- | ----------------------------------------------------------- | ---------------------------------- |
| Config                             | deep-curve | `"config"`                                                  | `configPda()`                      |
| Treasury                           | deep-curve | `"treasury"`                                                | `treasuryPda()`                    |
| PendingConfig                      | deep-curve | `"pending_config"`                                          | `pendingConfigPda()`               |
| fee vault (V1)                     | deep-curve | `"fee_vault"`                                               | `feeVaultPda()`                    |
| BondingCurve                       | deep-curve | `"curve"`, mint                                             | `curvePda(mint)`                   |
| curve vault (token account)        | ATA        | ATA(mint, owner = BondingCurve PDA)                         | `vaultAddress(mint)`               |
| graduation pool (PoolState)        | deep-curve | `"raydium_pool"`, mint                                      | `graduationPoolPda(mint)`          |
| graduation payer                   | deep-curve | `"pool_creator"`                                            | `graduationPayerPda()`             |
| Metaplex metadata                  | Metaplex   | `"metadata"`, metadata program id, mint                     | `metadataPda(mint)`                |
| AmmConfig                          | deep-amm   | `"amm_config"`, index as **u16 big-endian**                 | `deepAmmConfigPda(index)`          |
| vault + LP mint authority          | deep-amm   | `"vault_and_lp_mint_auth_seed"`                             | `cpmmAuthority(programId)`         |
| pool (permissionless `initialize`) | deep-amm   | `"pool"`, amm_config, mint0, mint1 (mint0 < mint1 bytewise) | `cpmmPoolPda(…)`                   |
| pool vault                         | deep-amm   | `"pool_vault"`, pool, mint                                  | `cpmmVault(programId, pool, mint)` |
| LP mint                            | deep-amm   | `"pool_lp_mint"`, pool                                      | `cpmmLpMint(programId, pool)`      |
| observation                        | deep-amm   | `"observation"`, pool                                       | `cpmmObservation(programId, pool)` |
| Permission                         | deep-amm   | `"permission"`, authority                                   | `deepAmmPermissionPda(authority)`  |
| CreatorFeeShare                    | deep-amm   | `"creator_fee_share"`, creator, amm_config                  | `deepAmmCreatorFeeSharePda(…)`     |

A **graduation pool is not at the cp-swap pool PDA**: deep-curve creates it at its own PDA
`["raydium_pool", mint]` (so nobody can pre-create it to grief graduation). Use
`graduationPoolPda(mint)` or `BondingCurve.pool`, and `isGraduationPool(pool, mint0, mint1)` to
tell the token's official pool from any other pool someone opens for the same pair with
`initialize` (anyone can, at any price).

## 4. Account layouts

These tables follow the IDLs published in `@deepliquidity/sdk` (`idl/`).

All offsets include the 8-byte Anchor discriminator (`sha256("account:<Name>")[0..8]`). Integers
are little-endian; `pubkey` is 32 bytes. deep-amm's PoolState is `repr(C, packed)` (zero-copy),
the others are borsh; both lay fields out back to back. Decoders: `decodeConfig`,
`decodeBondingCurve`, `decodePendingConfig`, `decodeCpmmPoolState`, `decodeCpmmAmmConfig`.
The sizes below are the DEEP V1 layouts: Config 221 bytes (`CONFIG_SIZE`), BondingCurve 196 (`BONDING_CURVE_SIZE`),
PendingConfig 173 (`PENDING_CONFIG_SIZE`). The decoders also accept the earlier sizes (Config
213 / 215, BondingCurve 177 / 185, PendingConfig 165 / 167) and then report the sell rate equal
to the buy rate and no reward model. PoolState (637) and AmmConfig (236) did not change size:
the V1 fields were carved from padding and read as zero (legacy) on older accounts.

**Multi-quote curves (token pairs).** A curve quoted in an approved
SPL token (DEEP first) is a 236-byte BondingCurve: the 196-byte layout below, then
`quote_mint: pubkey` at 196 and `rent_quote_spent: u64` at 228 (raw fields after the Anchor
struct). A 196-byte curve is quoted in native SOL. For a token-quoted curve every `*_sol_*` field
and every amount in its events is in the quote's base units, its quote sits in `ATA(quote_mint,
curve)`, and it trades only through `buy_v2` / `sell_v2` (the SOL instructions return
`WrongQuote`, and vice versa). Events gained a trailing `quote_mint` (`Pubkey::default()` = SOL).
Approved quotes have a `QuoteConfig` at `["quote_config", quote_mint]` (182 bytes, layout under
"Token pairs" below). SDK: `decodeBondingCurve(...).quoteMint`, `decodeQuoteConfig`,
`buyV2Ix` / `sellV2Ix`.

### Config (deep_curve, 221 bytes)

Discriminator `[155, 12, 170, 224, 30, 250, 204, 130]`.

| offset | field                   | type    |
| -----: | ----------------------- | ------- |
|      0 | discriminator           | [u8; 8] |
|      8 | `admin`                 | pubkey  |
|     40 | `pending_admin`         | pubkey  |
|     72 | `fee_recipient`         | pubkey  |
|    104 | `migration_authority`   | pubkey  |
|    136 | `protocol_fee_bps`      | u16     |
|    138 | `creator_fee_bps`       | u16     |
|    140 | `migration_fee_bps`     | u16     |
|    142 | `initial_virtual_sol`   | u64     |
|    150 | `initial_virtual_token` | u64     |
|    158 | `curve_supply`          | u64     |
|    166 | `token_total_supply`    | u64     |
|    174 | `decimals`              | u8      |
|    175 | `paused`                | bool    |
|    176 | `bump`                  | u8      |
|    177 | `raydium_amm_config`    | pubkey  |
|    209 | `timelock_seconds`      | u32     |
|    213 | `launch_fee_usd_cents`  | u16     |
|    215 | `sell_protocol_fee_bps` | u16     |
|    217 | `max_reward_bps`        | u16     |
|    219 | `referral_share_bps`    | u16     |

### BondingCurve (deep_curve, 196 bytes)

Discriminator `[23, 183, 248, 55, 96, 216, 172, 96]`.

| offset | field                     | type    |
| -----: | ------------------------- | ------- |
|      0 | discriminator             | [u8; 8] |
|      8 | `mint`                    | pubkey  |
|     40 | `creator`                 | pubkey  |
|     72 | `virtual_sol_reserves`    | u64     |
|     80 | `virtual_token_reserves`  | u64     |
|     88 | `real_sol_reserves`       | u64     |
|     96 | `real_token_reserves`     | u64     |
|    104 | `curve_supply`            | u64     |
|    112 | `token_total_supply`      | u64     |
|    120 | `protocol_fee_bps`        | u16     |
|    122 | `creator_fee_bps`         | u16     |
|    124 | `migration_fee_bps`       | u16     |
|    126 | `creator_fees_unclaimed`  | u64     |
|    134 | `complete`                | bool    |
|    135 | `graduated`               | bool    |
|    136 | `created_at`              | i64     |
|    144 | `bump`                    | u8      |
|    145 | `pool`                    | pubkey  |
|    177 | `protocol_fees_unclaimed` | u64     |
|    185 | `sell_protocol_fee_bps`   | u16     |
|    187 | `reward_model`            | u8      |
|    188 | `holder_fees_unclaimed`   | u64     |

A token-quoted (v4, 236-byte) curve continues with two raw fields that are not in the IDL type:

| offset | field              | type   |
| -----: | ------------------ | ------ |
|    196 | `quote_mint`       | pubkey |
|    228 | `rent_quote_spent` | u64    |

### PendingConfig (deep_curve, 173 bytes)

Discriminator `[109, 48, 178, 191, 125, 67, 26, 70]`.

| offset | field                          | type    |
| -----: | ------------------------------ | ------- |
|      0 | discriminator                  | [u8; 8] |
|      8 | `active`                       | bool    |
|      9 | `eta`                          | i64     |
|     17 | `queued_at`                    | i64     |
|     25 | `params.fee_recipient`         | pubkey  |
|     57 | `params.migration_authority`   | pubkey  |
|     89 | `params.protocol_fee_bps`      | u16     |
|     91 | `params.creator_fee_bps`       | u16     |
|     93 | `params.migration_fee_bps`     | u16     |
|     95 | `params.initial_virtual_sol`   | u64     |
|    103 | `params.initial_virtual_token` | u64     |
|    111 | `params.curve_supply`          | u64     |
|    119 | `params.token_total_supply`    | u64     |
|    127 | `params.decimals`              | u8      |
|    128 | `params.raydium_amm_config`    | pubkey  |
|    160 | `params.timelock_seconds`      | u32     |
|    164 | `params.launch_fee_usd_cents`  | u16     |
|    166 | `params.sell_protocol_fee_bps` | u16     |
|    168 | `params.max_reward_bps`        | u16     |
|    170 | `params.referral_share_bps`    | u16     |
|    172 | `bump`                         | u8      |

### Treasury (deep_curve, 9 bytes)

Discriminator `[238, 239, 123, 238, 89, 1, 168, 253]`.

| offset | field         | type    |
| -----: | ------------- | ------- |
|      0 | discriminator | [u8; 8] |
|      8 | `bump`        | u8      |

### PendingQuoteConfig (deep_curve, 102 bytes; multi-quote upgrade)

Discriminator `[117, 134, 208, 165, 63, 9, 146, 25]`.

| offset | field                          | type    |
| -----: | ------------------------------ | ------- |
|      0 | discriminator                  | [u8; 8] |
|      8 | `active`                       | bool    |
|      9 | `eta`                          | i64     |
|     17 | `queued_at`                    | i64     |
|     25 | `quote_mint`                   | pubkey  |
|     57 | `params.launches_enabled`      | bool    |
|     58 | `params.initial_virtual_quote` | u64     |
|     66 | `params.sol_route_pool`        | pubkey  |
|     98 | `params.max_rent_slippage_bps` | u16     |
|    100 | `params.issuer_controlled_ok`  | u8      |
|    101 | `bump`                         | u8      |

### PoolState (deep_amm, 637 bytes)

Discriminator `[247, 237, 227, 245, 215, 195, 222, 70]`.

| offset | field                   | type    |
| -----: | ----------------------- | ------- |
|      0 | discriminator           | [u8; 8] |
|      8 | `amm_config`            | pubkey  |
|     40 | `pool_creator`          | pubkey  |
|     72 | `token_0_vault`         | pubkey  |
|    104 | `token_1_vault`         | pubkey  |
|    136 | `lp_mint`               | pubkey  |
|    168 | `token_0_mint`          | pubkey  |
|    200 | `token_1_mint`          | pubkey  |
|    232 | `token_0_program`       | pubkey  |
|    264 | `token_1_program`       | pubkey  |
|    296 | `observation_key`       | pubkey  |
|    328 | `auth_bump`             | u8      |
|    329 | `status`                | u8      |
|    330 | `lp_mint_decimals`      | u8      |
|    331 | `mint_0_decimals`       | u8      |
|    332 | `mint_1_decimals`       | u8      |
|    333 | `lp_supply`             | u64     |
|    341 | `protocol_fees_token_0` | u64     |
|    349 | `protocol_fees_token_1` | u64     |
|    357 | `fund_fees_token_0`     | u64     |
|    365 | `fund_fees_token_1`     | u64     |
|    373 | `open_time`             | u64     |
|    381 | `recent_epoch`          | u64     |
|    389 | `creator_fee_on`        | u8      |
|    390 | `enable_creator_fee`    | bool    |
|    397 | `creator_fees_token_0`  | u64     |
|    405 | `creator_fees_token_1`  | u64     |
|    413 | `fee_model`             | u8      |
|    414 | `reward_model`          | u8      |
|    421 | `reward_rate_snapshot`  | u64     |

220 bytes of `padding*` fields are not shown.

### AmmConfig (deep_amm, 236 bytes)

Discriminator `[218, 244, 33, 104, 203, 203, 43, 111]`.

| offset | field                    | type    |
| -----: | ------------------------ | ------- |
|      0 | discriminator            | [u8; 8] |
|      8 | `bump`                   | u8      |
|      9 | `disable_create_pool`    | bool    |
|     10 | `index`                  | u16     |
|     12 | `trade_fee_rate`         | u64     |
|     20 | `protocol_fee_rate`      | u64     |
|     28 | `fund_fee_rate`          | u64     |
|     36 | `create_pool_fee`        | u64     |
|     44 | `protocol_owner`         | pubkey  |
|     76 | `fund_owner`             | pubkey  |
|    108 | `creator_fee_rate`       | u64     |
|    116 | `creator_fee_share_rate` | u64     |
|    124 | `fee_model`              | u8      |
|    132 | `buy_lp_fee_rate`        | u64     |
|    140 | `buy_protocol_fee_rate`  | u64     |
|    148 | `sell_lp_fee_rate`       | u64     |
|    156 | `sell_protocol_fee_rate` | u64     |
|    164 | `max_reward_rate`        | u64     |

71 bytes of `padding*` fields are not shown.

Notes:

- `BondingCurve.complete` (offset 134) becomes true in the trade that sells the last curve token;
  `graduated` (135) and `pool` (145) are set by `graduate`. Fees are fixed per curve at
  launch: read the curve's fee fields, not the Config's. `protocol_fee_bps` is DEEP's rate on
  buys, `sell_protocol_fee_bps` on sells, `creator_fee_bps` the token's own reward rate (0 for
  Standard) and `reward_model` who receives it (0 Standard, 1 Creator, 2 Holder);
  `curveFees(decodeBondingCurve(data))` returns all four.
- V1 `PoolState`: `fee_model` 1, `reward_model`, `reward_rate_snapshot` (the pool's own rate,
  per 1e6) and `pool_creator`, the only address the reward part is paid to (the creator, or the
  token's holder vault). `creator_fee_on` names the QUOTE side of a V1 pool (1 token0,
  2 token1). V1 `AmmConfig`: `fee_model` 1, `buy_lp_fee_rate`, `buy_protocol_fee_rate`,
  `sell_lp_fee_rate`, `sell_protocol_fee_rate`, `max_reward_rate`; its legacy fields mirror the
  buy side. `cpmmPoolFeeRates(config, pool)` returns what each side pays for either model.
- Curve progress = `(curve_supply − real_token_reserves) / curve_supply` (`depthBps(state)`).
- Spot price (lamports per base unit) = `virtual_sol_reserves / virtual_token_reserves`;
  value at launch supply = `virtual_sol_reserves × token_total_supply / virtual_token_reserves`
  (`marketCapLamports`). That is a valuation at the marginal price, not liquidity.
  `token_total_supply` is what was minted at launch and never changes; holders can
  burn tokens, so DEEP's market cap uses the mint's supply on chain now (`Mint.supply`; the
  API's `TokenSummary.currentSupply`, read every ~2 minutes, and `supplyNow(t)` in
  `@deepliquidity/shared-types`): price × supply now, with the pool's reserves once graduated. Curve
  progress and graduation are program logic and do not depend on it.
- `PoolState.status`: bit 0 deposit disabled, bit 1 withdraw disabled, bit 2 swap disabled.
  `creator_fee_on`: 0 both / 1 token0 only / 2 token1 only. Tradable reserves are the vault
  balances minus `protocol_fees_token_*`, `fund_fees_token_*` and `creator_fees_token_*`
  (`cpmmReserves`).
- Every launch is a legacy SPL Token mint (`Tokenkeg…`) with Metaplex metadata created
  immutable, mint authority revoked in `create_token` and no freeze authority. Decimals, supply
  and curve supply come from the Config at launch (mainnet at initialisation: 6 decimals,
  1,000,000,000,000,000 base units, 800,000,000,000,000 on the curve).

### RewardsConfig (deep_rewards, 390 bytes)

deep-rewards' one config account (`rewardsConfigPda()`, decoder `decodeRewardsConfig`). `root_delay_seconds` is how long a published Holder Rewards root waits before anyone can claim against it (at least 43 200 s = 12 h on chain; 86 400 s = 24 h on mainnet). `guardian` is a veto-only key: it may sign `veto_root` and `set_paused` and nothing else; the zero key means none is set.

Discriminator `[27, 65, 81, 182, 166, 101, 190, 207]`.

| offset | field                    | type        |
| -----: | ------------------------ | ----------- |
|      0 | discriminator            | [u8; 8]     |
|      8 | `version`                | u8          |
|      9 | `bump`                   | u8          |
|     10 | `admin`                  | pubkey      |
|     42 | `pending_admin`          | pubkey      |
|     74 | `root_authority`         | pubkey      |
|    106 | `payout_mode`            | u8          |
|    107 | `paused`                 | bool        |
|    108 | `root_delay_seconds`     | u32         |
|    112 | `max_proof_len`          | u8          |
|    113 | `push_min_usd_micros`    | u64         |
|    121 | `min_holding_usd_micros` | u64         |
|    129 | `max_price_age_seconds`  | u32         |
|    133 | `sol_usd_price_update`   | pubkey      |
|    165 | `stable_count`           | u8          |
|    166 | `stable_mints`           | [pubkey; 4] |
|    294 | `stray_recipient`        | pubkey      |
|    326 | `guardian`               | pubkey      |
|    358 | `reserved`               | [u8; 32]    |

### Distributor (deep_rewards, 465 bytes)

One per (token mint, reward asset), at `distributorPda(mint, reward_mint)` (the WSOL mint means native SOL); decoder `decodeDistributor`. A Holder Rewards pool opened with `initialize_v1` needs the (base token, WSOL) distributor to exist. `has_pending` / `pending_eta`: a published root that is not claimable yet.

Discriminator `[90, 90, 217, 147, 6, 32, 135, 4]`.

| offset | field                     | type     |
| -----: | ------------------------- | -------- |
|      0 | discriminator             | [u8; 8]  |
|      8 | `version`                 | u8       |
|      9 | `bump`                    | u8       |
|     10 | `vault_bump`              | u8       |
|     11 | `mint`                    | pubkey   |
|     43 | `reward_mint`             | pubkey   |
|     75 | `reward_token_program`    | pubkey   |
|    107 | `reward_decimals`         | u8       |
|    108 | `holder_vault`            | pubkey   |
|    140 | `token_vault`             | pubkey   |
|    172 | `vault_reserve`           | u64      |
|    180 | `round`                   | u32      |
|    184 | `root`                    | [u8; 32] |
|    216 | `max_total_claim`         | u64      |
|    224 | `total_claimed`           | u64      |
|    232 | `snapshot_slot`           | u64      |
|    240 | `data_hash`               | [u8; 32] |
|    272 | `activated_at`            | i64      |
|    280 | `has_pending`             | bool     |
|    281 | `pending_root`            | [u8; 32] |
|    313 | `pending_max_total_claim` | u64      |
|    321 | `pending_snapshot_slot`   | u64      |
|    329 | `pending_data_hash`       | [u8; 32] |
|    361 | `pending_eta`             | i64      |
|    369 | `created_by`              | pubkey   |
|    401 | `reserved`                | [u8; 64] |

## 5. Events

Anchor `emit!`: a `Program data: <base64>` log line whose first 8 bytes are
`sha256("event:<Name>")[0..8]`. Only trust lines emitted while the DEEP program is the innermost
invoked program; `parseEventsFromLogs`, `parseFeeEventsFromLogs` and `parseAmmSwapEvents` track
the invoke stack, so a CPI from another program cannot spoof DEEP events.

### Event CPI: the same events in the inner instructions

Since the token-pairs program upgrade, every event is also recorded as an **event self-CPI**: an inner
instruction of the DEEP program itself whose data is `e445a52e51cb9a1d` (Anchor's event tag,
`sha256("anchor:event")[..8]` little-endian) followed by the same `discriminator ‖ borsh(event)`
bytes the log line carries, with one account, the program's `["__event_authority"]` PDA, as a
read-only signer. The runtime records inner instructions in full, so unlike the log (cut at about
10 kB per transaction, below) this copy is never lost. Every `emit!` has its CPI, in the same
order, so the two channels number a transaction's events identically; a V1 swap's two log lines
(`SwapEvent`, `SwapFeesV1`) stay back to back with the two CPIs after them. Only the program can
produce such an instruction (its dispatcher requires the authority's signature), so an inner
instruction of the DEEP program with the tag is a genuine event whatever invoked the program; a
top-level instruction with the tag fails.

Readers: take the events from the inner instructions when a transaction has them, and from the
log otherwise (transactions before the upgrade have none). In `@deepliquidity/sdk`:
`parseEventsFromInstructions`, `parseFeeEventsFromInstructions`,
`parseAmmSwapEventsFromInstructions`, `parseAmmReferralEventsFromInstructions` (all from the
`getTransaction` JSON shape, `rpcTransactionFromResponse`), `hasCpiEvents`, and the combined
`curveEventsFromInstructions` / `ammSwapsFromInstructions` (CPI first, the reliable part of the
log only for an index the CPI channel lacks, `null` without CPI events). `readCurveTransaction`
and `readAmmTransaction` do this first and report `source: "cpi" | "logs"`; a transaction without
CPI events is read exactly as before. The log parsers ignore the program's self-invocations when
numbering CPIs (`AmmEventSource.cpi`).

Instructions: the programs take two more accounts on every event-emitting instruction,
**`event_authority`** (the `["__event_authority"]` PDA of the program: deep-curve
`H1JgZtgMB1Dm5ztHWQBrmnWuCEyrSCiLZhpYij21GYTW`, deep-amm
`HNCsXxbCFNMFye1NtZWdRx9NmFRYU13THGyCh1sDsdy5`) and **`program`** (the program id), both
read-only, after the instruction's own accounts and before any remaining accounts (a trade's
referral account, a swap's referral and transfer-hook accounts).
**They are required**: an instruction sent without them fails with Anchor's
`AccountNotEnoughKeys` (3005) on `event_authority`. The SDK functions always include them, with
nothing to switch on (the `cpiEvents` option and `setCpiEventsDefault` of SDK 0.1.x are still
accepted and do nothing); if you build instructions yourself, `eventCpiMetas(programId)` gives
the pair. Which instructions take them is in the IDLs: the ones whose account list ends with
`event_authority`, `program`. In deep-curve that is every instruction except
`initialize_config`, `migrate_config`, `migrate_curve`, `init_referral`, `close_referral` and
`init_referral_quote_vault`; in deep-amm the two swaps, `deposit`, `withdraw`,
`claim_referral_vault` and `close_referral_vault` (not pool creation, fee collection or the
admin instructions); deep-rewards has none. The IDLs, the account tables in section 8 and
`fixtures/ix-vectors.json` all show this one shape. Cost: about +2,850 CU per event on both
programs (docs/PROGRAMS.md "Event CPI"); the suggested limits in section 10 still hold.

### Truncated logs: events can be missing

The Solana runtime keeps about **10 kB of log text per transaction**. The first line that does
not fit is replaced by the single line `Log truncated`, and the lines after it are dropped. A
transaction with many instructions therefore loses its later events: a bundled launch
(`create_token` plus several `buy`s; four buys with new token accounts are enough), many sells
in one transaction, a `graduate` sent with other instructions (alone it logs about 7 kB, and
`Graduated` is its last line), or a long route through several pools. The trades still happened
and the accounts are right; only the log is short.

Two things to know about the cut:

- Lines **before** the marker are complete and in order. Events decoded from them are real and
  have the same index as in a complete log.
- After the marker the log is not a faithful record: a later line that is short enough to fit
  the remaining budget is still written, so an event can be missing while a shorter line that
  came after it is present. Do not number, or pair, anything found after the marker.

**An indexer that only reads `Program data:` lines undercounts trades, volume and fees on such
transactions.** The SDK gives you three levels of help:

| Helper (`@deepliquidity/sdk`)                                                                                             | What it does                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `logsTruncated(logs)`, `logsBeforeTruncation(logs)`, `LOG_TRUNCATED_LINE`                                        | Detect the marker; keep the reliable part of a log.                                                                                                                                                                                                                |
| `parseEventsFromLogsChecked`, `parseFeeEventsFromLogsChecked`, `parseAmmSwapEventsChecked`                       | The log parsers, returning `{ events, truncated }` and reading only the lines before the marker. The older parsers are unchanged; they read every line and do not say if one is missing.                                                                           |
| `readCurveTransaction(tx, signature, reader)`, `readAmmTransaction(tx, signature, reader)`                       | The events of a transaction **complete even when its log was truncated**: from the event CPIs when the transaction has them (`source: "cpi"`, the upgraded programs), else what the log lost is rebuilt from the transaction and proved against the chain (below). |
| `curveEventsFromInstructions(tx)`, `ammSwapsFromInstructions(tx)`, `parseEventsFromInstructions`, `hasCpiEvents` | The event-CPI channel alone (section "Event CPI"): synchronous, complete, no chain read; `null` / empty for a transaction of the programs before the upgrade.                                                                                                      |
| `txFrames`, `systemLamportMove`, `tokenMove`, `lamportBalances`, `tokenBalances`, `rpcTransactionFromResponse`   | The building blocks: every instruction with its call tree, the SOL and token movements it made, balances before and after.                                                                                                                                         |

`readCurveTransaction` and `readAmmTransaction` take the transaction as `getTransaction` returns
it with encoding `json` (from web3.js: `rpcTransactionFromResponse(response)`) and return
`{ status, truncated, events | swaps, reason?, checks? }`:

- `complete`: the log held everything. Same result as the log parsers; nothing else is read.
- `reconstructed`: the log was truncated. Events before the marker are returned as they were
  logged; the missing ones are rebuilt and carry `reconstructed: true`. **Indices are the ones a
  complete log would have given**, so `(signature, index)` stays a stable key and a transaction
  you indexed from its log earlier can be read again to add only what is missing.
- `unreadable`: the log was truncated and the missing events could not be rebuilt **and proved**.
  The result holds no events at all: store nothing from that transaction and look at it by hand.
  `reason` says why.

`reader` is asked only for a truncated log: `account(address)` returns an account as it is now
(the token's curve account, a pool and its AmmConfig), and the optional
`previousTransaction(address, before)` returns the newest successful transaction of an address
before a signature. The second one is needed when the truncated transaction itself does not show
the reserves a trade started from (they are then taken from the last trade of an earlier
transaction of that curve or pool).

```ts
import { PublicKey } from "@solana/web3.js";
import { readCurveTransaction, rpcTransactionFromResponse } from "@deepliquidity/sdk";

const res = await connection.getTransaction(signature, { maxSupportedTransactionVersion: 1 });
const read = await readCurveTransaction(rpcTransactionFromResponse(res!), signature, {
  account: async (address) => {
    const a = await connection.getAccountInfo(new PublicKey(address));
    return a ? { data: a.data, owner: a.owner.toBase58() } : null;
  },
});
// truncated and not rebuildable: the read holds NO events. Report it and store nothing of it;
// never treat it as a transaction without events.
if (read.status === "unreadable") throw new Error(`cannot read ${signature}: ${read.reason}`);
for (const { index, event, reconstructed } of read.events) store(signature, index, event);
```

A live `onLogs` feed can decode the lines it receives while they are complete and fetch and read
the transaction only when `logsTruncated(logs)`; `packages/sdk/examples/watch-launches.ts` does
both (with a `previousTransaction` reader), and `examples/sell.ts` reads a curve's recent buyers
the same way.

**What is rebuilt, and from what.** "Exact" means the value is read off the transaction; "maths"
means it is computed with the program's own integer maths (`@deepliquidity/curve-math`) from exact values
and from terms that never change (the token's fee rates and reward model, the pool's reward
terms).

| Event field                                                                             | Source                                                                                                                                                                                                                                                              | Kind                          |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `TradeEvent.mint`, `.trader`, `.is_buy`                                                 | The `buy` / `sell` instruction: accounts 2 and 0, discriminator.                                                                                                                                                                                                    | exact                         |
| `TradeEvent.sol_amount` (buy)                                                           | The System transfer from the buyer to the curve inside the instruction.                                                                                                                                                                                             | exact                         |
| `TradeEvent.token_amount`                                                               | The SPL transfer between the curve vault and the trader's token account inside the instruction.                                                                                                                                                                     | exact                         |
| `TradeEvent.sol_amount` (sell)                                                          | A sell pays by changing account balances directly: no instruction shows it. Computed from the reserves before the sell and the token amount.                                                                                                                        | maths, proved by balances     |
| `TradeEvent.protocol_fee`, `.creator_fee`, `.holder_fee`                                | Section 7's fee formula on `sol_amount` (buy) or on the SOL leaving the reserves (sell), at the token's own rates, routed by its reward model.                                                                                                                      | maths                         |
| `TradeEvent.*_reserves`                                                                 | The reserves before the trade (the previous event of the token: logged, rebuilt, or the last trade of an earlier transaction) plus or minus this trade.                                                                                                             | maths, chained                |
| `TradeEvent.reward_model`                                                               | The curve account (never changes).                                                                                                                                                                                                                                  | exact                         |
| `CurveCompleted`                                                                        | Emitted when a buy leaves no tokens on the curve; `real_sol_reserves` is that buy's.                                                                                                                                                                                | maths                         |
| `TokenCreated.name`, `.symbol`, `.uri`, `.reward_model`, `.reward_bps`                  | The `create_token` instruction's arguments.                                                                                                                                                                                                                         | exact                         |
| `TokenCreated.mint`, `.creator`, `.token_total_supply`, `.curve_supply`                 | Accounts 2 and 0; the `MintTo` inside the instruction; the curve account (never changes).                                                                                                                                                                           | exact                         |
| `Graduated.lp_sol`, `.lp_tokens`, `.burned_tokens`                                      | The arguments of the pool-creating call inside `graduate`; the token `Burn` on the curve vault.                                                                                                                                                                     | exact                         |
| `Graduated.migration_fee`                                                               | The SOL that left the curve account, less the two sweeps, less `lp_sol`.                                                                                                                                                                                            | balances, proved by the maths |
| `ProtocolFeesSwept.amount`, `HolderFeesSwept.amount` (emitted by `graduate`)            | What the fee vault and the holder vault gained beyond every System transfer.                                                                                                                                                                                        | balances                      |
| `timestamp` (`TradeEvent`, `Graduated`)                                                 | Another event of the same transaction that is in the log (the program's clock). If none is: the block's time, which is that clock or **one second more** (the clock is the block's time on some clusters and the parent block's on others). `timestampSource` says. | exact, or within 1 s          |
| `SwapEvent.pool_id`, `.input_mint`, `.output_mint`, `.base_input`                       | The swap instruction: accounts 3, 10, 11, discriminator.                                                                                                                                                                                                            | exact                         |
| `SwapEvent.input_amount`, `.output_amount`                                              | The two token transfers inside the instruction.                                                                                                                                                                                                                     | exact                         |
| `SwapEvent.input_vault_before`, `.output_vault_before`                                  | The vault's balance at that point of the transaction (its balance before, plus the earlier transfers) less the pool's accrued fees (from the pool's previous swap event, less what fee collections since took out).                                                 | exact balance, chained fees   |
| `SwapEvent.trade_fee`, `.creator_fee`, and `SwapFeesV1` (`lp_fee`, `protocol_fee`, ...) | Section 7's V1 swap maths at the pool's reward terms and its AmmConfig's rates **as they are now**. The total is proved (below); the split between LP and DEEP is right unless the config's rates were changed since the transaction.                               | maths                         |

`LaunchFeeCharged` is known to have been emitted (the launch-fee transfer is in the transaction)
but its content quotes an oracle price that is not on chain any more: it is returned with
`event: null` so that the numbering of the fee events after it stays right.

**The proofs.** A rebuilt event is returned only if all of these hold, otherwise the transaction
is `unreadable`:

1. _The maths reproduces the transfers._ A buy's computed SOL charge and token output must equal
   the System and SPL transfers the instruction made, to the unit. A swap's computed input and
   output must equal its two token transfers. A graduation's allocation, computed from the SOL
   that left the curve, must give the pool's two seed amounts and the burn exactly.
2. _The balances add up._ Every lamport the curve account gained or lost in the transaction must
   be a System transfer or belong to an event (a sell's payout, a claim, a sweep, a graduation);
   every token the curve vault gained or lost must belong to an event; a pool vault's transfers
   must land on its recorded balance.
3. _The logged events agree._ Every trade of the same token that the log does show is rebuilt
   too and must come out identical, field for field.

**Not rebuilt (the transaction is `unreadable` if the log lost them):** events of
`claim_creator_fees`, `sweep_protocol_fees`, `sweep_holder_fees`, the fee vault's payout and
the admin instructions; swaps of legacy-fee pools (none exist on mainnet); swaps of a pool whose token has a
Token-2022 transfer fee; a sell or a swap whose starting reserves no earlier transaction shows
when no `previousTransaction` reader was given. These are single-instruction transactions in
practice, far below the log limit.

If you do not use the SDK, the rule is the same: detect `Log truncated`, never treat such a
transaction as fully read, and take trades from the instructions and their inner token and SOL
transfers (or from balance changes), not from the log.

### TokenCreated (deep_curve, variable bytes)

Discriminator `[236, 19, 41, 255, 130, 78, 147, 172]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `creator`                                             | pubkey  |
|     72 | `name`                                                | string  |
|   var. | `symbol`                                              | string  |
|   var. | `uri`                                                 | string  |
|   var. | `curve_supply`                                        | u64     |
|   var. | `token_total_supply`                                  | u64     |
|   var. | `reward_model`                                        | u8      |
|   var. | `reward_bps`                                          | u16     |
|   var. | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### LaunchFeeCharged (deep_curve, 102 bytes)

Discriminator `[226, 227, 50, 17, 83, 210, 14, 149]`.

| offset | field          | type    |
| -----: | -------------- | ------- |
|      0 | discriminator  | [u8; 8] |
|      8 | `mint`         | pubkey  |
|     40 | `creator`      | pubkey  |
|     72 | `usd_cents`    | u16     |
|     74 | `lamports`     | u64     |
|     82 | `price`        | i64     |
|     90 | `exponent`     | i32     |
|     94 | `publish_time` | i64     |

### TradeEvent (deep_curve, 154 bytes; 186 after the multi-quote upgrade)

Discriminator `[189, 219, 127, 211, 78, 230, 97, 238]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `trader`                                              | pubkey  |
|     72 | `is_buy`                                              | bool    |
|     73 | `sol_amount`                                          | u64     |
|     81 | `token_amount`                                        | u64     |
|     89 | `protocol_fee`                                        | u64     |
|     97 | `creator_fee`                                         | u64     |
|    105 | `virtual_sol_reserves`                                | u64     |
|    113 | `virtual_token_reserves`                              | u64     |
|    121 | `real_sol_reserves`                                   | u64     |
|    129 | `real_token_reserves`                                 | u64     |
|    137 | `timestamp`                                           | i64     |
|    145 | `reward_model`                                        | u8      |
|    146 | `holder_fee`                                          | u64     |
|    154 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### CurveCompleted (deep_curve, 48 bytes; 80 after the multi-quote upgrade)

Discriminator `[1, 174, 164, 127, 219, 129, 243, 14]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `real_sol_reserves`                                   | u64     |
|     48 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### Graduated (deep_curve, 80 bytes; 112 after the multi-quote upgrade)

Discriminator `[51, 241, 66, 50, 140, 245, 156, 192]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `lp_sol`                                              | u64     |
|     48 | `lp_tokens`                                           | u64     |
|     56 | `burned_tokens`                                       | u64     |
|     64 | `migration_fee`                                       | u64     |
|     72 | `timestamp`                                           | i64     |
|     80 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### ProtocolFeesSwept (deep_curve, 48 bytes; 80 after the multi-quote upgrade)

Discriminator `[233, 66, 206, 184, 30, 100, 130, 85]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `amount`                                              | u64     |
|     48 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### CreatorFeesClaimed (deep_curve, 80 bytes; 112 after the multi-quote upgrade)

Discriminator `[189, 178, 21, 181, 171, 179, 131, 1]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `creator`                                             | pubkey  |
|     72 | `amount`                                              | u64     |
|     80 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### HolderFeesSwept (deep_curve, 80 bytes; 112 after the multi-quote upgrade)

Emitted by `sweep_holder_fees` and by `graduate` when a Holder Rewards curve's accrued reward fees move to the token's deep-rewards holder vault. Decoded by `parseFeeEventsFromLogs` / `decodeFeeEvent`.

Discriminator `[114, 254, 204, 95, 102, 185, 235, 146]`.

| offset | field                                                 | type    |
| -----: | ----------------------------------------------------- | ------- |
|      0 | discriminator                                         | [u8; 8] |
|      8 | `mint`                                                | pubkey  |
|     40 | `holder_vault`                                        | pubkey  |
|     72 | `amount`                                              | u64     |
|     80 | `quote_mint` (multi-quote upgrade; default key = SOL) | pubkey  |

### GraduationFunded (deep_curve, 88 bytes; multi-quote upgrade)

Discriminator `[131, 45, 7, 88, 168, 135, 185, 28]`.

| offset | field         | type    |
| -----: | ------------- | ------- |
|      0 | discriminator | [u8; 8] |
|      8 | `mint`        | pubkey  |
|     40 | `quote_mint`  | pubkey  |
|     72 | `quote_spent` | u64     |
|     80 | `lamports`    | u64     |

### GradRentSwept (deep_curve, 48 bytes; multi-quote upgrade)

Discriminator `[155, 34, 42, 215, 112, 70, 8, 12]`.

| offset | field         | type    |
| -----: | ------------- | ------- |
|      0 | discriminator | [u8; 8] |
|      8 | `mint`        | pubkey  |
|     40 | `lamports`    | u64     |

### QuoteExcessSwept (deep_curve, 80 bytes; multi-quote upgrade)

Discriminator `[247, 166, 26, 48, 255, 255, 238, 233]`.

| offset | field         | type    |
| -----: | ------------- | ------- |
|      0 | discriminator | [u8; 8] |
|      8 | `mint`        | pubkey  |
|     40 | `quote_mint`  | pubkey  |
|     72 | `amount`      | u64     |

### SwapEvent (deep_amm, 170 bytes)

Discriminator `[64, 198, 205, 232, 38, 8, 113, 226]`.

| offset | field                  | type    |
| -----: | ---------------------- | ------- |
|      0 | discriminator          | [u8; 8] |
|      8 | `pool_id`              | pubkey  |
|     40 | `input_vault_before`   | u64     |
|     48 | `output_vault_before`  | u64     |
|     56 | `input_amount`         | u64     |
|     64 | `output_amount`        | u64     |
|     72 | `input_transfer_fee`   | u64     |
|     80 | `output_transfer_fee`  | u64     |
|     88 | `base_input`           | bool    |
|     89 | `input_mint`           | pubkey  |
|    121 | `output_mint`          | pubkey  |
|    153 | `trade_fee`            | u64     |
|    161 | `creator_fee`          | u64     |
|    169 | `creator_fee_on_input` | bool    |

Decoders: `decodeEvent` / `parseEventsFromLogs` (TokenCreated, TradeEvent, CurveCompleted,
Graduated, CreatorFeesClaimed and the admin events), `decodeFeeEvent` /
`parseFeeEventsFromLogs` (LaunchFeeCharged, ProtocolFeesSwept), `decodeAmmSwapEvent` /
`parseAmmSwapEvents` (SwapEvent). `TradeEvent.sol_amount` is the **gross lamports paid** on a
buy (fees included) and the **net lamports received** on a sell. SwapEvent amounts are
**without** Token-2022 transfer fees, which are reported separately; `creator_fee` is in the input
token when `creator_fee_on_input`, otherwise in the output token. The SwapEvent does not name the
trader: use the transaction's signer.

The `parse…FromLogs` helpers read only the log. For a confirmed transaction use
`readCurveTransaction` / `readAmmTransaction` ("Truncated logs", above), which return the same
events, numbered the same, even when the runtime truncated the log, and say `unreadable` when
they cannot.

### SwapFeesV1 (deep_amm, 98 bytes)

Emitted next to `SwapEvent` by a swap on a DEEP V1 pool (`fee_model` 1): the fee parts of that swap, all in the pool's quote token. Decoded by `decodeAmmSwapFeesV1`; `parseAmmSwapEventsWithSource` returns it as `feesV1` next to its swap.

`protocol_fee` is **gross**: the whole DEEP fee the trader paid, before any referral share. On a referred swap the same transaction carries a `ReferralFee` whose `protocol_fee` is the same gross value and whose `amount` went to the referrer; the pool accrues `protocol_fee - amount` for DEEP, so DEEP's net revenue of the swap is `SwapFeesV1.protocol_fee - ReferralFee.amount` (docs/REFERRALS.md).

A swap emits its events (`SwapEvent`, `SwapFeesV1`, then `ReferralFee` when referred; log lines first, then the same events as CPIs in the same order) as its last step, after the invariant check, both transfers, the referral payout and the oracle update. A failed swap emits nothing that a reader of successful transactions sees; readers must still skip transactions with `meta.err`, as the DEEP indexer does.

Discriminator `[199, 3, 11, 188, 36, 121, 207, 192]`.

| offset | field          | type    |
| -----: | -------------- | ------- |
|      0 | discriminator  | [u8; 8] |
|      8 | `pool_id`      | pubkey  |
|     40 | `is_buy`       | bool    |
|     41 | `quote_mint`   | pubkey  |
|     73 | `lp_fee`       | u64     |
|     81 | `protocol_fee` | u64     |
|     89 | `reward_fee`   | u64     |
|     97 | `reward_model` | u8      |

## 6. Launch lifecycle

1. **New launch.** `create_token` emits `TokenCreated` (and `LaunchFeeCharged` when a launch
   fee is set) and creates the BondingCurve. Detect it from logs (`onLogs(DEEP_CURVE_PROGRAM_ID)`),
   or from accounts: `programSubscribe`/`getProgramAccounts` on deep-curve with a memcmp on the
   BondingCurve discriminator at offset 0. The creator often buys in the same transaction.
2. **Bonding.** Every `buy`/`sell` emits `TradeEvent` with the reserves after the trade.
3. **Complete.** The buy that sells the last curve token emits `CurveCompleted` and sets
   `complete`. From then on `buy` and `sell` fail with `CurveComplete` (6003).
4. **Graduated.** Anyone can send `graduate` (it is permissionless: no account signs, the
   sender pays the network fee and receives nothing; it normally follows completion within about
   30 s, and `Config.migration_authority` is read by no instruction). It creates the
   DeepSwap pool at `graduationPoolPda(mint)`, seeds it at the curve's final price, **burns every
   LP token**, records `BondingCurve.pool` and emits `Graduated`. The pool's `open_time` is 0, so
   cp-swap opens it at creation + 1 s. It is a WSOL/token pool; WSOL is token0 or token1 by mint
   byte order (`sortMints`).
5. **DeepSwap.** Trade the pool with `swap_base_input` / `swap_base_output`. Graduation pools
   created after the creator-fee upgrade have `enable_creator_fee = 1` with the creator fee always
   taken in WSOL (`creator_fee_on` = the WSOL side), and `pool_creator` = the token's creator.

Graduation amounts (`graduationAllocation`, all integer): `migration_fee = ceil(real_sol ×
migration_fee_bps / 10_000)`, `lp_sol = real_sol − migration_fee`, `lp_tokens = floor(lp_sol ×
virtual_token / virtual_sol)` capped at the reserve (`token_total_supply − curve_supply`), and the
rest of the reserve is burned. The mainnet Config was initialised with the protocol defaults
(`DEFAULT_LAUNCH_PARAMS`: 45 SOL virtual, 800,000,000 of 1,000,000,000 tokens on the curve), which
complete at 180 SOL of real reserves; read the Config for the current values.

## 7. Fee maths and rounding

All maths is integer. Fees and required inputs round **up**, outputs round **down**.

### Curve buy (`buy(sol_in, min_tokens_out, deadline)`) — exact SOL in

With `p` = DEEP's rate of the side (`protocol_fee_bps` on a buy, `sell_protocol_fee_bps` on a
sell) and `c = creator_fee_bps`, the token's own reward rate, all read from the BondingCurve
(mainnet: 125 / 125 and whatever its creator chose, 0 to 500). The reward part goes to the creator or, on a Holder Rewards
token, to the holder vault (`reward_model`):

```
fee_total   = ceil(sol_in × (p + c) / 10_000)
fee_creator = floor(sol_in × c / 10_000)
fee_protocol = fee_total − fee_creator
net         = sol_in − fee_total
tokens_out  = floor(virtual_token × net / (virtual_sol + net))
```

If `tokens_out ≥ real_token_reserves`, the buy is **capped**: it takes exactly the remaining
tokens, the SOL needed is `ceil(virtual_sol × tokens / (virtual_token − tokens))` and the program
charges the smallest gross amount whose net covers it (`grossForNet`), not the whole `sol_in`.
Both fees stay on the BondingCurve account: the creator share until `claim_creator_fees`, the
protocol share until `sweep_protocol_fees` moves it to the DEEP fee vault, a Holder token's
reward until `sweep_holder_fees` moves it to its holder vault. `quoteBuyV1(state, solIn,
curveFees(curve))` returns all of these (`quoteBuy` is the pre-V1 form with one protocol rate).
Checked before the mainnet launch (2026-10-08): 17 curve trades on Standard, Creator (100 and
500 bps) and Holder (100 bps) tokens, every quote equal to the program's TradeEvent in every
field. Example: 0.5 SOL into a 100 bps Creator token
pays 11,250,000 lamports: 6,250,000 to DEEP and 5,000,000 to the creator.

### Curve sell (`sell(tokens_in, min_sol_out, deadline)`) — exact tokens in

```
sol_from_curve = floor(virtual_sol × tokens_in / (virtual_token + tokens_in))
fee_total / fee_creator / fee_protocol: as above, on sol_from_curve
sol_out        = sol_from_curve − fee_total
```

`tokens_in` may not exceed the tokens the curve has sold, and `sol_from_curve` may not exceed
`real_sol_reserves` (`InsufficientReserves`). DEEP's rate plus the reward rate is capped at
1,000 bps per side (`MAX_TOTAL_FEE_BPS`) and a reward rate at 500 bps (`MAX_REWARD_BPS`), both
enforced on chain.

### Where DEEP's fees go: the fee vault

None of this changes what a trader pays. Every DEEP fee lands in one deep-curve PDA, the fee
vault `8a2X…uwBVZ` (`feeVaultPda()`, `DEEP_FEE_VAULT`), an account of the
deep-curve program with no private key:

| Source                          | Rate (mainnet policy)             | Into the vault by                                |
| ------------------------------- | --------------------------------- | ------------------------------------------------ |
| curve protocol fee              | 125 bps of each buy and each sell | `sweep_protocol_fees(mint)` (anyone), `graduate` |
| launch fee                      | $2.00 in SOL (Pyth), cap $20      | accrues on the curve, then as above              |
| migration fee remainder         | 1% of the raise − pool costs      | `graduate`                                       |
| DeepSwap protocol fee, V1 pools | 0.25% of a buy, 0.65% of a sell   | `collect_protocol_fee_to_vault` (anyone)         |
| DeepSwap create-pool fee        | 0.15 SOL per pool                 | deep-amm pays it into the vault's WSOL ATA       |

SOL fees sit in the vault itself; DeepSwap fees and the create-pool fee arrive in its WSOL
account (`feeVaultWsolAta()`, `DEEP_FEE_VAULT_WSOL`), and fees of a token-quoted curve in
`feeVaultTokenAta(mint)`. `@deepliquidity/sdk` exports these from `fee-vault.ts`, next to
`quoteConfigPda(mint)`. The vault only receives: an integrator never passes a DEEP recipient
account, and `sweepProtocolFeesIx(mint)` and `graduateIx(…)` take none. DEEP's own
instructions pay the vault out to DEEP; they are not part of the published IDL or the SDK, and
nothing is required from an integrator. The DEEP API reports the vault's balances and the totals
paid out so far (type `FeeVaultStatus` in `@deepliquidity/shared-types`; the route is listed in
`GET /v1/openapi.json`).

### Launch fee (`create_token`)

Charged only when `Config.launch_fee_usd_cents > 0` (mainnet: 200 = $2.00; on-chain hard cap
2,000 = $20.00). Priced from the Pyth SOL/USD `PriceUpdateV2` passed as the 7th account
(`createTokenIx` passes it), **fail-closed**:

- account owned by the Pyth receiver, feed id
  `ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d`, fully verified;
- age ≤ **120 s** (`pythMaxPriceAgeSeconds("mainnet-beta")`);
- `price > 0` and `conf × 10_000 ≤ price × 200` (confidence within 2%).

`lamports = ceil(usd_cents × 10^7 × 10^(−exponent) / price)` for `exponent ≤ 0`
(`quoteLaunchFeeLamports`). For example, at a price of 15,000,000,000 × 10^−8 USD ($150.00 per
SOL) $2.00 is 13,333,334 lamports. The fee accrues on the new curve's `protocol_fees_unclaimed`
(swept to the fee vault later) and is reported in `LaunchFeeCharged`. Errors: `PriceFeedInvalid`
6022 … `PriceConfidenceTooWide` 6026.

The creator caps the fee in lamports: `create_token`'s last argument `max_launch_fee_lamports`
(`createTokenIx` `maxLaunchFeeLamports`, required). If the fee priced inside the instruction is
above it, the transaction fails with `LaunchFeeAboveMax` (6041) and nothing is charged. Quote the
fee, add a small tolerance for the price moving before the transaction lands, and pass that.

### DeepSwap swap (`swap_base_input(amount_in, minimum_amount_out)`)

Rates are millionths. **Read `PoolState.fee_model` first**; a pool and its AmmConfig always
share one model, fixed at creation.

**DEEP V1 pool (`fee_model` = 1; every mainnet pool, AmmConfig #0).**
"Buy": the swap's input is the pool's quote token (SOL on TOKEN/SOL); "sell": its output is.
With `L`, `D` = the AmmConfig's LP and DEEP rate of the side (mainnet: 1,000 + 2,500 on a buy,
1,000 + 6,500 on a sell) and `R = PoolState.reward_rate_snapshot` (the pool's own rate, 0 for
Standard, at most 50,000), `T = L + D + R`:

```
buy:   total = ceil(in × T / 1e6);     net = in − total;  out = floor(net × res_out / (res_in + net))
sell:  gross = floor(in × res_out / (res_in + in));  total = ceil(gross × T / 1e6);  out = gross − total
parts: lp = floor(total × L / T);  reward = floor(total × R / T);  deep = total − lp − reward
```

Every part is in the quote token; nothing accrues on the other side. The LP part stays in the
reserves; DEEP's part leaves through `collect_protocol_fee_to_vault` (anyone) to the fee vault;
the reward part is 100% `pool_creator`'s (the creator, or the token's holder vault) through
`collect_creator_fee` / `collect_creator_fee_permissionless`. Each V1 swap emits `SwapFeesV1
{ pool_id, is_buy, quote_mint, lp_fee, protocol_fee, reward_fee, reward_model }` right after
its `SwapEvent` (`decodeAmmSwapFeesV1`). `quoteDeepSwapExactIn` / `quoteDeepSwapExactOut` price
either model from the decoded pool, its config and the two vault balances. Caps (program
constants): `L + D` at most 50,000 per side, `R` at most 50,000, so a side never exceeds 10%.
The four config rates and `max_reward_rate` (new pools only) can change at once, with no delay;
nobody can change a pool's `R` or its recipient. deep-amm accepts no other `fund_fee_rate` than 0
(error 6016), no other `protocol_owner` than the fee vault (`ProtocolOwnerLocked`,
6017), and at most 10% fees per side (`FeeRateAboveCap`, 6019).

| V1 swap, 100 bps pool          | total      | LPs       | DEEP      | reward     |
| ------------------------------ | ---------- | --------- | --------- | ---------- |
| buy, 1 SOL in                  | 13,500,000 | 1,000,000 | 2,500,000 | 10,000,000 |
| sell, 1 SOL gross out          | 17,500,000 | 1,000,000 | 6,500,000 | 10,000,000 |
| buy, 1 SOL in, Standard pool   | 3,500,000  | 1,000,000 | 2,500,000 | 0          |
| sell, 1 SOL gross, 500 bps max | 57,500,000 | 1,000,000 | 6,500,000 | 50,000,000 |

**Legacy pool (`fee_model` = 0).** None exists on mainnet: mainnet started at V1 and a pool's
fee model is fixed at creation. The SDK still decodes and quotes the pre-V1 cp-swap model
(`quoteCpmmSwapBaseInput`; `quoteDeepSwapExactIn` picks the model from the pool). The V1 quotes
were checked before the mainnet launch against the program's SwapEvent and SwapFeesV1 for 17
swaps on three V1 pools, equal in every field.

`swap_base_output(max_amount_in, amount_out)` is the exact-out variant (the required input rounds
up). The SDK builds `swap_base_input` only; the accounts are the same 13 in the same order
(see the IDL).

### Referral share (approved partners; in the live programs, not switched on yet)

Partners DEEP has approved on chain can earn a share of DEEP's own protocol fee on the trades they
route (20% is planned, at most 50%), at no cost to the trader, by naming their referral account on
each trade (`referrer` on `buyIx`, `sellIx`, `cpmmSwapBaseInputIx` and `cpmmSwapBaseOutputIx`). It
stacks with the integrator fee below. A partner creates its referral accounts once with its own key;
an account that is not approved is ignored and never fails a trade. The programs on mainnet have
it; the rate is 0 on both venues (read 2026-12-24), so nothing is paid yet. Read the rate now from
the accounts (`Config` offset 219, `AmmConfig` offset 172) or from `GET /v1/integrations`.

### Token pairs: curves quoted in DEEP

A creator can launch a token against SOL or against an **approved quote asset**: DEEP first
(USDC, USDT and ZEC, bridged to Solana with 8 decimals, come later: always read the decimals
from the `QuoteConfig` or the mint). An asset is open for launches while its `QuoteConfig` exists and
has `launches_enabled`.

What changes for an integrator:

- **New account `QuoteConfig`** (deep-curve, PDA `["quote_config", quote_mint]`), one per
  approved asset, fixed layout:

  | offset | field                   | type     |
  | -----: | ----------------------- | -------- |
  |      0 | discriminator           | [u8; 8]  |
  |      8 | `version`               | u8       |
  |      9 | `bump`                  | u8       |
  |     10 | `quote_mint`            | pubkey   |
  |     42 | `token_program`         | pubkey   |
  |     74 | `decimals`              | u8       |
  |     75 | `launches_enabled`      | bool     |
  |     76 | `initial_virtual_quote` | u64      |
  |     84 | `sol_route_pool`        | pubkey   |
  |    116 | `max_rent_slippage_bps` | u16      |
  |    118 | `issuer_controlled_ok`  | u8       |
  |    119 | reserved                | [u8; 63] |

  182 bytes. `issuer_controlled_ok` is a level: 0 none (DEEP), 1 freeze authority accepted
  (USDC / USDT), 2 full. `max_rent_slippage_bps` is capped at 1,000 (10%) by the program.
  `launches_enabled` gates new launches only; a curve already launched on an asset always
  trades and graduates. The first QuoteConfig of an asset is created by the Config admin
  (`create_quote_config`); later changes go through the Config timelock
  (`queue_quote_config_update`, then the permissionless `apply_quote_config_update` after the
  delay, or `cancel_quote_config_update`).

- **`BondingCurve` v4 appends `quote_mint: pubkey` at offset 196 and `rent_quote_spent: u64` at
  228** (236 bytes; raw fields after the Anchor struct, so not in the IDL type). The all-zero
  key, and every v1–v3 (196-byte or shorter) account, means native SOL. No existing field moves:
  `virtual_sol_reserves`, `real_sol_reserves` and the fee counters keep their names and offsets
  and hold **quote base units** on a token-quoted curve (6 decimals for DEEP, not lamports).
  Read the pair before you format any amount: `decodeBondingCurve(data).quoteMint` (or
  `curveQuoteMint(data)`), else bytes 196..228. `rent_quote_spent` (`curveRentQuoteSpent`) is
  the quote `fund_graduation` already took from the migration fee for the graduation rent.
- **Where the quote sits:** a token-quoted curve holds its quote in the "quote vault",
  `ATA(quote_mint, curve PDA)`, not in lamports on the curve PDA.
- **Instructions:** SOL curves keep `create_token`, `buy`, `sell` and `graduate` with their
  account lists unchanged (existing integrations keep working). A token-quoted curve uses new
  instructions: `create_token_v2` (takes the QuoteConfig, the quote mint and the quote vault),
  `buy_v2(quote_in, min_tokens_out, deadline)` and `sell_v2(tokens_in, min_quote_out,
deadline)` (take the quote mint, the quote vault and the trader's quote token account), and
  `claim_creator_fees_v2`, `sweep_protocol_fees_v2`, `sweep_holder_fees_v2`. SDK:
  `createTokenV2Ix`, `buyV2Ix`, `sellV2Ix`, … with `quoteMint`. A SOL instruction on a token
  curve (or a v2 one on a SOL curve) fails with `WrongQuote` (6044). Math, rounding and
  slippage are the same as on SOL.
- **Events:** `TokenCreated`, `TradeEvent`, `CurveCompleted`, `CreatorFeesClaimed`,
  `ProtocolFeesSwept`, `HolderFeesSwept`, `Graduated` and `ReferralFee` carry `quote_mint` as
  their last field, for SOL curves too (`Pubkey::default()` = SOL; the SDK decoders are
  length-tolerant). A `TradeEvent`'s `sol_amount` is in quote base units. New events:
  `GraduationFunded { mint, quote_mint, quote_spent, lamports }`, `GradRentSwept { mint,
lamports }`, `QuoteExcessSwept { mint, quote_mint, amount }`, and
  `QuoteConfigUpdateQueued` / `QuoteConfigUpdated` / `QuoteConfigUpdateCancelled`.
- **Fees:** the same rates as a SOL curve, taken in the quote asset. The launch fee stays in
  SOL. DEEP's share lands in `ATA(quote_mint, fee vault)` (`feeVaultTokenAta(mint)`) and is
  paid out to DEEP from there the same way as SOL. Referral shares and creator / holder
  rewards are paid in the quote asset.
- **Graduation:** a token-quoted curve graduates in two permissionless steps:
  `fund_graduation` swaps part of the migration fee to SOL through the quote's route pool
  (`QuoteConfig.sol_route_pool`) into the curve's `["grad_rent", mint]` PDA, bounded by the
  pool's TWAP over a 900–3,600 s window and `max_rent_slippage_bps`; then `graduate_v2` opens
  the DeepSwap V1 pool `TOKEN / quote` (LP burned as today; the create-pool fee is waived). SDK:
  `fundGraduationIxs`, `graduateV2Ixs` (400k compute units each). Errors: `NoTwap` (6049, the
  route pool needs two swaps at least 900 s apart within the last hour), `StaleRoutePool`
  (6056, no swap in the last hour), `MigrationFeeBelowRent` (6050), `RentSlippageAboveCap`
  (6051), and from the next release `RentPriceOutOfBand` (6068, the average is more than 2x away
  from the QuoteConfig's reference; `fundGraduationIx` already passes the Config for it). Anyone may instead send SOL to `grad_rent` to cover the rent. Leftover SOL in
  `grad_rent` goes to the fee vault by `sweep_grad_rent` (refused with `GradRentInUse`, 6055,
  between completion and graduation); quote in the vault above what the curve owes goes there by
  `sweep_quote_excess`. The pool's fees are taken in the quote side (`creator_fee_on`), so a
  pool reader that follows `creator_fee_on` (the Jupiter and DFlow adapters do) needs no
  change; one that assumes the WSOL side is the quote must read `creator_fee_on` instead.
- **Tokenized stocks as the pair (not live yet; errors 6057 to 6065 belong to it).** A stock is a
  Token-2022 mint its issuer can pause, freeze and take back. `createTokenV2Ix` and `graduateV2Ix`
  need `stockQuote: true`. If the issuer takes tokens out of a curve, that curve stops
  (`InsolventCurve`, 6014). Unless it is refilled, or if it is complete and cannot graduate, it can
  be wound down after 7 days (30 in a weak case), and holders then exit with `exitCurveIx`, every
  token for the same amount. Before graduation `BondingCurve.pool` can hold a mark instead of a
  pool: read it with `curvePool`.

### Charging your own fee (integrator fee)

An app can charge its own fee by adding a SOL transfer to **its own wallet** to the
same transaction as the trade. The SDK (0.1.3+) has the helpers:

| Helper                                                     | What it does                                                                                                             |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `integratorFeeLamports(sol, bps)`                          | `ceil(sol × bps / 10 000)`, integers only, rounded up; 0–1000 bps (10% cap).                                             |
| `integratorFeeIx({ payer, feeWallet, lamports })`          | The `SystemProgram` transfer to your wallet.                                                                             |
| `quoteBuyWithIntegratorFee(venueQuote, slippageBps, bps)`  | Buy: your fee on top of the SOL the trade spends. Returns `solTotal` and the breakdown.                                  |
| `quoteSellWithIntegratorFee(venueQuote, slippageBps, bps)` | Sell: your fee on the quoted SOL out, taken from the guaranteed minimum (`minReceived`). Refuses when it can't cover it. |
| `checkFeeWallet(accountInfo, lamports, rentMin)`           | Your fee wallet must be a plain wallet (system account); a new one needs the rent minimum first.                         |

`venueQuote` is the curve's `quoteBuyV1` / `quoteSellV1` (@deepliquidity/curve-math) or a
DeepSwap `quoteDeepSwapExactIn` with SOL on the input (buy) or output (sell) side. The breakdown
gives `venueFee`, `deepFee`, `rewardFee` (read from the token's own accounts) and your
`integratorFee`.

Curve buy with a 0.5% app fee:

```ts
import { quoteBuyV1 } from "@deepliquidity/curve-math";
import { buyIx, integratorFeeIx, quoteBuyWithIntegratorFee } from "@deepliquidity/sdk";

const venue = quoteBuyV1(curveState, 1_000_000_000n, tokenFees); // 1 SOL
const q = quoteBuyWithIntegratorFee(venue, 100 /* 1% slippage */, 50 /* 0.5% */);
// show: q.solTotal = SOL leaving the wallet; q.deepFee, q.rewardFee, q.integratorFee
tx.add(buyIx({ user, mint, amount: q.solIn, minOut: q.minTokensOut, deadline }));
tx.add(integratorFeeIx({ payer: user, feeWallet: APP_FEE_WALLET, lamports: q.integratorFee }));
```

DeepSwap sell with a 0.5% app fee:

```ts
import {
  cpmmSwapBaseInputIx,
  integratorFeeIx,
  quoteDeepSwapExactIn,
  quoteSellWithIntegratorFee,
} from "@deepliquidity/sdk";

const venue = quoteDeepSwapExactIn({
  pool,
  poolId,
  config,
  inputMint: tokenMint,
  amount: tokensIn /* … */,
});
const q = quoteSellWithIntegratorFee(venue, 100, 50);
// show: q.minReceived = the least the trader gets after your fee
tx.add(cpmmSwapBaseInputIx({ /* … */ amountIn: tokensIn, minimumAmountOut: q.minSolOut }));
tx.add(integratorFeeIx({ payer: user, feeWallet: APP_FEE_WALLET, lamports: q.integratorFee }));
```

Rules:

- **Show the fee to the user** before they sign, next to DEEP's fees.
- **Same transaction** as the trade, so the trade and the fee succeed or fail together.
- **DEEP's own fees still apply** in full: the program charges them as usual. Your fee is added
  on top and goes only to your wallet; it is not part of DEEP's fees or the fee vault.
- On a sell, the SOL arrives in the trader's wallet first; the transfer then sends your fee from
  it, so the trader must keep enough SOL for the network fee.

### Token-2022 transfer fees and ScaledUiAmount (any-pair pools)

deep-amm pools can hold Token-2022 mints whose extensions are on its allow list
(TransferFeeConfig, MetadataPointer, TokenMetadata, InterestBearingConfig, ScaledUiAmountConfig;
others need a per-mint `SupportMintAssociated` entry, which DEEP creates). For a swap:
input transfer fee = `ceil(amount_in × bps / 10_000)` capped at the mint's maximum for the
current epoch; the curve prices what reaches the vault; the output transfer fee is withheld from
`amount_out`; `minimum_amount_out` is checked against what the trader receives
(`quoteCpmmSwapWithTransferFees`). Mints with an active TransferHook cannot be traded: deep-amm
does not forward hook accounts. ScaledUiAmount: every on-chain amount and every API amount is
**raw**; display = raw × the mint's current multiplier (`effectiveUiMultiplier`), a displayed
price per token = raw price ÷ multiplier. Graduation pools are SPL Token on both sides, so none of
this applies to them.

## 8. Slippage, deadlines and other guards

| Instruction        | Slippage                                                            | Deadline / time                                                                   |
| ------------------ | ------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| curve `buy`        | `min_tokens_out` (`SlippageExceeded` 6007)                          | `deadline` unix seconds, fails when `now > deadline` (`DeadlineExceeded` 6008)    |
| curve `sell`       | `min_sol_out` (6007)                                                | same                                                                              |
| `swap_base_input`  | `minimum_amount_out`, after transfer fees (`ExceededSlippage` 6005) | none: rely on the blockhash expiry; fails before `open_time` (`NotApproved` 6000) |
| `swap_base_output` | `max_amount_in` (6005)                                              | same as above                                                                     |
| `deposit`          | `maximum_token_0/1_amount` (6005)                                   | none                                                                              |
| `withdraw`         | `minimum_token_0/1_amount` (6005)                                   | none                                                                              |

`applySlippage(expected, bps)` rounds the floor down. A curve can complete between quote and
send: on `CurveComplete` (6003) route the trade to the graduation pool once it exists.
deep-curve can be paused (`Paused` 6000 for create, buy and sell; claims still work) and so can
DeepSwap pools (`status` bits). The buyer's token account is created by `buy` itself if missing
(`init_if_needed`, the buyer pays its rent).

### Instruction accounts and arguments

Account order and arguments from the IDLs, for the instructions whose requirements the account
list alone does not show (the SDK functions `createTokenIx`, `graduateIxs`,
`initializeV1Ix`, `rewardsVetoRootIx` and `rewardsSetPausedIx` produce exactly these; for the
multi-quote instructions `createTokenV2Ix`, `buyV2Ix`, `sellV2Ix`, `fundGraduationIxs`,
`graduateV2Ixs`, `sweepQuoteExcessIx` and `sweepGradRentIx`). Each instruction's data starts
with its 8-byte discriminator. The two trailing `event_authority` / `program` accounts of an
emitting instruction (section 5, "Event CPI") are required, so every table below that has them
lists them, and the SDK always adds them.

#### create_token (deep_curve)

Discriminator `[84, 52, 204, 228, 24, 140, 234, 75]`. `max_launch_fee_lamports` is the most the creator accepts to pay as the launch fee (it is priced from Pyth SOL/USD at execution): above it the instruction fails with LaunchFeeAboveMax and nothing is charged.

Arguments: `name` string, `symbol` string, `uri` string, `reward_model` u8, `reward_bps` u16, `max_launch_fee_lamports` u64.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `creator`                  | yes    | yes      |
|   1 | `config`                   |        |          |
|   2 | `mint`                     | yes    | yes      |
|   3 | `curve`                    |        | yes      |
|   4 | `vault`                    |        | yes      |
|   5 | `metadata`                 |        | yes      |
|   6 | `price_update`             |        |          |
|   7 | `token_program`            |        |          |
|   8 | `associated_token_program` |        |          |
|   9 | `token_metadata_program`   |        |          |
|  10 | `system_program`           |        |          |
|  11 | `rent`                     |        |          |
|  12 | `event_authority`          |        |          |
|  13 | `program`                  |        |          |

#### graduate (deep_curve)

Discriminator `[45, 235, 225, 181, 17, 218, 64, 130]`. Permissionless: no account signs. Whoever sends the transaction pays the network fee and receives nothing. `Config.migration_authority` is read by no instruction.

Arguments: none.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `config`                   |        |          |
|   1 | `fee_vault`                |        | yes      |
|   2 | `mint`                     |        | yes      |
|   3 | `curve`                    |        | yes      |
|   4 | `vault`                    |        | yes      |
|   5 | `reward_recipient`         |        |          |
|   6 | `pool_creator`             |        | yes      |
|   7 | `creator_token`            |        | yes      |
|   8 | `wsol_mint`                |        |          |
|   9 | `creator_wsol`             |        | yes      |
|  10 | `creator_lp_token`         |        | yes      |
|  11 | `pool_state`               |        | yes      |
|  12 | `amm_config`               |        |          |
|  13 | `permission`               |        |          |
|  14 | `raydium_authority`        |        |          |
|  15 | `lp_mint`                  |        | yes      |
|  16 | `token_0_vault`            |        | yes      |
|  17 | `token_1_vault`            |        | yes      |
|  18 | `create_pool_fee`          |        | yes      |
|  19 | `observation_state`        |        | yes      |
|  20 | `cp_swap_program`          |        |          |
|  21 | `token_program`            |        |          |
|  22 | `associated_token_program` |        |          |
|  23 | `system_program`           |        |          |
|  24 | `event_authority`          |        |          |
|  25 | `program`                  |        |          |

#### create_token_v2 (deep_curve; multi-quote upgrade)

Discriminator `[41, 76, 122, 154, 193, 236, 243, 14]`. Launch on an approved quote asset (multi-quote; SOL keeps `create_token`). `quote_config` is `["quote_config", quote_mint]` and must have `launches_enabled`; `quote_vault` is ATA(quote_mint, curve), created here. The launch fee is still paid in SOL (Pyth SOL/USD, `max_launch_fee_lamports`). The curve account is 236 bytes: `quote_mint` at 196, `rent_quote_spent` at 228. Two read-only accounts follow the listed ones, in any order: `QuoteConfig.sol_route_pool` and that pool's observation account (`["observation", pool]` of deep_amm). The curve starts at `Config.initial_virtual_sol` priced by that pool's average; without a usable average, or more than 2x away from `initial_virtual_quote`, the launch fails and charges nothing (not live yet; the live program ignores both accounts). `createTokenV2Ix` appends them (`solRoutePool`).

Arguments: `name` string, `symbol` string, `uri` string, `reward_model` u8, `reward_bps` u16, `max_launch_fee_lamports` u64.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `creator`                  | yes    | yes      |
|   1 | `config`                   |        |          |
|   2 | `quote_config`             |        |          |
|   3 | `quote_mint`               |        |          |
|   4 | `mint`                     | yes    | yes      |
|   5 | `curve`                    |        | yes      |
|   6 | `vault`                    |        | yes      |
|   7 | `quote_vault`              |        | yes      |
|   8 | `metadata`                 |        | yes      |
|   9 | `price_update`             |        |          |
|  10 | `fee_vault`                |        | yes      |
|  11 | `token_program`            |        |          |
|  12 | `quote_token_program`      |        |          |
|  13 | `associated_token_program` |        |          |
|  14 | `token_metadata_program`   |        |          |
|  15 | `system_program`           |        |          |
|  16 | `rent`                     |        |          |
|  17 | `event_authority`          |        |          |
|  18 | `program`                  |        |          |

#### buy_v2 (deep_curve; multi-quote upgrade)

Discriminator `[184, 23, 238, 97, 103, 197, 211, 61]`. Buy on a token-quoted curve. `quote_in` and every amount in its TradeEvent are in the quote's base units; `user_quote` is the buyer's quote token account. `buy` on a token curve, or `buy_v2` on a SOL curve, fails with WrongQuote.

Arguments: `quote_in` u64, `min_tokens_out` u64, `deadline` i64.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `user`                     | yes    | yes      |
|   1 | `config`                   |        |          |
|   2 | `mint`                     |        |          |
|   3 | `curve`                    |        | yes      |
|   4 | `vault`                    |        | yes      |
|   5 | `user_token`               |        | yes      |
|   6 | `quote_mint`               |        |          |
|   7 | `quote_vault`              |        | yes      |
|   8 | `user_quote`               |        | yes      |
|   9 | `token_program`            |        |          |
|  10 | `quote_token_program`      |        |          |
|  11 | `associated_token_program` |        |          |
|  12 | `system_program`           |        |          |
|  13 | `event_authority`          |        |          |
|  14 | `program`                  |        |          |

#### sell_v2 (deep_curve; multi-quote upgrade)

Discriminator `[93, 246, 130, 60, 231, 233, 64, 178]`. Sell on a token-quoted curve; `min_quote_out` is in the quote's base units and is paid to `user_quote`.

Arguments: `tokens_in` u64, `min_quote_out` u64, `deadline` i64.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `user`                     | yes    | yes      |
|   1 | `config`                   |        |          |
|   2 | `mint`                     |        |          |
|   3 | `curve`                    |        | yes      |
|   4 | `vault`                    |        | yes      |
|   5 | `user_token`               |        | yes      |
|   6 | `quote_mint`               |        |          |
|   7 | `quote_vault`              |        | yes      |
|   8 | `user_quote`               |        | yes      |
|   9 | `token_program`            |        |          |
|  10 | `quote_token_program`      |        |          |
|  11 | `associated_token_program` |        |          |
|  12 | `system_program`           |        |          |
|  13 | `event_authority`          |        |          |
|  14 | `program`                  |        |          |

#### fund_graduation (deep_curve; multi-quote upgrade)

Discriminator `[14, 163, 222, 171, 181, 95, 27, 166]`. Permissionless; the first graduation step of a completed token-quoted curve. Swaps part of the migration fee to SOL through `QuoteConfig.sol_route_pool` into `["grad_rent", mint]`, bounded by the pool's TWAP (window 900 to 3,600 s, last update at most 3,600 s old) and `max_rent_slippage_bps` (cap 1,000). A no-op once funded. Fails with NoTwap, StaleRoutePool, MigrationFeeBelowRent or RentSlippageAboveCap; anyone may send SOL to `grad_rent` instead.

Arguments: none.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `payer`                    | yes    | yes      |
|   1 | `curve`                    |        | yes      |
|   2 | `quote_config`             |        |          |
|   3 | `quote_mint`               |        |          |
|   4 | `quote_vault`              |        | yes      |
|   5 | `grad_rent`                |        | yes      |
|   6 | `grad_rent_wsol`           |        | yes      |
|   7 | `wsol_mint`                |        |          |
|   8 | `route_pool`               |        | yes      |
|   9 | `route_amm_config`         |        |          |
|  10 | `amm_authority`            |        |          |
|  11 | `route_quote_vault`        |        | yes      |
|  12 | `route_wsol_vault`         |        | yes      |
|  13 | `route_observation`        |        | yes      |
|  14 | `amm_event_authority`      |        |          |
|  15 | `cp_swap_program`          |        |          |
|  16 | `token_program`            |        |          |
|  17 | `quote_token_program`      |        |          |
|  18 | `associated_token_program` |        |          |
|  19 | `system_program`           |        |          |
|  20 | `event_authority`          |        |          |
|  21 | `program`                  |        |          |

#### graduate_v2 (deep_curve; multi-quote upgrade)

Discriminator `[68, 47, 122, 57, 151, 228, 202, 66]`. Permissionless; the second graduation step of a token-quoted curve: opens the DeepSwap V1 pool TOKEN / quote with the rent from `grad_rent` (create-pool fee waived), burns the LP. A Holder Rewards token needs its (mint, quote) deep-rewards distributor first (DistributorMissing).

Arguments: none.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `config`                   |        |          |
|   1 | `fee_vault`                |        | yes      |
|   2 | `fee_vault_quote`          |        | yes      |
|   3 | `mint`                     |        | yes      |
|   4 | `curve`                    |        | yes      |
|   5 | `vault`                    |        | yes      |
|   6 | `quote_mint`               |        |          |
|   7 | `quote_vault`              |        | yes      |
|   8 | `reward_recipient`         |        |          |
|   9 | `pool_creator`             |        | yes      |
|  10 | `grad_rent`                |        | yes      |
|  11 | `creator_token`            |        | yes      |
|  12 | `creator_quote`            |        | yes      |
|  13 | `pool_state`               |        | yes      |
|  14 | `amm`                      |        |          |
|  15 | `token_program`            |        |          |
|  16 | `quote_token_program`      |        |          |
|  17 | `associated_token_program` |        |          |
|  18 | `system_program`           |        |          |
|  19 | `event_authority`          |        |          |
|  20 | `program`                  |        |          |

#### sweep_quote_excess (deep_curve; multi-quote upgrade)

Discriminator `[187, 171, 57, 25, 158, 20, 130, 79]`. Permissionless: moves quote in the curve's quote vault above what the curve owes (real reserves minus `rent_quote_spent`, plus the unclaimed fee counters) to ATA(quote_mint, fee vault).

Arguments: none.

|   # | account               | signer | writable |
| --: | --------------------- | ------ | -------- |
|   0 | `curve`               |        |          |
|   1 | `quote_mint`          |        |          |
|   2 | `quote_vault`         |        | yes      |
|   3 | `fee_vault`           |        |          |
|   4 | `fee_vault_quote`     |        | yes      |
|   5 | `quote_token_program` |        |          |
|   6 | `event_authority`     |        |          |
|   7 | `program`             |        |          |

#### sweep_grad_rent (deep_curve; multi-quote upgrade)

Discriminator `[233, 23, 210, 67, 59, 248, 253, 74]`. Permissionless: moves the SOL left in `["grad_rent", mint]` to the fee vault. Refused with GradRentInUse between a token curve's completion and its graduation.

Arguments: none.

|   # | account           | signer | writable |
| --: | ----------------- | ------ | -------- |
|   0 | `curve`           |        |          |
|   1 | `grad_rent`       |        | yes      |
|   2 | `fee_vault`       |        | yes      |
|   3 | `system_program`  |        |          |
|   4 | `event_authority` |        |          |
|   5 | `program`         |        |          |

#### initialize_v1 (deep_amm)

Discriminator `[65, 29, 145, 95, 69, 59, 165, 253]`. A Holder Rewards pool (`reward_model` 2) needs one more account among the remaining accounts (after the listed ones; `@deepliquidity/sdk` `initializeV1Ix` appends it last, after any `support_mint` entries): the deep-rewards `Distributor` of (base token, quote mint), read-only. It must exist already, or the instruction fails with HolderRewardsNeedDistributor (SOL quote) or HolderRewardsNeedSolQuote (any other quote). Before the multi-quote upgrade only a SOL (WSOL) quote is accepted.

Arguments: `init_amount_0` u64, `init_amount_1` u64, `open_time` u64, `creator_fee_on` CreatorFeeOn, `reward_model` u8, `reward_rate` u64.

|   # | account                    | signer | writable |
| --: | -------------------------- | ------ | -------- |
|   0 | `creator`                  | yes    | yes      |
|   1 | `amm_config`               |        |          |
|   2 | `authority`                |        |          |
|   3 | `pool_state`               |        | yes      |
|   4 | `token_0_mint`             |        |          |
|   5 | `token_1_mint`             |        |          |
|   6 | `lp_mint`                  |        | yes      |
|   7 | `creator_token_0`          |        | yes      |
|   8 | `creator_token_1`          |        | yes      |
|   9 | `creator_lp_token`         |        | yes      |
|  10 | `token_0_vault`            |        | yes      |
|  11 | `token_1_vault`            |        | yes      |
|  12 | `create_pool_fee`          |        | yes      |
|  13 | `observation_state`        |        | yes      |
|  14 | `token_program`            |        |          |
|  15 | `token_0_program`          |        |          |
|  16 | `token_1_program`          |        |          |
|  17 | `associated_token_program` |        |          |
|  18 | `system_program`           |        |          |
|  19 | `rent`                     |        |          |

#### veto_root (deep_rewards)

Discriminator `[141, 196, 194, 143, 204, 114, 90, 226]`. `authority` is `RewardsConfig.admin` OR `RewardsConfig.guardian`. Discards a distributor's pending root before it activates.

Arguments: none.

|   # | account       | signer | writable |
| --: | ------------- | ------ | -------- |
|   0 | `authority`   | yes    |          |
|   1 | `config`      |        |          |
|   2 | `distributor` |        | yes      |

#### set_paused (deep_rewards)

Discriminator `[91, 60, 125, 192, 176, 225, 166, 218]`. `authority` is `RewardsConfig.admin` OR `RewardsConfig.guardian`. Pauses new roots and pushes; claims are never paused.

Arguments: `paused` bool.

|   # | account     | signer | writable |
| --: | ----------- | ------ | -------- |
|   0 | `authority` | yes    |          |
|   1 | `config`    |        | yes      |

## 9. Error codes

A code missing from a list is not part of the published IDL.

Anchor custom errors appear as `{"InstructionError":[ix,{"Custom":<code>}]}` and in the logs as
`Error Code: <Name>`. All three programs number from 6000, so map codes per program id.

### deep_curve errors

| code | hex    | name                     | message                                                                                                                                                 |
| ---: | ------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6000 | 0x1770 | Paused                   | Protocol is paused                                                                                                                                      |
| 6001 | 0x1771 | Unauthorized             | Unauthorized                                                                                                                                            |
| 6002 | 0x1772 | ZeroAmount               | Amount must be greater than zero                                                                                                                        |
| 6003 | 0x1773 | CurveComplete            | Bonding curve is complete                                                                                                                               |
| 6004 | 0x1774 | CurveNotComplete         | Bonding curve is not complete                                                                                                                           |
| 6005 | 0x1775 | AlreadyGraduated         | Token already graduated                                                                                                                                 |
| 6006 | 0x1776 | InsufficientReserves     | Insufficient curve reserves                                                                                                                             |
| 6007 | 0x1777 | SlippageExceeded         | Slippage tolerance exceeded                                                                                                                             |
| 6008 | 0x1778 | DeadlineExceeded         | Quote deadline exceeded                                                                                                                                 |
| 6009 | 0x1779 | InvalidFee               | Invalid fee configuration                                                                                                                               |
| 6010 | 0x177a | InvalidParams            | Invalid parameters                                                                                                                                      |
| 6011 | 0x177b | InvalidMetadata          | Invalid token metadata                                                                                                                                  |
| 6012 | 0x177c | InvalidFeeRecipient      | Fee recipient does not match config                                                                                                                     |
| 6013 | 0x177d | Overflow                 | Arithmetic overflow                                                                                                                                     |
| 6014 | 0x177e | InsolventCurve           | Curve account would become insolvent                                                                                                                    |
| 6015 | 0x177f | InsufficientTreasury     | Withdrawal exceeds treasury balance above rent                                                                                                          |
| 6016 | 0x1780 | InvalidPool              | Invalid AMM pool account                                                                                                                                |
| 6017 | 0x1781 | TimelockNotElapsed       | Config update timelock has not elapsed                                                                                                                  |
| 6018 | 0x1782 | NoPendingConfigUpdate    | No config update is queued                                                                                                                              |
| 6019 | 0x1783 | ConfigUpdatePending      | A config update is already queued; cancel it first                                                                                                      |
| 6020 | 0x1784 | ConfigUpdateExpired      | Queued config update expired; cancel and re-queue                                                                                                       |
| 6021 | 0x1785 | LaunchFeeAboveCap        | Launch fee exceeds the hard cap                                                                                                                         |
| 6022 | 0x1786 | PriceFeedInvalid         | Invalid Pyth price account (address, owner, layout or feed)                                                                                             |
| 6023 | 0x1787 | PriceNotFullyVerified    | Pyth price update is not fully verified                                                                                                                 |
| 6024 | 0x1788 | PriceStale               | Pyth price is stale                                                                                                                                     |
| 6025 | 0x1789 | PriceNonPositive         | Pyth price is not positive                                                                                                                              |
| 6026 | 0x178a | PriceConfidenceTooWide   | Pyth price confidence interval too wide                                                                                                                 |
| 6032 | 0x1790 | BelowMinDistribute       | New fee-vault revenue is below the minimum distribute amount                                                                                            |
| 6033 | 0x1791 | InvalidDestination       | (no message in the published IDL)                                                                                                                       |
| 6034 | 0x1792 | DestinationHasOwed       | A removed destination still has owed lamports; distribute first                                                                                         |
| 6035 | 0x1793 | InvalidFeeVault          | Fee vault or its WSOL account does not match this build                                                                                                 |
| 6036 | 0x1794 | InvalidVaultToken        | WSOL leaves the fee vault only through distribute                                                                                                       |
| 6037 | 0x1795 | InvalidRewardModel       | Reward model must be 0 (Standard), 1 (Creator) or 2 (Holder)                                                                                            |
| 6038 | 0x1796 | HolderVaultBelowRent     | Holder vault would stay below rent exemption; init its distributor or wait for more fees                                                                |
| 6039 | 0x1797 | InvalidRewardRate        | Reward rate must be 0 for Standard and 1 to 500 bps for Creator and Holder                                                                              |
| 6040 | 0x1798 | RewardRateAboveMax       | Reward rate is above the current maximum for new launches                                                                                               |
| 6041 | 0x1799 | LaunchFeeAboveMax        | Launch fee in lamports is above the creator's limit (max_launch_fee_lamports)                                                                           |
| 6042 | 0x179a | GraduationImpossible     | Parameters under which a completed curve could not graduate (no SOL or tokens left for the pool)                                                        |
| 6043 | 0x179b | ReferralShareAboveCap    | Referral share is above the 50% ceiling of DEEP's protocol fee                                                                                          |
| 6044 | 0x179c | WrongQuote               | Wrong instruction for this curve's quote (SOL vs token), or the wrong quote mint                                                                        |
| 6045 | 0x179d | QuoteMintNotAllowed      | Quote mint refused by the extension / issuer-control policy                                                                                             |
| 6046 | 0x179e | QuoteLaunchesDisabled    | New launches are disabled for this quote asset                                                                                                          |
| 6047 | 0x179f | QuoteMintChanged         | Quote mint decimals or token program differ from its QuoteConfig                                                                                        |
| 6048 | 0x17a0 | InvalidRoutePool         | Route pool is not a DeepSwap pool of this quote and WSOL                                                                                                |
| 6049 | 0x17a1 | NoTwap                   | Route pool has no TWAP window yet: it needs two swaps at least 900 s apart within the last hour (or send SOL to grad_rent)                              |
| 6050 | 0x17a2 | MigrationFeeBelowRent    | The migration fee does not cover the graduation rent swap; send SOL to grad_rent                                                                        |
| 6051 | 0x17a3 | RentSlippageAboveCap     | Rent slippage bound above the cap                                                                                                                       |
| 6052 | 0x17a4 | DistributorMissing       | The (token, quote) deep-rewards distributor does not exist yet                                                                                          |
| 6053 | 0x17a5 | QuoteNotApproved         | Mint is not an approved quote asset (no matching QuoteConfig)                                                                                           |
| 6054 | 0x17a6 | QuoteMintSplitOnly       | An approved quote mint leaves the fee vault only through distribute_token                                                                               |
| 6055 | 0x17a7 | GradRentInUse            | grad_rent holds this completed token curve's graduation rent (not graduated yet)                                                                        |
| 6056 | 0x17a8 | StaleRoutePool           | Route pool's TWAP is stale (no swap within the last hour): it needs two swaps at least 900 s apart (or send SOL to grad_rent)                           |
| 6057 | 0x17a9 | QuoteMintPaused          | The quote token is paused by its issuer; try again when it is resumed                                                                                   |
| 6058 | 0x17aa | HolderRewardsUnavailable | Holder Rewards are not available for a stock pair; choose Standard or Creator Rewards                                                                   |
| 6059 | 0x17ab | QuoteNotSupportedByAmm   | DeepSwap has no allow entry for this quote mint, so the token could not graduate                                                                        |
| 6060 | 0x17ac | CurveWoundDown           | This curve was closed for good (wind_down_curve); holders use exit_curve                                                                                |
| 6061 | 0x17ad | CurveNotShort            | The curve's quote vault holds everything it owes                                                                                                        |
| 6062 | 0x17ae | ShortMarkNotReady        | The wind-down is not open: the curve must stay marked for 7 days (30 for a small shortage), with the stock not paused                                   |
| 6063 | 0x17af | CurveNotWoundDown        | The curve is not wound down                                                                                                                             |
| 6064 | 0x17b0 | QuoteAccountsBornFrozen  | This buy would complete the curve, but the stock's issuer freezes new accounts, so the token could not graduate; buy less                               |
| 6065 | 0x17b1 | CurveMarked              | The curve is marked short but whole again: send clear_short_mark first                                                                                  |
| 6066 | 0x17b2 | StartValueOutOfBand      | The quote's average price in its route pool puts the start value more than 2x away from the QuoteConfig's reference; try again later                    |
| 6067 | 0x17b3 | RouteAccountsMissing     | Missing remaining accounts: a launch needs the QuoteConfig's sol_route_pool and its observation account, fund_graduation the Config                     |
| 6068 | 0x17b4 | RentPriceOutOfBand       | The quote's average price in its route pool is more than 2x away from the QuoteConfig's reference: send the graduation rent to grad_rent in SOL instead |
| 6069 | 0x17b5 | InvalidExitAccount       | The quote account to pay is frozen, or belongs to an address that cannot sign                                                                           |

### deep_amm errors

| code | hex    | name                         | message                                                                                                    |
| ---: | ------ | ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 6000 | 0x1770 | NotApproved                  | Not approved                                                                                               |
| 6001 | 0x1771 | InvalidOwner                 | Input account owner is not the program address                                                             |
| 6002 | 0x1772 | EmptySupply                  | Input token account empty                                                                                  |
| 6003 | 0x1773 | InvalidInput                 | InvalidInput                                                                                               |
| 6004 | 0x1774 | IncorrectLpMint              | Address of the provided lp token mint is incorrect                                                         |
| 6005 | 0x1775 | ExceededSlippage             | Exceeds desired slippage limit                                                                             |
| 6006 | 0x1776 | ZeroTradingTokens            | Given pool token amount results in zero trading tokens                                                     |
| 6007 | 0x1777 | NotSupportMint               | Not support token_2022 mint extension                                                                      |
| 6008 | 0x1778 | InvalidVault                 | invaild vault                                                                                              |
| 6009 | 0x1779 | InitLpAmountTooLess          | Init lp amount is too less(Because 100 amount lp will be locked)                                           |
| 6010 | 0x177a | TransferFeeCalculateNotMatch | TransferFee calculate not match                                                                            |
| 6011 | 0x177b | MathOverflow                 | Math overflow                                                                                              |
| 6012 | 0x177c | InsufficientVault            | Insufficient vault                                                                                         |
| 6013 | 0x177d | InvalidFeeModel              | Invalid fee model                                                                                          |
| 6014 | 0x177e | NoFeeCollect                 | Fee is zero                                                                                                |
| 6015 | 0x177f | LamportsCalculateError       | Lamports calculate error                                                                                   |
| 6017 | 0x1781 | ProtocolOwnerLocked          | The protocol fee owner is fixed at build time (the DEEP fee vault)                                         |
| 6018 | 0x1782 | InvalidProtocolFeeRecipient  | Protocol fees can only be collected to the DEEP fee vault's token accounts                                 |
| 6019 | 0x1783 | FeeRateAboveCap              | Fee rates exceed the 10% hard cap                                                                          |
| 6020 | 0x1784 | FeeModelMismatch             | Fee model mismatch between the pool, its AmmConfig or the instruction                                      |
| 6021 | 0x1785 | InvalidRewardModel           | Reward model must be 0 (Standard), 1 (Creator) or 2 (Holder)                                               |
| 6022 | 0x1786 | InvalidQuoteSide             | A V1 pool takes fees in its quote token only (WSOL when the pair has it)                                   |
| 6023 | 0x1787 | InvalidRewardRate            | Reward rate must be 0 for Standard and at most 5% for Creator and Holder                                   |
| 6024 | 0x1788 | HolderRewardsNeedSolQuote    | A permissionless Holder Rewards pool must be quoted in SOL, or in a token whose rewards distributor exists |
| 6025 | 0x1789 | RewardRateAboveMax           | Reward rate is above the current maximum for new pools                                                     |
| 6026 | 0x178a | CreatePoolFeeAboveCap        | Create-pool fee exceeds the 0.15 SOL hard cap                                                              |
| 6027 | 0x178b | GraduationPermissionLocked   | The graduation payer's permission cannot be closed                                                         |
| 6028 | 0x178c | InvalidPoolStatus            | Pool status can disable deposits and swaps only; withdrawals are always enabled                            |
| 6029 | 0x178d | HolderRewardsNeedDistributor | A Holder Rewards pool needs its deep-rewards distributor to exist first                                    |
| 6030 | 0x178e | ReferralShareAboveCap        | Referral share is above the 50% ceiling of DEEP's protocol fee                                             |
| 6031 | 0x178f | InvalidRewardRecipient       | A Holder Rewards pool's reward recipient must be the token's holder vault                                  |
| 6032 | 0x1790 | DepositIntoEmptyReserve      | A reserve of this pool is empty: deposits are refused, LPs can still withdraw                              |

### deep_rewards errors

| code | hex    | name                  | message                                                             |
| ---: | ------ | --------------------- | ------------------------------------------------------------------- |
| 6000 | 0x1770 | Unauthorized          | unauthorized                                                        |
| 6001 | 0x1771 | InvalidParams         | invalid parameters                                                  |
| 6002 | 0x1772 | Paused                | paused (claims are never paused)                                    |
| 6003 | 0x1773 | InvalidMint           | invalid mint                                                        |
| 6004 | 0x1774 | UnsupportedRewardMint | unsupported reward mint                                             |
| 6005 | 0x1775 | NotSolDistributor     | not a SOL distributor                                               |
| 6006 | 0x1776 | NotTokenDistributor   | not a token distributor                                             |
| 6007 | 0x1777 | InvalidVault          | invalid vault account                                               |
| 6008 | 0x1778 | NoRoot                | no root has been activated yet                                      |
| 6009 | 0x1779 | ProofTooLong          | proof too long                                                      |
| 6010 | 0x177a | InvalidProof          | invalid Merkle proof                                                |
| 6011 | 0x177b | NothingToClaim        | nothing to claim                                                    |
| 6012 | 0x177c | ExceedsMaxTotal       | claim exceeds the root's total                                      |
| 6013 | 0x177d | RootNotMonotonic      | new root total is below the active one                              |
| 6014 | 0x177e | RootUnfunded          | root promises more than the vault holds                             |
| 6015 | 0x177f | StaleSnapshot         | snapshot slot not newer than the active one, or in the future       |
| 6016 | 0x1780 | NoPendingRoot         | no pending root                                                     |
| 6017 | 0x1781 | RootNotReady          | pending root not yet activatable                                    |
| 6018 | 0x1782 | PushDisabled          | auto-send is disabled (payout mode is CLAIM)                        |
| 6019 | 0x1783 | BelowPushThreshold    | unclaimed amount below the auto-send threshold                      |
| 6020 | 0x1784 | PushUnsupportedAsset  | auto-send is not supported for this reward asset (claim only)       |
| 6021 | 0x1785 | RecipientNotEligible  | recipient cannot receive this payout                                |
| 6022 | 0x1786 | RecipientFrozen       | recipient token account is frozen                                   |
| 6023 | 0x1787 | PriceInvalid          | Pyth SOL/USD price missing, stale or invalid                        |
| 6024 | 0x1788 | Overflow              | arithmetic overflow                                                 |
| 6025 | 0x1789 | ZeroAmount            | amount must be > 0                                                  |
| 6026 | 0x178a | InvalidClaimStatus    | claim status does not match                                         |
| 6027 | 0x178b | VaultShort            | vault cannot cover this payout                                      |
| 6028 | 0x178c | ConfigUpdatePending   | a settings change is already queued                                 |
| 6029 | 0x178d | NoPendingConfigUpdate | no settings change is queued                                        |
| 6030 | 0x178e | ConfigUpdateNotReady  | the queued settings change is not yet applicable                    |
| 6031 | 0x178f | ConfigUpdateExpired   | the queued settings change expired; cancel and re-queue             |
| 6032 | 0x1790 | NotStray              | this token is a reward asset, not stray                             |
| 6033 | 0x1791 | ConfigNotMigrated     | PendingRewardsConfig is in the old layout; run migrate_config first |

## 10. Compute units

Measured (`unitsConsumed`), not estimates, before the mainnet launch: "simulated" = this guide's
examples on 2026-10-06; "live" = confirmed transactions of 2026-10-04. The suggested limits
leave room for the V1 fee paths.

| Instruction                                   | Measured CU                                                   | Suggested limit                    |
| --------------------------------------------- | ------------------------------------------------------------- | ---------------------------------- |
| deep-curve `create_token` (with launch fee)   | 80,964 – 89,964 live                                          | 120,000                            |
| deep-curve `buy`                              | 55,582 simulated; 37,732 – 51,232 live                        | 80,000                             |
| deep-curve `sell`                             | 19,268 simulated; 20,918 – 23,918 live                        | 60,000                             |
| deep-curve `claim_creator_fees`               | 5,751 simulated; 5,902 live                                   | 20,000                             |
| deep-curve `graduate` (creates the pool)      | 185,340 – 191,340 live                                        | 400,000 (`GRADUATE_COMPUTE_UNITS`) |
| deep-amm `swap_base_input`                    | 25,903 – 26,029 simulated; 25,868 – 26,339 live               | 60,000 per swap                    |
| deep-amm `deposit`                            | 26,812 simulated                                              | 60,000                             |
| deep-amm `withdraw`                           | 27,016 simulated                                              | 60,000                             |
| deep-amm `collect_creator_fee_permissionless` | 84,205 simulated (incl. 2 ATA creations, then `NoFeeCollect`) | 150,000                            |
| associated-token create (idempotent)          | 13,413 – 13,417 simulated                                     | 25,000 each                        |

## 11. Example transactions (simulations)

`packages/sdk/examples/` builds real transactions and simulates them on mainnet with
`sigVerify: false`: nothing is signed or sent and no keypair is read. `--rpc <url>` picks the RPC
(default `SOLANA_RPC_URL`, else the public mainnet-beta endpoint; listing every curve or pool
needs one that serves `getProgramAccounts`). `--payer <public key>` chooses whose account the
simulation runs as (default: a funded key read from the Config).

```bash
pnpm --filter @deepliquidity/sdk exec tsx examples/read-curve.ts
pnpm --filter @deepliquidity/sdk exec tsx examples/quote-and-buy.ts --mint <mint>
pnpm --filter @deepliquidity/sdk exec tsx examples/sell.ts --mint <mint>
pnpm --filter @deepliquidity/sdk exec tsx examples/deepswap-swap.ts --mint <graduated mint> [--side sell]
pnpm --filter @deepliquidity/sdk exec tsx examples/deepswap-liquidity.ts --mint <graduated mint>
pnpm --filter @deepliquidity/sdk exec tsx examples/claim-creator-fees.ts
pnpm --filter @deepliquidity/sdk exec tsx examples/watch-launches.ts --seconds 60 --backfill 10
```

Results of the first run (2026-10-06, before the mainnet launch):

| Example                     | Instructions                                                             | Result                                                                                                                                                 |
| --------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `quote-and-buy`             | compute budget, `buy`                                                    | success, 55,732 CU; TradeEvent = quote exactly                                                                                                         |
| `sell`                      | compute budget, `sell`                                                   | success, 19,418 CU; seller received 2,014,919 lamports = quote                                                                                         |
| `deepswap-swap`             | 2 × ATA, wrap, `swap_base_input`, unwrap                                 | success, 53,478 CU; SwapEvent output = quote exactly                                                                                                   |
| `deepswap-swap --side sell` | the same with a buy then a sell of exactly what it bought                | success, 79,381 CU; both SwapEvents = quotes                                                                                                           |
| `deepswap-liquidity`        | 3 × ATA, wrap, swap, `deposit`, `withdraw`, unwrap, zero-slippage limits | success, 120,720 CU                                                                                                                                    |
| `claim-creator-fees`        | `claim_creator_fees`; `collect_creator_fee_permissionless`               | claim: success, CreatorFeesClaimed 15,151,515 lamports. Collect: rejected with `NoFeeCollect` (6014) as expected: no pool had accrued creator fees yet |
| `watch-launches`            | `onLogs` on both programs + backfill                                     | decoded TokenCreated, LaunchFeeCharged, TradeEvent, ConfigUpdated…                                                                                     |

## 12. HTTP API

Base `https://api.deepliquidity.fun`. The OpenAPI 3.1 document is served at
`GET /v1/openapi.json` (`cache-control: public, max-age=300`); its parameters are the API's own
validation schemas and its response schemas are tested against real responses.

| Route                                                         | What                                                                                     |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /v1/tokens`, `/v1/tokens/{mint}`                         | launches with curve state (indexed)                                                      |
| `GET /v1/tokens/{mint}/trades?limit=1..500`                   | curve trades, newest first                                                               |
| `GET /v1/tokens/{mint}/candles?tf=&limit=1..1000`             | `1m 5m 15m 1h 4h 24h 7d` and seconds `1s 5s 15s 30s`                                     |
| `GET /v1/tokens/{mint}/stats`                                 | 24h stats, holders from chain, sanitized metadata                                        |
| `GET /v1/creators/{creator}/tokens`                           | a creator's launches                                                                     |
| `GET /v1/creators/{creator}/history?days=1..90`               | a creator's fees earned and volume, per token and bucket                                 |
| `GET /v1/traders/{wallet}/trades?limit=1..100`                | a wallet's curve and DeepSwap trades                                                     |
| `GET /v1/pools`, `/v1/pools/{address}/tvl`                    | graduation pools with on-chain LP status, TVL history                                    |
| `GET /v1/pairs`, `/v1/pairs/{address}`, `/trades`, `/candles` | every DeepSwap pool, any pair                                                            |
| `GET /v1/locks`, `/v1/locks/{address}/history`                | token and LP locks (`open: false`: locker not live yet)                                  |
| `GET /v1/stocks`                                              | tokenized stock listings (empty while off; 451 where stocks are not available)           |
| `GET /v1/stats`, `/v1/stats/tvl?days=1..90`                   | protocol totals, TVL history                                                             |
| `GET /v1/stats/history?days=1..90`                            | trades, volume, launches, graduations per hour or day                                    |
| `GET /v1/deep-pairs/summary`                                  | DEEP held in DEEP-paired curves and in DeepSwap pools with DEEP on one side              |
| `GET /v1/fusion`, `/v1/fusion/{pool}`                         | pools with a coin launched on DEEP, against another or an approved asset (404 while off) |
| `GET /v1/tokens/:mint/family`                                 | The coins launched on a coin, and what their curves and pools hold of it                 |
| `GET /v1/tokens/originals`                                    | The first coin on DEEP with a ticker or a logo (`ticker`, `image`)                       |
| `GET /v1/stats/fees?days=7\|30\|all`, `/v1/stats/rewards`     | DEEP's trade fees, and creator / holder reward fees, per UTC day and asset               |
| `GET /v1/price/sol`, `/v1/network`, `/v1/status`              | Pyth SOL/USD, cluster info, monitors + program hash check                                |
| `GET /v1/ws` (WebSocket)                                      | `{"subscribe":"tokens"}` / `{"subscribe":"trades:<mint>"}`                               |

Rate limits (per client IP): **300 requests per minute** by default; `/v1/tokens/{mint}/stats` and `/v1/pools/{address}/tvl` **120 per minute**;
`POST /v1/metadata` 10 per minute; `POST /v1/reports` 5 per minute; `POST /v1/launch/mint`
(a mint keypair whose address ends in `deep`, or `vanity: null`) 6 per hour; `POST
/v1/tokens/{mint}/links` 10 per minute per IP and 6 per 10 minutes per mint. Responses carry
`x-ratelimit-limit`, `x-ratelimit-remaining`, `x-ratelimit-reset`; a 429 carries `retry-after`.
An API key (`x-api-key` header, from developers.deepliquidity.fun) gets its tier's higher limit,
counted per key, and scales every route-level limit by the same factor.
WebSocket: 20 topics per connection, 4,096-byte client messages; messages are
`{"topic": "...", "data": TokenSummary | Trade}`. Browser CORS is limited to DEEP's own sites on
the hosted API: call it from a server. Amounts are decimal strings of integers. The API is a
convenience; build transactions from chain reads.

**Candles.** `GET /v1/tokens/{mint}/candles` and `GET /v1/pairs/{address}/candles` return
`Candle[]`, oldest first: `time` (bucket start, unix seconds), `open`, `high`, `low`, `close`,
`volume`. A token's price is in its own pair asset per whole token and its volume in whole units
of that asset (SOL for a SOL pair, DEEP for a DEEP pair); a pair's price is token1 per whole
token0 and its volume is in token1. A candle is built from the spot price right after each
trade; a bucket without a trade is left out, and a candle opens at the previous candle's close
(the first one of a response at its own first price). `tf` is required; `limit` keeps the newest
candles (1 to 1000).

| `tf`                     | Reaches back | Default `limit` | Cached for |
| ------------------------ | ------------ | --------------- | ---------- |
| `1m 5m 15m 1h 4h 24h 7d` | 1000 buckets | 1000            | 2 to 4 s   |
| `1s`                     | 1 hour       | 300             | 1 s        |
| `5s`                     | 4 hours      | 300             | 1 s        |
| `15s`                    | 8 hours      | 300             | 2 s        |
| `30s`                    | 12 hours     | 300             | 2 s        |

A seconds series is for the recent past only: it is built from the trades of its window, and of
those the newest 5,000 (when that cap cuts, the oldest candle it would have split is dropped, so
every candle served is complete). No trade in the window gives `[]`: use a minute timeframe for
older history. Trades of one second are ordered by slot, then event index.

**Live candles.** The data of a `trades:<mint>` frame is a `LiveTrade`: the `Trade` plus `price`
(the spot price right after it, the same number the candles are built from; absent while the
token's creation is not indexed yet), `slot` and `index`. To move the forming candle of any
timeframe: `bucket = floor(timestamp / 1000 / bucketSeconds) * bucketSeconds` (`timestamp` is the
block time in ms, always a whole second); in the current bucket raise `high` / lower `low` to
`price`, set `close = price` and add `solAmount / 10^quoteDecimals` to the volume (`solAmount`
is in base units of the pair asset, `quoteDecimals` is on the `TokenSummary`, 9 for SOL); a new
bucket opens at the previous close. When two frames share a bucket, the one with the higher
`(slot, index)` sets the close. Replace what you drew with the next candles response. The topic
carries a token's curve trades and the swaps of its graduation pool; other DeepSwap pools have no
live topic, so poll `/v1/pairs/{address}/candles`.

### Holder Rewards (deep-rewards)

**Live on mainnet since 2026-10-08.** RewardsConfig
`DikxkBAbVjkB3oT4Qhr7RjUFRXNDmVspXUXivY2etSer` (`rewardsConfigPda()`):

| Setting         | Mainnet value                                                                 |
| --------------- | ----------------------------------------------------------------------------- |
| payout mode     | CLAIM: holders claim, nobody pushes                                           |
| root delay      | 86,400 s = 24 h (on-chain minimum 12 h); a guardian may veto a root meanwhile |
| minimum holding | $10 (`min_holding_usd_micros` 10,000,000), priced from Pyth SOL/USD           |
| push threshold  | $20 (`push_min_usd_micros`), unused in CLAIM mode                             |
| snapshot window | 3 h with a random sample time; a new snapshot waits for the pending root      |

So a distributor gets about one round a day. Rewards are cumulative: a round adds to every
eligible wallet's leaf, an active round can be claimed any time and nothing expires. Wallets
that cannot sign (program-owned accounts, pool and curve vaults, burn addresses, off-curve owners
other than registered Squads vaults) are excluded and their share goes to real holders.

**Distributors are created by DEEP, not permissionlessly.** One distributor per (token mint,
reward asset) at `distributorPda(mint, reward_mint)` (the WSOL mint means native SOL).
`init_distributor` accepts only `RewardsConfig.admin` or `root_authority` as signer; DEEP creates
them with its root authority key. A Holder Rewards pool opened with `initialize_v1` needs the
(token, SOL) distributor to exist (`HolderRewardsNeedDistributor`), so you cannot open one for a
token DEEP has not set up. Reward fees that reach a holder vault before its distributor exists
stay there and are distributed once it does; nothing is lost.

**Automation (DEEP runs it; you do not need to crank anything).** DEEP's fee keeper sends the
permissionless `sweep_holder_fees` (a Holder token's curve reward fees to its holder vault) and
`collect_creator_fee_permissionless` (a Holder pool's reward fees, as WSOL, to the holder vault's
WSOL account). Before each snapshot the rewards job sends the permissionless `unwrap_wsol`
(`rewardsUnwrapWsolIx`), so WSOL becomes claimable SOL, then publishes the tree file and calls
`propose_root` with the root authority; after the 24 h delay anyone may send `activate_root`
(the job does).

**Claiming.** Read the wallet's leaf from the API, then build the claim with `rewardsClaimIx`
(signer: the holder; `claim_sol` or `claim_token`). The first claim per wallet and distributor
pays the rent of its `ClaimStatus` (122 bytes, about 0.0013 SOL), which is never closed: it
records what was already claimed. Proofs are served only for the root that is active on chain, so
a claim built from them verifies.

| Route                                     | What                                                                                     | Limit per IP |
| ----------------------------------------- | ---------------------------------------------------------------------------------------- | -----------: |
| `GET /v1/rewards/{mint}`                  | config, distributors (chain) and rounds                                                  |      120/min |
| `GET /v1/rewards/{mint}/{wallet}`         | per distributor: the wallet's cumulative amount, Merkle proof, `claimed` and `claimable` |      120/min |
| `GET /v1/rewards/wallet/{wallet}`         | the same for every token the wallet has a leaf in                                        |       30/min |
| `GET /v1/rewards/{mint}/tree/{round}`     | the canonical tree file (its sha256 is the root's on-chain `data_hash`)                  |       30/min |
| `GET /v1/rewards/{mint}/snapshot/{round}` | the snapshot behind it (pool, weights, exclusions)                                       |       30/min |
| `GET /v1/rewards/{mint}/verify`           | recomputes the active and the pending root (anyone can check a root during its delay)    |       30/min |
| `POST /v1/rewards/squads`                 | register a Squads v4 multisig so its vaults can receive rewards                          |       10/min |

`claimable` = cumulative − `ClaimStatus.claimed` read on chain (null when the read fails).
An API key raises every route's limit by its tier (section 12).

`https://api.deepliquidity.fun` serves mainnet only.

## 13. Differences from pump.fun and from Raydium CPMM

If your integration was written for pump.fun, change these (verify the pump.fun side against
its own IDL; this list only states DEEP's behaviour):

- Different program, account layouts, discriminators and event names: use the IDLs above.
- `buy` is **exact SOL in** with `min_tokens_out`; `sell` is exact tokens in with
  `min_sol_out`; both take a `deadline` (unix seconds).
- Fees are taken in SOL on both sides (on the input of a buy, on the output of a sell), split
  protocol/creator by bps snapshotted on each curve. The creator's share accrues on the curve and
  is claimed with `claim_creator_fees`; nothing is sent to a fee account during a trade.
- A USD launch fee priced from Pyth, fail-closed (section 7).
- Graduation creates a pool on **DeepSwap (deep-amm)**, not on a third-party DEX, at
  `graduationPoolPda(mint)`, and burns all LP. Completion and graduation are separate steps
  (`CurveCompleted`, then `Graduated` from `graduate`).
- Tokens are legacy SPL Token mints with immutable Metaplex metadata; mint authority revoked, no
  freeze authority.

DeepSwap compared with Raydium CPMM (cp-swap): deep-amm is a fork of raydium-cp-swap commit
`b3187ae` (Apache-2.0; see the SDK's `NOTICE`).

- **Same**: account layouts (PoolState 637 bytes, AmmConfig 236 bytes), instruction names,
  arguments and account order, discriminators, seeds, SwapEvent and the constant-product swap
  maths. A cp-swap integration works by swapping the program id (fees: section 7).
- **Different program id** (`HCrCy6…`), one id for every cluster.
- **Graduation pools live at a deep-curve PDA**, not at the cp-swap pool PDA (section 3).
- `swap_base_output` rejects an `amount_out` ≥ the whole output reserve with
  `InsufficientVault` (6012) instead of panicking.
- Graduation pools charge the creator fee (in WSOL) on top of the trade fee; pools created with
  the permissionless `initialize` never do.
- Not routed by Jupiter yet.

## 14. How this was verified

- IDL ids, every discriminator, account sizes, and every field of every decoded account and
  event are tested against the IDL layout (random bytes decoded both ways).
- The same is checked against live on-chain accounts and the events of recent transactions.
- The packages load and build instructions in a browser bundle with no global `Buffer`.
- The OpenAPI document is tested against the API: route coverage both ways, parameters, rate
  limits, responses.
