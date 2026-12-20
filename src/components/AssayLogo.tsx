export function AssayMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id="assaySealGrad" x1="2" y1="2" x2="62" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E5CA3" />
          <stop offset="100%" stopColor="#103666" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="12" fill="url(#assaySealGrad)" />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="11.25"
        stroke="#FFFFFF"
        strokeOpacity="0.2"
        strokeWidth="1.5"
      />
      <rect
        x="9"
        y="9"
        width="46"
        height="46"
        rx="7"
        stroke="#FFFFFF"
        strokeOpacity="0.28"
        strokeWidth="1.25"
      />
      <line
        x1="15.5"
        y1="33"
        x2="48.5"
        y2="33"
        stroke="#FFFFFF"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <line
        x1="32"
        y1="15.5"
        x2="32"
        y2="48.5"
        stroke="#FFFFFF"
        strokeOpacity="0.65"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <polygon points="32,14.5 40.5,27 23.5,27" fill="#FFFFFF" />
      <circle cx="21.5" cy="41.5" r="3.8" fill="#FFFFFF" />
      <rect x="38.8" y="37.7" width="7.6" height="7.6" rx="1.6" fill="#FF6B57" />
    </svg>
  );
}
