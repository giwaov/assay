import { AssayMark } from "@/components/AssayLogo";
import { CoinStatsMark } from "@/components/CoinStatsBrand";

export default function Loading() {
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
          display: "grid",
          justifyItems: "center",
          gap: 14,
          padding: "32px 40px",
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-rule)",
          borderRadius: "var(--radius-md)",
          boxShadow: "var(--shadow-md)",
          maxWidth: 380,
          width: "100%",
          textAlign: "center",
        }}
      >
        <AssayMark size={44} />
        <div>
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 22,
              color: "var(--color-ink)",
            }}
          >
            Assay
          </div>
          <div style={{ fontSize: 13, color: "var(--color-muted)", marginTop: 4 }}>
            Connecting to live Polymarket &amp; Kalshi clearing feeds…
          </div>
        </div>
        <div
          className="skel"
          style={{ width: "100%", height: 4, borderRadius: 999, marginTop: 4 }}
        />
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 11.5,
            color: "var(--color-muted)",
            marginTop: 2,
          }}
        >
          <CoinStatsMark size={13} />
          <span>Powered by CoinStats Public API</span>
        </div>
      </div>
    </div>
  );
}
