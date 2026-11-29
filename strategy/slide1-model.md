# Slide 1 model: how high can we aim? (draft for review)

Metric: **sponsorship cash collected before the festival** (the brief's Challenge B goal). Inputs: `model/params.json`. Run with `python strategy/model/model.py` (add `--sens` for sensitivity).
Labels: **S** = Sourced (2025 workbook or a cited link), **A** = Assumed.

## 2025 baseline (S)
180 brands → 109 conversations → 58 opportunities → 46 proposals → 24 confirmed (target 28). ₹20.0L cash + ₹2.4L in-kind **reported**. Cash actually received is **not in the data**.
Every net deal came from warm channels: 24 of 25 warm opportunities closed, against 0 of 33 cold (`research/data-findings.md`).

## Next edition (Mumbai)

| Funnel stage | 2025 (S) | Base | Stretch |
|---|---|---|---|
| Prospects (renewal pool + warm + cold brands) | 180 | 140 | 152 |
| Conversations | 109 | 111 | 123 |
| Opportunities | 58 | 56 | 65 |
| Proposals | 46 | 46 | 54 |
| Signed, net of 4% reversal | 24 | 34 | 42 |
| Reported cash | ₹20.0L | ₹29.5L (+47%) | ₹39.2L (+96%) |
| **Cash collected before the festival** | unknown | **₹25.1L** | **₹36.1L** |
| Team capacity used (opportunities / cap) | — | 56 / 75 | 65 / 75 (same 3 owners) |

**Base logic:** fewer prospects but better ones.
- Cold outreach shrinks from 141 brands to a 60-brand test that the model credits with zero deals.
- Warm intake rises from 44 to 60 (A) through a structured referral programme. Warm conversion uses the 2025 rate of 57% brand → opportunity (S), with close rate cut from 96% to 80% (A).
- Renewals: 40% of 20 cash partners (A).
- Average deal ₹1.0L (S), 83% of deals in cash (S).
- Payment: 50% at signing; 70% of the balance arrives before the event (A).

**Stretch adds (tightened 2026-11-29):**
- renewals at 50% with +10% value on renewals (tiered packages with an activation report)
- 72 warm brands
- 82% warm close rate
- average deal ₹1.05L
- stricter payment terms: 100% upfront at or below ₹75k, so 60% of value is collected at signing and 80% of the balance before the event

Cold outreach still adds zero deals and the team stays at 3 owners; capacity is 86% used.

## What moves the base most (one input changed at a time, collected cash)

| Input | Range tested | Collected |
|---|---|---|
| New warm brands | 44 – 80 | ₹20.1L – ₹31.2L |
| Average cash deal | ₹80k – ₹1.2L | ₹20.1L – ₹30.1L |
| Warm close rate | 60% – 96% | ₹20.4L – ₹28.8L |
| Balance collected before the event | 40% – 95% | ₹20.6L – ₹28.7L |
| Renewal rate | 20% – 60% | ₹21.8L – ₹28.3L |
| Advance at signing | 30% – 80% | ₹23.3L – ₹27.7L |

Even the worst single swing keeps collected cash at about ₹20L or more, roughly the 2025 reported cash level. The base does not depend on any one heroic input.

## Evidence gaps, stated on the slide
No published benchmarks were found for sponsorship renewal rates, payment terms, collection rates or current festival deal sizes in India (`research/market-research.md`). These are planning assumptions. The plan treats them as the first things to measure, and they become slide 3 signals.

## Why Mumbai (sourced points usable on the slide)
- Consumer and FMCG headquarters cluster there (HUL in Andheri, plus Godrej Consumer, Marico and others). Source is an aggregator; to be checked against company sites before use.
- Established festival sponsorship ecosystem: Mood Indigo reported >₹1 crore corporate sponsorship (DNA, 2013, dated). Techfest reported a ₹2 crore budget with a title sponsor (Business Standard, 2015).
- Maharashtra: 4,692 colleges and about 4.6M enrolment (AISHE 2021-22, state level). A Mumbai-specific count is unverified.

## Open critique (for review)
1. Stretch tightened from ₹46.7L to ₹36.1L collected: zero cold deals, 3 owners, moderated warm volume, deal size and renewals.
2. 96% warm close in 2025 looks like a synthetic artefact. Cutting it to 80% is deliberate and explained.
3. Renewals assume 2025 partners are reachable again. The workbook gives no contract or satisfaction data.
