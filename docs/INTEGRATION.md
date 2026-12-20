# CoinStats API Integration Guide

Assay depends fundamentally on the **CoinStats Public API** (`https://api.coinstats.app/v1/*`) across **18 distinct endpoints** spanning Prediction Markets, Multi-Chain Wallets, Market Data, Insights, News, and Account Credits.

## Why CoinStats Is Irreplaceable Here

No other single crypto or prediction-market API exposes all four required data layers under one key and schema:
1. **Curated Polymarket ↔ Kalshi cross-venue pairs with live per-market fee schedules** (`pairs=only&sort=gap&include=prices`).
2. **Live multi-level Polymarket CLOB order books** (`bids` and `asks` for both `Yes` and `No`) alongside verbatim resolution clauses (`description`).
3. **Deep 7-endpoint Polymarket trader forensics** (profile, positions, timestamped trades, 90d PnL history, category stats, skill score, and composite whale/smart-money signals).
4. **120+ chain wallet balances** (`/v1/wallet/balance`) queried directly on each Polymarket trader's `0x` EVM address to distinguish dedicated Polygon-only prediction wallets from multi-chain crypto participants.

## Endpoint-by-Endpoint Integration Map

### Spread Audit (`/api/pairs` and `/api/audit`)
1. `GET /v1/prediction/events?pairs=only&sort={gap|volume24hr|closing}&include=prices&limit=24` (2 credits)
   - Powers the live cross-venue clearing ledger, headline gap calculation, live per-market `fee` objects, and initial expiration parity checks across 660+ active paired events.
2. `GET /v1/prediction/volume?view=all` (1 credit)
   - Displays verified 24h cleared volume across Polymarket, Kalshi, and Polymarket US in the mast header.
3. `GET /v1/prediction/markets/{slug}` (1 credit)
   - Retrieves verbatim Polymarket resolution clauses (`description`) and tick/minimum-order rules.
4. `GET /v1/prediction/markets/{slug}/orderbook?depth=25` (2 credits)
   - Supplies live L2 ask ladders for both `books.yes` and `books.no` walked by `walkAskBook()` to compute exact stake-dependent VWAP, slippage bps, and liquidity exhaustion.
5. `GET /v1/prediction/markets/{slug}/price-history?interval=1w` (2 credits)
   - Renders the 7-day Yes probability trajectory inline SVG chart benchmarked against the live Kalshi reference price.
6. `GET /v1/prediction/markets/{slug}/cross-venue` (2 credits)
   - Confirms the matched Kalshi counterpart ticker, confidence score, and end-date delta.

### Whale Forensics (`/api/traders` and `/api/trader/[address]`)
7. `GET /v1/prediction/traders?sort={pnl30d|score|pnl}&limit=15` (2 credits)
   - Loads the 30-day PnL leaderboard, skill-scored cohort (`minDecided=25`), and all-time whale directory.
8. `GET /v1/prediction/search?q={query}&type=traders&limit=12` (3 credits)
   - Enables instant trader handle lookup alongside direct 42-character `0x` wallet auditing.
9. `GET /v1/prediction/traders/{address}` (2 credits)
   - Supplies headline PnL, 30d PnL, ROI, win rate, trade count, unrealized PnL, and `dataTruncated` flags.
10. `GET /v1/prediction/traders/{address}/positions` (2 credits)
    - Exposes live open positions and unrealized exposure.
11. `GET /v1/prediction/traders/{address}/trades?limit=25` (2 credits)
    - Powers median inter-trade interval calculation and <60s burst-ratio bot detection.
12. `GET /v1/prediction/traders/{address}/pnl-history?days=90` (2 credits)
    - Drives the 90-day equity curve SVG and peak-to-trough max drawdown computation.
13. `GET /v1/prediction/traders/{address}/category-stats` (3 credits)
    - Quantifies category-level PnL concentration and best/worst resolved calls.
14. `GET /v1/prediction/traders/{address}/score` (3 credits)
    - Surfaces CoinStats tier (`ELITE`, `EXPERT`, etc.) and composite score breakdown.
15. `GET /v1/wallet/balance?address={address}&connectionId=polygon-wallet` (+ optional `ethereum`) (40–50 credits)
    - Inspects the trader's on-chain Polygon (`PUSD`, `DAI`, `POL`) and optional Ethereum mainnet holdings.

### Signal Conflicts & Crypto Macro Anchor (`/api/signals` and `/api/audit`)
16. `GET /v1/prediction/analytics/market-signals` (3 credits)
    - Separates active Whale vs. Smart-Money disagreements from aligned conviction and `INSUFFICIENT_DATA` single-wallet traps.
17. `GET /v1/coins`, `GET /v1/markets`, `GET /v1/insights/fear-and-greed`, `GET /v1/news` (1–2 credits each)
    - Anchors crypto-linked prediction markets against live BTC/ETH/SOL spot prices, global market cap, BTC dominance, Fear & Greed Index, and filtered English news.

### Live Verification Telemetry (`/api/telemetry`)
18. `GET /v1/usage/credits` (0 credits)
    - Displays real-time CoinStats plan tier and remaining credit balance inside Assay's **API proof** drawer alongside every live endpoint call logged in the current session.

## Credit Efficiency, Dual-Venue L2 & Operating Economics
- **Spread Audit (deep single-market walk):** ~7 CoinStats credits (~$0.00028 on CoinStats Standard $199/mo plan), paired in parallel with Kalshi's unauthenticated public v2 orderbook (`orderbook_fp`) for live dual-venue L2 ask depth walking.
- **Trader Forensics Dossier (7 prediction endpoints + Polygon balance):** ~56 credits (~$0.0022).
- **Signal Conflicts + Macro Anchor:** ~8 credits (~$0.00032).
- **3-Tier Distributed Caching (`src/lib/cache.ts`):** Automatically tiers in-process L1 memory with **Upstash Redis REST** (when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are set) or **Vercel Runtime Cache** (`@vercel/functions` automatically on Vercel), keeping Assay comfortably within CoinStats' Starter ($49/mo) or Standard ($199/mo) credit allocations across multi-region serverless functions.
