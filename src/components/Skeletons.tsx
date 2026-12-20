export function LedgerSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div style={{ padding: "8px 0" }} aria-busy="true" aria-label="Loading live market list">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          style={{
            padding: "13px 16px",
            borderBottom: "1px solid var(--color-rule)",
            display: "grid",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <div className="skel" style={{ height: 15, width: `${62 + (i % 3) * 8}%` }} />
            <div className="skel" style={{ height: 18, width: 78, borderRadius: 999 }} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
            <div className="skel" style={{ height: 26 }} />
            <div className="skel" style={{ height: 26 }} />
            <div className="skel" style={{ height: 26 }} />
            <div className="skel" style={{ height: 26 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AutopsySheetSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading clearing autopsy">
      <div className="autopsy-banner" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <div className="skel" style={{ height: 20, width: 140, borderRadius: 999 }} />
          <div className="skel" style={{ height: 30, width: 120 }} />
        </div>
        <div className="skel" style={{ height: 26, width: "78%" }} />
        <div className="skel" style={{ height: 16, width: "92%" }} />
      </div>
      <div className="sheet-band">
        <div className="stat-strip">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="stat-block" style={{ display: "grid", gap: 8 }}>
              <div className="skel" style={{ height: 12, width: "65%" }} />
              <div className="skel" style={{ height: 24, width: "75%" }} />
              <div className="skel" style={{ height: 11, width: "85%" }} />
            </div>
          ))}
        </div>
        <div style={{ display: "grid", gap: 8 }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skel" style={{ height: 18, width: `${94 - i * 8}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PortfolioSkeleton() {
  return (
    <section className="autopsy-sheet" aria-busy="true" aria-label="Auditing wallet positions">
      <AutopsySheetSkeleton />
    </section>
  );
}
