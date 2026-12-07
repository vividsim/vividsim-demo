"use client";
import { createContext, useCallback, useContext, useState } from "react";

type T = { id: number; msg: string; error?: boolean };
const Ctx = createContext<(msg: string, error?: boolean) => void>(() => {});
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<T[]>([]);
  const push = useCallback((msg: string, error?: boolean) => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, msg, error }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), 3600);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.error ? " toast--error" : ""}`}>{t.msg}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
