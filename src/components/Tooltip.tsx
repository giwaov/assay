"use client";

export function InfoTooltip({ text, label }: { text: string; label?: string }) {
  return (
    <span className="tooltip-wrap">
      <button
        type="button"
        className="tooltip-trigger"
        aria-label={label ?? text}
        tabIndex={0}
      >
        ?
      </button>
      <span className="tooltip-bubble" role="tooltip">
        {text}
      </span>
    </span>
  );
}
