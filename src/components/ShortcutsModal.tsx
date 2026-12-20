"use client";

import { CloseIcon, KeyboardIcon } from "./Icons";

const SHORTCUTS = [
  { keys: ["1"], label: "Switch to Spread audit" },
  { keys: ["2"], label: "Switch to Whale forensics" },
  { keys: ["3"], label: "Switch to Signal conflicts" },
  { keys: ["4"], label: "Switch to Portfolio risk" },
  { keys: ["T"], label: "Toggle Dark / Light theme" },
  { keys: ["A"], label: "Open CoinStats API provenance drawer" },
  { keys: ["/"], label: "Focus search or wallet address input" },
  { keys: ["?"], label: "Open keyboard shortcuts" },
  { keys: ["Esc"], label: "Close active drawer or dialog" },
];

export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <KeyboardIcon size={17} />
            <div>
              <h2 style={{ fontFamily: "var(--font-display)", fontSize: 19, fontWeight: 400 }}>
                Keyboard shortcuts
              </h2>
              <p style={{ fontSize: 12, color: "var(--color-muted)", marginTop: 2 }}>
                Navigate Assay clearing instruments without lifting your hands.
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close shortcuts">
            <CloseIcon size={15} />
          </button>
        </div>

        <div style={{ padding: "8px 20px 18px" }}>
          {SHORTCUTS.map((s) => (
            <div
              key={s.label}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "9px 0",
                borderBottom: "1px solid var(--color-rule)",
                fontSize: 13,
              }}
            >
              <span style={{ color: "var(--color-ink-secondary)" }}>{s.label}</span>
              <span style={{ display: "inline-flex", gap: 4 }}>
                {s.keys.map((k) => (
                  <kbd key={k} className="kbd">
                    {k}
                  </kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
