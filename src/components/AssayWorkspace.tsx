"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatUsd } from "@/lib/format";
import { AssayMark } from "./AssayLogo";
import { PortfolioAuditView } from "./PortfolioAuditView";
import { SignalConflictsView } from "./SignalConflictsView";
import { SpreadAuditView } from "./SpreadAuditView";
import { TelemetryDrawer } from "./TelemetryDrawer";
import { WhaleForensicsView } from "./WhaleForensicsView";

type ActiveTab = "spreads" | "whales" | "signals" | "portfolio";

interface DeepLinkState {
  pair?: string | null;
  stake?: number | null;
  mode?: "taker" | "maker" | null;
  wallet?: string | null;
}

export function AssayWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("spreads");
  const [deepLink, setDeepLink] = useState<DeepLinkState>({});
  const [hydratedUrl, setHydratedUrl] = useState<boolean>(false);
  const [pairedCount, setPairedCount] = useState<number>(0);
  const [venue24hVol, setVenue24hVol] = useState<number>(0);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(false);

  const spreadStateRef = useRef<{ pair?: string | null; stake?: number; mode?: "taker" | "maker" }>({});
  const walletStateRef = useRef<string | null>(null);

  // Hydrate initial state cleanly from URL query params (zero SSR hydration mismatch)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const tabParam = sp.get("tab");
    const pairParam = sp.get("pair");
    const stakeParam = sp.get("stake");
    const modeParam = sp.get("mode");
    const walletParam = sp.get("wallet");

    const parsedStake = stakeParam ? Number(stakeParam) : null;
    const validStake =
      parsedStake !== null && Number.isFinite(parsedStake) && parsedStake >= 50 && parsedStake <= 100000
        ? parsedStake
        : null;
    const validMode = modeParam === "maker" || modeParam === "taker" ? modeParam : null;
    const validWallet =
      walletParam && /^0x[a-fA-F0-9]{40}$/.test(walletParam.trim()) ? walletParam.trim() : null;

    let initialTab: ActiveTab = "spreads";
    if (
      tabParam === "spreads" ||
      tabParam === "whales" ||
      tabParam === "signals" ||
      tabParam === "portfolio"
    ) {
      initialTab = tabParam;
    } else if (validWallet && !pairParam) {
      initialTab = "whales";
    }

    setActiveTab(initialTab);
    setDeepLink({
      pair: pairParam || null,
      stake: validStake,
      mode: validMode,
      wallet: validWallet,
    });
    if (validWallet) walletStateRef.current = validWallet;
    setHydratedUrl(true);
  }, []);

  const syncUrl = useCallback((params: Record<string, string | null | undefined>) => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) sp.set(k, v);
    }
    const qs = sp.toString();
    const next = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", next);
  }, []);

  const switchTab = useCallback(
    (tab: ActiveTab, walletOverride?: string | null) => {
      setActiveTab(tab);
      if (walletOverride) {
        walletStateRef.current = walletOverride;
        setDeepLink((prev) => ({ ...prev, wallet: walletOverride }));
      }
      if (tab === "spreads") {
        const s = spreadStateRef.current;
        syncUrl({
          tab: "spreads",
          pair: s.pair ?? undefined,
          stake: s.stake ? String(s.stake) : undefined,
          mode: s.mode,
        });
      } else if (tab === "whales") {
        syncUrl({
          tab: "whales",
          wallet: walletOverride ?? walletStateRef.current ?? undefined,
        });
      } else if (tab === "portfolio") {
        syncUrl({
          tab: "portfolio",
          wallet: walletOverride ?? walletStateRef.current ?? undefined,
        });
      } else {
        syncUrl({ tab: "signals" });
      }
    },
    [syncUrl]
  );

  const handleSpreadStateChange = useCallback(
    (state: { pair: string | null; stake: number; mode: "taker" | "maker" }) => {
      spreadStateRef.current = state;
      if (activeTab === "spreads") {
        syncUrl({
          tab: "spreads",
          pair: state.pair ?? undefined,
          stake: String(state.stake),
          mode: state.mode,
        });
      }
    },
    [activeTab, syncUrl]
  );

  const handleWalletChange = useCallback(
    (addr: string | null) => {
      walletStateRef.current = addr;
      if (activeTab === "whales" || activeTab === "portfolio") {
        syncUrl({ tab: activeTab, wallet: addr ?? undefined });
      }
    },
    [activeTab, syncUrl]
  );

  const handlePairsMeta = useCallback((totalPaired: number, vol24h: number) => {
    setPairedCount(totalPaired);
    setVenue24hVol(vol24h);
  }, []);

  return (
    <div className="app-shell">
      <header className="mast">
        <div className="mast-inner">
          <div className="brand-lockup">
            <AssayMark size={26} />
            <span className="brand-wordmark">Assay</span>
            <span className="brand-tagline">Prediction market clearing</span>
          </div>

          <nav className="mode-nav" role="tablist" aria-label="Assay instruments">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "spreads"}
              className="mode-tab"
              onClick={() => switchTab("spreads")}
            >
              <span>Spread audit</span>
              {pairedCount > 0 && <span className="mode-count">{pairedCount}</span>}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "whales"}
              className="mode-tab"
              onClick={() => switchTab("whales")}
            >
              <span>Whale forensics</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "signals"}
              className="mode-tab"
              onClick={() => switchTab("signals")}
            >
              <span>Signal conflicts</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "portfolio"}
              className="mode-tab"
              onClick={() => switchTab("portfolio")}
            >
              <span>Portfolio risk</span>
            </button>
          </nav>

          <div className="mast-right">
            <button
              type="button"
              className="telemetry-trigger"
              onClick={() => setTelemetryOpen(true)}
            >
              <span className="mono" style={{ fontWeight: 500, color: "var(--color-ink)" }}>
                {venue24hVol > 0 ? `${formatUsd(venue24hVol)} 24h` : "CoinStats live"}
              </span>
              <span>API proof</span>
            </button>
          </div>
        </div>
      </header>

      <main className="workspace-main">
        {hydratedUrl && activeTab === "spreads" && (
          <SpreadAuditView
            onPairsMeta={handlePairsMeta}
            initialPairSlug={deepLink.pair}
            initialStake={deepLink.stake}
            initialMode={deepLink.mode}
            onStateChange={handleSpreadStateChange}
          />
        )}
        {hydratedUrl && activeTab === "whales" && (
          <WhaleForensicsView
            initialWallet={deepLink.wallet}
            onWalletChange={handleWalletChange}
            onAuditPortfolio={(addr) => switchTab("portfolio", addr)}
          />
        )}
        {hydratedUrl && activeTab === "signals" && <SignalConflictsView />}
        {hydratedUrl && activeTab === "portfolio" && (
          <PortfolioAuditView
            initialWallet={deepLink.wallet}
            onWalletChange={handleWalletChange}
            onInspectForensics={(addr) => switchTab("whales", addr)}
          />
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            Assay — Deterministic pre-trade clearing across Polymarket and Kalshi. Read-only
            verification; not investment advice.
          </div>
          <div className="footer-links">
            <a
              href="https://coinstats.app/api-docs/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Built with CoinStats API
            </a>
            <button
              type="button"
              style={{
                background: "none",
                border: "none",
                padding: 0,
                cursor: "pointer",
                color: "var(--color-accent)",
              }}
              onClick={() => setTelemetryOpen(true)}
            >
              Inspect live API log
            </button>
          </div>
        </div>
      </footer>

      <TelemetryDrawer open={telemetryOpen} onClose={() => setTelemetryOpen(false)} />
    </div>
  );
}
