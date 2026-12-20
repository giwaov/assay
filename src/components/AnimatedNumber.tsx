"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Smooth exponential ease-out numerical counter for clearing metrics.
 * Automatically renders instantaneously if the user prefers reduced motion.
 */
export function AnimatedNumber({
  value,
  format,
  durationMs = 220,
}: {
  value: number;
  format: (n: number) => string;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState<number>(value);
  const fromRef = useRef<number>(value);

  useEffect(() => {
    if (!Number.isFinite(value)) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || Math.abs(value - fromRef.current) < 1e-6) {
      setDisplay(value);
      fromRef.current = value;
      return;
    }

    const startVal = fromRef.current;
    const delta = value - startVal;
    const startTs = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = startVal + delta * eased;
      setDisplay(cur);
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        fromRef.current = value;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      fromRef.current = value;
    };
  }, [value, durationMs]);

  return <>{format(display)}</>;
}
