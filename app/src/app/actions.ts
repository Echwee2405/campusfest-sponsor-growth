"use server";
// All writes. Each validates input against the current data, appends a dated record or row,
// bumps the data version (so analytics recompute) and writes an audit entry.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb, bumpVersion } from "@/lib/db";
import { load } from "@/lib/store";
import { importWorkbook, ImportError } from "@/lib/data/importer";
import { snapshot } from "@/lib/data/metrics";
import { STAGE_ORDER, EXIT_STAGES, EVENT_TYPES, QUAL_STATUSES } from "@/lib/data/types";

export type ActionState = { ok: boolean; message: string } | null;

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const at = (date: string, time = "12:00:00") => `${date}T${time}+05:30`;
const fail = (message: string): ActionState => ({ ok: false, message });

async function done(action: string, detail: unknown, message: string): Promise<ActionState> {
  const db = await getDb();
  await bumpVersion(db, action, detail);
  revalidatePath("/", "layout");
  return { ok: true, message };
}

async function nextId(prefix: string, kind: string) {
  const db = await getDb();
  const [r] = await db.query<{ n: number }>("select count(*)::int as n from app_records where kind = $1", [kind]);
  return `${prefix}${String((r?.n ?? 0) + 1).padStart(4, "0")}`;
}

// ---------- pipeline ----------

export async function moveStage(_: ActionState, f: FormData): Promise<ActionState> {
  const oppId = str(f, "opportunity_id"), stage = str(f, "stage"), date = str(f, "date"), note = str(f, "note");
  const value = Number(str(f, "value") || "NaN");
  const { dataset: ds } = await load();
  const opp = ds.opportunities.find((o) => o.opportunity_id === oppId);
  if (!opp) return fail(`Unknown opportunity ${oppId}.`);
  if (![...STAGE_ORDER, ...EXIT_STAGES].includes(stage as never)) return fail(`Unknown stage "${stage}".`);
  if (!isDate(date)) return fail("Choose an effective date.");
  const versions = ds.opportunityHistory.filter((h) => h.opportunity_id === oppId).sort((a, b) => a.effective_at.localeCompare(b.effective_at));
  const last = versions[versions.length - 1];
  if (last && at(date, "23:59:59") < last.effective_at) return fail(`Effective date is before the last recorded change (${last.effective_at.slice(0, 10)}). History cannot be rewritten; pick a later date.`);
  if (last && last.stage === stage && Number.isNaN(value)) return fail(`Already at ${stage}.`);
  const proposed = Number.isFinite(value) && stage !== "partner_confirmed" ? value : last?.proposed_value_inr ?? 0;
  if (stage === "partner_confirmed" && !(Number.isFinite(value) && value > 0)) return fail("A confirmed partnership needs a confirmed value above ₹0.");
  if (Number.isFinite(value) && value < 0) return fail("Value cannot be negative.");
  // a later timestamp than any existing version on that day keeps ordering deterministic
  const sameDay = versions.filter((v) => v.effective_at.slice(0, 10) === date).length;
  const payload = {
    history_id: await nextId("APP-OH", "opportunity_version"),
    opportunity_id: oppId, opportunity_name: opp.opportunity_name, brand_id: opp.brand_id, brand_name: opp.brand_name,
    stage, proposed_value_inr: proposed,
    confirmed_value_inr: stage === "partner_confirmed" ? value : 0,
    owner_id: str(f, "owner_id") || last?.owner_id || "", owner_name: str(f, "owner_name") || last?.owner_name || "",
    effective_at: at(date, `${String(18 + Math.min(sameDay, 5)).padStart(2, "0")}:00:00`),
  };
  const db = await getDb();
  await db.query("insert into app_records (kind, payload, note) values ('opportunity_version', $1, $2)", [JSON.stringify(payload), note || null]);
  return done("move_stage", payload, `${opp.brand_name}: ${last?.stage ?? "new"} → ${stage} on ${date}.`);
}

export async function addOpportunity(_: ActionState, f: FormData): Promise<ActionState> {
  const brandId = str(f, "brand_id"), campaignId = str(f, "sponsor_campaign_id"), support = str(f, "support_type"), date = str(f, "date");
  const value = Number(str(f, "proposed_value"));
  const { dataset: ds } = await load();
  const brand = ds.brands.find((b) => b.brand_id === brandId);
  const camp = ds.campaigns.find((c) => c.sponsor_campaign_id === campaignId);
  if (!brand) return fail("Choose a brand.");
  if (!camp) return fail("Choose the originating campaign.");
  if (!["cash", "in_kind"].includes(support)) return fail("Support type must be cash or in-kind.");
  if (!(value > 0)) return fail("Proposed value must be above ₹0.");
  if (!isDate(date)) return fail("Choose a date.");
  const contact = ds.contacts.find((c) => c.brand_id === brandId);
  const owner = ds.brands.find((b) => b.brand_id === brandId)!;
  const oppId = await nextId("APP-O", "opportunity");
  const created = at(date, "09:00:00");
  const opp = {
    opportunity_id: oppId, opportunity_name: `${brand.brand_name} festival partnership`, brand_id: brandId, brand_name: brand.brand_name,
    primary_contact_id: contact?.contact_id ?? "", primary_contact_name: contact?.contact_name ?? "",
    sponsor_campaign_id: campaignId, originating_campaign_name: camp.campaign_name, support_type: support, created_at: created,
  };
  const version = {
    history_id: await nextId("APP-OH", "opportunity_version"), opportunity_id: oppId, opportunity_name: opp.opportunity_name,
    brand_id: brandId, brand_name: brand.brand_name, stage: "prospecting", proposed_value_inr: value, confirmed_value_inr: 0,
    owner_id: owner.owner_id, owner_name: owner.owner_name, effective_at: at(date, "12:00:00"),
  };
  const db = await getDb();
  await db.query("insert into app_records (kind, payload) values ('opportunity', $1)", [JSON.stringify(opp)]);
  await db.query("insert into app_records (kind, payload) values ('opportunity_version', $1)", [JSON.stringify(version)]);
  return done("add_opportunity", opp, `Opportunity ${oppId} created for ${brand.brand_name} (₹${value.toLocaleString("en-IN")}, ${support}).`);
}

export async function logInteraction(_: ActionState, f: FormData): Promise<ActionState> {
  const contactId = str(f, "contact_id"), campaignId = str(f, "sponsor_campaign_id"), eventType = str(f, "event_type"), outcome = str(f, "outcome"), date = str(f, "date");
  const { dataset: ds } = await load();
  const contact = ds.contacts.find((c) => c.contact_id === contactId);
  const camp = ds.campaigns.find((c) => c.sponsor_campaign_id === campaignId);
  if (!contact) return fail("Choose a contact.");
  if (!camp) return fail("Choose a campaign.");
  if (!(EVENT_TYPES as readonly string[]).includes(eventType)) return fail("Choose an interaction type.");
  if (!outcome) return fail("Describe the outcome.");
  if (!isDate(date)) return fail("Choose a date.");
  const id = await nextId("APP-SI", "interaction");
  const payload = {
    interaction_id: id, attempt_id: id, origin_interaction_id: null, brand_id: contact.brand_id, brand_name: contact.brand_name,
    contact_id: contactId, contact_name: contact.contact_name, sponsor_campaign_id: campaignId, campaign_name: camp.campaign_name,
    channel: camp.channel, event_type: eventType, outcome, summary: str(f, "summary") || "Logged in the growth center.",
    occurred_at: at(date, "15:00:00"), owner_id: camp.owner_id,
  };
  const db = await getDb();
  await db.query("insert into app_records (kind, payload) values ('interaction', $1)", [JSON.stringify(payload)]);
  return done("log_interaction", payload, `Logged ${eventType} with ${contact.contact_name} (${contact.brand_name}).`);
}

export async function setQualification(_: ActionState, f: FormData): Promise<ActionState> {
  const brandId = str(f, "brand_id"), status = str(f, "status"), reason = str(f, "reason"), date = str(f, "date");
  const { dataset: ds } = await load();
  const brand = ds.brands.find((b) => b.brand_id === brandId);
  if (!brand) return fail("Choose a brand.");
  if (!(QUAL_STATUSES as readonly string[]).includes(status)) return fail("Choose a status.");
  if (!reason) return fail("Give a reason; qualification is a business decision, not a reply.");
  if (!isDate(date)) return fail("Choose a date.");
  const prev = snapshot(ds, date).qualificationByBrand.get(brandId);
  const payload = {
    history_id: await nextId("APP-BQ", "qualification"), brand_id: brandId, brand_name: brand.brand_name, qualification_status: status, reason,
    source_campaign_name: prev?.source_campaign_name ?? "", sponsor_campaign_id: prev?.sponsor_campaign_id ?? "", effective_at: at(date, "17:00:00"),
  };
  const db = await getDb();
  await db.query("insert into app_records (kind, payload) values ('qualification', $1)", [JSON.stringify(payload)]);
  return done("set_qualification", payload, `${brand.brand_name} marked ${status}.`);
}

// ---------- tasks ----------

const TASK_STATUSES = ["open", "in_progress", "done", "cancelled"];
const PRIORITIES = ["high", "medium", "low"];

export async function saveTask(_: ActionState, f: FormData): Promise<ActionState> {
  const id = Number(str(f, "id") || "0");
  const title = str(f, "title"), owner = str(f, "owner"), due = str(f, "due");
  const status = str(f, "status") || "open", priority = str(f, "priority") || "medium";
  if (title.length < 3) return fail("Give the task a title.");
  if (!owner) return fail("Assign an owner.");
  if (!isDate(due)) return fail("Set a deadline.");
  if (!TASK_STATUSES.includes(status)) return fail("Unknown status.");
  if (!PRIORITIES.includes(priority)) return fail("Unknown priority.");
  const db = await getDb();
  const vals = [title, str(f, "detail") || null, owner, due, status, priority, str(f, "link_type") || null, str(f, "link_id") || null, str(f, "evidence") || null];
  if (id) {
    const r = await db.query("update tasks set title=$1, detail=$2, owner=$3, due=$4, status=$5, priority=$6, link_type=$7, link_id=$8, evidence=coalesce($9, evidence), updated_at=now() where id=$10 returning id", [...vals, id]);
    if (!r.length) return fail(`Task ${id} not found.`);
    return done("update_task", { id, title, status }, `Task "${title}" updated.`);
  }
  const source = str(f, "source") === "copilot" ? "copilot" : "manual";
  const [r] = await db.query<{ id: number }>("insert into tasks (title, detail, owner, due, status, priority, link_type, link_id, evidence, source) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id", [...vals, source]);
  return done("create_task", { id: r?.id, title, source }, `Task "${title}" created for ${owner}, due ${due}.`);
}

export async function setTaskStatus(f: FormData) {
  const id = Number(str(f, "id")), status = str(f, "status");
  if (!id || !TASK_STATUSES.includes(status)) return;
  const db = await getDb();
  await db.query("update tasks set status=$1, updated_at=now() where id=$2", [status, id]);
  await bumpVersion(db, "task_status", { id, status });
  revalidatePath("/", "layout");
}

export async function deleteTask(f: FormData) {
  const id = Number(str(f, "id"));
  if (!id) return;
  const db = await getDb();
  await db.query("delete from tasks where id=$1", [id]);
  await bumpVersion(db, "delete_task", { id });
  revalidatePath("/", "layout");
}

// ---------- campaigns ----------

export async function saveCampaignPlan(_: ActionState, f: FormData): Promise<ActionState> {
  const id = str(f, "sponsor_campaign_id"), status = str(f, "status");
  const budgetRaw = str(f, "budget_inr");
  const budget = budgetRaw === "" ? null : Number(budgetRaw);
  const { dataset: ds } = await load();
  if (!ds.campaigns.some((c) => c.sponsor_campaign_id === id)) return fail("Unknown campaign.");
  if (!["active", "paused", "stopped", "scale"].includes(status)) return fail("Unknown status.");
  if (budget !== null && !(Number.isInteger(budget) && budget >= 0)) return fail("Budget must be a whole number of rupees.");
  const db = await getDb();
  await db.query(
    `insert into campaign_plan (sponsor_campaign_id, status, owner_name, budget_inr, notes, updated_at) values ($1,$2,$3,$4,$5, now())
     on conflict (sponsor_campaign_id) do update set status=excluded.status, owner_name=excluded.owner_name, budget_inr=excluded.budget_inr, notes=excluded.notes, updated_at=now()`,
    [id, status, str(f, "owner_name") || null, budget, str(f, "notes") || null],
  );
  return done("campaign_plan", { id, status, budget }, "Campaign plan saved.");
}

// ---------- experiments ----------

export async function recordObservation(_: ActionState, f: FormData): Promise<ActionState> {
  const betId = str(f, "bet_id"), date = str(f, "date"), raw = str(f, "value").replace(/[,₹%\s]/g, "");
  const value = Number(raw);
  const { planData } = await import("@/lib/planData");
  const { bets } = await planData();
  const known = [...bets.bets.map((b) => b.id), "cold"];
  if (!known.includes(betId)) return fail("Choose a bet.");
  if (!isDate(date)) return fail("Choose the date of the reading.");
  if (raw === "" || !Number.isFinite(value) || value < 0) return fail("Enter the measured value as a number.");
  const db = await getDb();
  await db.query("insert into experiment_obs (bet_id, observed_on, value, note) values ($1,$2,$3,$4)", [betId, date, value, str(f, "note") || null]);
  return done("record_observation", { betId, date, value }, `Reading saved for ${betId}: ${value} on ${date}.`);
}

export async function deleteObservation(f: FormData) {
  const id = Number(str(f, "id"));
  if (!id) return;
  const db = await getDb();
  await db.query("delete from experiment_obs where id=$1", [id]);
  await bumpVersion(db, "delete_observation", { id });
  revalidatePath("/", "layout");
}

// ---------- data ----------

const MAX_UPLOAD = 10 * 1024 * 1024;

export async function uploadWorkbook(_: ActionState, f: FormData): Promise<ActionState> {
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose an .xlsx file.");
  if (file.size > MAX_UPLOAD) return fail("File is larger than 10 MB.");
  if (!/\.(xlsx|xls|ods)$/i.test(file.name)) return fail("Upload an Excel workbook (.xlsx).");
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const { quality } = importWorkbook(bytes);
    const db = await getDb();
    await db.query("insert into workbook (id, name, bytes, uploaded_at) values (1, $1, $2, now()) on conflict (id) do update set name=excluded.name, bytes=excluded.bytes, uploaded_at=now()", [file.name, bytes]);
    const warn = quality.issues.filter((i) => i.level === "warning").length;
    return done("upload_workbook", { name: file.name, size: file.size }, `Loaded ${file.name}. ${warn ? `${warn} warning(s): see the quality report.` : "No data-quality warnings."}`);
  } catch (e) {
    if (e instanceof ImportError) return fail(`Rejected: ${e.message}`);
    return fail(`Could not read the workbook: ${(e as Error).message}`);
  }
}

export async function resetData(f: FormData) {
  const scope = str(f, "scope");
  const db = await getDb();
  if (scope === "workbook" || scope === "all") await db.query("delete from workbook");
  if (scope === "changes" || scope === "all") await db.query("delete from app_records");
  if (scope === "all") { await db.query("delete from tasks"); await db.query("delete from campaign_plan"); await db.query("delete from experiment_obs"); }
  await bumpVersion(db, "reset", { scope });
  revalidatePath("/", "layout");
  redirect("/data?reset=" + scope);
}
