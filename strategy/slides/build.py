"""Builds the 3-slide strategy deck (HTML -> PDF) from the model files, so slide numbers always
match the app and model.py / bets.py.
Usage: python strategy/slides/build.py   (writes slides.html and ../Strategy.pdf via headless Chrome)
"""
import html
import json
import shutil
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(ROOT / "strategy" / "model"))
import model  # noqa: E402
import bets as betsmod  # noqa: E402

BETS = json.loads((ROOT / "strategy/model/bets.json").read_text(encoding="utf-8"))
AN = betsmod.main()
BASE, STRETCH = model.run("base"), model.run("stretch")
SENS = model.sensitivity()
A = model.ACTUAL_2025
e = html.escape


def L(x):  # rupees in lakh
    return f"₹{x / 1e5:.1f}L"


def K(x):  # rupees in thousands
    return f"₹{x / 1e3:.0f}k"


order = [next(b for b in BETS["bets"] if b["id"] == i) for i in AN["ranking"]]
wf = {s: {w["id"]: w["inr"] for w in AN["scenarios"][s]["waterfall"]} for s in ("base", "stretch")}
WHATIF_25 = betsmod.run_values({**betsmod.BASE, 'renewal_rate': 0.25})['collected_pre_event_inr']
worst = min(min(r["collected_low"], r["collected_high"]) for r in SENS)

CSS = """
@page { size: 13.333in 7.5in; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #191919; }
.slide { width: 13.333in; height: 7.5in; padding: 0.38in 0.45in 0.3in; page-break-after: always; position: relative; overflow: hidden; }
.kicker { font-size: 10pt; letter-spacing: .08em; text-transform: uppercase; color: #2370cd; font-weight: 700; }
h1 { font-size: 23pt; margin: 2px 0 2px; line-height: 1.12; }
.sub { font-size: 10.5pt; color: #555; margin-bottom: 8px; }
.cols { display: grid; gap: 14px; }
.c3 { grid-template-columns: 1.05fr 1.5fr 1fr; }
.box { border: 1px solid #e0e0dc; border-radius: 8px; padding: 8px 10px; }
.box h3 { font-size: 10.5pt; margin: 0 0 4px; color: #0f4a96; }
p, li { font-size: 9pt; line-height: 1.32; margin: 0 0 3px; }
ul { padding-left: 14px; margin: 0; }
table { border-collapse: collapse; width: 100%; font-size: 8.6pt; }
th, td { border-bottom: 1px solid #e6e6e2; padding: 3px 5px; text-align: left; vertical-align: top; }
th { font-size: 8pt; color: #555; font-weight: 600; background: #f6f6f4; }
td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.big { font-size: 30pt; font-weight: 800; line-height: 1; }
.tiles { display: flex; gap: 10px; margin: 4px 0 8px; }
.tile { flex: 1; border-radius: 8px; padding: 7px 10px; background: #f3f7fd; }
.tile.hl { background: #2370cd; color: #fff; }
.tile .lab { font-size: 8.5pt; opacity: .85; }
.tile .v { font-size: 20pt; font-weight: 800; }
.tile .s { font-size: 8pt; opacity: .85; }
.S { background: #e6f0fd; border-radius: 3px; padding: 0 3px; font-size: 7.5pt; white-space: nowrap; }
.A { background: #fdf1dc; border-radius: 3px; padding: 0 3px; font-size: 7.5pt; white-space: nowrap; }
.foot { position: absolute; bottom: 0.14in; left: 0.45in; right: 0.45in; font-size: 7.2pt; color: #777; }
.ok { color: #0a7a1c; font-weight: 700; } .warn { color: #9a6400; font-weight: 700; } .bad { color: #c62a2b; font-weight: 700; }
.small { font-size: 8pt; color: #555; }
.links { position: absolute; top: 0.11in; left: 0.45in; right: 0.45in; font-size: 7.6pt; color: #555; }
.links a { color: #0f4a96; text-decoration: none; }
.tile.hl .A { background: #fff; color: #0f4a96; }
.s1 p, .s1 li { font-size: 10pt; line-height: 1.38; }
.s1 table { font-size: 9.4pt; }
.s1 .small { font-size: 8.8pt; }
.s1 .box h3 { font-size: 11.5pt; }
.s2 th, .s2 td { padding: 2px 5px; }
.s2 .sub { margin-bottom: 4px; }
.s2 .box li, .s2 .box p { margin-bottom: 1px; }
"""

LIVE = "https://campusfest-sponsor-growth.vercel.app"
REPO = "https://github.com/Echwee2405/campusfest-sponsor-growth"
DRIVE = "https://drive.google.com/drive/folders/1P0moSzBPaqca1auke1RsklfqlLhlrKV6"
LINKS = f'<div class="links"><b>Live app:</b> <a href="{LIVE}">{LIVE}</a> &nbsp;·&nbsp; <b>Code:</b> <a href="{REPO}">{REPO}</a> &nbsp;·&nbsp; <b>Files and demo video:</b> <a href="{DRIVE}">{DRIVE}</a></div>'

# ---------- slide 1 ----------
funnel_rows = [
    ("Prospects (brands)", A["brands"], BASE["prospects"], STRETCH["prospects"], "renewal pool + warm + cold"),
    ("Conversations (brands responding)", A["responded"], BASE["conversations"], STRETCH["conversations"], "warm/renewal respond 44/44 in 2025"),
    ("Proposals", A["reached_proposal"], round(BASE["proposals"]), round(STRETCH["proposals"]), "79% of opportunities reach proposal"),
    ("Signed, net of 4% reversal", A["confirmed"], round(BASE["net_signed"]), round(STRETCH["net_signed"]), "warm close 80% base (96% in 2025)"),
    ("Reported cash value", L(A["cash_reported"]), L(BASE["reported_cash_inr"]), L(STRETCH["reported_cash_inr"]), "83% of deals cash, ₹1.0L avg"),
    ("Cash collected before festival", "not in data", L(BASE["collected_pre_event_inr"]), L(STRETCH["collected_pre_event_inr"]), "50% at signing; 70% of balance pre-event"),
]
s1 = f"""
<section class="slide s1">
  {LINKS}
  <div class="kicker">CampusFest Mumbai · Challenge B: sponsorship growth · Himavarsha</div>
  <h1>Aim for {L(BASE['collected_pre_event_inr'])} collected before the festival, stretch {L(STRETCH['collected_pre_event_inr'])}</h1>
  <div class="sub">2025 reported {L(A['cash_reported'])} in confirmed cash deals (plus {L(A['in_kind_reported'])} in-kind), but the data records no cash received. The plan targets <b>cash in the bank</b>, built bottom-up from the 2025 workbook.</div>
  <div class="tiles">
    <div class="tile"><div class="lab">2025 actual <span class="S">Sourced</span></div><div class="v">24 deals</div><div class="s">of 28 target · {L(A['cash_reported'])} cash reported</div></div>
    <div class="tile"><div class="lab">Base <span class="A">Assumed</span></div><div class="v">{L(BASE['collected_pre_event_inr'])}</div><div class="s">collected · {round(BASE['net_signed'])} deals · {L(BASE['reported_cash_inr'])} reported (+{BASE['reported_cash_inr'] / A['cash_reported'] - 1:.0%})</div></div>
    <div class="tile hl"><div class="lab">Stretch <span class="A">Assumed</span></div><div class="v">{L(STRETCH['collected_pre_event_inr'])}</div><div class="s">collected · {round(STRETCH['net_signed'])} deals · {L(STRETCH['reported_cash_inr'])} reported (+{STRETCH['reported_cash_inr'] / A['cash_reported'] - 1:.0%})</div></div>
  </div>
  <div class="cols c3">
    <div class="box">
      <h3>Why Mumbai</h3>
      <ul>
        <li>Consumer, FMCG and media headquarters cluster here (HUL, Godrej Consumer, Marico, Parle), matching the five 2025 sponsor industries.</li>
        <li>Proven festival sponsorship market: IIT Bombay's Mood Indigo reported over ₹1 crore of corporate sponsorship; Techfest a ₹2 crore budget with a title sponsor.</li>
        <li>Maharashtra has 4,692 colleges and about 4.6M students (AISHE 2021-22), which is the audience sponsors pay to reach.</li>
      </ul>
      <h3 style="margin-top:6px">Target sponsors and criteria</h3>
      <ul>
        <li><b>2025 partners</b> (20 cash): renew first; fastest to close and to pay.</li>
        <li><b>Warm-sourced brands</b> (referrals, intros, inbound): 24 of 25 opportunities closed in 2025 vs 0 of 33 cold.</li>
        <li>Fit: consumer products, mobility, F&amp;B, education and media; a qualified brand gets a proposal within 7 days.</li>
      </ul>
    </div>
    <div class="box">
      <h3>Funnel model: prospects → conversations → proposals → signed → cash</h3>
      <table><thead><tr><th>Stage</th><th class="n">2025 <span class="S">S</span></th><th class="n">Base</th><th class="n">Stretch</th><th>Basis</th></tr></thead>
      <tbody>{''.join(f"<tr><td>{a}</td><td class='n'>{b}</td><td class='n'>{c}</td><td class='n'>{d}</td><td class='small'>{x}</td></tr>" for a, b, c, d, x in funnel_rows)}</tbody></table>
      <p class="small" style="margin-top:4px"><b>Conversions</b> <span class="S">S</span>: warm brand → opportunity 57%; warm close 96% (planned at 80%, haircut); cold 0 of 33. <b>Deal size</b> <span class="S">S</span>: mean ₹1.0L cash (₹35k-₹2.0L). <b>Timeline</b> <span class="S">S</span>: median 10 days from opportunity to signature, so new deals must open by about 31 Mar. <b>Capacity</b>: 3 owners × 25 opportunities = 75; base uses {round(BASE['opportunities'])} <span class="A">A</span>.</p>
    </div>
    <div class="box">
      <h3>Collection risk</h3>
      <ul>
        <li>A confirmation is not cash: one 2025 deal (₹80k) was confirmed, then withdrawn 23 days later <span class="S">S</span>.</li>
        <li>Policy: 50% at signing, balance 14 days pre-event; 100% upfront up to ₹75k (stretch) <span class="A">A</span>.</li>
        <li>No published benchmark exists for collection or renewal rates, so they are the first things we measure.</li>
      </ul>
      <h3 style="margin-top:6px">Why believe the number</h3>
      <ul>
        <li>Base needs fewer prospects than 2025 (140 vs 180), redirected to channels that closed 96%.</li>
        <li>Moving any single input to its plausible worst still collects ≥ {L(worst)}, about 2025's whole reported value.</li>
        <li>Stretch keeps the same 3 owners and credits cold outreach with zero deals.</li>
      </ul>
    </div>
  </div>
  <div class="foot">S = Sourced from the CampusFest 2025 sponsor workbook (deduplicated; snapshot 20 Apr 2025). A = Assumed planning input. Sources: Tofler (Mumbai FMCG HQs); DNA India 2013 (Mood Indigo); Business Standard 2015 (Techfest); AISHE 2021-22 via Careers360. Model: strategy/model (params.json, model.py), reproduced in the app's Plan screen.</div>
</section>"""

# ---------- slide 2 ----------
bet_rows = "".join(
    f"<tr><td class='n'><b>{i + 1}</b></td><td><b>{e(b['name'])}</b><br><span class='small'>{e(b['pitch'])}</span></td>"
    f"<td class='small'>{e(b['proof'])}</td>"
    f"<td class='n'>{L(wf['base'][b['id']]) if wf['base'][b['id']] else 'stretch only'}<br><span class='small'>stretch {L(wf['stretch'][b['id']])}</span></td>"
    f"<td class='n'>{K(b['budget_inr'])}</td><td class='small'>{e(b['owner'])}<br>{e(b['timeline'])}</td>"
    f"<td class='small'>{e(b['test'])} <b>KPIs:</b> {e(', '.join(b['kpis']))}</td>"
    f"<td class='n'>{AN['scores_inr_per_week'][b['id']] / 1e3:.0f}k</td></tr>"
    for i, b in enumerate(order))
sb, ss = AN["scenarios"]["base"], AN["scenarios"]["stretch"]
s2 = f"""
<section class="slide s2">
  {LINKS}
  <div class="kicker">Where we place our bets · budget {L(AN['budget_allocated_inr'])} of {L(BETS['season']['budget_total_inr'])} <span class="A">Assumed</span></div>
  <h1>Five bets lift cash collected from {L(sb['baseline_collected_inr'])} to {L(sb['target_collected_inr'])} (stretch {L(ss['target_collected_inr'])})</h1>
  <div class="sub"><b>Baseline</b> = repeat the 2025 motion (no renewals, 2025 warm intake, full cold volume, no advance). <b>Framework:</b> expected ₹ per effort-week = the bet's modelled contribution to cash collected × confidence ÷ person-weeks; rank follows the score. Contributions come from the plan model, adding bets in rank order, so they sum exactly to the target. Payment terms multiply every deal the other bets create (overlap +{L(sb['overlap_inr'])} base), and that is counted once.</div>
  <table>
    <thead><tr><th class="n">#</th><th style="width:25%">Bet and why it works</th><th style="width:19%">Evidence</th><th class="n">Contribution (base)</th><th class="n">Budget</th><th style="width:12%">Owner / timeline</th><th style="width:22%">Test and KPIs</th><th class="n">Score ₹/wk</th></tr></thead>
    <tbody>{bet_rows}</tbody>
  </table>
  <div class="cols" style="grid-template-columns: 1fr 1fr 1.2fr; margin-top:8px">
    <div class="box"><h3>Double down</h3><p><b>Backlog, terms and renewals</b> are {L(wf['base']['backlog'] + wf['base']['terms'] + wf['base']['renewal'])} of the {L(sb['target_collected_inr'] - sb['baseline_collected_inr'])} base uplift, and need no new sourcing. Tiers and referrals carry the stretch ({L(wf['stretch']['tiers'] + wf['stretch']['referral'])}) and are released only if their tests pass.</p></div>
    <div class="box"><h3>Deprioritize</h3><p><b>{e(BETS['deprioritized'][0]['name'])}</b>, {K(BETS['deprioritized'][0]['budget_inr'])}: {e(BETS['deprioritized'][0]['why_short'])}</p></div>
    <div class="box"><h3>Reject</h3><ul>{''.join(f"<li><b>{e(r['name'])}</b>: {e(r['why_short'])}</li>" for r in BETS['rejected'])}</ul></div>
  </div>
  <div class="foot"><b>Constraints and dependencies:</b> 3 deal owners (capacity 75 opportunities; base uses {round(BASE['opportunities'])}). Renewals and backlog depend on the results pack being ready by 7 Dec. Payment terms need finance sign-off before the first renewal. New deals must open by about 31 Mar (10-day median cycle). <b>Risk:</b> the confidence weights and budget split are judgements (Assumed); renewal and collection rates have no benchmark. Files: strategy/model/bets.json, bets.py; app Plan screen.</div>
</section>"""

# ---------- slide 3 ----------
sig_rows = "".join(
    f"<tr><td><b>{e(b['name'])}</b><br><span class='small'>Variable: {e(b['critical_variable'])}<br>Risk: {e(b['risk'])}</span></td>"
    f"<td class='small'>{e(b['signal']['metric'])}{('<br><i>' + e(b['signal']['guardrail']) + '</i>') if b['signal'].get('guardrail') else ''}</td>"
    f"<td class='n'>{b['signal']['check_date']}</td>"
    f"<td class='small'><span class='ok'>{e(b['signal']['scale'])}</span><br>{e(b['signal']['scale_action'])}</td>"
    f"<td class='small'><span class='warn'>{e(b['signal']['change'])}</span><br>{e(b['signal']['change_action'])}</td>"
    f"<td class='small'><span class='bad'>{e(b['signal']['stop'])}</span><br>{e(b['signal']['stop_action'])}</td></tr>"
    for b in order)
s3 = f"""
<section class="slide">
  {LINKS}
  <div class="kicker">How we will know what is working · season {BETS['season']['start']} to festival {BETS['season']['event']}</div>
  <h1>Each bet has one leading signal, a check date, and a pre-agreed scale / change / stop action</h1>
  <div class="sub">Signals are read weekly; the decision is taken on the check date, early enough to move effort before new deals stop opening (about 31 Mar). Cash collected is reviewed weekly against the {L(BASE['collected_pre_event_inr'])} target.</div>
  <table>
    <thead><tr><th style="width:21%">Bet, critical variable, biggest risk</th><th style="width:16%">Leading signal</th><th class="n">Check</th><th style="width:19%">Scale if</th><th style="width:19%">Change if</th><th style="width:19%">Stop if</th></tr></thead>
    <tbody>{sig_rows}</tbody>
  </table>
  <div class="cols" style="grid-template-columns: 1fr 1fr 1fr; margin-top:8px">
    <div class="box"><h3>Dashboard: see it</h3><p><b>Overview</b> tracks confirmed vs target, reported cash vs in-kind, and reversals at any date. <b>Diagnose</b> flags pace gaps, warm vs cold conversion, campaigns with no wins, stalled deals and qualified brands without a proposal. <b>Pipeline</b> updates flow into every metric immediately.</p></div>
    <div class="box"><h3>Plan screen: decide it</h3><p>Record each signal reading; the app applies the thresholds above and shows the verdict and the pre-agreed action. A what-if recomputes cash collected when an input moves (e.g. renewals at 25% → {L(WHATIF_25)} vs {L(BASE['collected_pre_event_inr'])}).</p></div>
    <div class="box"><h3>AI analyst: act on it</h3><p>Answers from live data through 14 tested tools (it never does arithmetic), says when data cannot answer (e.g. bank receipts), and drafts tasks with owner and deadline that the team confirms. Example: "Which deals are stalled and who owns them?" → Riya Kapoor, 10 deals, ₹6.0L → draft task.</p></div>
  </div>
  <div class="foot">Thresholds anchor on 2025 where possible <span class="S">Sourced</span>: warm intake about 5 brands/week, mean cash deal ₹1.0L, warm close 96%. Renewal, backlog and payment-timing thresholds have no 2025 equivalent and are set at the plan assumption <span class="A">Assumed</span>. Lift is judged against matched halves or alternating weeks where a holdout is feasible.</div>
</section>"""

page = f"<!doctype html><html><head><meta charset='utf-8'><title>CampusFest Sponsorship Strategy, Himavarsha</title><style>{CSS}</style></head><body>{s1}{s2}{s3}</body></html>"
(HERE / "slides.html").write_text(page, encoding="utf-8")

chrome = next((p for p in [r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", shutil.which("google-chrome"), shutil.which("chromium")] if p and Path(p).exists()), None)
if not chrome:
    sys.exit("slides.html written; no Chrome/Edge found to print the PDF.")
pdf = ROOT / "strategy" / "Strategy.pdf"
subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={pdf}", (HERE / "slides.html").as_uri()], check=True, capture_output=True, timeout=120)
print("wrote", pdf)
