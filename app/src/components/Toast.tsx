"use client";
// Page-level confirmation that survives re-renders (a saved row may leave the current filter).
import { useEffect, useState } from "react";

export function notify(message: string, ok: boolean) {
  window.dispatchEvent(new CustomEvent("app-toast", { detail: { message, ok } }));
}

export function Toast() {
  const [t, setT] = useState<{ message: string; ok: boolean } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const on = (e: Event) => { setT((e as CustomEvent).detail); clearTimeout(timer); timer = setTimeout(() => setT(null), 6000); };
    window.addEventListener("app-toast", on);
    return () => { window.removeEventListener("app-toast", on); clearTimeout(timer); };
  }, []);
  if (!t) return null;
  return (
    <div role="status" aria-live="polite" className={`msg ${t.ok ? "ok" : "err"}`}
      style={{ position: "fixed", bottom: 16, left: "50%", transform: "translateX(-50%)", zIndex: 50, maxWidth: "min(92vw, 640px)", boxShadow: "0 4px 16px rgba(0,0,0,.18)" }}>
      {t.message}
    </div>
  );
}
