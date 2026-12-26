<p align="center">
  <a href="https://deepliquidity.fun"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/deep-hero-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/deep-hero-light.svg" />
    <img src="./assets/deep-hero-dark.svg" alt="deep-sdk: the TypeScript SDK for DEEP. Code builds a deep-curve buy transaction." width="100%" />
  </picture></a>
</p>

<p align="center">
  <a href="https://deepliquidity.fun"><b>App</b></a> ·
  <a href="./docs/INTEGRATORS.md">Integration guide</a> ·
  <a href="https://api.deepliquidity.fun/v1/openapi.json">API (OpenAPI 3.1)</a> ·
  <a href="https://developers.deepliquidity.fun">Developers</a> ·
  <a href="https://x.com/LaunchOnDL">X @LaunchOnDL</a> ·
  <a href="https://t.me/LaunchOnDL">Telegram chat</a>
</p>

---

DEEP runs three Solana programs. **deep-curve** is the launchpad: every token starts on a bonding
curve and graduates when the curve sells out. **DeepSwap** (deep-amm) is DEEP's own
constant-product AMM: graduation seeds a pool there and burns its LP tokens, and anyone can open
pools for any two tokens. **deep-rewards** pays a token's Holder Rewards to its holders. This
repository has everything a wallet, trading terminal, bot or aggregator needs to support them.

## Install

```bash
npm install @deepliquidity/sdk @deepliquidity/curve-math @solana/web3.js
npm install @deepliquidity/shared-types   # optional: types for the DEEP HTTP API
```

The current version is **0.3.1**. ESM only, with TypeScript declarations. Works in Node ≥ 22 and
in browser bundles.

| Package                                                  | What it does                                                                                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`@deepliquidity/sdk`](./packages/sdk)                   | PDAs, instructions (create, buy, sell, claim, swap, add/remove liquidity, create pool, claim holder rewards), account and event decoders, Token-2022 aware quotes, the program IDLs |
| [`@deepliquidity/curve-math`](./packages/curve-math)     | The bonding-curve and fee maths in integer `bigint`, bit-for-bit identical to the on-chain program                                                                                  |
| [`@deepliquidity/shared-types`](./packages/shared-types) | Types for the public DEEP API (tokens, trades, candles, pools, pairs, rewards, stocks)                                                                                              |

On npm: [`@deepliquidity/sdk`](https://www.npmjs.com/package/@deepliquidity/sdk),
[`@deepliquidity/curve-math`](https://www.npmjs.com/package/@deepliquidity/curve-math),
[`@deepliquidity/shared-types`](https://www.npmjs.com/package/@deepliquidity/shared-types).
Each package has its readable source in `src/`.

## Quick start: quote and build a curve buy

```ts
import { quoteBuyV1 } from "@deepliquidity/curve-math";
import { applySlippage, buyIx, curveFees, curvePda, decodeBondingCurve } from "@deepliquidity/sdk";
import { ComputeBudgetProgram, Connection, PublicKey, Transaction } from "@solana/web3.js";

const conn = new Connection("https://api.mainnet-beta.solana.com", "confirmed"); // or your own RPC;
const mint = new PublicKey("<mint>");
const user = new PublicKey("<wallet>");

const curve = decodeBondingCurve((await conn.getAccountInfo(curvePda(mint)))!.data);
// the token's own terms: DEEP's buy and sell rate, its reward rate and reward model
const fees = curveFees(curve);
const q = quoteBuyV1(curve.state, 100_000_000n, fees); // 0.1 SOL in, fees included
const tx = new Transaction().add(
  ComputeBudgetProgram.setComputeUnitLimit({ units: 80_000 }),
  buyIx({
    user,
    mint,
    amount: 100_000_000n,
    minOut: applySlippage(q.tokensOut, 100), // 1% slippage floor
    deadline: BigInt(Math.floor(Date.now() / 1000) + 60),
  }),
);
// sign with the user's wallet and send
```

More in [`packages/sdk/examples`](./packages/sdk/examples): watch launches live, read a curve,
quote and buy, sell, swap on DeepSwap, add and remove liquidity, claim creator fees. Every
example builds real transactions and **simulates** them by default; none of them reads a
keypair.

## What you can build

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/deep-curve-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/deep-curve-light.svg" />
    <img src="./assets/deep-curve-dark.svg" alt="A bonding curve fills as people buy. When it sells out the token graduates into a DeepSwap pool and the LP tokens are burned." width="100%" />
  </picture>
</p>

- **Launchpad**: detect new launches, read curve progress, quote and build buys and sells with
  slippage and deadlines, follow a token to graduation and its DeepSwap pool.
- **DEX**: quote and build swaps on any DeepSwap pool, including Token-2022 transfer fees and
  ScaledUiAmount multipliers; add and remove liquidity; create pools.
- **Fees, exactly**: DEEP's per-side fee on the curve and on DeepSwap, each token's and each
  pool's own reward model (Standard, Creator Rewards or Holder Rewards) and rate, the LP share
  and the USD launch fee priced from Pyth, with the programs' own rounding.
- **Holder Rewards**: read a token's reward rounds, verify a Merkle proof offline and build
  the claim.
- **Token pairs**: curves quoted in an approved token as well as SOL: read a curve's `quoteMint`
  and its `QuoteConfig`, and build `createTokenV2Ix`, `buyV2Ix`, `sellV2Ix` and the token-quoted
  graduation (`fundGraduationIxs`, `graduateV2Ixs`).
- **Events**: decode `TokenCreated`, `Trade`, `Graduated` and DeepSwap `SwapEvent` straight
  from transaction logs; every curve event carries its `quoteMint`.
- **IDLs**: `@deepliquidity/sdk/idl/deep_curve.json`, `deep_amm.json` and `deep_rewards.json`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/deep-fees-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./assets/deep-fees-light.svg" />
    <img src="./assets/deep-fees-dark.svg" alt="The fee of a trade goes to two places: the pool's liquidity providers and DEEP." width="100%" />
  </picture>
</p>

A trade pays one total fee per side. On DeepSwap one part stays in the pool with its liquidity
providers and one part is DEEP's protocol fee; a token with Creator Rewards or Holder Rewards
adds its own reward rate on top. Read the rates from the token's or the pool's account
(`curveFees`, and the pool quotes in `@deepliquidity/sdk`): never assume a default.

## What is live on mainnet

- Launches on Deep Curve paired with **SOL**, **DEEP** or **ZEC**, graduation into a DeepSwap
  pool with the LP tokens burned.
- DeepSwap pools for any two tokens: swaps, adding and removing liquidity, creating a pool.
- The three reward models: Standard, Creator Rewards, Holder Rewards.
- The public HTTP API and WebSocket: tokens, trades, candles, pools, pairs, rewards and stocks.

## Token pairs

A Deep Curve token launches against SOL or against an approved quote asset. Read the pair before
formatting any amount: `decodeBondingCurve(data).quoteMint` (`PublicKey.default` = SOL). On a
token-quoted curve the reserves, fees and `TradeEvent.solAmount` are in the quote's base units
(DEEP has 6 decimals, ZEC has 8), and trades use `buyV2Ix` / `sellV2Ix`; a SOL curve keeps
`buyIx` / `sellIx`, unchanged. Details in
[`packages/sdk`](./packages/sdk#token-pairs-curves-quoted-in-deep) and the
[CHANGELOG](./packages/sdk/CHANGELOG.md).

**Updating from 0.2.0.** Go straight to 0.3.1. The one change you have to make is for launches
on a token pair: `createTokenV2Ix` needs the quote's `solRoutePool`
(`decodeQuoteConfig(data).solRoutePool`). SOL launches, every buy, sell and swap, and claims need
no change. The [CHANGELOG](./packages/sdk/CHANGELOG.md) has the full list.

**Event layout:** deep-curve appends `quote_mint` (32 bytes) to its events, SOL curves included.
This SDK is length-tolerant; a decoder that rejects trailing bytes must be regenerated from the
IDLs.

## Programs

| Program             | Mainnet address  |
| ------------------- | ---------------- |
| deep-curve          | `7czURwVLkQpcF1HVhhZU5GGzvPA8YniogZY1BhZHCDtA`   |
| DeepSwap (deep-amm) | `HCrCy6bzHhZ1b6bXwQAucEFkKXyzYMh3hgAR8UPrYSEP`     |
| deep-rewards        | `4z2KpxUcdNFXFpzxKtcmTv6aDMqE4CMLCdbYExLYeDE2` |

In code: `DEEP_CURVE_PROGRAM_ID`, `DEEP_AMM_PROGRAM_ID` and `DEEP_REWARDS_PROGRAM_ID` from
`@deepliquidity/sdk`. The programs' source and the steps to verify the deployed binaries are in
[contracts](https://github.com/Deep-Liquidity/contracts).

Account layouts with byte offsets, PDA seeds, events, error codes, compute budgets and the
differences from pump.fun and Raydium CPMM are in the **[integration guide](./docs/INTEGRATORS.md)**.
The public HTTP API is described at
[`api.deepliquidity.fun/v1/openapi.json`](https://api.deepliquidity.fun/v1/openapi.json).

## Status

DEEP is live on **Solana mainnet** since 8 October 2026. Nothing in these packages sends a
transaction on its own.

## License

MIT, except code ported from Raydium cp-swap, which is Apache-2.0 (see [`NOTICE`](./NOTICE) and
[`LICENSE-APACHE`](./LICENSE-APACHE)).

## Links

[Website and app](https://deepliquidity.fun) · [Docs](https://docs.deepliquidity.fun/docs) · [Developers](https://developers.deepliquidity.fun) · [Blog](https://blog.deepliquidity.fun) · [Status](https://status.deepliquidity.fun) · [X](https://x.com/LaunchOnDL) · [Telegram chat](https://t.me/LaunchOnDL) · [Launch alerts](https://t.me/DeepDeploys) · [@Deep_Terminal_Bot](https://t.me/Deep_Terminal_Bot)
