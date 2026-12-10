# hood-alerts: Telegram and Discord alert bots for Robinhood Chain memecoins

<!-- three.ws:badges -->
[![GitHub stars](https://img.shields.io/github/stars/nirholas/robinhood-chain-alerts?style=flat&logo=github)](https://github.com/nirholas/robinhood-chain-alerts/stargazers) [![Last commit](https://img.shields.io/github/last-commit/nirholas/robinhood-chain-alerts?style=flat)](https://github.com/nirholas/robinhood-chain-alerts/commits) [![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat)](https://github.com/nirholas/robinhood-chain-alerts/pulls) [![AI agent friendly](https://img.shields.io/badge/AI%20agents-AGENTS.md%20%2B%20llms.txt-6d5dfc?style=flat)](https://github.com/nirholas/robinhood-chain-alerts/blob/HEAD/AGENTS.md)
<!-- /three.ws:badges -->


**hood-alerts is a self-hostable TypeScript library and service that watches [Robinhood Chain](https://docs.robinhood.com/chain/) (chain ID 4663) and sends Telegram and Discord alerts for memecoin launches, bonding-curve trades, graduations and whale trades.** It ships as the npm package `hood-alerts` (version `0.1.1`) from this repository, `robinhood-chain-alerts`, and runs as an event pipeline you import, a bot you configure, or a Docker image with SQLite state.

Chain watching is not this package's job. [`hoodchain`](https://github.com/nirholas/robinhood-chain-sdk) already has the launchpad watchers, the sequencer firehose and the Uniswap v3 quote path, and [`hoodkit`](https://github.com/nirholas/robinhood-chain-kit) has the swap decoding. hood-alerts is everything above them, which is where an alert product actually lives:

- a normalized **event taxonomy** over both launchpads, with honest USD values,
- a schema-validated **rule engine** whose rules are data a subscriber can edit from chat,
- **delivery adapters** that get escaping and rate limiting right on both platforms,
- the **bot** command surface,
- an enforced **tier policy**,
- and a **self-hosted service** that survives a restart mid-stream without double-sending or silently skipping a block.

Docs: **https://nirholas.github.io/robinhood-chain-alerts/** (FAQ at [#faq](https://nirholas.github.io/robinhood-chain-alerts/#faq))

## The thing most memecoin alert bots get wrong

Robinhood Chain has two memecoin launchpads and they do not have the same lifecycle. Treating them as one product produces alerts that are simply false.

| | NOXA (`fun.noxa.fi/robinhood`) | The Odyssey (`theodyssey.fun`) |
|---|---|---|
| Model | Instant launcher | pump.fun-style bonding curve with virtual reserves |
| At launch | Deploys the ERC-20, creates a Uniswap v3 pool, seeds single-sided liquidity and locks the LP NFT, all in one transaction | Opens a curve. No pool exists yet |
| Trading | Normal Uniswap v3 swaps from block one | On the curve until it fills |
| Graduation | **Never happens. There is no curve to fill** | `PoolCompleted` + `PoolMigrated` when the curve fills and liquidity moves to a locked Uniswap v3 pool |
| Emits | `launch`, `whale_trade` | `launch`, `curve_trade`, `graduation`, `whale_trade` |

A "NOXA graduation" alert would describe an event that does not exist on chain. hood-alerts encodes that asymmetry in the types and in the rule schema, so an impossible rule is **rejected at validation time** instead of being accepted and never firing:

```ts
import { safeParseRule } from 'hood-alerts/rules'

const result = safeParseRule({ id: 'nope', kinds: ['graduation'], launchpads: ['noxa'] })
console.log(result.success)
// false: "this combination can never fire: NOXA is an instant launcher with no
// bonding curve, so it emits no curve_trade and no graduation"
```

## Event taxonomy

Every event carries a stable id (`kind:txHash:logIndex`), the token, the actor, the block, the transaction hash, a USD value and explorer links.

| Kind | Source | Launchpads | `usdValue` is | Extra fields |
|---|---|---|---|---|
| `launch` | NOXA `TokenLaunched`, Odyssey `TokenCreated` | both | the deployer's initial buy (NOXA), or `null` (Odyssey: the curve holds the liquidity) | `pool`, `pairToken`, `initialBuyAmount`, `positionId`, `instantListing` |
| `curve_trade` | Odyssey `Traded` on a bonding-curve factory | Odyssey only | the native-ETH leg, priced through live WETH/USDG liquidity | `side`, `tokenAmount`, `quoteAmountWei`, `feeWei`, `virtualQuoteWei`, `virtualTokenAmount`, `priceEth` |
| `graduation` | Odyssey `PoolMigrated` | Odyssey only | the quote side used to seed the migrated pool | `pool`, `positionId`, `liquidity`, `tokenUsed`, `quoteUsed` |
| `whale_trade` | Uniswap v3 `Swap` on a tracked memecoin pool | both | the swap's quote leg | `pool`, `quoteToken`, `quoteSymbol`, `side`, `tokenAmount`, `quoteAmount`, `price`, `feeTier` |

### USD values are measured, never assumed

There is no hardcoded price anywhere in this package.

- **USDG legs are the unit of account.** USDG is the chain's fully reserved dollar stablecoin at 6 decimals, so a USDG leg is its own USD value.
- **ETH legs are priced through the chain's own liquidity.** `hoodchain`'s `quoteSwap` is asked for the real output of selling 1 WETH into USDG across every fee tier and two-hop route, cached for 30 seconds and coalesced so a burst of events makes one quote.
- **Anything else is `null`.** A memecoin/memecoin pool has no honest USD value from chain data alone, so the event says so and a `minUsd` rule does not match it. Unknown is never treated as zero (which would satisfy every `maxUsd` filter) or as infinity.

### Evidence: every source decoded against mainnet

`npm run verify:chain` runs the whole read path against the public RPC with no credentials, no database and no writes. This is a run from 2026-12-10, replaying the launchpads' first 1.44 million blocks (the ETH price and the head block are whatever the chain says at run time, so the dollar figures move between runs):

```
$ FROM_BLOCK=61688 TO_BLOCK=1500000 npm run verify:chain

chain 4663, head block 134632798
ETH/USD from live Uniswap v3 liquidity: $1460.29

scanning blocks 61688 to 1500000 (1438313 blocks)

NOXA launches        2621 events  219026ms
  launch       ROBINDOG 0x6399E2Bd8af62C0ac13f55613C3469b67332a6Fd $204.44 block 61869
  launch       HUSK 0x57EB9C9153cfE0277F91Ff8B8604C2D3006a9196 $7.30 block 61987
  launch       JOHN 0x1E963A1539681d0B877570F8bdC000cbE8404fC4 $73.01 block 62204
Odyssey launches        4 events  1951ms
  launch       ROBIN 0xfB4729659eeF22Bfc1c2B680F6F873f8147aaaab unpriced block 983265
  launch       STARDOGE 0x4fdeE044Ef55707334886256F8cf4F02F7d87623 unpriced block 1046896
  launch       SOLHOOD 0xa5270080aA3b95ea0e7B2F5674ecc11D574f2d5e unpriced block 1172940
Odyssey curve trades  110 events  3360ms
  curve_trade  ROBIN 0xfB4729659eeF22Bfc1c2B680F6F873f8147aaaab $14.33 block 983265
  curve_trade  ROBIN 0xfB4729659eeF22Bfc1c2B680F6F873f8147aaaab $71.64 block 1005590
  curve_trade  ROBIN 0xfB4729659eeF22Bfc1c2B680F6F873f8147aaaab $71.64 block 1006117
Odyssey graduations     1 events  1548ms
  graduation   ROBIN 0xfB4729659eeF22Bfc1c2B680F6F873f8147aaaab $5846.07 block 1048638
Whale trades            4 events  70053ms
  whale_trade  LECS 0xF3586397D2aD59D48dbEA600384c72B532b8e686 $519.98 block 1421103
  whale_trade  LECS 0xF3586397D2aD59D48dbEA600384c72B532b8e686 $539.55 block 1423391
  whale_trade  LECS 0x4C401DD77446298E18cCcc4271C0924c27F1Ad9f $511.86 block 1428829

pools discovered and registered for whale watching: 2622
```

Read the ROBIN token across those rows and the taxonomy proves itself: a curve opens (`launch`, unpriced, because a curve holds no pool), trades on the curve (`curve_trade`, priced through the ETH leg), then fills and migrates (`graduation`, $5,846.07 of liquidity seeded at that run's ETH price). NOXA tokens never appear in the middle two rows, because they cannot.

The whale row shows the pool set at work: 2,622 pools were discovered from launchpad activity during the same scan, and the whale watcher queried the 400 newest of them (the `WHALE_POOL_LIMIT` default) with a `$500` floor (the script's `WHALE_MIN_USD` default), which is why it reports 4 trades and not thousands. The public RPC now caps a request spanning several addresses at 100,000 blocks, so this replay also exercises the windowing in `fetchLogRange`.

## Install

```bash
npm install hood-alerts@0.1.1 hoodchain hoodkit viem
```

Node `^22.20.0 || >=24.5.0` (the `engines` range in `package.json`; the service stores state with Node's built-in `node:sqlite`). `hoodchain`, `hoodkit` and `viem` are peer dependencies.

**Pin `0.1.1`.** This repository is the source of `hood-alerts@0.1.1`. As of 2026-12-10 the npm `latest` tag points to `0.2.0`, a different MIT-licensed package with a single entry point and no `hood-alerts/events`, `hood-alerts/rules`, `hood-alerts/notifiers`, `hood-alerts/bot`, `hood-alerts/tiers` or `hood-alerts/service` subpaths, so a bare `npm install hood-alerts` does not give you the API documented below.

## Quickstart: the event pipeline

```ts
import { createHoodClient } from 'hoodchain'
import {
  createEventSources,
  createMemoryPoolRegistry,
  createPriceOracle,
  createTokenMetaReader,
} from 'hood-alerts/events'

const hood = createHoodClient()
const sources = createEventSources({
  client: hood,
  oracle: createPriceOracle(hood),
  tokens: createTokenMetaReader(hood),
  registry: createMemoryPoolRegistry(),
})

const head = await hood.public.getBlockNumber()
for (const source of sources) {
  for (const event of await source.poll(head - 5_000n, head - 2n)) {
    console.log(event.kind, event.symbol, event.usdValue, event.explorer.tx)
  }
}
```

## Quickstart: rules and delivery

```ts
import { matchRules, parseRule } from 'hood-alerts/rules'
import { createTelegramNotifier, renderAlert } from 'hood-alerts/notifiers'

const rules = [
  parseRule({ id: 'whales', name: 'Whale buys over $25k', kinds: ['whale_trade'], minUsd: 25_000, side: 'buy' }),
  parseRule({ id: 'grads', kinds: ['graduation'], launchpads: ['odyssey'] }),
]

const telegram = createTelegramNotifier({ botToken: process.env.TELEGRAM_BOT_TOKEN as string })

for (const { rule } of await matchRules(rules, event)) {
  const result = await telegram.send('-1001234567890', renderAlert(event, { footer: `rule: ${rule.id}` }))
  if (!result.ok) console.error(result.error, 'retryable:', result.retryable)
}
```

To see the exact bytes each platform would receive, with real chain events and no credentials:

```bash
npm run demo:notify
```

## Rules are data

A rule is a JSON document validated by a [Zod](https://zod.dev) schema, so it can be stored per subscriber, edited from a chat command, exported and diffed. The schema is the single source of truth: the bot, the service and the tier policy all validate through it.

| Field | Type | Filter |
|---|---|---|
| `id` | slug | Stable id, unique per subscription |
| `name` | string | Label shown in `/rules` |
| `enabled` | boolean | Off without deleting |
| `kinds` | `launch` / `curve_trade` / `graduation` / `whale_trade` | Which events |
| `launchpads` | `noxa` / `odyssey` | Which launchpad |
| `minUsd`, `maxUsd` | number | USD value band. An unpriced event never matches |
| `minLiquidityUsd`, `maxLiquidityUsd` | number | Deepest known pool's USD reserves |
| `tokens` | address[] | Watchlist. Non-empty means only these tokens |
| `deployers` | address[] | Only these actors |
| `excludeDeployers` | address[] | Never these actors |
| `side` | `buy` / `sell` / `any` | Trade direction (trades only) |
| `reputation.minPriorLaunches` | int | Deployer's prior launches as of the event's block |
| `reputation.maxPriorLaunches` | int | Rejects serial deployers |
| `reputation.maxRuggedLaunches` | int | Rejects deployers with drained pools |
| `reputation.requireLpLocked` | boolean | LP NFT held by the launchpad locker |
| `rateLimit.maxPerHour` | int | Cap per rolling hour |
| `rateLimit.minIntervalSeconds` | int | Minimum gap between alerts |

Evaluation is lazy and ordered: cheap in-memory filters run before anything that costs an RPC call, so a rule that rejects an event on its kind never triggers a pool balance read. With thousands of subscriptions that is the difference between keeping up with the chain and not.

### Deployer reputation is derived on chain

Nothing is scraped, self-reported or scored by a model.

- **Prior launches**: `TokenLaunched` logs on the NOXA factory indexed by `deployer`, plus `TokenCreated` on the three Odyssey factories indexed by `creator`. Both queries are topic-selective. The public RPC caps one request at 10,000,000 blocks for a single address (100,000 when the address filter has several), so `fetchLogRange` reads that limit from the error and walks the history in windows; the three Odyssey factories are queried one address at a time to keep the window count low. Counted relative to the event's own block, so replaying a historical range gives the same answer twice.
- **LP locked**: `NonfungiblePositionManager.ownerOf(positionId)` equals the NOXA locker contract. That is the launchpad's own permanent-lock mechanism, read directly rather than trusted from a UI badge.
- **Drained**: a prior launch whose pool quote reserve is now below the rug threshold (default $50). This is a **heuristic** and is labelled as one everywhere it appears: a token that never traded and a token whose liquidity was pulled both end up with an empty pool. Pair it with `minPriorLaunches` for a meaningful signal.

```bash
npx tsx examples/deployer-reputation.ts 0xYourDeployerAddress
```

## Escaping, because that is how alert bots die

Memecoin names are adversarial input by nature. A token called `WHO_LET_THE` italicises half a MarkdownV2 message; a token called `<b>RUG` injects markup under HTML parse mode. Either way Telegram answers `400 Bad Request: can't parse entities` and the alert is lost.

Each context gets its own escaper and its own tests, because the rules are not symmetric even within one platform:

| Context | Escaped |
|---|---|
| Telegram MarkdownV2 text | all 18 of ``_*[]()~`>#+-=\|{}.!`` |
| MarkdownV2 link URL | only `)` and `\` (escaping the full set corrupts query strings) |
| MarkdownV2 code span | only `` ` `` and `\` |
| Telegram HTML text | `&`, `<`, `>` |
| Telegram HTML attribute | the above plus `"` |
| Discord embeds | ``\*_~`\|>[]()`` |

Telegram delivery defaults to HTML: three special characters instead of eighteen makes a malformed-entity 400 far less likely on hostile input. Truncation is surrogate-pair aware, so a long emoji-bearing name is cut cleanly instead of ending in a replacement character.

## Rate limiting, per each platform's actual contract

The two platforms do not work the same way, and treating them the same is how a bot gets throttled into silence.

- **Telegram** answers `429` with `parameters.retry_after` in **whole seconds** and expects exactly that wait. hood-alerts honours it (falling back to the `Retry-After` header, then to exponential backoff), caps the total wait at `maxWaitMs` so one throttled chat cannot stall the dispatch loop, and treats `400`/`403` as permanent so a deleted chat or a blocked bot stops being retried forever.
- **Discord** publishes a per-route bucket on every response (`X-RateLimit-Remaining`, `X-RateLimit-Reset-After` in **fractional seconds**). The correct behaviour is to not send once a bucket is exhausted rather than to send and spend a 429, so the adapter waits before the request. A 429 that still slips through carries `retry_after` as a float, and `X-RateLimit-Global` is applied to every route rather than only the one that hit it.

## The service

One process: poll the chain, match rules, queue deliveries, drain the queue, serve health and metrics.

```bash
cp .env.example .env      # nothing is required for a dry run
npm install
npm run build
DRY_RUN=1 npm start
```

`npm start` and `npm run dev` load `.env` from the working directory (`node --env-file-if-exists=.env`). The Docker image does not copy a `.env`; pass variables with `-e` or `--env-file`.

```bash
docker build -t hood-alerts .
docker run --rm -p 8080:8080 -v hood-alerts-data:/app/data \
  -e TELEGRAM_BOT_TOKEN=123456789:AA... hood-alerts
```

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness, head block, last poll, configured platforms |
| `GET /ready` | 503 when the poll loop has stalled, so an orchestrator restarts a process that is alive but no longer ingesting |
| `GET /metrics` | Prometheus text: subscriptions, outbox by status, deliveries per hour, tracked pools, per-source cursor and lag |
| `POST /discord/interactions` | Discord slash commands (Ed25519 verified) |

### Surviving a restart mid-stream

This is the part that is easy to get wrong and expensive to get wrong: an alert bot that double-sends is spam, and one that skips a range misses the launch its subscribers paid for.

1. **Never double-send.** Every potential delivery has a deterministic primary key, `eventId|subscriptionId|ruleId`, and the event id comes from the transaction hash and log index. Re-processing a block range regenerates identical keys, so the second pass inserts nothing.
2. **Never silently skip.** The block cursor advances only after every event in a chunk has been enqueued and committed. A crash mid-chunk leaves the cursor at the start of that chunk, so the range is re-read. A failed RPC call leaves it untouched for the same reason.
3. **Never lose an enqueued alert.** Queued rows live in an outbox until they are delivered or dead-lettered. On startup, rows left in `sending` (a crash mid-flight) return to `pending` and are retried.

The one honest caveat: if the process dies after the platform accepted a message but before the row was marked `sent`, that alert goes out twice. Neither the Telegram nor the Discord send API takes a client-supplied idempotency key, so that window cannot be closed from here. Everything outside it is exactly once.

All three properties are tested, including a simulated crash part way through writing a batch:

```
✓ cursor semantics > leaves the cursor untouched when a source throws, so nothing is skipped
✓ dedupe > enqueues an event once even when the same range is processed twice
✓ crash recovery > re-processes only the unfinished range after a crash mid-batch
✓ crash recovery > returns rows abandoned in flight to the queue on restart
```

## Bot command reference

The same router serves Telegram (long polling, so no public URL, TLS certificate or inbound firewall rule is needed) and Discord (slash commands over the HTTP interactions endpoint). Every command answers bad input with a specific, actionable message.

| Command | What it does |
|---|---|
| `/start`, `/help` | Every command, plus the launchpad lifecycle explanation |
| `/subscribe [target]` | Send alerts here with a starter rule set. On Discord the target may be a webhook URL or a channel id; it defaults to the current channel |
| `/unsubscribe [id]` | Stop a subscription. Lists them when there is more than one |
| `/rules` | Every rule on every subscription, with its filters |
| `/rule add {json}` | Add a rule. Validation errors come back as the field that failed |
| `/rule rm\|on\|off <id>` | Remove, enable or disable a rule |
| `/threshold <rule> <usd>` | Set a rule's minimum USD value |
| `/watch <token> [rule]` | Add a token to a rule's watchlist |
| `/unwatch <token> [rule]` | Remove one |
| `/tier` | Your tier, its limits, and where the entitlement came from |
| `/status` | Subscriptions, rule counts, alerts used this hour |
| `/link [address] [signature]` | Link the wallet that pays. Send it bare to get the message to sign |
| `/upgrade` | How to go premium on this deployment |

Register the Discord slash commands with:

```bash
DISCORD_APPLICATION_ID=... DISCORD_BOT_TOKEN=... npm run register:discord
```

[INTEGRATION.md](./INTEGRATION.md) has the full Telegram and Discord setup, including the interactions endpoint.

## Tiers are enforced, not advertised

Every limit maps to a real cost the service pays, and the check lives in exactly one place (`createEntitlementGate`). The bot asks it before accepting a subscription or a rule; the dispatcher asks it before queuing a delivery. Nothing else reads the policy table, so the two cannot disagree about who is premium.

| | Free | Premium |
|---|---|---|
| Subscriptions | 1 | 10 |
| Rules per subscription | 3 | 50 |
| Filters per rule | 3 | 24 |
| Watchlist size | 5 | 500 |
| Alerts per hour | 30 | 2,000 |
| Delivery delay | 60s | none |
| Liquidity and reputation filters | no | yes |
| Event kinds | `launch`, `graduation`, `whale_trade` | all four, including the `curve_trade` firehose |

The delivery delay is enforced in the outbox (the row carries `not_before`), so it survives a restart instead of being a `setTimeout` a crash erases.

### Entitlements: what actually ships

`EntitlementProvider` is a one-method interface and two implementations ship. **Both work; neither is a placeholder.**

1. **`createStaticEntitlementProvider` is the documented default.** Premium comes from `PREMIUM_SUBSCRIBERS` (or `ALL_PREMIUM=1` for a private deployment). No dependencies, works offline, and is what a self-hoster running the bot for their own community wants.
2. **`createUsdgEntitlementProvider` is a working on-chain rail.** It reads USDG `Transfer` logs from a subscriber's linked wallet to the operator's `USDG_RECEIVER` and accrues subscription time from those real payments: each payment buys `floor(amount / price)` periods, starting from whenever the current entitlement would have lapsed, so renewing early extends rather than overwrites. No facilitator, no card processor, no third-party service. USDG is the chain's own dollar and the ledger is the chain.

Wallet linking is signature-verified (EIP-191 `personal_sign` over a server-issued, single-use nonce), so nobody inherits a paying subscriber's entitlement by pasting their address.

```env
ENTITLEMENTS=both
USDG_RECEIVER=0xYourReceivingAddress
PREMIUM_PRICE_USDG=25
PREMIUM_PERIOD_DAYS=30
PAYMENTS_FROM_BLOCK=12000000
```

A deliberate non-choice: hood-alerts does **not** wire the sibling `hood402` x402 rail. x402 prices a single HTTP request, and a subscription is not a request. Bolting one onto the other would have produced a payment integration that demos but does not work. The USDG provider is the honest version of the same idea, and `EntitlementProvider` is one method wide for anyone who wants a different one.

## API

| Export | From | What it is |
|---|---|---|
| `createEventSources` | `hood-alerts/events` | Every source for a mainnet client. Throws on testnet, where neither launchpad exists |
| `createNoxaLaunchSource`, `createOdysseyLaunchSource`, `createOdysseyCurveTradeSource`, `createOdysseyGraduationSource`, `createWhaleTradeSource` | `hood-alerts/events` | The sources individually |
| `createPriceOracle`, `createStaticPriceOracle` | `hood-alerts/events` | USD valuation from live liquidity, or a fixed rate |
| `createLiquidityReader` | `hood-alerts/events` | Pool reserves in USD, cached |
| `createMemoryPoolRegistry` | `hood-alerts/events` | The tracked memecoin pool set |
| `fetchLogRange` | `hood-alerts/events` | `eth_getLogs` that bisects on the result cap and retries rate limits |
| `parseRule`, `safeParseRule`, `ruleSchema`, `subscriptionSchema` | `hood-alerts/rules` | Rule validation |
| `evaluateRule`, `matchRules` | `hood-alerts/rules` | The engine |
| `checkRateLimit`, `createMemoryRateLimitStore` | `hood-alerts/rules` | Per-rule rate limiting |
| `createRpcReputationProvider` | `hood-alerts/rules` | On-chain deployer history |
| `renderAlert` | `hood-alerts/notifiers` | One event rendered for both platforms |
| `createTelegramNotifier`, `createTelegramClient` | `hood-alerts/notifiers` | Telegram Bot API |
| `createDiscordWebhookNotifier`, `createDiscordBotNotifier` | `hood-alerts/notifiers` | Discord, both delivery paths |
| `createCaptureNotifier` | `hood-alerts/notifiers` | Records instead of sending. Backs `DRY_RUN=1` |
| `escapeMarkdownV2`, `escapeHtml`, `escapeDiscordMarkdown` | `hood-alerts/notifiers` | The escapers, individually testable |
| `createCommandRouter`, `COMMANDS` | `hood-alerts/bot` | The shared command surface |
| `createTelegramBot` | `hood-alerts/bot` | Long-polling front end |
| `createDiscordInteractionHandler`, `registerDiscordCommands`, `verifyDiscordSignature` | `hood-alerts/bot` | Slash commands and Ed25519 verification |
| `TIER_POLICIES`, `createEntitlementGate` | `hood-alerts/tiers` | The policy table and the one chokepoint |
| `createStaticEntitlementProvider`, `createUsdgEntitlementProvider` | `hood-alerts/tiers` | Who is premium |
| `AlertStore` | `hood-alerts/service` | SQLite state: subscriptions, outbox, cursors, pools, links |
| `createDispatcher` | `hood-alerts/service` | `pollOnce` and `flushOnce` |
| `createService`, `loadConfig` | `hood-alerts/service` | The whole thing, wired |

## Limits and caveats

- **Mainnet only.** NOXA and The Odyssey are deployed on chain 4663. Building sources against testnet throws rather than reporting an empty chain as "no launches".
- **Whale trades cover a tracked pool set, not every pool on the chain.** A topic-only Uniswap v3 `Swap` query overflows the public RPC's 10,000-log result cap in under 2,000 blocks, so "watch everything" is not something the endpoint can serve. The pool set is assembled from launchpad activity (NOXA pools at launch, Odyssey pools at graduation), capped by `WHALE_POOL_LIMIT` newest-first, with every subscriber's watchlist tokens pinned on top of the cap. A pool the service has never seen a launch for is not watched.
- **A fresh database starts `INITIAL_LOOKBACK_BLOCKS` behind the head.** Deleting the SQLite file loses subscriptions and replays that window. Mount it on a volume.
- **Liquidity is total pool reserves, not tradeable depth.** For concentrated Uniswap v3 positions the reserve inside the active tick can be far smaller. Read `minLiquidityUsd` as "how much is in there", not "how much I can sell into".
- **The rug figure is a heuristic**, defined precisely above. It is evidence, not a verdict.
- **Rate-limit quota is consumed at enqueue, not at send.** An alert that is queued and then dead-lettered still counted against the hour. Counting at send time would let one block's events blow through every cap before the first delivery.
- **The public RPC throttles bursts.** Above a few hundred tracked pools, set `ROBINHOOD_RPC_URL` to a dedicated endpoint.
- **There is no shared bot to subscribe to.** This repository is the code. You create the Telegram bot or Discord application, run the service, and decide who is premium.
- **Alerts cover memecoin launchpad activity only.** The four event kinds above are the whole taxonomy: there are no price-move, holder-milestone or X (Twitter) posting alerts in this package.

## Development

```bash
npm install
npm run typecheck
npm test               # 224 tests
npm run build
npm run verify:chain   # against the real RPC, no credentials
```

## FAQ

### What is hood-alerts?

hood-alerts is a TypeScript library and self-hostable service that reads Robinhood Chain (chain ID 4663) logs and delivers alerts to Telegram and Discord. It emits four event kinds: `launch`, `curve_trade`, `graduation` and `whale_trade`, from the NOXA and The Odyssey launchpads and from Uniswap v3 swaps on tracked memecoin pools.

### Why does `npm install hood-alerts` not match this README?

The npm `latest` tag for `hood-alerts` is `0.2.0`, a different package (MIT license, one entry point, a different detector set). This repository is the source of `0.1.1`, so install `hood-alerts@0.1.1` to get the `hood-alerts/events`, `/rules`, `/notifiers`, `/bot`, `/tiers` and `/service` subpaths documented here, or clone the repository and run `npm run build`.

### Do I need API keys, an RPC key or a database to try it?

No. The service starts with no credentials against the public mainnet RPC (`https://rpc.mainnet.chain.robinhood.com`), and `DRY_RUN=1` renders and logs every alert instead of sending it. State lives in one SQLite file (`DB_PATH`, default `./data/hood-alerts.sqlite`) written with Node's built-in `node:sqlite`. You only need a Telegram bot token, a Discord webhook URL or a Discord application when you want real delivery.

### Which launchpads and networks does it watch?

NOXA and The Odyssey on Robinhood Chain mainnet. Testnet (chain 46630) has neither launchpad, so `createEventSources` throws and the service refuses `NETWORK=testnet` instead of reporting an empty chain. Whale trades come from Uniswap v3 `Swap` logs on a tracked pool set (at most `WHALE_POOL_LIMIT`, default 400, newest first, plus every subscriber's watchlist), not from every pool on the chain.

### Why is there no graduation alert for NOXA tokens?

NOXA is an instant launcher: it creates a Uniswap v3 pool and locks the LP NFT in the launch transaction, so there is no bonding curve to fill. Only The Odyssey emits `PoolMigrated`. A rule such as `{ kinds: ['graduation'], launchpads: ['noxa'] }` is rejected by `safeParseRule` because it can never fire.

### How does it avoid duplicate or missed alerts after a restart?

Each delivery has the primary key `eventId|subscriptionId|ruleId`, built from the transaction hash and log index, so re-reading a block range inserts nothing twice. The block cursor advances only after every event in a chunk is committed to the outbox, and rows left in `sending` by a crash return to `pending` on startup. One window remains: if the process dies after Telegram or Discord accepted a message and before the row is marked `sent`, that alert is sent twice, because neither API takes an idempotency key.

### Where do the USD values come from?

USDG legs count as dollars (6 decimals). ETH legs are priced by asking `hoodchain` for the real output of selling 1 WETH into USDG across the fee tiers and two-hop routes, cached for 30 seconds. Anything else has `usdValue: null`, and `minUsd` and `maxUsd` rules never match a null. No price is hardcoded.

### How do the free and premium tiers work, and does it use x402?

The tier table in `TIER_POLICIES` is enforced by `createEntitlementGate`: free allows 1 subscription, 3 rules and 30 alerts per hour with a 60 second delay; premium allows 10 subscriptions, 50 rules and 2,000 alerts per hour with no delay. Premium comes from `PREMIUM_SUBSCRIBERS` or `ALL_PREMIUM=1` by default, or from USDG `Transfer` logs sent to your `USDG_RECEIVER` by a signature-linked wallet when `ENTITLEMENTS` is `usdg` or `both`. It does not use x402, because x402 prices one HTTP request and a subscription is not one.

## License

Proprietary, all rights reserved. See [LICENSE](./LICENSE).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/robinhood-chain-alerts&type=Date)](https://www.star-history.com/#nirholas/robinhood-chain-alerts&Date)

<!-- three.ws:growth -->
## Support the project

If robinhood-chain-alerts saves you time, **[star it on GitHub](https://github.com/nirholas/robinhood-chain-alerts)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=robinhood-chain-alerts%3A%20Telegram%20%2B%20Discord%20alert%20bots%20for%20Robinhood%20Chain%20memecoins%3A%20new%20launches%2C%20graduations%2C%20whale%20trades&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-alerts) · [Share on Bluesky](https://bsky.app/intent/compose?text=robinhood-chain-alerts%3A%20Telegram%20%2B%20Discord%20alert%20bots%20for%20Robinhood%20Chain%20memecoins%3A%20new%20launches%2C%20graduations%2C%20whale%20trades%20https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-alerts) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-alerts) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-alerts&t=robinhood-chain-alerts%3A%20Telegram%20%2B%20Discord%20alert%20bots%20for%20Robinhood%20Chain%20memecoins%3A%20new%20launches%2C%20graduations%2C%20whale%20trades) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Frobinhood-chain-alerts&title=robinhood-chain-alerts%3A%20Telegram%20%2B%20Discord%20alert%20bots%20for%20Robinhood%20Chain%20memecoins%3A%20new%20launches%2C%20graduations%2C%20whale%20trades)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/robinhood-chain-alerts` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/robinhood-chain-alerts/issues) or [start a discussion](https://github.com/nirholas/robinhood-chain-alerts/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/robinhood-chain-alerts)](https://github.com/nirholas/robinhood-chain-alerts/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
