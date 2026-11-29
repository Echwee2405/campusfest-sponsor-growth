"use client";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionState } from "@/app/actions";
import { notify } from "./Toast";

function Submit({ label, className }: { label: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={className}>{pending ? "Saving…" : label}</button>;
}

export function ActionForm({ action, children, submitLabel = "Save", className = "inline", resetOnSuccess = false, submitClass, hideOnSuccess = false }: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  children: ReactNode; submitLabel?: string; className?: string; resetOnSuccess?: boolean; submitClass?: string; hideOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!state) return;
    notify(state.message, state.ok);
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  if (hideOnSuccess && state?.ok) return <div className="msg ok" role="status">{state.message}</div>;
  return (
    <div>
      <form ref={ref} action={formAction} className={className}>
        {children}
        <Submit label={submitLabel} className={submitClass} />
      </form>
      {state && <div className={`msg ${state.ok ? "ok" : "err"}`} role="status">{state.message}</div>}
    </div>
  );
}
