"use client";

import { createContext, useCallback, useContext, useState } from "react";
import { CheckCircleIcon, InfoCircleIcon } from "./Icons";

interface ToastMessage {
  id: string;
  text: string;
  tone: "pass" | "info";
}

interface ToastContextValue {
  pushToast: (text: string, tone?: "pass" | "info") => void;
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => {},
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: "pass" | "info" = "pass") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2400);
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast-item">
            <span
              style={{
                color: t.tone === "pass" ? "var(--color-pass)" : "var(--color-accent)",
                display: "inline-flex",
              }}
            >
              {t.tone === "pass" ? <CheckCircleIcon size={15} /> : <InfoCircleIcon size={15} />}
            </span>
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
