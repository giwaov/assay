import Link from "next/link";
import { AssayMark } from "@/components/AssayLogo";
import { CoinStatsWordmark } from "@/components/CoinStatsBrand";

export default function NotFound() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        backgroundColor: "var(--color-ground)",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 480,
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-rule)",
          borderRadius: "var(--radius-md)",
          boxShadow: "var(--shadow-md)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "18px 22px",
            backgroundColor: "var(--color-fail-bg)",
            borderBottom: "1px solid var(--color-fail-rule)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <AssayMark size={26} />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: 19,
                color: "var(--color-ink)",
              }}
            >
              Assay
            </span>
          </div>
          <span className="stamp stamp-fail mono">HTTP 404 · Unlisted route</span>
        </div>

        <div style={{ padding: "24px 22px", display: "grid", gap: 14 }}>
          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 26,
              fontWeight: 400,
              lineHeight: 1.2,
            }}
          >
            This clearing sheet does not exist.
          </h1>
          <p style={{ fontSize: 14, color: "var(--color-ink-secondary)", lineHeight: 1.55 }}>
            The market slug, wallet link, or route you requested could not be resolved. Return to
            the live clearing ledger to audit active Polymarket–Kalshi spreads and trader wallets.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
            <Link href="/" className="btn-primary" style={{ textDecoration: "none" }}>
              Return to Spread Audit
            </Link>
            <Link href="/?tab=portfolio" className="btn-secondary" style={{ textDecoration: "none" }}>
              Open Portfolio Risk
            </Link>
          </div>
        </div>

        <div
          style={{
            padding: "12px 22px",
            borderTop: "1px solid var(--color-rule)",
            backgroundColor: "var(--color-surface-well)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 12,
            color: "var(--color-muted)",
          }}
        >
          <span>Built with</span>
          <a
            href="https://coinstats.app/api-docs/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "var(--color-ink)", display: "inline-flex" }}
          >
            <CoinStatsWordmark height={17} />
          </a>
        </div>
      </div>
    </div>
  );
}
