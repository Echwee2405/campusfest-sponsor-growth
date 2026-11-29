import * as XLSX from "xlsx";
import { toIst } from "./time";
import {
  type Dataset, type QualityIssue, type QualityReport,
  EVENT_TYPES, QUAL_STATUSES, STAGE_ORDER, EXIT_STAGES,
} from "./types";

type Kind = "str" | "optstr" | "num" | "ts";
interface TableSpec {
  key: keyof Dataset;
  sheet: string;
  id?: string; // stable ID used for de-duplication
  fields: Record<string, Kind>;
}

const S: Kind = "str", T: Kind = "ts", N: Kind = "num";

export const TABLES: TableSpec[] = [
  { key: "event", sheet: "Event", fields: { event_name: S, history_start: T, history_end: T, event_starts_at: T, event_ends_at: T, timezone: S, currency: S } },
  { key: "targets", sheet: "Targets", id: "target_version", fields: { effective_at: T, qualified_brands_goal: N, confirmed_partnerships_goal: N, target_version: S } },
  { key: "brands", sheet: "Brands", id: "brand_id", fields: { brand_id: S, brand_name: S, industry: S, owner_id: S, owner_name: S, created_at: T } },
  { key: "contacts", sheet: "Sponsor contacts", id: "contact_id", fields: { contact_id: S, contact_name: S, job_title: S, brand_id: S, brand_name: S, created_at: T } },
  { key: "campaigns", sheet: "Sponsor campaigns", id: "sponsor_campaign_id", fields: { sponsor_campaign_id: S, campaign_name: S, channel: S, objective: S, audience: S, owner_id: S, owner_name: S, planned_start_at: T, planned_end_at: T, created_at: T } },
  { key: "interactions", sheet: "Sponsor interactions", id: "interaction_id", fields: { interaction_id: S, attempt_id: S, origin_interaction_id: "optstr", brand_id: S, brand_name: S, contact_id: S, contact_name: S, sponsor_campaign_id: S, campaign_name: S, channel: S, event_type: S, outcome: S, summary: S, occurred_at: T, owner_id: S } },
  { key: "qualifications", sheet: "Brand qualification", id: "history_id", fields: { history_id: S, brand_id: S, brand_name: S, qualification_status: S, reason: S, source_campaign_name: S, sponsor_campaign_id: S, effective_at: T } },
  { key: "opportunities", sheet: "Partner opportunities", id: "opportunity_id", fields: { opportunity_id: S, opportunity_name: S, brand_id: S, brand_name: S, primary_contact_id: S, primary_contact_name: S, sponsor_campaign_id: S, originating_campaign_name: S, support_type: S, created_at: T } },
  { key: "opportunityHistory", sheet: "Opportunity history", id: "history_id", fields: { history_id: S, opportunity_id: S, opportunity_name: S, brand_id: S, brand_name: S, stage: S, proposed_value_inr: N, confirmed_value_inr: N, owner_id: S, owner_name: S, effective_at: T } },
  { key: "activations", sheet: "Sponsor activations", id: "activation_id", fields: { activation_id: S, brand_id: S, brand_name: S, opportunity_id: S, opportunity_name: S, attendee_campaign_id: S, attendee_campaign_name: S, activation_note: S, linked_at: T } },
];

export interface ImportResult {
  dataset: Dataset;
  quality: QualityReport;
}

export class ImportError extends Error {
  constructor(message: string, public quality: QualityReport) { super(message); }
}

/** Parse a workbook (xlsx / xls / ods) into a validated, de-duplicated dataset. */
export function importWorkbook(data: ArrayBufferLike | ArrayBufferView): ImportResult {
  const wb = XLSX.read(data, { type: "array", cellDates: false, dense: true });
  const sheets: Record<string, unknown[]> = {};
  for (const name of wb.SheetNames) {
    sheets[name.trim().toLowerCase()] = XLSX.utils.sheet_to_json(wb.Sheets[name]!, { raw: true, defval: null });
  }
  return importSheets(sheets);
}

/** Core import from already-parsed rows keyed by (case-insensitive) sheet name. */
export function importSheets(sheetsIn: Record<string, unknown[]>): ImportResult {
  const sheets: Record<string, unknown[]> = {};
  for (const [k, v] of Object.entries(sheetsIn)) sheets[k.trim().toLowerCase()] = v;

  const quality: QualityReport = { rowsRead: {}, rowsKept: {}, duplicatesRemoved: {}, issues: [] };
  const issue = (i: QualityIssue) => quality.issues.push(i);
  const out: Record<string, unknown[]> = {};

  for (const spec of TABLES) {
    const raw = sheets[spec.sheet.toLowerCase()];
    if (!raw) {
      issue({ level: "error", table: spec.sheet, code: "missing_sheet", message: `Sheet "${spec.sheet}" not found.` });
      out[spec.key] = [];
      continue;
    }
    quality.rowsRead[spec.sheet] = raw.length;
    const header = new Set(Object.keys((raw[0] as object) ?? {}));
    const missingCols = Object.keys(spec.fields).filter((f) => raw.length && !header.has(f));
    if (missingCols.length) {
      issue({ level: "error", table: spec.sheet, code: "missing_columns", message: `Missing columns: ${missingCols.join(", ")}.` });
    }

    const rows: Record<string, unknown>[] = [];
    const seen = new Map<string, string>();
    let dupes = 0;
    const conflicts: string[] = [];
    const badRows: string[] = [];

    raw.forEach((r, idx) => {
      const src = r as Record<string, unknown>;
      const rec: Record<string, unknown> = {};
      const problems: string[] = [];
      for (const [field, kind] of Object.entries(spec.fields)) {
        const v = src[field];
        if (kind === "ts") {
          const t = toIst(v);
          if (!t) problems.push(`${field}=${JSON.stringify(v)}`);
          rec[field] = t;
        } else if (kind === "num") {
          const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/[,₹\s]/g, "")) : NaN;
          if (!Number.isFinite(n)) problems.push(`${field}=${JSON.stringify(v)}`);
          rec[field] = Number.isFinite(n) ? n : 0;
        } else {
          const s = v === null || v === undefined ? "" : String(v).trim();
          if (kind === "str" && s === "") problems.push(`${field} empty`);
          rec[field] = kind === "optstr" && s === "" ? null : s;
        }
      }
      const label = spec.id ? String(rec[spec.id] || `row ${idx + 2}`) : `row ${idx + 2}`;
      if (problems.length) {
        badRows.push(`${label} (${problems.join("; ")})`);
        return; // rows with unusable required values are excluded, and reported
      }
      if (spec.id) {
        const id = String(rec[spec.id]);
        const fp = JSON.stringify(rec);
        const prev = seen.get(id);
        if (prev !== undefined) {
          if (prev === fp) dupes++;
          else conflicts.push(id);
          return; // keep first occurrence
        }
        seen.set(id, fp);
      }
      rows.push(rec);
    });

    if (badRows.length) issue({ level: "warning", table: spec.sheet, code: "invalid_rows", message: `${badRows.length} row(s) excluded for missing or unreadable required values.`, ids: badRows.slice(0, 50) });
    if (dupes) issue({ level: "info", table: spec.sheet, code: "duplicates_removed", message: `${dupes} exact repeat row(s) with the same ${spec.id} removed (import retries).` });
    if (conflicts.length) issue({ level: "warning", table: spec.sheet, code: "conflicting_duplicates", message: `${conflicts.length} ${spec.id} value(s) repeat with different content; first occurrence kept.`, ids: conflicts.slice(0, 50) });
    quality.duplicatesRemoved[spec.sheet] = dupes + conflicts.length;
    quality.rowsKept[spec.sheet] = rows.length;
    out[spec.key] = rows;
  }

  const ds = {
    ...(out as unknown as Dataset),
    event: (out.event?.[0] ?? null) as Dataset["event"],
  } as Dataset;
  if (!ds.event) issue({ level: "error", table: "Event", code: "no_event", message: "Event sheet has no usable row." });

  validateReferences(ds, issue);
  const errors = quality.issues.filter((i) => i.level === "error");
  if (errors.length) throw new ImportError(errors.map((e) => `${e.table}: ${e.message}`).join(" "), quality);
  return { dataset: ds, quality };
}

function validateReferences(ds: Dataset, issue: (i: QualityIssue) => void) {
  const brandIds = new Set(ds.brands.map((b) => b.brand_id));
  const contactIds = new Set(ds.contacts.map((c) => c.contact_id));
  const campaignIds = new Set(ds.campaigns.map((c) => c.sponsor_campaign_id));
  const oppIds = new Set(ds.opportunities.map((o) => o.opportunity_id));

  const check = (table: string, ids: string[], code: string, message: string) => {
    if (ids.length) issue({ level: "warning", table, code, message: `${ids.length} ${message}`, ids: [...new Set(ids)].slice(0, 50) });
  };
  check("Sponsor contacts", ds.contacts.filter((c) => !brandIds.has(c.brand_id)).map((c) => c.contact_id), "orphan_brand", "contact(s) reference an unknown brand_id.");
  check("Sponsor interactions", ds.interactions.filter((r) => !brandIds.has(r.brand_id)).map((r) => r.interaction_id), "orphan_brand", "interaction(s) reference an unknown brand_id.");
  check("Sponsor interactions", ds.interactions.filter((r) => !contactIds.has(r.contact_id)).map((r) => r.interaction_id), "orphan_contact", "interaction(s) reference an unknown contact_id.");
  check("Sponsor interactions", ds.interactions.filter((r) => !campaignIds.has(r.sponsor_campaign_id)).map((r) => r.interaction_id), "orphan_campaign", "interaction(s) reference an unknown sponsor_campaign_id.");
  check("Sponsor interactions", ds.interactions.filter((r) => !(EVENT_TYPES as readonly string[]).includes(r.event_type)).map((r) => `${r.interaction_id}:${r.event_type}`), "unknown_event_type", "interaction(s) have an unrecognised event_type and are ignored by funnel metrics.");
  check("Brand qualification", ds.qualifications.filter((q) => !(QUAL_STATUSES as readonly string[]).includes(q.qualification_status)).map((q) => `${q.history_id}:${q.qualification_status}`), "unknown_status", "qualification row(s) have an unrecognised status.");
  check("Brand qualification", ds.qualifications.filter((q) => !brandIds.has(q.brand_id)).map((q) => q.history_id), "orphan_brand", "qualification row(s) reference an unknown brand_id.");
  check("Partner opportunities", ds.opportunities.filter((o) => !brandIds.has(o.brand_id)).map((o) => o.opportunity_id), "orphan_brand", "opportunit(ies) reference an unknown brand_id.");
  check("Partner opportunities", ds.opportunities.filter((o) => !["cash", "in_kind"].includes(o.support_type)).map((o) => `${o.opportunity_id}:${o.support_type}`), "unknown_support_type", "opportunit(ies) have support_type other than cash / in_kind; not counted as cash.");
  const knownStages = [...STAGE_ORDER, ...EXIT_STAGES] as readonly string[];
  check("Opportunity history", ds.opportunityHistory.filter((h) => !knownStages.includes(h.stage)).map((h) => `${h.history_id}:${h.stage}`), "unknown_stage", "history row(s) have an unrecognised stage.");
  check("Opportunity history", ds.opportunityHistory.filter((h) => !oppIds.has(h.opportunity_id)).map((h) => h.history_id), "orphan_opportunity", "history row(s) reference an unknown opportunity_id.");
  check("Opportunity history", ds.opportunityHistory.filter((h) => h.proposed_value_inr < 0 || h.confirmed_value_inr < 0).map((h) => h.history_id), "negative_value", "history row(s) have a negative value.");
  check("Opportunity history", ds.opportunityHistory.filter((h) => h.stage !== "partner_confirmed" && h.confirmed_value_inr > 0).map((h) => h.history_id), "value_without_confirmation", "history row(s) carry a confirmed value without the partner_confirmed stage; the value is ignored.");
  check("Sponsor activations", ds.activations.filter((a) => !oppIds.has(a.opportunity_id)).map((a) => a.activation_id), "orphan_opportunity", "activation(s) reference an unknown opportunity_id.");
}
