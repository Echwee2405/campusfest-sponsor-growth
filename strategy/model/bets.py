"""Slide 2 numbers: prioritisation score and each bet's contribution to cash collected before the festival.

Contribution comes from the plan model (model.py), starting from a baseline that repeats the 2025
motion (bets.json "baseline"). Bets interact (payment terms multiply every deal), so two views:
  - standalone: each bet alone from the baseline (used for the score)
  - waterfall: bets added in rank order (sums exactly to the scenario total)
  - overlap = combined - sum of standalone
Score = standalone contribution x confidence / effort-weeks (stretch contribution for stretch-only bets).
Usage: python strategy/model/bets.py [--json]
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import model  # noqa: E402

HERE = Path(__file__).resolve().parent
B = json.loads((HERE / "bets.json").read_text(encoding="utf-8"))
BASE = {k: v["value"] for k, v in model.P["scenarios"]["base"].items()}


def run_values(values):
    saved = {k: dict(v) for k, v in model.P["scenarios"]["base"].items()}
    try:
        for k, v in values.items():
            model.P["scenarios"]["base"][k]["value"] = v
        return model.run("base")
    finally:
        model.P["scenarios"]["base"] = saved


def apply(values, levers):
    out = dict(values)
    for k, v in levers.items():
        out[k] = out[k] + float(v) if isinstance(v, str) and v.startswith("+") else v
    return out


def baseline():
    v = dict(BASE)
    v.update({k: x for k, x in B["baseline"].items() if not k.startswith("_")})
    return v


def analyse(scenario):
    start_vals = baseline()
    start = run_values(start_vals)["collected_pre_event_inr"]
    standalone = {b["id"]: run_values(apply(start_vals, b["levers"].get(scenario, {})))["collected_pre_event_inr"] - start for b in B["bets"]}
    return start, standalone


def main():
    _, sa_base = analyse("base")
    _, sa_str = analyse("stretch")
    scores = {}
    for b in B["bets"]:
        contrib = sa_base[b["id"]] or sa_str[b["id"]]
        s = b["score_inputs"]
        scores[b["id"]] = round(contrib * s["confidence"] / s["effort_weeks"])
    order = sorted(B["bets"], key=lambda b: -scores[b["id"]])
    out = {"framework": B["framework"], "ranking": [b["id"] for b in order], "scores_inr_per_week": scores, "scenarios": {}}
    for scenario in ("base", "stretch"):
        start_vals = baseline()
        start = run_values(start_vals)
        cur, prev, wf = dict(start_vals), start["collected_pre_event_inr"], []
        for b in order:
            cur = apply(cur, b["levers"].get(scenario, {}))
            r = run_values(cur)["collected_pre_event_inr"]
            wf.append({"id": b["id"], "inr": r - prev}); prev = r
        target_vals = {k: v["value"] for k, v in model.P["scenarios"]["base"].items()}
        if scenario == "stretch":
            target_vals.update({k: v["value"] for k, v in model.P["scenarios"]["stretch"].items()})
        target = run_values(target_vals)
        _, sa = analyse(scenario)
        combined = target["collected_pre_event_inr"] - start["collected_pre_event_inr"]
        out["scenarios"][scenario] = {
            "baseline_collected_inr": start["collected_pre_event_inr"], "baseline_reported_inr": start["reported_cash_inr"], "baseline_net_signed": start["net_signed"],
            "target_collected_inr": target["collected_pre_event_inr"], "waterfall": wf,
            "unexplained_inr": target["collected_pre_event_inr"] - prev,
            "standalone": sa, "standalone_sum_inr": sum(sa.values()), "combined_inr": combined, "overlap_inr": combined - sum(sa.values()),
        }
    out["budget_allocated_inr"] = sum(b["budget_inr"] for b in B["bets"]) + sum(d["budget_inr"] for d in B["deprioritized"])
    out["budget_total_inr"] = B["season"]["budget_total_inr"]
    return out


if __name__ == "__main__":
    out = main()
    if "--json" in sys.argv:
        print(json.dumps(out, indent=1))
    else:
        print("Ranking:", out["ranking"], "\nScores (₹/effort-week):", out["scores_inr_per_week"])
        for s, d in out["scenarios"].items():
            print(f"\n== {s}: baseline {d['baseline_collected_inr']:,.0f} (reported {d['baseline_reported_inr']:,.0f}) -> {d['target_collected_inr']:,.0f}")
            for w in d["waterfall"]:
                print(f"  {w['id']:<9} waterfall {w['inr']:>10,.0f}   standalone {d['standalone'][w['id']]:>10,.0f}")
            print(f"  unexplained {d['unexplained_inr']:,.0f}; standalone sum {d['standalone_sum_inr']:,.0f} vs combined {d['combined_inr']:,.0f} (overlap {d['overlap_inr']:+,.0f})")
        print("\nBudget", out["budget_allocated_inr"], "of", out["budget_total_inr"])
