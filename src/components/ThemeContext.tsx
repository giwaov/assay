"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./Icons";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  setTheme: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  toggleTheme: () => {},
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("light");

  useEffect(() => {
    const initial =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    setThemeState(initial);

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem("assay-theme")) {
        const next: ThemeMode = e.matches ? "dark" : "light";
        document.documentElement.dataset.theme = next;
        document.documentElement.style.colorScheme = next;
        setThemeState(next);
      }
    };
    mq.addEventListener("change", onSystemChange);
    return () => mq.removeEventListener("change", onSystemChange);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    try {
      localStorage.setItem("assay-theme", next);
    } catch {}
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeToggle({ onToggleFeedback }: { onToggleFeedback?: (next: ThemeMode) => void }) {
  const { theme, toggleTheme } = useTheme();
  const next: ThemeMode = theme === "dark" ? "light" : "dark";

  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => {
        toggleTheme();
        onToggleFeedback?.(next);
      }}
      aria-label={`Switch to ${next} mode (shortcut T)`}
      title={`Switch to ${next} mode (T)`}
    >
      <span className="theme-icon-wrap" key={theme}>
        {theme === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}
      </span>
    </button>
  );
}
