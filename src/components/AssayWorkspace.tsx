"use client";

import { useCallback, useState } from "react";
import { formatUsd } from "@/lib/format";
import { AssayMark } from "./AssayLogo";
import { SignalConflictsView } from "./SignalConflictsView";
import { SpreadAuditView } from "./SpreadAuditView";
import { TelemetryDrawer } from "./TelemetryDrawer";
import { WhaleForensicsView } from "./WhaleForensicsView";

type ActiveTab = "spreads" | "whales" | "signals";

export function AssayWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("spreads");
  const [pairedCount, setPairedCount] = useState<number>(0);
  const [venue24hVol, setVenue24hVol] = useState<number>(0);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(false);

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
              onClick={() => setActiveTab("spreads")}
            >
              <span>Spread audit</span>
              {pairedCount > 0 && <span className="mode-count">{pairedCount}</span>}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "whales"}
              className="mode-tab"
              onClick={() => setActiveTab("whales")}
            >
              <span>Whale forensics</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "signals"}
              className="mode-tab"
              onClick={() => setActiveTab("signals")}
            >
              <span>Signal conflicts</span>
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
        {activeTab === "spreads" && <SpreadAuditView onPairsMeta={handlePairsMeta} />}
        {activeTab === "whales" && <WhaleForensicsView />}
        {activeTab === "signals" && <SignalConflictsView />}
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
