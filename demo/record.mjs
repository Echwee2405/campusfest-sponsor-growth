// Records a captioned walkthrough of the running app (http://localhost:3100) with installed Chrome.
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const AUD = JSON.parse(readFileSync("audio/index.json", "utf8")); const LOG = []; let t0 = 0;

const B = "http://localhost:3100";
const OUT = process.argv[2];
const CHANGED = process.argv[3];
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
// start from a clean workspace (not recorded)
{
  const c0 = await browser.newContext(); const p0 = await c0.newPage();
  await p0.goto(B + "/data"); await p0.getByRole("button", { name: /Reset everything/ }).click(); await p0.waitForLoadState("networkidle");
  await c0.close();
}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT, size: { width: 1280, height: 720 } } });
await ctx.addInitScript(() => {
  const render = () => {
    const t = sessionStorage.getItem("cap") || "";
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div"); el.id = "__cap";
      Object.assign(el.style, { position: "fixed", left: "50%", bottom: "18px", transform: "translateX(-50%)", zIndex: 99999, maxWidth: "1100px", padding: "10px 18px", borderRadius: "10px", background: "rgba(15,25,45,.92)", color: "#fff", font: "600 17px/1.4 Segoe UI, Arial, sans-serif", textAlign: "center", boxShadow: "0 6px 24px rgba(0,0,0,.35)", pointerEvents: "none" });
      document.documentElement.appendChild(el);
    }
    el.textContent = t; el.style.display = t ? "block" : "none";
  };
  window.__renderCap = render;
  document.addEventListener("DOMContentLoaded", render);
});
const page = await ctx.newPage(); t0 = Date.now();
const wait = (ms) => page.waitForTimeout(ms);
async function cap(text, ms = 3500) { await page.evaluate((t) => { sessionStorage.setItem("cap", t); window.__renderCap?.(); }, text); const a = AUD[text]; if (a) LOG.push({ file: a.file, t: (Date.now() - t0) / 1000 }); await wait(Math.max(ms, a ? a.dur * 1000 + 700 : 0)); }
async function go(path, text, ms) { await page.goto(B + path); await page.waitForLoadState("networkidle"); if (text) await cap(text, ms); }
async function scrollTo(sel) { await page.locator(sel).first().scrollIntoViewIfNeeded(); await wait(700); }
async function ask(q, ms = 3000) {
  await page.getByLabel("Question").fill(q); await wait(500);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await page.waitForFunction(() => !document.body.innerText.includes("Analysing…"), null, { timeout: 120000 });
  await wait(600);
  await page.locator(".bubble.assistant").last().scrollIntoViewIfNeeded().catch(() => {});
  await page.evaluate(() => { const b = document.querySelector(".copilot-body"); const last = [...document.querySelectorAll(".bubble.user")].pop(); if (b && last) b.scrollTop = last.offsetTop - 10; });
  await wait(ms);
}

// 1. Overview
await go("/", "CampusFest Mumbai · Sponsorship Growth Center (Challenge B) · Himavarsha", 3500);
await cap("Snapshot 20 Apr 2025 from the original workbook: 24 of 28 partnerships, ₹20.0L cash + ₹2.4L in-kind reported", 4500);
await cap("Cash actually received is not in the data, so the plan targets cash collected before the festival", 4500);
await scrollTo("text=Pipeline by current stage");
await cap("Funnel in consistent units; stalled-deal and reversal alerts (Cobalt Learning was confirmed, then withdrawn)", 5000);
await page.goto(B + "/?asOf=2025-03-14"); await page.waitForLoadState("networkidle");
await cap("Any date works: on 14 Mar the original target of 20 applies; only records up to that day count", 4500);

// 2. Diagnose -> task
await go("/diagnose", "Diagnose: computed findings, each with its evidence and a recommendation", 4000);
await scrollTo("text=Warm channels convert");
await cap("Warm channels closed 96% of opportunities; cold outreach 0% (24 of 25 vs 0 of 33)", 4500);
const card = page.locator(".card", { hasText: "qualified brands have no opportunity" }).first();
await card.scrollIntoViewIfNeeded();
await cap("18 qualified brands never got a proposal: turn the recommendation into a task", 3500);
await card.getByRole("button", { name: "Review as task" }).click(); await wait(1200);
await cap("Review the owner and deadline, then confirm; nothing is saved until confirmed", 3500);
await card.getByRole("button", { name: "Confirm and create task" }).click(); await wait(2500);

// 3. Pipeline edit -> analytics update
await go("/pipeline?stage=negotiating&q=Evergreen%20Living", "Pipeline: change a deal; analytics recompute immediately", 3500);
const row = page.locator("tbody tr", { hasText: "Evergreen Living" }).first();
await row.locator("summary").click(); await wait(800);
await row.locator("select[name=stage]").selectOption("partner_confirmed");
await row.locator("input[name=value]").fill("90000");
await row.locator("input[name=date]").fill("2025-04-18");
await cap("Confirm Evergreen Living at ₹90,000, effective 18 Apr 2025", 3000);
await row.getByRole("button", { name: "Save change" }).click(); await wait(3000);
await go("/", "Overview now shows 25 confirmed and ₹20.9L, labelled as including 1 saved edit", 5000);
await page.goto(B + "/?asOf=2025-04-17"); await page.waitForLoadState("networkidle");
await cap("On 17 Apr it is still 24: a later change never leaks into earlier snapshots", 4500);

// 4. Changed workbook
await go("/data", "Data: download the workbook, edit it in any spreadsheet tool, upload it back", 4000);
await page.setInputFiles("input[type=file]", CHANGED);
await cap("Uploading a copy with one confirmation row deleted (Beardo, ₹2.0L)", 3000);
await page.getByRole("button", { name: "Upload workbook" }).click(); await wait(3500);
await scrollTo("text=Data-quality report");
await cap("The import validates sheets, removes duplicate rows and reports every issue it finds", 4000);
await go("/", "Every screen recomputes: Beardo's ₹2.0L is gone", 4500);
await go("/data");
await scrollTo("text=Restore original workbook");
await cap("One click restores the original workbook and discards demo edits (tasks are kept)", 3000);
await page.getByRole("button", { name: "Restore original workbook" }).click(); await page.waitForLoadState("networkidle"); await wait(1500);
await page.getByRole("button", { name: "Discard saved data changes" }).click(); await page.waitForLoadState("networkidle"); await wait(1500);
await go("/", "Back to the original data: 24 confirmed, ₹20.0L reported", 3500);

// 5. Copilot
await go("/diagnose");
await page.getByRole("button", { name: "Open growth analyst" }).click(); await wait(800);
await cap("The AI analyst answers from live data through 14 tested tools; it never does arithmetic itself", 4000);
await ask("Which campaigns should we scale, change or stop?", 7000);
await cap("Follow-up questions resolve from the conversation", 2500);
await ask("What about Brand Leader LinkedIn specifically?", 6500);
await cap("It says plainly when the data cannot answer", 2500);
await ask("How much sponsorship cash have we actually collected in the bank?", 6500);
await cap("It can turn analysis into a task, with your confirmation", 2500);
await ask("Draft a task for the owner with the most stalled deals to re-engage or close them this week.", 4000);
await page.locator(".copilot").getByRole("button", { name: "Confirm and create task" }).last().scrollIntoViewIfNeeded();
await cap("Drafted, not saved: confirm to add it to the task board", 3000);
await page.locator(".copilot").getByRole("button", { name: "Confirm and create task" }).last().click(); await wait(2500);
await page.getByRole("button", { name: "Close" }).click();
await go("/tasks", "Tasks: owners, deadlines and status, including both tasks created in this demo", 5000);

// 6. Plan
await go("/plan", "Plan: base ₹25.1L and stretch ₹36.1L collected before the 2027 festival (planning estimates)", 5000);
await scrollTo("text=Bridge from baseline");
await cap("Five ranked bets; contributions come from the plan model and sum exactly to the target", 5000);
await scrollTo("#experiments");
await page.selectOption("select[name=bet_id]", "renewal");
await page.fill("input[name=value]", "5"); await page.fill("input[name=date]", "2027-02-15");
await cap("Record a reading: 5 renewals by the 15 Feb check", 3000);
await page.getByRole("button", { name: "Save reading" }).click(); await wait(2500);
await page.reload(); await page.waitForLoadState("networkidle"); await scrollTo("#experiments");
await cap("The app applies the threshold (4-7 = Change) and shows the pre-agreed action", 5000);
await page.goto(B + "/plan?scenario=base&renewal_rate=0.25"); await page.waitForLoadState("networkidle");
await scrollTo("text=What-if");
await cap("What-if: renewals at 25% would collect ₹22.6L instead of ₹25.1L", 5000);
await go("/", "Run it: hosted link, start.cmd / start.sh, or Docker. Thank you.", 4000);

await ctx.close(); await browser.close();
writeFileSync(OUT + "/timeline.json", JSON.stringify(LOG, null, 1)); console.log("done", LOG.length);
