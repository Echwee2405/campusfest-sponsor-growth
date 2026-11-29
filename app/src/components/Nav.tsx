"use client";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";

const LINKS = [
  ["/", "Overview"], ["/diagnose", "Diagnose"], ["/pipeline", "Pipeline"], ["/tasks", "Tasks"], ["/campaigns", "Campaigns"], ["/plan", "Plan"], ["/data", "Data"],
] as const;

export function Nav({ defaultAsOf, min, max }: { defaultAsOf: string; min: string; max: string }) {
  const path = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const asOf = params.get("asOf") ?? defaultAsOf;
  const q = params.get("asOf") ? `?asOf=${asOf}` : "";
  return (
    <>
      <nav className="nav" aria-label="Sections">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href + q} aria-current={path === href ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <label className="asof small muted">
        As of
        <input type="date" value={asOf} min={min} max={max}
          onChange={(e) => { const v = e.target.value; if (v) router.push(`${path}?asOf=${v}`); }} aria-label="As-of date" />
        {params.get("asOf") && <button className="secondary" type="button" onClick={() => router.push(path)}>Latest</button>}
      </label>
    </>
  );
}
