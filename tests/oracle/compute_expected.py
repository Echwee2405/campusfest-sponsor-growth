"""Independent reference implementation of the sponsor metrics (pandas).

Written separately from app/src/lib/data/metrics.ts so the TypeScript library can be
checked against a second implementation. Usage:
    python tests/oracle/compute_expected.py [workbook.xlsx] > tests/oracle/expected.json
"""
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
WB = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "original" / "Sponsor Dataset.xlsx"
DATES = ["2025-01-14", "2025-01-31", "2025-02-15", "2025-03-01", "2025-03-15", "2025-03-31", "2025-04-13", "2025-04-20"]
OPEN = ["prospecting", "contacted", "proposal_sent", "negotiating"]
ORDER = OPEN + ["partner_confirmed"]

x = pd.read_excel(WB, sheet_name=None)
brands = x["Brands"].drop_duplicates("brand_id")
inter = x["Sponsor interactions"].drop_duplicates("interaction_id")
qual = x["Brand qualification"].drop_duplicates("history_id")
opps = x["Partner opportunities"].drop_duplicates("opportunity_id")
hist = x["Opportunity history"].drop_duplicates("history_id")
targets = x["Targets"]
camps = x["Sponsor campaigns"]


def latest(df, key, ts, idcol, cut):
    d = df[df[ts] <= cut].sort_values([ts, idcol])
    return d.groupby(key).tail(1).set_index(key)


def brand_sets(i):
    reach = set(i[i.event_type.isin(["outreach_sent", "introduction_received", "web_inbound"])].brand_id)
    resp = set(i[i.event_type.isin(["replied", "web_inbound"])].brand_id)
    pos = set(i[((i.event_type == "replied") & (i.outcome == "positive")) | i.event_type.isin(["meeting_booked", "meeting_held", "web_inbound"])].brand_id)
    met = set(i[i.event_type == "meeting_held"].brand_id)
    return reach, resp, pos, met


def opp_block(o, lv, hv):
    rank = hv.stage.map(lambda s: ORDER.index(s) if s in ORDER else -1)
    reached_prop = set(hv[rank >= ORDER.index("proposal_sent")].opportunity_id)
    m = o.merge(lv[["stage", "proposed_value_inr", "confirmed_value_inr"]], left_on="opportunity_id", right_index=True, how="left")
    conf = m[m.stage == "partner_confirmed"]
    cash_conf = conf[conf.support_type == "cash"]
    open_ = m[m.stage.isin(OPEN)]
    return {
        "created": int(len(m)),
        "reachedProposal": int(m.opportunity_id.isin(reached_prop).sum()),
        "confirmed": int(len(conf)),
        "lost": int((m.stage == "lost").sum()),
        "withdrawn": int((m.stage == "withdrawn").sum()),
        "open": int(len(open_)),
        "confirmedCashValue": int(cash_conf.confirmed_value_inr.sum()),
        "confirmedInKindValue": int(conf[conf.support_type != "cash"].confirmed_value_inr.sum()),
        "openCashProposed": int(open_[open_.support_type == "cash"].proposed_value_inr.sum()),
    }


out = {}
for d in DATES:
    cut = pd.Timestamp(d + " 23:59:59")
    i = inter[inter.occurred_at <= cut]
    b = brands[brands.created_at <= cut]
    q = latest(qual, "brand_id", "effective_at", "history_id", cut)
    o = opps[opps.created_at <= cut]
    hv = hist[hist.effective_at <= cut]
    lv = latest(hist, "opportunity_id", "effective_at", "history_id", cut)
    t = targets[targets.effective_at <= cut].sort_values("effective_at").tail(1)
    reach, resp, pos, met = brand_sets(i)
    ob = opp_block(o, lv, hv)

    camp_rows = {}
    for _, c in camps.iterrows():
        cid = c.sponsor_campaign_id
        ci = i[i.sponsor_campaign_id == cid]
        r2, rs2, _, m2 = brand_sets(ci)
        cb = opp_block(o[o.sponsor_campaign_id == cid], lv, hv)
        camp_rows[cid] = {
            "outreachAttempts": int(ci[ci.event_type == "outreach_sent"].attempt_id.nunique()),
            "brandsReached": len(r2), "brandsResponded": len(rs2), "brandsMet": len(m2),
            "brandsQualified": int(((q.sponsor_campaign_id == cid) & (q.qualification_status == "qualified")).sum()),
            "opportunities": cb["created"], "confirmed": cb["confirmed"],
            "confirmedCashReportedInr": cb["confirmedCashValue"],
        }

    open_v = lv[lv.stage.isin(OPEN)].copy()
    open_v = open_v[open_v.index.isin(o.opportunity_id)]
    out[d] = {
        "target": None if t.empty else t.iloc[0].target_version,
        "funnel": {
            "brandsInResearch": int(len(b)), "brandsReached": len(reach), "brandsResponded": len(resp),
            "brandsPositive": len(pos), "brandsMet": len(met),
            "brandsQualified": int((q.qualification_status == "qualified").sum()),
            "opportunities": ob["created"], "opportunitiesReachedProposal": ob["reachedProposal"],
            "partnershipsConfirmed": ob["confirmed"],
        },
        "value": {
            "confirmedCashReportedInr": ob["confirmedCashValue"],
            "confirmedInKindReportedInr": ob["confirmedInKindValue"],
            "openCashProposedInr": ob["openCashProposed"],
        },
        "qualificationCounts": {k: int(v) for k, v in q.qualification_status.value_counts().items()},
        "activity": {
            "outreachAttempts": int(i[i.event_type == "outreach_sent"].attempt_id.nunique()),
            "replies": int((i.event_type == "replied").sum()),
            "meetingsHeld": int((i.event_type == "meeting_held").sum()),
            "optOutContacts": int(i[i.event_type == "opt_out"].contact_id.nunique()),
        },
        "pipelineCounts": {"open": ob["open"], "lost": ob["lost"], "withdrawn": ob["withdrawn"]},
        "byCampaign": camp_rows,
        "openDealIds": sorted(open_v.index.tolist()),
    }

json.dump({"workbook": WB.name, "snapshots": out}, sys.stdout, indent=1)
