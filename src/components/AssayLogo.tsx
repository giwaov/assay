export function AssayMark({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <rect x="2" y="2" width="60" height="60" rx="4" fill="var(--color-accent)" />
      <rect
        x="8.5"
        y="8.5"
        width="47"
        height="47"
        rx="2"
        stroke="var(--color-accent-ink)"
        strokeWidth="1.5"
        strokeOpacity="0.42"
      />
      <line
        x1="15"
        y1="33"
        x2="49"
        y2="33"
        stroke="var(--color-accent-ink)"
        strokeWidth="2.4"
      />
      <line
        x1="32"
        y1="15"
        x2="32"
        y2="49"
        stroke="var(--color-accent-ink)"
        strokeWidth="1.5"
        strokeOpacity="0.65"
      />
      <polygon points="32,15 40,27 24,27" fill="var(--color-accent-ink)" />
      <circle cx="21.5" cy="40.5" r="3.6" fill="var(--color-accent-ink)" />
      <rect x="39" y="37" width="7.2" height="7.2" fill="var(--color-fail)" />
    </svg>
  );
}
