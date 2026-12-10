# AGENTS.md

Operating notes for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. Everything here is derived from the files in the tree, so trust it over guesses, and update it when the facts change.

## What this repository is

`robinhood-chain-alerts` is the source of the npm package `hood-alerts` (version 0.1.1): a TypeScript library and self-hostable service that watches Robinhood Chain (chain ID 4663) and sends Telegram and Discord alerts for NOXA and The Odyssey memecoin launches, Odyssey bonding-curve trades and graduations, and Uniswap v3 whale trades.

- Repository name and npm name differ. The repository is `robinhood-chain-alerts`; the package is `hood-alerts`.
- The npm `latest` tag for `hood-alerts` is 0.2.0, a different package published from a different source tree. This repository is 0.1.1. Do not copy API names from 0.2.0 into this code or its docs.
- Homepage: https://nirholas.github.io/robinhood-chain-alerts/
- Source: https://github.com/nirholas/robinhood-chain-alerts
- Primary language: TypeScript (ESM with a CJS build, built by `tsup`)
- Runtime: Node `^22.20.0 || >=24.5.0` (state uses the built-in `node:sqlite`)
- License: proprietary, see `LICENSE`. Do not change it.
- Built on the sibling packages `hoodchain` (https://github.com/nirholas/robinhood-chain-sdk) and `hoodkit` (https://github.com/nirholas/robinhood-chain-kit), both peer dependencies, plus `viem`.

## Repository layout

| Path | What lives there |
|---|---|
| `src/events/` | Event taxonomy and sources: NOXA and Odyssey launches, curve trades, graduations, whale trades, USD pricing, pool registry, `fetchLogRange` |
| `src/rules/` | Zod rule schema, rule engine, per-rule rate limits, on-chain deployer reputation |
| `src/notifiers/` | Telegram and Discord delivery, `renderAlert`, the escapers, platform rate-limit handling |
| `src/bot/` | Shared command router plus the Telegram long-polling and Discord interactions front ends |
| `src/tiers/` | `TIER_POLICIES`, `createEntitlementGate`, static and USDG entitlement providers |
| `src/service/` | Config loader, SQLite `AlertStore`, dispatcher, HTTP endpoints, `main.ts` (the `hood-alerts` bin) |
| `tests/` | Vitest suites, one per area, all offline |
| `examples/` | Runnable scripts (`verify-chain`, `watch-events`, `dry-run-notify`, `deployer-reputation`, `register-discord-commands`) |
| `docs/` | The GitHub Pages site (`index.html`, `site.css`, `sitemap.xml`, `llms.txt`), served from `main:/docs` |
| `.env.example` | Every service variable with its default and meaning |
| `INTEGRATION.md` | Telegram and Discord setup, interactions endpoint, paying for premium |

Public subpaths (see `exports` in `package.json`): `.`, `./events`, `./rules`, `./notifiers`, `./bot`, `./tiers`, `./service`.

## Setup and commands

```bash
npm install
```

| Task | Command |
|---|---|
| typecheck | `npm run typecheck` |
| test (offline, 224 tests) | `npm test` |
| build | `npm run build` |
| run the service from source | `npm run dev` (loads `.env` if present) |
| run the built service | `npm start` (loads `.env` if present) |
| dry run, nothing sent | `DRY_RUN=1 npm start` |
| decode every source against mainnet | `npm run verify:chain` (set `FROM_BLOCK` and `TO_BLOCK`; defaults to the last 20,000 blocks) |
| build image | `docker build -t hood-alerts .` |

There is no lint script. Run `npm run typecheck` and `npm test` before you finish a change.

## Rules for changes

- **Fix bugs test-first.** Write the failing test in `tests/`, see it fail for the reported reason, then fix.
- **Never hardcode a price.** USD values come from live liquidity or are `null`. Unknown is never zero.
- **NOXA has no graduation.** It is an instant launcher with no bonding curve. Keep the rule schema rejecting `graduation` or `curve_trade` for `launchpads: ['noxa']`.
- **Every log query goes through `fetchLogRange`.** The public RPC has a 10,000-log result cap and a block-span cap (10,000,000 blocks for one address, 100,000 for several); `fetchLogRange` handles both and retries rate limits. A failed range must leave the block cursor untouched.
- **Escaping is per context.** Telegram HTML, MarkdownV2 text, MarkdownV2 URL, MarkdownV2 code and Discord embeds each have their own escaper in `src/notifiers/escape.ts`. Token names are hostile input.
- **Tier limits live in one place.** Only `createEntitlementGate` reads `TIER_POLICIES`.
- **Mainnet only.** Neither launchpad exists on testnet (chain 46630). `createEventSources` throws there on purpose.
- `/health` reports `VERSION` from `src/service/runner.ts`; keep it equal to `package.json` (a test pins it).
- Do not add tokens, chains or protocols the code does not use.
- Never commit `.env` files or tokens; configuration comes from environment variables.
- Do not leave TODO comments, stub functions or commented-out code.
- Keep `README.md`, `.env.example` and `INTEGRATION.md` accurate in the same commit as a behaviour change.

## Where to raise things

- Bugs and feature requests: https://github.com/nirholas/robinhood-chain-alerts/issues
- Questions and ideas: https://github.com/nirholas/robinhood-chain-alerts/discussions
- Security issues: report privately at https://github.com/nirholas/robinhood-chain-alerts/security/advisories/new, never in a public issue.
