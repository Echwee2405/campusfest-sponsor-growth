# Metric definitions

Source: `data/original/Sponsor Dataset.xlsx`. Code: `app/src/lib/data/metrics.ts`. Reference check: `tests/oracle/compute_expected.py`.

## Snapshot rules
- **As-of date** means the end of that day in Asia/Kolkata (23:59:59 IST). A record counts only if its own timestamp falls on or before that time.
- **Histories** (qualification, opportunity stage, targets) use the latest version at or before the cut-off. If two versions share a timestamp, the higher ID wins.
- **De-duplication:** a row that exactly repeats a stable ID (`interaction_id`, `history_id`, …) is removed. A row that repeats an ID with *different* content keeps the first occurrence and is flagged in the data-quality report.
- **Timestamps** without an offset are read as IST wall-clock time. ISO text with an offset is converted to IST. Excel and CSV copies give identical results.

## Funnel (brief: prospects → conversations → proposals → signed → cash)

| Stage | Definition | Unit |
|---|---|---|
| Brands in research | Brands with `created_at` ≤ cut-off | brand |
| Brands reached | Brands with any `outreach_sent`, `introduction_received` or `web_inbound` | brand |
| Brands responded (conversations) | Brands with any `replied` (any outcome) or `web_inbound` | brand |
| Brands positive | `replied` with outcome `positive`, `meeting_booked`, `meeting_held` or `web_inbound` | brand |
| Brands met | Brands with `meeting_held` | brand |
| Brands qualified | Latest qualification status is `qualified` | brand |
| Opportunities | `Partner opportunities` with `created_at` ≤ cut-off | opportunity |
| Reached proposal | Any stage version ≥ `proposal_sent` (includes deals later lost) | opportunity |
| Partnerships confirmed | Latest stage is `partner_confirmed` | opportunity |
| **Cash collected** | **Not in the data.** Modelled separately and labelled *Assumed* | — |

Attempts, contacts, brands and opportunities are different populations and are never added together. A repeat attempt is not a new brand. A positive reply is not qualification.

## Value
- **Confirmed cash (reported):** sum of `confirmed_value_inr` on the latest `partner_confirmed` version where `support_type = cash`. It is a reported amount, **not a bank receipt**.
- **In-kind (reported):** the same sum for `support_type = in_kind`. Never counted as cash.
- **Open cash pipeline:** `proposed_value_inr` of cash opportunities whose latest stage is open (prospecting → negotiating). This is unweighted.
- **Reversals:** deals that reached `partner_confirmed` and later moved to another stage. In the 2025 data: O006 Cobalt Learning, ₹80,000, confirmed 25 Feb, withdrawn 20 Mar.

## Rates
- Response rate = brands responded / brands reached.
- Meeting rate = brands met / brands responded.
- Proposal → confirmed = confirmed / reached proposal.
- Win rate = confirmed / (confirmed + lost + withdrawn), i.e. closed deals only.
- Any rate with a zero denominator is shown as "n/a", never 0%.

## Attribution
Campaign figures use each table's own campaign field: interactions by `sponsor_campaign_id`, qualification by its `sponsor_campaign_id`, opportunities by originating campaign. The association is observational and is not evidence that the campaign caused the deal.

## 2025 reference values (as of 2025-04-20)
180 brands in research → 180 reached → 109 responded → 60 met → 60 qualified (target 55) → 58 opportunities → 46 reached proposal → **24 confirmed (target 28)**. Reported confirmed value: **₹20.0L cash + ₹2.4L in-kind**. Open cash pipeline: ₹14.4L.
