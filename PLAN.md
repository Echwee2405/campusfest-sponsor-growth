# Plan: RISA Growth APM, Challenge B (Sponsorship Growth)

Status: DRAFT for review. Nothing is built yet.
Sources of truth: `../IIT Bombay - RISA Labs Growth APM Assignment.pdf` (the brief) and `data/original/Sponsor Dataset.xlsx` (untouched, checksum in `SHA256SUMS`).

## 1. What the brief requires (requirement → deliverable)

| Brief requirement | Weight | Deliverable here |
|---|---|---|
| Slide 1: sponsors, motivations, selection criteria; funnel prospects → conversations → proposals → signed → **cash collected**; conversions, deal sizes, timelines, collectible cash; base + stretch | 20 | `strategy/` → slide 1 |
| Slide 2: 5 ranked ideas; concept, incremental contribution, budget/resources/timeline, test + KPIs; framework; constraints, dependencies, risks, overlap; double down / deprioritize / reject | 20 | slide 2 |
| Slide 3: per idea critical variables, risks, early signals, scale/change/stop thresholds, actions, how dashboard + AI help | 15 | slide 3 |
| Measure / Diagnose / Support decisions / Manage execution; data changes update analytics; persistent changes | 20 | `app/` dashboard + pipeline manager |
| AI copilot: grounded in app data, diagnose, recommend, create tasks **with confirmation**, follow-ups, says when data can't answer; tested on unfamiliar questions, **changed data**, calculations | 20 | `app/` copilot |
| README: research, assumptions, calculations, sources, framework, setup, tools, limitations | 5 | `README.md` + `docs/` |
| Exactly 3 slides, PDF, name on slide 1; accessible link or demo | hard rule | `strategy/Strategy.pdf`, hosted link + video |

## 2. What the dataset actually says (computed, `research/dataset-profile.txt`)

Correction to my earlier note: I first said "6 confirmed deals". That came from grouping without sorting by date. Using the latest version of each opportunity, there are **24 confirmed out of 58**.

- Event: CampusFest 2025, 12–13 Apr 2025. Records cover 15 Jan–20 Apr. Currency INR. Synthetic data.
- Targets: launch plan 40 qualified brands / 20 partnerships, revised 15 Mar to **55 / 28**.
- Universe: 180 brands, 270 contacts, 6 campaigns (email ×2, LinkedIn, warm intro, creator referral, inbound form).
- Interactions: 953 rows, 950 unique (3 duplicates from import retries). 323 sent → 131 replies → 60 meetings.
- Qualification (latest version per brand): 60 qualified (target 55 hit), 28 engaged, 63 dormant, 21 unqualified, 8 unreviewed.
- Opportunities: 58 (54 cash, 4 in-kind). Latest stage: 24 confirmed, 8 negotiating, 7 lost, 1 withdrawn, 18 in early stages.
- **Confirmed value: ₹20.0L cash + ₹2.4L in-kind** across 24 deals. The 28-partnership target was missed. Open cash pipeline: ₹14.4L.
- **One reversal:** O006 Cobalt Learning was confirmed at ₹80k on 25 Feb and withdrawn on 20 Mar. This is evidence that confirmed ≠ collected.
- 3 duplicate interactions, 2 duplicate opportunity-history rows and 1 duplicate qualification row, all exact repeats.
- 3 activations link sponsors to attendee campaigns.

**Gaps to state openly (each one becomes an assumption, labelled as such):**
1. **There is no cash receipt data.** The README says reported value "is not proof of bank receipt". Cash collected has to be modelled: confirmed → invoiced → collected by the festival date, with collection rate and lag as assumptions. This is the main trap in the dataset; most entrants will report ₹22.4L as cash.
2. No outreach cost or team-hours data, so cost per deal can't be sourced. I'll use effort (attempts per deal) and an assumed hours/cost model.
3. Brand names come in synthetic families (Aster ×10, Bramble ×9 confirmed). Check whether these are one parent group. That is a concentration risk and affects the "why believe" argument.
4. Small sample (58 opportunities). Rates per campaign will have wide uncertainty, so show ranges or intervals, not point values.

## 3. Data-correctness rules (graders will probe these)
- Deduplicate on stable IDs (`interaction_id`, `history_id`) before any count.
- Snapshot as of a chosen date = end of that day, Asia/Kolkata. Latest eligible version per entity. No later data leaking into earlier snapshots.
- Keep separate populations separate: attempts ≠ contacts ≠ responding brands ≠ qualified brands ≠ confirmed partnerships. A repeat attempt isn't a new brand. A positive reply isn't qualification.
- Reported value ≠ cash. In-kind is never counted as cash.
- Campaign attribution is observational. Use wording like "associated with", never "caused".
- Every number shown in the app or slides is tagged **Sourced / Assumed / Simulated**.

## 4. Strategy approach (slides)
- **City:** proposed default Mumbai (headquarters of consumer brands and agencies in F&B, consumer products, media, mobility and education, which matches the dataset's 5 industries). To be justified with cited sources (US and India research passes).
- **Slide 1 model:** built bottom-up from the data. Prospects → contacted → replied → meeting → proposal → confirmed → collected, with rates by stage and campaign, deal size by industry, stage timelines, and collection risk.
  - Base = 2025 rates on a bigger and better-targeted prospect pool.
  - Stretch = constrained by team capacity (meetings per owner per week) and by time to close before the event.
  - Reconcile against ₹22.4L reported in 2025.
- **Slide 2:** score 10+ candidate ideas with RICE (scores shown). Pick 5, with at least 1–2 bold ideas (e.g. packaging tiers with attendee-activation data as proof, renewal and upsell for existing partners, category exclusivity auctions). Name 2–3 rejected ideas with reasons. Apply an overlap haircut. Budget sums to the total.
- **Slide 3:** per idea, a leading indicator, numeric scale/change/stop thresholds **with calendar dates**, the action taken, and the dashboard screen or copilot query used to make that call.
- Slides built from a source file to a 3-page PDF, then checked visually page by page.

## 5. Product
**Screens:**
1. **Overview:** targets vs actuals as of any date, full funnel, pipeline value (reported, probability-weighted, modelled cash).
2. **Diagnose:** campaign and channel conversion by stage, stage aging and stalled deals, industry mix, owner workload, bottleneck flags.
3. **Pipeline & tasks:** edit opportunity stage and value, log interactions, add brands, tasks with owner, deadline and status. Every edit flows into analytics immediately and is saved.
4. **Plan & experiments:** the slide-2 bets with budget, forecast and threshold status (scale/change/stop).
5. **Copilot panel** on every screen.
6. **Data:** upload a modified workbook or CSV, reset to the original, show a data-quality report (duplicates removed, schema issues).

**Copilot design (avoiding "hardcoded responses"):**
- The LLM plans and explains. **All numbers come from deterministic tools** over the live database: `query_funnel(as_of, filters)`, `compare(dim, metric)`, `stalled_deals(days)`, `forecast(scenario)`, `lookup(entity)`, `propose_task(...)`.
- Answers cite the tool output and label each figure Sourced / Assumed. When the needed data doesn't exist (cash receipts, costs, anything outside the dataset), it says so explicitly.
- Follow-ups use conversation memory. A task is created only after the user confirms it in the UI.
- With no API key, it falls back to a limited deterministic mode, labelled as such.

**Ease of testing (all OSes, all skill levels):**
- **Tier 1:** a hosted URL, nothing to install. Shared demo database plus a "reset demo data" button.
- **Tier 2:** local run with one command (Windows `.cmd`, macOS/Linux `.sh`), or `docker compose up`.
- **Tier 3:** a captioned demo video.
- A reviewer test sheet in the README: suggested unfamiliar questions, a changed-data exercise and expected values.

**Tests:** unit tests for every metric against values computed independently with pandas, tests that snapshots don't leak later data, tests on modified workbooks, a golden question set for the copilot, and an end-to-end browser run.

## 6. Proposed milestones
1. Data model + importer + metric library + tests. All later work rests on this.
2. Research (city, sponsor market, collection norms) and the slide-1 model in a notebook or sheet.
3. Dashboard + pipeline/task management.
4. Copilot with tools + golden tests.
5. Slides 2–3, the PDF, the README.
6. Hosting, launch scripts, video, a clean-machine test on Windows and Linux, and a final rubric audit.

## 7. Decisions (user, 2026-11-29)
- **Author name: Himavarsha everywhere**: slide 1, README, app footer, video, commit author.
- **Accounts:** before using any account or profile (git, GitHub, Vercel, Supabase, Google AI Studio), stop and ask the user, who will switch the login to the Himavarsha account first.
- **LLM:** Gemini. The user will enter a key from the Himavarsha AI Studio account. The key is read from the environment only and never committed.
- **Stack:** follow the brief's suggested tools. Proposed: **Next.js (TypeScript) on Vercel + Supabase Postgres + Gemini**, built in VS Code. The local run uses the same code against a local SQLite/Postgres fallback so reviewers don't need accounts.
- **Docker:** add `docker compose up` as a local run option.
- **City:** Mumbai (confirmed).
- **Deadline:** none set, so quality takes priority over speed.

## 8. Progress
- [x] Step 1: importer, metric library, 21 tests (including parity with an independent pandas reference across 8 dates). See `docs/metric-definitions.md`.
- [x] Step 2 (draft): data findings (`research/data-findings.md`), market research (`research/market-research.md`), slide-1 model (`strategy/model/`, `strategy/slide1-model.md`). Awaiting review of the stretch level.
- [x] Step 3: Next.js 15.5.29 app (`app/`). Screens: Overview, Diagnose (8 deterministic insights → confirmable tasks), Pipeline (stage/value edits, new opportunities, interactions, qualification), Tasks (CRUD, status, overdue), Campaigns (KPIs + editable plan), Data (quality report, upload/download workbook, resets). Storage: PGlite locally (`.data/pglite`), Postgres via `DATABASE_URL` when hosted. Edits are dated records over the workbook; history cannot be backdated. 28 tests; browser-verified end to end; 0 npm vulnerabilities.
- [x] Step 4: AI analyst (`docs/copilot.md`). gemini-3.8-flash with 13 deterministic tools (model never does arithmetic), task proposals that need user confirmation, offline fallback, caps (6 steps; 60/visitor/day; 400/day), usage and cost logging. 47 unit tests; live 10-turn script 10/10 with figures verified against pandas. Measured about $0.013 per question.
- [x] Step 5: bets and experiments (`strategy/model/bets.json`, `bets.py`; app Plan screen with readings → verdicts, what-if; analyst `experiments` tool). Event date corrected to 10 Apr 2027. 3-slide PDF generated from the model files (`strategy/slides/build.py` → `strategy/Strategy.pdf`). README, `start.cmd` / `start.sh`, Dockerfile + compose. 53 tests. Docker verified 2026-11-29: image builds; all routes 200; analyst works with key and falls back offline without; data persists across restart (volume).

- Step 6 (2026-11-29): deployed. Live https://campusfest-sponsor-growth.vercel.app (Vercel Hobby, team Himavarsha, region bom1), Supabase project campusfest-sponsor (Mumbai, GitHub Echwee2405), repo github.com/Echwee2405/campusfest-sponsor-growth (public). Daily cron hits /api/health to keep Supabase awake. Verified live: pages, saves, reset, Gemini copilot.
