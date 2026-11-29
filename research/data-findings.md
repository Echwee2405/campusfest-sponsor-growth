# Data findings (2025 sponsor workbook)

All figures are **Sourced** from `data/original/Sponsor Dataset.xlsx`, computed as of 2025-04-20 after de-duplication. Raw output: `funnel-analysis-raw.txt`.

## 1. Warm channels produced every lasting deal

| Channel group | Campaigns | Brands reached | Responded | Met | Opportunities | Confirmed (net) | Reported value |
|---|---|---|---|---|---|---|---|
| Warm | Creator referrals, Partner interest form, Warm introductions | 44 | 44 | 36 | 25 | **24** | ₹22.4L (₹20.0L cash + ₹2.4L in-kind) |
| Cold | Discovery email, Leader LinkedIn, Conversation revival | 141 | 74 | 24 | 33 | **0** | ₹0 |

- 5 brands were touched by both groups. Brand counts are distinct within each group.
- Warm opportunity → confirmed: 24/25 (96%). The single miss is a lost warm intro.
- Cold: 33 opportunities, 7 lost, 26 still open. The one cold confirmation (O006 Cobalt Learning, LinkedIn, ₹80k) was **withdrawn** 23 days later.
- Cold email consumed 224 outreach attempts for 7 meetings and no deals.

## 2. The "open pipeline" is stale
- All 26 open opportunities at 20 April come from cold channels. Their last stage update falls between 21 Jan and 30 Mar, before the event on 12–13 Apr.
- Treat the ₹14.4L open proposed value as **not collectible** for the 2025 edition. It is a re-engagement list, not pipeline.

## 3. Deal size and mix
- Confirmed deals: 24. Mean ₹93.3k, median ₹92.5k, range ₹35k–₹2.0L. Cash deals: 20, ₹20.0L, mean **₹1.0L**.
- Largest: Beardo ₹2.0L (warm intro, the only personal-care brand).
- By industry (cash): consumer products 5 / ₹4.5L, mobility 4 / ₹4.45L, F&B 4 / ₹3.9L, education 3 / ₹2.65L, media 3 / ₹2.5L.
- In-kind: 4 deals, ₹2.4L (F&B ×2, media, mobility).

## 4. Speed and capacity
- Creation → confirmation: median 10 days (range 5–13). Stage steps: about 2.5 / 3.3 / 3.7 / 2.0 days.
- Confirmations ran from 12 Feb to 2 Apr, about 3.5 per week at peak. No confirmation came in the final 10 days before the event.
- Meetings: 60 held, peaking at 10 per week. 3 deal owners (Meera Iyer 15 opportunities / 5 confirmed, Nisha Rao 20 / 9, Riya Kapoor 23 / 10).
- New brands entering research slowed from about 19 per week in January–February to 11 per week in late March.

## 5. Qualification vs opportunity
- 60 qualified brands (target 55, met). 28 confirmed was the target; 24 were achieved (86%).
- 18 qualified brands never got an opportunity, which is unworked upside. 15 opportunities belong to brands not qualified.
- Final qualification by industry: consumer products and education qualify best (17, 14). Mobility has the most dormant brands (20).

## 6. Things that look like traps, and how we handle them
| Trap | Handling |
|---|---|
| Duplicate rows (3 interactions, 2 opportunity history, 1 qualification) | De-duplicate on stable ID |
| Confirmed-then-withdrawn deal (O006) | Count by latest stage; track reversals separately |
| In-kind value mixed with cash | Separate everywhere; never counted as cash |
| Reported value ≠ bank receipt | Cash collected is modelled and labelled Assumed |
| Target revised on 15 Mar (20 → 28) | Snapshot-aware target |
| Brand name families (Aster ×10, Bramble ×10…) | Families span up to 5 industries and several channels, so this is a naming pattern, not a parent group (inference) |
| Beardo has two opportunities (O001, O002) | Count opportunities and brands separately |
