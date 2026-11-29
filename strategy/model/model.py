"""Slide 1 funnel model: prospects -> conversations -> proposals -> signed -> cash collected before the festival.

Reads params.json (stretch inherits base values it does not override), applies a team-capacity
cap on opportunities, and prints a funnel per scenario plus the 2025 reconciliation.
Usage: python strategy/model/model.py  [--json]
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
P = json.loads((HERE / "params.json").read_text(encoding="utf-8"))

# 2025 actuals (Sourced, workbook as of 2025-04-20; see research/data-findings.md)
ACTUAL_2025 = dict(brands=180, responded=109, opps=58, reached_proposal=46, confirmed=24,
                   cash_deals=20, cash_reported=2_000_000, in_kind_reported=240_000)
PROPOSAL_SHARE = 46 / 58  # Sourced: share of opportunities that reach proposal_sent


def resolve(name):
    base = {k: v["value"] for k, v in P["scenarios"]["base"].items()}
    if name != "base":
        base.update({k: v["value"] for k, v in P["scenarios"][name].items()})
    return base


def run(name):
    p = resolve(name)
    renew_deals = p["renewal_pool_cash_partners"] * p["renewal_rate"]
    warm_opps = p["new_warm_brands"] * p["warm_brand_to_opp"]
    cold_opps = p["cold_brands"] * p["cold_brand_to_opp"]
    # capacity: renewals count as opportunities too
    demand = renew_deals + warm_opps + cold_opps
    cap = p["opps_per_owner_cap"] * p["owners"]
    scale = min(1.0, cap / demand) if demand else 1.0
    # capacity is spent on renewals and warm first (higher yield); cold absorbs the cut
    if scale < 1.0:
        room = max(0.0, cap - renew_deals - warm_opps)
        cold_opps = min(cold_opps, room)
        warm_opps = min(warm_opps, cap - renew_deals)
    new_signed = warm_opps * p["warm_opp_to_close"] + cold_opps * p["cold_opp_to_close"]
    signed = renew_deals + new_signed
    net_signed = signed * (1 - p["reversal_rate"])
    renew_cash = renew_deals * (1 - p["reversal_rate"]) * p["avg_cash_deal_inr"] * p["renewal_value_uplift"]
    new_cash = new_signed * (1 - p["reversal_rate"]) * p["cash_share"] * p["avg_cash_deal_inr"]
    reported_cash = renew_cash + new_cash
    collected = reported_cash * (p["advance_share"] + (1 - p["advance_share"]) * p["balance_collected_pre_event"])
    prospects = p["renewal_pool_cash_partners"] + p["new_warm_brands"] + p["cold_brands"]
    opps = renew_deals + warm_opps + cold_opps
    return dict(
        scenario=name, prospects=prospects,
        conversations=round(p["renewal_pool_cash_partners"] + p["new_warm_brands"] + p["cold_brands"] * 74 / 141),
        opportunities=round(opps, 1), proposals=round(renew_deals + (warm_opps + cold_opps) * PROPOSAL_SHARE, 1),
        signed=round(signed, 1), net_signed=round(net_signed, 1),
        reported_cash_inr=round(reported_cash, -3), collected_pre_event_inr=round(collected, -3),
        capacity_opps=cap, capacity_used=round(opps / cap, 2), capacity_binding=scale < 1.0,
    )


def sensitivity():
    """One-at-a-time swings on the base case: collected cash at low / high values."""
    swings = {"renewal_rate": (0.20, 0.60), "new_warm_brands": (44, 80), "warm_opp_to_close": (0.60, 0.96),
              "balance_collected_pre_event": (0.40, 0.95), "advance_share": (0.30, 0.80), "avg_cash_deal_inr": (80000, 120000)}
    base = P["scenarios"]["base"]
    out = []
    for k, (lo, hi) in swings.items():
        orig = base[k]["value"]; vals = []
        for v in (lo, hi):
            base[k]["value"] = v; vals.append(run("base")["collected_pre_event_inr"])
        base[k]["value"] = orig
        out.append(dict(param=k, low=lo, high=hi, collected_low=vals[0], collected_high=vals[1]))
    return sorted(out, key=lambda r: -(r["collected_high"] - r["collected_low"]))


if __name__ == "__main__":
    res = [run("base"), run("stretch")]
    if "--sens" in sys.argv:
        for r in sensitivity(): print(r)
        sys.exit()
    if "--json" in sys.argv:
        print(json.dumps(dict(actual_2025=ACTUAL_2025, scenarios=res), indent=1))
    else:
        print("2025 actual:", ACTUAL_2025)
        for r in res:
            print(r)
            print(f"  vs 2025 reported cash: {r['reported_cash_inr'] / ACTUAL_2025['cash_reported'] - 1:+.0%}")
