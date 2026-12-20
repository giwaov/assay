# Assay — Technical Architecture

## System Overview

Assay is a full-stack TypeScript application built on **Next.js 15 (App Router)** and **React 19** with zero external UI component or charting libraries (`123 kB` total first-load JS). All CoinStats API calls execute strictly on the server so the developer API key never enters browser bundles or network devtools.

```mermaid
flowchart TB
  subgraph Client["Browser Client (React 19 · Mineral Clearinghouse UI)"]
    SA["Spread Audit\nStake Slider · Taker/Maker\nCLOB Ladder · Parity Diff"]
    WF["Whale Forensics\nArchetype Classifier · Slippage Decay\n90d Equity Curve · On-Chain Provenance"]
    SC["Signal Conflicts\nWhale vs. Smart Money\nMacro Anchor · Live CLOB Drawer"]
    TD["API Proof Drawer\nLive Credits & Call Log"]
  end

  subgraph Server["Next.js 15 Route Handlers (Server-Only)"]
    R1["/api/pairs"]
    R2["/api/audit"]
    R3["/api/traders"]
    R4["/api/trader/[address]"]
    R5["/api/signals"]
    R6["/api/telemetry"]
  end

  subgraph Core["Deterministic Libraries (src/lib/)"]
    CS["coinstats.ts\nTTL Cache · In-Flight Dedup\nRetry · Telemetry Ring Buffer"]
    EE["execution-engine.ts\nQuadratic Fees · CLOB Walk\nIRR · Settlement Parity Audit"]
    CE["copyability-engine.ts\n6-Archetype Classifier\nCadence · Drawdown · Slippage"]
  end

  subgraph Upstream["CoinStats Public API (https://api.coinstats.app/v1/*)"]
    U1["Prediction Markets & CLOB\n/events · /markets · /orderbook\n/price-history · /cross-venue · /volume"]
    U2["Prediction Traders & Signals\n/traders · /positions · /trades\n/pnl-history · /category-stats · /score\n/analytics/market-signals"]
    U3["Multi-Chain Wallets & Market Data\n/wallet/balance · /coins · /markets\n/insights/fear-and-greed · /news · /usage/credits"]
  end

  SA --> R1 & R2
  WF --> R3 & R4
  SC --> R5 & R2
  TD --> R6

  R1 & R2 & R3 & R4 & R5 & R6 --> CS
  SA --> EE
  R3 & R4 --> CE
  CS --> U1 & U2 & U3
```

---

## Core Modules

### 1. Server-Side CoinStats & Kalshi Clients (`src/lib/coinstats.ts`, `src/lib/kalshi.ts`, `src/lib/cache.ts`)
- **Authentication:** Reads `process.env.COINSTATS_API_KEY` and sends `X-API-KEY` strictly server-side.
- **3-Tier Distributed Caching & Rate-Limit Protection:**
  - `src/lib/cache.ts` automatically tiers L1 hot memory with **Upstash Redis REST** (when `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` are configured) or **Vercel Runtime Cache** (`@vercel/functions` `getCache()` automatically on Vercel), falling back cleanly to in-memory TTL locally (`15s` for live CLOB order books, `30s–45s` for pairs/signals/traders, `120s–180s` for price history, wallet provenance, and macro insights).
  - In-flight `Promise` deduplication ensures concurrent requests for the same slug, ticker, or address consume only one upstream call.
  - Automatic single retry with backoff on transient `429` or `5xx` errors and strict `AbortController` timeouts.
- **Direct Kalshi L2 Complement (`src/lib/kalshi.ts`, `src/lib/kalshi-parser.ts`):** Fetches live unauthenticated Kalshi v2 order books (`orderbook_fp`) and converts binary opposite-outcome bids at price `P` into exact ascending asks at `1 − P` so both legs walk real L2 depth simultaneously.
- **Observability:** Every upstream CoinStats request (live or distributed cache hit) is logged into a 60-entry telemetry ring buffer exposed via `GET /api/telemetry` alongside live `/v1/usage/credits` and the active cache backend.

### 2. Deterministic Execution Engine (`src/lib/execution-engine.ts`)
- **Quadratic Fee Math:** Uses each market's live CoinStats `fee` schedule (`type`, `rate`, `multiplier`, `makerRate`, `rebateRate`) with floating-point-safe cent ceiling (`Math.ceil(Number((raw * 100).toFixed(6))) / 100`) for Kalshi and continuous quadratic fees for Polymarket.
- **Dual-Venue L2 CLOB Order-Book Walk:** Walks both Polymarket's and Kalshi's ascending `asks[]` ladders simultaneously inside a 4-iteration fixed-point solver to find the exact matched contract count `C` whose total outlay (dual CLOB VWAP fills + both quadratic fees) fits the user's dollar stake.
- **Settlement & Horizon Parity Audit:** Compares UTC close timestamps, automated match confidence (`method` and `confidence`), calendar year references (allowing `"by Dec 31, 2026"` vs. `"before Jan 1, 2027"` when close dates align), and sensitive legal phrasing (`leader` vs. `head of state`, `announce` vs. `agree`).
- **Annualized Capital-Lockup IRR:** Compares net settlement return annualized over days-to-final-resolution against a `4.5%` Treasury bill benchmark.

### 3. Deterministic Copyability Engine (`src/lib/copyability-engine.ts`)
- **Six Archetypes:** Classifies wallets into `COPYABLE_SPECIALIST`, `HFT_MARKET_MAKER`, `BOND_SCALPER`, `HOT_STREAK_LOSER`, `LOW_SAMPLE_WHALE`, or `HIGH_CHURN_GRINDER`.
- **Cadence & Drawdown:** Computes median inter-trade seconds and <60s burst ratio from live `/trades`, plus 90-day peak-to-trough dollar drawdown and positive-day ratio from `/pnl-history`.
- **Slippage Decay Model:** Simulates projected net ROI on a $1,000 mirrored bankroll across `0¢`, `+0.5¢`, `+1.5¢`, `+3.0¢`, and `+5.0¢` follower fill drag and computes exact breakeven slippage tolerance.

### 4. Portfolio Risk Engine (`src/lib/portfolio-engine.ts`, `/api/portfolio/[address]`)
- **Descending CLOB Bid Walk (`walkBidBook`):** Walks resting Polymarket `bids[]` from highest bid downward across a trader's top open positions to measure exact realizable liquidation cash versus paper mark-to-market value, exit slippage bps, and exit book exhaustion.
- **Smart Money Opposition & Concentration:** Cross-references every open position against CoinStats' live `/v1/prediction/analytics/market-signals` feed and flags markets where Smart Money actively bets the opposing outcome, alongside Polygon collateral reserves from `/v1/wallet/balance`.

### 5. Verification & Testing (`src/lib/__tests__/engines.test.ts`)
Deterministic unit tests (11 tests) run natively via Node's test runner (`npm test`), verifying Kalshi quadratic fee rounding, Polymarket fee-exempt contracts, multi-level CLOB VWAP calculation, budget-capped USD order-book sweeps (`walkAskBookByUsd`), Kalshi binary reciprocal L2 orderbook parsing (`parseKalshiOrderBook`), dual-venue simultaneous L2 walking, descending CLOB bid liquidation (`walkBidBook`), portfolio exit-haircut & Smart Money opposition detection (`auditPortfolioPositions`), 17-year settlement trap detection, clean executable edge detection, and trader archetype classification.
