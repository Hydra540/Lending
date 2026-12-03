# SoneVibe V3 stats

Builds `docs/data/v3-stats.json` (TVL, 24h volume, 24h fees, fee APR) from BNB Chain only: no indexer, API or database.
Run by `.github/workflows/v3-stats.yml` about every 15 minutes.

## Run locally

```sh
cd scripts/v3-stats
npm ci
node index.mjs
```

| Env var | Default | Meaning |
| --- | --- | --- |
| `V3_STATS_RPCS` | public BNB Chain RPCs | Comma-separated RPC URLs, tried in order with retries. Set it as a repository secret to use private endpoints. The RPC must support `eth_getLogs` over a few thousand blocks. |
| `V3_STATS_OUT` | `docs/data/v3-stats.json` | Output file. |
| `V3_STATS_LOG_RANGE` | `5000` | Max blocks per `eth_getLogs` call (halved automatically on range errors). |

## Data rules

- **Pools**: `PoolCreated` logs of the factory `0xE8F28c9702526A309EF7B74c3B9d7579861b5fe0`, starting at its deploy block 137120115. Later runs only scan new blocks.
- **Snapshot**: every value is read at `head - 3` blocks.
- **TVL**: the token balances held by each pool contract (this includes uncollected fees).
- **USD prices**, using the same rules as the page: USDT/USDC/BUSD and the other listed stablecoins = $1. WBNB comes from the deepest SoneVibe V3 USDT/WBNB pool, or from the PancakeSwap V2 pair when that pool has no liquidity. Other tokens are priced through a pool against USDT or WBNB. A token with no price gets `null`, never a guess.
- **24h volume**: the sum of swap input amounts from `Swap` logs, valued at the current on-chain price.
- **Fees**: volume × fee tier. `lpUsd` subtracts the protocol share (`slot0.feeProtocol`).
- **Fee APR** = LP fees (24h) × 365 / TVL. It is variable, not guaranteed. The page shows `—` when pool TVL is under $1,000 or there were no swaps, and `>999%` above 999%.
- **Safety**: on any RPC or validation error the script exits with code 1 and keeps the last good file. The file is written atomically.
- **Commits**: the workflow commits only when the pool set or a swap count changes, when a USD figure moves more than 1%, or about once an hour, so the page (which treats data older than 2 hours as stale) stays fresh.
