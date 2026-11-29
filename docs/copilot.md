# Embedded AI growth analyst

## What it does
A chat panel on every screen ("Ask the analyst"). It answers questions about performance, campaigns, deals, tasks and the next-edition plan, using the app's **live data**: the active workbook plus every saved change, at the selected as-of date. It can draft tasks. A task is saved only after the user reviews and confirms it.

## How it works
- **Model:** Google `gemini-3.8-flash` (stable, function calling), called over REST. The model is chosen in `GEMINI_MODEL` and the key is read from `GEMINI_API_KEY`, which is never committed.
- **The model never does arithmetic.** It chooses among 13 deterministic tools (`app/src/lib/copilot/tools.ts`) built on the same tested metric library as the dashboard. Derived numbers go through a safe `calculate` tool (no `eval`).

| Tool | Purpose |
|---|---|
| `get_overview` | Funnel, target vs actual, reported cash vs in-kind, rates, reversals |
| `compare_campaigns` | Per-campaign funnel and close rates, warm/cold |
| `breakdown` | By owner or industry |
| `list_deals` | Filtered deals, with exact totals over **all** matches (never summed from a truncated list) |
| `lookup` | Brand, opportunity, contact or campaign history |
| `weekly_trend` | Replies, meetings, confirmations, reversals per week |
| `diagnose` | The Diagnose page's findings and recommendations |
| `compare_dates` | Metrics at two dates and the change |
| `plan_scenario` | Slide-1 plan model with what-if overrides (labelled Assumed) |
| `list_tasks` | Task board |
| `data_quality` | Import report, plus what the data does **not** contain |
| `calculate` | Exact arithmetic |
| `propose_task` | Drafts a task (not saved; deadline must be today or later) |

- **Grounding rules** are in the system prompt (`app/src/lib/copilot/agent.ts`):
  - cite tool data only
  - label figures Sourced or Assumed
  - reported value is not cash
  - say plainly when the data cannot answer
  - keep populations (brands, opportunities, deals) distinct
  - attribution is observational
  - resolve follow-ups from the conversation
  - end each answer with its sources
- **Transparency:** each answer shows the engine and the data steps it ran (tool and arguments).

## Guardrails and cost
- At most 6 tool steps per question, 4,096 output tokens per call, low thinking level, and tool outputs truncated at 14k characters.
- Limits: 60 AI questions per visitor per day and 400 per day overall (`COPILOT_PER_VISITOR_DAILY`, `COPILOT_GLOBAL_DAILY`).
- If there is no key, a cap is reached, or the model call fails, the **offline analyst** answers instead. It uses keyword routing to the same tools, labels itself, and also refuses questions the data cannot answer.
- Every question is logged with token counts and an estimated cost. The **Data** page shows usage.
- Measured cost: **about $0.013 per question**. The 21 live questions run during development cost about $0.28 in total (estimated from token counts at $0.75 / $3.75 per 1M tokens, the price until 31 Dec 2026; it doubles from 1 Jan 2027).

## Testing
- `npm test` covers the offline tests: the calculator, every tool, validation (dates, unknown inputs, past deadlines), truncation-safe totals, plan-model parity with Python, offline refusals and follow-ups.
- `python tests/copilot-live/run.py` runs a live 10-turn scripted conversation against a running app (about $0.15). It covers target tracking, scale/change/stop, a follow-up ("What about Brand Leader LinkedIn?"), two questions the data cannot answer (bank cash, weather), a date comparison, a record lookup with a reversal, a plan what-if, stalled-deal ownership with values, and a task proposal. The latest transcript is `tests/copilot-live/transcript.md`; 10/10 passed, and the figures were checked against pandas.

## Known limits
- Wording varies between runs. Numbers do not, because they come from tools.
- It can only analyse what the workbook and saved changes contain. Spend, bank receipts, footfall and contract terms are absent and are refused.
- The offline analyst handles one analysis per question and cannot run plan what-ifs.
