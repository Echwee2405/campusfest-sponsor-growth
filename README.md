# CampusFest Mumbai: Sponsorship Growth Center

**Himavarsha · RISA Labs Growth APM assignment · Challenge B (sponsorship cash collected before the festival)**

**Links**
- Live app: https://campusfest-sponsor-growth.vercel.app
- Code: https://github.com/Echwee2405/campusfest-sponsor-growth
- Files and demo video (Google Drive): https://drive.google.com/drive/folders/1P0moSzBPaqca1auke1RsklfqlLhlrKV6

| Deliverable | Where |
|---|---|
| 3-slide strategy | [strategy/Strategy.pdf](strategy/Strategy.pdf) · editable [strategy/Strategy.pptx](strategy/Strategy.pptx) |
| Working product (dashboard, campaign and task management, AI analyst) | Hosted link: **https://campusfest-sponsor-growth.vercel.app** · run locally below |
| Demo video (6.5 min, narrated and captioned) | [demo/Sponsor-Growth-Center-demo.mp4](demo/Sponsor-Growth-Center-demo.mp4) · also in the Drive folder |

**Decision:** aim for **₹25.1L cash collected before the festival** (base), with a **₹36.1L stretch**. In 2025, ₹20.0L of cash deals was reported and nothing records the cash actually received. The plan targets cash in the bank and moves effort to the channels that produced every 2025 deal.

---

## 1. Run it

| Who | How |
|---|---|
| Anyone | Open https://campusfest-sponsor-growth.vercel.app (no install). Use **Data → Reset everything** to start clean. |
| Windows | Install [Node.js 20+](https://nodejs.org), then double-click **`start.cmd`**. |
| macOS / Linux | Install Node.js 20+, then run `./start.sh`. |
| Docker | `docker compose up --build`, then open http://localhost:3000. |

- The first run installs packages and builds the app (needs internet, about 2 minutes). Later runs start in seconds at **http://localhost:3000**.
- **No account or key is needed.** Data is stored in an embedded Postgres under `app/.data/` and survives restarts.
- **AI key (optional):** copy `.env.example` to `.env.local` and set `GEMINI_API_KEY`. Without a key, the analyst runs in a labelled offline mode. With Docker: `docker compose --env-file .env.local up --build`.
- **Hosted:** Vercel plus Supabase Postgres through `DATABASE_URL`.
- **Tests:** `cd app && npm test` runs 53 tests with no key and no network.

## 2. Five-minute reviewer walkthrough

1. **Overview** at the latest date (20 Apr 2025): 24 / 28 confirmed partnerships, 60 / 55 qualified brands, ₹20.0L cash plus ₹2.4L in-kind reported, and a reversal alert for Cobalt Learning.
   - Set **As of** to 2025-03-14: the target drops to 20, because the revised plan starts on 15 Mar.
2. **Diagnose:** warm channels converted 96% of opportunities against 0% for cold, 26 deals are stalled, and 18 qualified brands have no opportunity.
   - Click **Review as task**, change the owner, and confirm. It appears on **Tasks**.
3. **Change data:** in **Pipeline**, open a negotiating deal, set it to *Confirmed* with ₹90,000, dated 2025-04-18.
   - Overview shows 25 confirmed and ₹20.9L. On 17 Apr it still shows 24, so later data never leaks into earlier dates.
   - Saving a change dated before the deal's last update is refused.
4. **Change the workbook:** on **Data**, download the active workbook, edit it (for example, delete a row of the *Opportunity history* sheet), and upload it.
   - Every screen and the analyst recompute. Problems appear in the data-quality report.
5. **Ask the analyst** (button, bottom right). For example:
   - "Which campaigns should we scale, change or stop?" then "What about Brand Leader LinkedIn?"
   - "How much cash have we collected in the bank?" (it says the data cannot answer)
   - "In the plan, what if renewals are only 25%?"
   - "Draft a task for the owner with the most stalled deals."
6. **Plan:** record a reading (for example, renewals = 5 on 2027-02-15). The app returns **Change** and the agreed action. Try a what-if.

## 3. City: why Mumbai
- **Sponsor density:** consumer, FMCG and media headquarters cluster there (HUL, Godrej Consumer, Marico, Parle; [Tofler](https://www.tofler.in/blog/top-10-fmcg-companies-in-mumbai), an aggregator).
- **Proven festival sponsorship market:**
  - Mood Indigo reported over ₹1 crore of corporate sponsorship ([DNA, 2013](https://dnaindia.com/mumbai/report-corporates-get-into-the-mood-i-1141506)).
  - Techfest reported a ₹2 crore budget with a title sponsor ([Business Standard, 2015](https://www.business-standard.com/amp/article/current-affairs/iit-bombay-s-techfest-to-kick-off-tomorrow-115010100476_1.html)).
- **Audience:** Maharashtra has 4,692 colleges and about 4.6M students (AISHE 2021-22, [via Careers360](https://news.careers360.com/up-has-highest-number-of-colleges-in-country-followed-maharashtra-karnataka-aishe-report/amp)). The Mumbai-only split is unverified.
- Full research notes and gaps: [research/market-research.md](research/market-research.md).

## 4. What the 2025 data says
All figures are **Sourced** from the workbook: deduplicated, snapshot at 20 Apr 2025. Details are in [research/data-findings.md](research/data-findings.md); definitions are in [docs/metric-definitions.md](docs/metric-definitions.md).

- **Funnel:** 180 brands → 109 responded → 60 met → 60 qualified (target 55) → 58 opportunities → 46 proposals → **24 confirmed (target 28)**.
- **Value:** ₹20.0L cash plus ₹2.4L in-kind, reported. **There is no record of cash received.**
- **Warm channels produced every lasting deal:** referrals, introductions and the inbound form closed 24 of 25 opportunities; cold email, LinkedIn and revival closed 0 of 33.
- The ₹14.4L "open pipeline" consists of 26 cold deals untouched since March.
- **12 warm brands were qualified but never got a proposal.** All 24 winners were qualified first.
- **Traps handled:**
  - duplicate rows (3 interactions, 2 stage-history rows, 1 qualification row)
  - a confirmed-then-withdrawn deal (O006, ₹80k)
  - in-kind value mixed with cash
  - a mid-season target revision (20 → 28)
  - name families that look like parent companies but span industries

## 5. Slide 1 model: how high can we aim
Model: [strategy/model/params.json](strategy/model/params.json) and [model.py](strategy/model/model.py), reproduced exactly in the app (a parity test enforces this). Narrative: [strategy/slide1-model.md](strategy/slide1-model.md).

| Stage | 2025 (S) | Base | Stretch |
|---|---|---|---|
| Prospects (renewal pool, warm and cold brands) | 180 | 140 | 152 |
| Conversations | 109 | 111 | 123 |
| Proposals | 46 | 46 | 54 |
| Signed, net of the 4% reversal rate | 24 | 34 | 42 |
| Reported cash | ₹20.0L | ₹29.5L | ₹39.2L |
| **Cash collected before the festival** | not in data | **₹25.1L** | **₹36.1L** |

**How the base is calculated:**
- Renewals: 20 partners × 40% renewal (A) = 8.
- Warm intake: 60 warm brands × 57% opportunity rate (S) × 80% close (A; 96% in 2025, cut on purpose).
- Cold: 60 brands at 0% close (S).
- Value: × 96% kept after reversals (S) × 83% cash (S) × ₹1.0L average deal (S).
- Collection: × (50% at signing + 50% × 70% of the balance before the event) (A).

**Capacity:** 3 owners × 25 opportunities = 75, and the base uses 56. The stretch keeps 3 owners and gives cold outreach no credit.

**Sensitivity:** moving any single input to its plausible worst still collects at least **₹20.1L** (`python strategy/model/model.py --sens`).

**Assumptions without benchmarks:** renewal rate, payment terms, collection rate and current festival deal sizes. No published source was found for any of them, so they are the first signals measured.

## 6. Slide 2: prioritisation framework and bets
- **Framework:** expected ₹ per effort-week = the bet's modelled contribution to cash collected × confidence ÷ person-weeks. Rank follows the score.
- **Contributions** come from the plan model, adding bets in rank order from a baseline that repeats the 2025 motion (₹11.2L). They therefore sum exactly to the target.
- **Overlap:** payment terms multiply every deal the other bets create, so the combined effect exceeds the sum of standalone effects by ₹2.0L. That synergy is counted once.
- Source files: [strategy/model/bets.json](strategy/model/bets.json) and [bets.py](strategy/model/bets.py).

| # | Bet | Base | Stretch | Budget | Owner |
|---|---|---|---|---|---|
| 1 | Re-open the qualified warm backlog (12 brands) | ₹3.0L | ₹3.0L | ₹10k | Meera Iyer |
| 2 | Cash-at-signing payment terms | ₹3.1L | ₹4.5L | ₹10k | Riya Kapoor |
| 3 | Renewal desk for 2025 partners | ₹6.5L | ₹8.8L | ₹30k | Riya Kapoor |
| 4 | Tiered packages with activation proof | stretch only | ₹2.8L | ₹35k | Nisha Rao |
| 5 | Structured referral engine | ₹1.2L | ₹5.8L | ₹50k | Nisha Rao |

- **Deprioritized:** cold outreach, kept as a gated 60-brand test (₹15k). The total budget is ₹1.5L (A; the workbook has no spend data).
- **Rejected:**
  - scaling cold email
  - a fourth deal owner (capacity isn't binding)
  - early-payment discounts
  - a title-sponsor auction now

## 7. Slide 3: experiments and thresholds
Each bet has one leading signal, a check date in Jan–Feb 2027 (the festival is 10 Apr 2027), and numeric scale / change / stop thresholds with pre-agreed actions. For example, the renewal desk scales at 8 or more renewals signed by 15 Feb, changes at 4–7, and stops below 4.

The **Plan** screen stores readings and applies the thresholds. The analyst's `experiments` tool reads the same data.

## 8. The product
Next.js 15 (TypeScript) with Postgres: PGlite locally, Supabase when hosted.

| Screen | Purpose |
|---|---|
| Overview | Target vs actual at any date, funnel, reported cash vs in-kind, weekly trends, reversal and stalled-deal alerts |
| Diagnose | 8 computed findings with evidence and recommendations, each convertible into a task after review. Campaign, owner and industry tables; stalled deals with an adjustable threshold |
| Pipeline | Change stage and value, add opportunities, log interactions, change qualification. Edits are dated records over the workbook; history cannot be backdated |
| Tasks | Create, edit, set status, delete, overdue flags, source (manual or analyst) and evidence |
| Campaigns | Results per campaign plus an editable plan (status, owner, budget, notes) |
| Plan | Scenarios, bridge, ranked bets, thresholds with recorded readings and verdicts, what-if |
| Data | Data-quality report, download and upload the workbook, resets, AI usage and cost |

**AI analyst** ([docs/copilot.md](docs/copilot.md)):
- Google **gemini-3.8-flash** chooses among 14 deterministic tools. It never does arithmetic.
- It labels figures Sourced or Assumed, says when data cannot answer, handles follow-ups, and drafts tasks that you confirm.
- **Limits:** 6 steps per question; 60 questions per visitor per day; 400 per day overall. Beyond that, the offline mode answers.
- **Cost:** about $0.013 per question.

## 9. Testing
- **53 automated tests** (`npm test`):
  - Every metric matches an independent pandas implementation on 8 dates ([tests/oracle](tests/oracle)).
  - No future leakage, deduplication, conflicting IDs, CSV-style dates, changed workbooks, app-edit layering.
  - Diagnosis, the plan and bet models (parity with Python), every analyst tool, and offline refusals.
- **Live analyst script:** [tests/copilot-live/run.py](tests/copilot-live/run.py), a 10-turn conversation. The latest run passed 10/10, and its figures were checked against pandas. Transcript: [tests/copilot-live/transcript.md](tests/copilot-live/transcript.md).
- **Browser runs:** full workflows (edit → analytics, recommendation → task, upload → recompute, readings → verdict) at desktop and phone widths.

## 10. Tools used
- Next.js 15.5, React 19, TypeScript.
- SheetJS 0.20.3 (workbook parsing).
- PGlite and postgres.js (storage).
- Vitest.
- Google Gemini API (paid tier, gemini-3.8-flash).
- Python with pandas (independent checks and models).
- Playwright (browser tests).
- Headless Chrome (slide PDF).
- AI coding assistant: Anthropic Claude, used for development [] (see below).

All code was written for this submission. Third-party code is limited to the open-source libraries listed above.

**AI-assisted development [] .** The code, models, tests and documents were produced with an AI coding assistant (Anthropic Claude) [] working under my direction. I set the goals, decided the target, bets, model and spending limits, and reviewed the outputs. Every figure was verified against the source workbook: an independent pandas implementation of all metrics, browser runs of each workflow, and manual checks of analyst answers. The embedded analyst in the product uses Google Gemini, as listed above.

## 11. Known limitations
- **Cash collected is modelled, not measured:** the workbook has no receipts.
- **Renewal, collection and deal-size assumptions have no public benchmark.**
- **No spend data:** no cost per deal. The ₹1.5L budget is a planning figure.
- **Campaign attribution is observational.** 2025 warm brands may differ from cold brands in fit, not only in channel.
- **One shared workspace:** no user accounts or permissions; the hosted demo is shared by all reviewers (with a reset button).
- **Analyst wording varies between runs.** Numbers do not, because they come from tools. The offline mode handles one analysis per question and no what-ifs.

## Repository map
```
strategy/   Strategy.pdf, slides/ (build.py generates the PDF), model/ (params, bets, model.py, bets.py), slide1-model.md
research/   market-research.md, data-findings.md, raw profiles
app/        Next.js app (src/lib/data = importer and metrics; src/lib/copilot = analyst; tests/)
tests/      oracle/ (pandas reference values), copilot-live/ (live analyst check)
data/       original/ (untouched workbook + SHA256SUMS)
demo/       Sponsor-Growth-Center-demo.mp4, record.mjs and narration.json (scripted browser recording; voice-over generated with ElevenLabs)
docs/       metric-definitions.md, copilot.md
```
