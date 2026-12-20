<p align="left">
  <img src="./public/assay-wordmark.svg" alt="Assay — Prediction market clearing" width="290" />
</p>

# Assay

**Pre-trade clearing, cross-venue execution auditing, and trader copyability forensics for prediction markets.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-assaymarkets.vercel.app-0F6B4C?style=for-the-badge)](https://assaymarkets.vercel.app)
[![Built with CoinStats API](https://img.shields.io/badge/Built%20with-CoinStats%20API-17457A?style=for-the-badge)](https://coinstats.app/api-docs/)
[![Track 03](https://img.shields.io/badge/CoinStats%20Hackathon-Track%2003%3A%20DeFi%2C%20Prediction%20%26%20Risk-525B63?style=for-the-badge)](https://coinstats.app/api/hackathon/#tracks)
[![Demo Video](https://img.shields.io/badge/Demo%20Video-v1.1.0%20Release-C4321D?style=for-the-badge)](https://github.com/giwaov/assay/releases/tag/v1.1.0)
[![License: MIT](https://img.shields.io/badge/License-MIT-525B63?style=for-the-badge)](./LICENSE)

---

## The Problem

Prediction markets now clear more than **$88M/day** across Polymarket and Kalshi, with over 660 overlapping events priced on both venues simultaneously. Retail traders lose capital to two recurring microstructure traps:

1. **Mirage cross-venue spreads:** Headline 5–12¢ gaps between Polymarket and Kalshi look like risk-free arbitrage on side-by-side price tables, yet frequently lose money after walking thin CLOB ask depth, paying venue quadratic fees (`M × rate × C × P × (1 − P)`), locking capital below the 4.5% Treasury rate, or hitting divergent contract expiration rules (for example, a 14-hour settlement cutoff gap or a 17-year `2028` vs. `2045` horizon mismatch).
2. **Uncopyable leaderboard whales:** Copying top-PnL Polymarket wallets routinely loses money because top leaderboard slots are dominated by high-frequency market-making bots (1M+ fills, <4% ROI), 99¢ bond scalpers (97% win rate, 0.46% ROI that breaks even at 0.3¢ of slippage), and negative-lifetime traders riding a lucky 30-day streak.

## What Assay Does

Assay is a read-only, deterministic pre-trade clearing workbench powered live by **18 CoinStats API endpoints**. No wallet connection, no signup, and no synthetic or mock data.

### 1. Spread Audit (Polymarket ↔ Kalshi)
- **Dual-Venue Live CLOB Order-Book Walk:** Walks live Polymarket L2 ask depth (via CoinStats) AND live Kalshi L2 ask depth (via Kalshi's public binary orderbook feed with exact reciprocal bid-to-ask conversion) simultaneously for your exact dollar order size (`$50`–`$100,000`), computing exact VWAP fill prices, levels swept, slippage in bps, and liquidity shortfalls on both venues.
- **Exact Quadratic Venue Fees:** Computes live Polymarket (`C × rate × P × (1 − P)`) and Kalshi (`ceil(M × rate × C × P × (1 − P))`) fees directly from CoinStats' per-market `fee` metadata, with instant **Taker** vs. **Maker** switching.
- **Contract & Settlement Parity Audit:** Diffs Polymarket and Kalshi expiration timestamps, match confidence scores, and sensitive legal phrasing, and discloses verbatim Polymarket resolution clauses alongside UMA Oracle vs. CFTC settlement regimes.
- **Annualized Capital-Lockup IRR:** Benchmarks net settlement return against a 4.5% risk-free Treasury rate and stamps every pair: **Executable edge**, **Executable (verify terms)**, **Settlement trap**, **Fee-eaten**, **Sub-T-bill lockup**, or **Thin book**.

### 2. Whale Forensics (Copyability Autopsy + On-Chain Provenance)
- **Deterministic Archetype Classifier:** Audits any leaderboard wallet or arbitrary `0x` address into one of six archetypes: *Copyable specialist*, *HFT market maker*, *99¢ bond scalper*, *Hot-streak loser*, *Low-sample whale*, or *High-churn grinder*.
- **Slippage Decay Simulator:** Projects net ROI on a $1,000 mirrored bankroll across realistic follower delays (+0.5¢ to +5.0¢) and computes exact breakeven slippage tolerance.
- **Execution Cadence & 90-Day Equity Curve:** Calculates median inter-trade intervals from recent fills (catching automated 6-second bursts), 90-day peak-to-trough drawdown, and category-level edge concentration.
- **Cross-Chain Wallet Provenance:** Uses the CoinStats Multi-Chain Wallet API (`/v1/wallet/balance`) on the trader's `0x` address across Polygon and Ethereum Mainnet to distinguish dedicated Polymarket wallets from multi-chain crypto participants.

### 3. Signal Conflicts (Whales vs. Smart Money)
- Separates live markets where high-dollar Whales and historically sharp Smart Money take opposing sides from aligned high-conviction markets and single-wallet noise (`INSUFFICIENT_DATA`).
- Pairs live signal markets with CoinStats crypto spot prices (`BTC`, `ETH`, `SOL`), Global Market Cap, BTC Dominance, Crypto Fear & Greed Index, live order-book depth inspection, and breaking news.

### 4. Portfolio Risk (Exit-Liquidity & Smart-Money Audit)
- Paste any Polymarket `0x` wallet address (or jump straight from any Whale Forensics dossier) to walk resting Polymarket CLOB **bids** (`walkBidBook`) across the trader's top open positions and compute **realizable liquidation value** vs. paper mark-to-market value, exit slippage haircut (`$` and `bps`), single-market concentration, and live Smart Money opposition.
- **Deep-Linkable Share URLs:** Every spread audit (`?tab=spreads&pair=...&stake=...&mode=...`), whale autopsy (`?tab=whales&wallet=0x...`), and portfolio audit (`?tab=portfolio&wallet=0x...`) generates a one-click shareable URL.

### 5. Dual-Theme Clearing Desk, Motion & Mobile Experience
- **Independently Art-Directed Light & Obsidian Dark Modes:** Zero-flash pre-hydration theme sync, system preference detection, smooth transitions, keyboard shortcuts (`1`–`4`, `T`, `A`, `/`, `?`), and contextual formula tooltips.
- **First-Class Mobile & Tablet UX:** Responsive 2-row tablet masthead and native bottom navigation dock tailored for high-resolution phones (tested on Samsung S25 Ultra `412×915`, tablet `768×1024`, and desktop `1440×900`).

---

## Product Preview

| Obsidian Dark — Spread Audit & Live Edge Waterfall | Light Paper — Cross-Venue Spread Audit |
|---|---|
| ![Assay Obsidian Dark Mode — Spread Audit](./docs/screenshots/v2_02_dark_spread.png) | ![Assay Light Mode — Spread Audit](./docs/screenshots/v2_01_light_spread.png) |

| Dual-Venue L2 CLOB Walk & Interactive Chart | Portfolio Exit-Liquidity Risk & S25 Ultra Mobile |
|---|---|
| ![Assay Dual-Venue L2 Orderbook & Interactive Chart](./docs/screenshots/v2_03_dark_dual_l2.png) | ![Assay Portfolio Risk Audit](./docs/screenshots/v2_05_dark_portfolio.png) |

---

## Architecture

```mermaid
flowchart LR
  User["Trader Browser\n(Next.js 15 Dual-Theme Client)"] -->|"REST JSON"| API["Next.js Server Routes\n/api/pairs · /api/audit\n/api/traders · /api/trader/:addr\n/api/portfolio/:addr · /api/signals · /api/telemetry"]
  API --> Cache["3-Tier Distributed Cache\nUpstash Redis → Vercel Runtime Cache → Memory\n+ In-Flight Dedup & Telemetry Ring Buffer"]
  API --> Engines["Deterministic Engines\nexecution-engine.ts · copyability-engine.ts\nportfolio-engine.ts · kalshi-parser.ts"]
  Cache -->|"X-API-KEY (server-only)"| CS["CoinStats Public API\nhttps://api.coinstats.app/v1/*"]
  Cache -->|"Public L2 REST"| Kalshi["Kalshi Trade API v2\nLive Binary Orderbook"]
  CS --> Pred["Prediction Markets\nEvents · Cross-Venue · CLOB\nTraders · Signals · Volume"]
  CS --> Wallet["Multi-Chain Wallet API\nPolygon & Ethereum Balances"]
  CS --> Market["Market & Insights API\nCoins · Markets · Fear & Greed · News"]
```

---

## CoinStats API Integration (18 Endpoints)

All requests are authenticated server-side using `COINSTATS_API_KEY` via the `X-API-KEY` header (never exposed to the browser) and verifiable live inside the app's **API proof** telemetry drawer.

| CoinStats Endpoint | Purpose in Assay | Typical Credits |
|---|---|---:|
| `GET /v1/prediction/events?pairs=only&sort=gap&include=prices` | Cross-venue Polymarket ↔ Kalshi pairs with live `fee` schedules and price gaps | 2 |
| `GET /v1/prediction/volume?view=all` | Live 24h & lifetime volume across Polymarket, Kalshi, and Polymarket US | 1 |
| `GET /v1/prediction/markets/{slug}` | Verbatim Polymarket resolution clauses (`description`) and market rules | 1 |
| `GET /v1/prediction/markets/{slug}/orderbook?depth=25` | Full multi-level CLOB bids & asks for exact stake-size VWAP depth walking | 2 |
| `GET /v1/prediction/markets/{slug}/price-history?interval=1w` | 7-day Yes probability trajectory vs. live Kalshi price | 2 |
| `GET /v1/prediction/markets/{slug}/cross-venue` | Verified counterpart ticker, confidence score, and end-date delta | 2 |
| `GET /v1/prediction/traders` | 30d PnL, Skill Score, and All-Time Whale cohorts | 2 |
| `GET /v1/prediction/search` | Live trader handle and event search | 3 |
| `GET /v1/prediction/traders/{address}` | Full trader profile, ROI, win rate, truncation flags | 2 |
| `GET /v1/prediction/traders/{address}/positions` | Active open positions and unrealized PnL | 2 |
| `GET /v1/prediction/traders/{address}/trades` | Timestamped recent fills for median inter-trade cadence detection | 2 |
| `GET /v1/prediction/traders/{address}/pnl-history` | 90-day daily cumulative PnL series for equity curve & drawdown | 2 |
| `GET /v1/prediction/traders/{address}/category-stats` | Per-category ROI, win rate, and best/worst calls | 3 |
| `GET /v1/prediction/traders/{address}/score` | CoinStats skill tier, breakdown, and badges | 3 |
| `GET /v1/prediction/analytics/market-signals` | Composite whale vs. smart-money positioning and diversity filters | 3 |
| `GET /v1/wallet/balance` | Polygon & Ethereum mainnet balances for Polymarket `0x` trader provenance | 40–50 |
| `GET /v1/coins`, `/v1/markets`, `/v1/insights/fear-and-greed`, `/v1/news` | Macro crypto anchor for crypto-linked binary contracts | 1–2 |
| `GET /v1/usage/credits` | Live plan tier and remaining credit telemetry (free endpoint) | 0 |

---

## Local Setup

### Prerequisites
- Node.js 20+ (tested on Node 26)
- A CoinStats API key from [openapi.coinstats.app](https://openapi.coinstats.app)

### Run Locally

```bash
git clone https://github.com/giwaov/assay.git
cd assay
npm install
cp .env.example .env.local
# Add your CoinStats API key to .env.local:
# COINSTATS_API_KEY=your_api_key_here

npm test
npm run build
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Security & Privacy Notes
- `COINSTATS_API_KEY` is read strictly on the server inside `src/lib/coinstats.ts` and is never bundled into client JavaScript.
- `.env.local` is gitignored. Never commit live API keys.
- Assay is strictly read-only: no wallet connections, no private keys, and no automated order execution.

---

## Methodology Transparency
- **Dual-Venue L2 Depth:** Assay walks live multi-level L2 CLOB books on **both** venues simultaneously — Polymarket via CoinStats (`/v1/prediction/markets/{slug}/orderbook?depth=25`) and Kalshi via Kalshi's public v2 binary orderbook endpoint (`orderbook_fp`, converting opposite-outcome bids at `P` into exact ascending asks at `1 − P`). If a Kalshi ticker lacks public L2 depth, Assay falls back cleanly to CoinStats top-of-book and flags order sizes exceeding 35% of 24h volume / open interest.
- **Multi-Tier Distributed Caching:** Server responses use a 3-tier cache (`Upstash Redis REST` when `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` are set → `Vercel Runtime Cache` via `@vercel/functions` automatically on Vercel → in-memory TTL cache locally) plus in-flight request deduplication.
- **No Financial Advice:** Assay performs mathematical pre-trade verification on public market data. Always verify exact contract rulebooks on Polymarket and Kalshi before trading.
