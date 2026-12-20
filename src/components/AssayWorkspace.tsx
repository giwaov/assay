"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatUsd } from "@/lib/format";
import { AssayMark } from "./AssayLogo";
import { CoinStatsMark, CoinStatsWordmark } from "./CoinStatsBrand";
import {
  ForensicsIcon,
  KeyboardIcon,
  ScaleIcon,
  ShieldPortfolioIcon,
  SignalsIcon,
} from "./Icons";
import { PortfolioAuditView } from "./PortfolioAuditView";
import { ShortcutsModal } from "./ShortcutsModal";
import { SignalConflictsView } from "./SignalConflictsView";
import { SpreadAuditView } from "./SpreadAuditView";
import { TelemetryDrawer } from "./TelemetryDrawer";
import { ThemeProvider, ThemeToggle, useTheme } from "./ThemeContext";
import { ToastProvider, useToast } from "./Toast";
import { WhaleForensicsView } from "./WhaleForensicsView";

type ActiveTab = "spreads" | "whales" | "signals" | "portfolio";

interface DeepLinkState {
  pair?: string | null;
  stake?: number | null;
  mode?: "taker" | "maker" | null;
  wallet?: string | null;
}

const TABS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  Icon: typeof ScaleIcon;
}> = [
  { id: "spreads", label: "Spread audit", mobileLabel: "Spreads", Icon: ScaleIcon },
  { id: "whales", label: "Whale forensics", mobileLabel: "Whales", Icon: ForensicsIcon },
  { id: "signals", label: "Signal conflicts", mobileLabel: "Signals", Icon: SignalsIcon },
  { id: "portfolio", label: "Portfolio risk", mobileLabel: "Portfolio", Icon: ShieldPortfolioIcon },
];

function AssayWorkspaceInner() {
  const { toggleTheme } = useTheme();
  const { pushToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>("spreads");
  const [deepLink, setDeepLink] = useState<DeepLinkState>({});
  const [hydratedUrl, setHydratedUrl] = useState<boolean>(false);
  const [pairedCount, setPairedCount] = useState<number>(0);
  const [venue24hVol, setVenue24hVol] = useState<number>(0);
  const [telemetryOpen, setTelemetryOpen] = useState<boolean>(false);
  const [shortcutsOpen, setShortcutsOpen] = useState<boolean>(false);

  const spreadStateRef = useRef<{ pair?: string | null; stake?: number; mode?: "taker" | "maker" }>({});
  const walletStateRef = useRef<string | null>(null);

  // Sliding active tab indicator measurement
  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measureIndicator = useCallback(() => {
    const nav = navRef.current;
    const btn = tabRefs.current[activeTab];
    if (!nav || !btn) return;
    const navRect = nav.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (btnRect.width === 0) return;
    setIndicator({
      left: btnRect.left - navRect.left,
      width: btnRect.width,
      ready: true,
    });
  }, [activeTab]);

  useLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator, pairedCount]);

  useEffect(() => {
    window.addEventListener("resize", measureIndicator);
    const nav = navRef.current;
    let ro: ResizeObserver | null = null;
    if (nav && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measureIndicator());
      ro.observe(nav);
    }
    return () => {
      window.removeEventListener("resize", measureIndicator);
      ro?.disconnect();
    };
  }, [measureIndicator]);

  // Hydrate initial state cleanly from URL query params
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

  // Global keyboard shortcuts (1-4 tabs, T theme, A API proof, / focus search, ? shortcuts, Esc close)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (e.key === "Escape") {
        if (shortcutsOpen) setShortcutsOpen(false);
        else if (telemetryOpen) setTelemetryOpen(false);
        return;
      }
      if (inInput || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "1") switchTab("spreads");
      else if (e.key === "2") switchTab("whales");
      else if (e.key === "3") switchTab("signals");
      else if (e.key === "4") switchTab("portfolio");
      else if (e.key === "t" || e.key === "T") {
        toggleTheme();
        pushToast("Switched appearance theme", "info");
      } else if (e.key === "a" || e.key === "A") {
        setTelemetryOpen((o) => !o);
      } else if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((o) => !o);
      } else if (e.key === "/") {
        const searchEl = document.querySelector<HTMLInputElement>(
          'input[type="search"], input[id="portfolio-wallet-input"]'
        );
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
          searchEl.select();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [switchTab, toggleTheme, pushToast, shortcutsOpen, telemetryOpen]);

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
            <AssayMark size={28} />
            <span className="brand-wordmark">Assay</span>
            <span className="brand-sep" aria-hidden="true" />
            <span className="brand-tagline">Pre-trade clearing</span>
          </div>

          <nav
            ref={navRef}
            className="mode-nav"
            role="tablist"
            aria-label="Assay clearing instruments"
          >
            <div
              className="mode-indicator"
              aria-hidden="true"
              style={{
                transform: `translateX(${indicator.left}px)`,
                width: indicator.width,
                opacity: indicator.ready ? 1 : 0,
              }}
            />
            {TABS.map(({ id, label, Icon }) => (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={activeTab === id}
                className="mode-tab"
                onClick={() => switchTab(id)}
              >
                <Icon size={14} />
                <span>{label}</span>
                {id === "spreads" && pairedCount > 0 && (
                  <span className="mode-count">{pairedCount}</span>
                )}
              </button>
            ))}
          </nav>

          <div className="mast-right">
            <button
              type="button"
              className="telemetry-trigger"
              onClick={() => setTelemetryOpen(true)}
              title="Inspect live CoinStats API calls & credits (shortcut A)"
            >
              <CoinStatsMark size={15} />
              <span className="live-dot" aria-hidden="true" />
              <span
                className="mono telemetry-vol-label"
                style={{ fontWeight: 600, color: "var(--color-ink)" }}
              >
                {venue24hVol > 0 ? `${formatUsd(venue24hVol)} 24h` : "CoinStats live"}
              </span>
              <span style={{ color: "var(--color-muted)" }}>API proof</span>
            </button>

            <ThemeToggle
              onToggleFeedback={(next) =>
                pushToast(next === "dark" ? "Obsidian dark mode" : "Mineral light mode", "info")
              }
            />

            <button
              type="button"
              className="icon-btn shortcuts-trigger-btn"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts (shortcut ?)"
              title="Keyboard shortcuts (?)"
            >
              <KeyboardIcon size={15} />
            </button>
          </div>
        </div>
      </header>

      <main className="workspace-main">
        {hydratedUrl && activeTab === "spreads" && (
          <div className="view-stage" key="spreads">
            <SpreadAuditView
              onPairsMeta={handlePairsMeta}
              initialPairSlug={deepLink.pair}
              initialStake={deepLink.stake}
              initialMode={deepLink.mode}
              onStateChange={handleSpreadStateChange}
            />
          </div>
        )}
        {hydratedUrl && activeTab === "whales" && (
          <div className="view-stage" key="whales">
            <WhaleForensicsView
              initialWallet={deepLink.wallet}
              onWalletChange={handleWalletChange}
              onAuditPortfolio={(addr) => switchTab("portfolio", addr)}
            />
          </div>
        )}
        {hydratedUrl && activeTab === "signals" && (
          <div className="view-stage" key="signals">
            <SignalConflictsView />
          </div>
        )}
        {hydratedUrl && activeTab === "portfolio" && (
          <div className="view-stage" key="portfolio">
            <PortfolioAuditView
              initialWallet={deepLink.wallet}
              onWalletChange={handleWalletChange}
              onInspectForensics={(addr) => switchTab("whales", addr)}
            />
          </div>
        )}
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <div className="footer-brand-row">
            <AssayMark size={18} />
            <span>
              <strong style={{ color: "var(--color-ink)" }}>Assay</strong> — Read-only pre-trade
              clearing across Polymarket &amp; Kalshi. Not investment advice.
            </span>
          </div>
          <div className="footer-links">
            <a
              href="https://coinstats.app/api-docs/"
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                color: "var(--color-ink)",
                textDecoration: "none",
              }}
              title="Built with CoinStats Public API"
            >
              <span style={{ color: "var(--color-muted)" }}>Powered by</span>
              <CoinStatsWordmark height={16} />
            </a>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setTelemetryOpen(true)}
            >
              Inspect live API log
            </button>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setShortcutsOpen(true)}
            >
              Shortcuts (?)
            </button>
          </div>
        </div>
      </footer>

      {/* First-class native-style bottom navigation dock on mobile viewports */}
      <nav className="mobile-bottom-nav" role="tablist" aria-label="Mobile instrument navigation">
        {TABS.map(({ id, mobileLabel, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            className="mobile-nav-btn"
            onClick={() => switchTab(id)}
          >
            <Icon size={18} />
            <span>{mobileLabel}</span>
          </button>
        ))}
      </nav>

      <TelemetryDrawer open={telemetryOpen} onClose={() => setTelemetryOpen(false)} />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export function AssayWorkspace() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AssayWorkspaceInner />
      </ToastProvider>
    </ThemeProvider>
  );
}
