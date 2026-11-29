export function Tag({ kind, title, edited = 0 }: { kind: "sourced" | "assumed" | "simulated"; title?: string; edited?: number }) {
  if (kind === "sourced" && edited > 0) {
    return <span className="tag tag-sourced" title={`Workbook data plus ${edited} change(s) saved in this app`}>Sourced + {edited} edit{edited === 1 ? "" : "s"}</span>;
  }
  const label = kind === "sourced" ? "Sourced" : kind === "assumed" ? "Assumed" : "Simulated";
  return <span className={`tag tag-${kind}`} title={title ?? label}>{label}</span>;
}
