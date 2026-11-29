// Layers records created in the app on top of the imported workbook.
// App records use the same shapes as source rows, so every metric treats them identically.

import type { Dataset, QualityIssue } from "./types";

export type AppRecordKind = "opportunity_version" | "interaction" | "opportunity" | "brand" | "qualification" | "contact";
export interface AppRecord { id: number; kind: AppRecordKind; payload: Record<string, unknown>; note: string | null; created_at: string }

const TARGET: Record<AppRecordKind, keyof Dataset> = {
  opportunity_version: "opportunityHistory",
  interaction: "interactions",
  opportunity: "opportunities",
  brand: "brands",
  qualification: "qualifications",
  contact: "contacts",
};

export function mergeAppRecords(base: Dataset, records: AppRecord[]): { dataset: Dataset; issues: QualityIssue[] } {
  const ds: Dataset = {
    ...base,
    brands: [...base.brands], contacts: [...base.contacts], interactions: [...base.interactions],
    qualifications: [...base.qualifications], opportunities: [...base.opportunities], opportunityHistory: [...base.opportunityHistory],
  };
  const issues: QualityIssue[] = [];
  for (const r of records) {
    const key = TARGET[r.kind];
    if (!key) continue;
    (ds[key] as unknown[]).push(r.payload);
  }
  // after a workbook upload, app records may point at entities that no longer exist
  const oppIds = new Set(ds.opportunities.map((o) => o.opportunity_id));
  const brandIds = new Set(ds.brands.map((b) => b.brand_id));
  const orphanVersions = records.filter((r) => r.kind === "opportunity_version" && !oppIds.has(String(r.payload.opportunity_id)));
  const orphanBrandRefs = records.filter((r) => ["interaction", "opportunity", "qualification", "contact"].includes(r.kind) && !brandIds.has(String(r.payload.brand_id)));
  if (orphanVersions.length) issues.push({ level: "warning", table: "App changes", code: "orphan_app_records", message: `${orphanVersions.length} saved stage change(s) refer to opportunities missing from the current workbook; they are ignored by metrics.`, ids: orphanVersions.map((r) => String(r.payload.opportunity_id)) });
  if (orphanBrandRefs.length) issues.push({ level: "warning", table: "App changes", code: "orphan_app_records", message: `${orphanBrandRefs.length} saved record(s) refer to brands missing from the current workbook.`, ids: orphanBrandRefs.map((r) => String(r.payload.brand_id)) });
  return { dataset: ds, issues };
}

/** Latest timestamp present anywhere in the data (used as the default as-of date). */
export function latestDate(ds: Dataset): string {
  let max = ds.event?.history_end ?? "";
  const bump = (t?: string | null) => { if (t && t > max) max = t; };
  ds.opportunityHistory.forEach((h) => bump(h.effective_at));
  ds.interactions.forEach((i) => bump(i.occurred_at));
  ds.qualifications.forEach((q) => bump(q.effective_at));
  ds.opportunities.forEach((o) => bump(o.created_at));
  return max.slice(0, 10);
}
