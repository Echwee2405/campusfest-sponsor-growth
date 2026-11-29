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
body { margin: 0; font-family: "Segoe UI", Roboto, Arial, sans-serif; color: #1b1f24; }
.slide { width: 13.333in; height: 7.5in; padding: 0.42in 0.55in 0; page-break-after: always; position: relative; overflow: hidden; }
.kicker { font-size: 10.5pt; letter-spacing: .08em; text-transform: uppercase; color: #2370cd; font-weight: 700; }
h1 { font-size: 27pt; margin: 4px 0 6px; line-height: 1.12; letter-spacing: -0.01em; }
.sub { font-size: 12pt; color: #4a5059; margin-bottom: 14px; line-height: 1.35; }
.cols { display: grid; gap: 18px; }
.box { background: #f5f7fa; border-radius: 10px; padding: 12px 14px; }
.box h3 { font-size: 12.5pt; margin: 0 0 6px; color: #0f4a96; }
p, li { font-size: 11pt; line-height: 1.38; margin: 0 0 5px; }
ul { padding-left: 16px; margin: 0; }
table { border-collapse: collapse; width: 100%; font-size: 10pt; }
th, td { border-bottom: 1px solid #e3e6ea; padding: 6px 7px; text-align: left; vertical-align: top; line-height: 1.3; }
th { font-size: 9pt; color: #5b616b; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; border-bottom: 1.5px solid #c9ced6; }
td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.tiles { display: flex; gap: 14px; margin: 0 0 14px; }
.tile { flex: 1; border-radius: 10px; padding: 10px 14px; background: #eef4fc; }
.tile.hl { background: #2370cd; color: #fff; }
.tile .lab { font-size: 10pt; opacity: .85; }
.tile .v { font-size: 26pt; font-weight: 800; line-height: 1.1; }
.tile .s { font-size: 10pt; opacity: .9; }
.S, .A { border-radius: 3px; padding: 0 4px; font-size: 8pt; white-space: nowrap; font-weight: 600; }
.S { background: #dbe8fb; color: #0f4a96; } .A { background: #fbe9c8; color: #7a4f00; }
.tile.hl .A { background: #fff; color: #0f4a96; }
.ok { color: #0a7a1c; font-weight: 700; } .warn { color: #9a6400; font-weight: 700; } .bad { color: #c62a2b; font-weight: 700; }
.muted { color: #5b616b; }
.links { position: absolute; left: 0.55in; right: 0.55in; bottom: 0.42in; font-size: 10.5pt; color: #4a5059; display: flex; gap: 26px; }
.links a { color: #0f4a96; font-weight: 600; text-decoration: none; }
.s1 li { font-size: 12.5pt; } .s1 .box h3 { font-size: 13.5pt; } .s1 table { font-size: 11pt; } .s1 .box { padding: 14px 16px; }
.s2 td, .s3 td { padding: 4px 7px; } .s2 .muted, .s3 .muted { font-size: 9.3pt; } .s2 .box p, .s3 .box p { font-size: 10.5pt; margin: 0; } .s2 .box, .s3 .box { padding: 9px 14px; } .s2 .box h3, .s3 .box h3 { margin-bottom: 3px; }
.foot { position: absolute; left: 0.55in; right: 0.55in; bottom: 0.16in; font-size: 8pt; color: #7a8089; }
"""

LIVE = "https://campusfest-sponsor-growth.vercel.app"
REPO = "https://github.com/Echwee2405/campusfest-sponsor-growth"
DRIVE = "https://drive.google.com/drive/folders/1P0moSzBPaqca1auke1RsklfqlLhlrKV6"
LINKS = (f'<div class="links"><span><b>Live app</b> <a href="{LIVE}">campusfest-sponsor-growth.vercel.app</a></span>'
         f'<span><b>Code</b> <a href="{REPO}">github.com/Echwee2405/campusfest-sponsor-growth</a></span>'
         f'<span><b>Files and demo video</b> <a href="{DRIVE}">Google Drive folder</a></span></div>')

# ---------- slide 1 ----------
funnel_rows = [
    ("Prospects (brands)", A["brands"], BASE["prospects"], STRETCH["prospects"]),
    ("Conversations", A["responded"], BASE["conversations"], STRETCH["conversations"]),
    ("Proposals", A["reached_proposal"], round(BASE["proposals"]), round(STRETCH["proposals"])),
    ("Signed (net of reversals)", A["confirmed"], round(BASE["net_signed"]), round(STRETCH["net_signed"])),
    ("Reported cash value", L(A["cash_reported"]), L(BASE["reported_cash_inr"]), L(STRETCH["reported_cash_inr"])),
    ("<b>Cash collected before festival</b>", "not in data", f"<b>{L(BASE['collected_pre_event_inr'])}</b>", f"<b>{L(STRETCH['collected_pre_event_inr'])}</b>"),
]
s1 = f"""
<section class="slide s1">
  <div class="kicker">CampusFest Mumbai · Challenge B: sponsorship growth · Himavarsha</div>
  <h1>Aim for {L(BASE['collected_pre_event_inr'])} collected before the festival, stretch {L(STRETCH['collected_pre_event_inr'])}</h1>
  <div class="sub">2025 reported {L(A['cash_reported'])} in cash deals, but nothing records the cash received. So the plan targets <b>cash in the bank</b>, built bottom-up from the 2025 workbook.</div>
  <div class="tiles">
    <div class="tile"><div class="lab">2025 actual <span class="S">Sourced</span></div><div class="v">24 of 28 deals</div><div class="s">{L(A['cash_reported'])} cash + {L(A['in_kind_reported'])} in-kind reported</div></div>
    <div class="tile"><div class="lab">Base target <span class="A">Assumed</span></div><div class="v">{L(BASE['collected_pre_event_inr'])}</div><div class="s">collected · {round(BASE['net_signed'])} deals</div></div>
    <div class="tile hl"><div class="lab">Stretch target <span class="A">Assumed</span></div><div class="v">{L(STRETCH['collected_pre_event_inr'])}</div><div class="s">collected · {round(STRETCH['net_signed'])} deals, same 3 owners</div></div>
  </div>
  <div class="cols" style="grid-template-columns: 1fr 1.25fr 1fr">
    <div class="box">
      <h3>Why Mumbai, and which sponsors</h3>
      <ul>
        <li>HQ cluster for consumer, FMCG and media brands, the five 2025 sponsor industries.</li>
        <li>Proven market: Mood Indigo and Techfest raise ₹1-2 crore each.</li>
        <li><b>Renew 2025 partners first</b>, then <b>warm-sourced brands</b>: 24 of 25 warm deals closed in 2025 vs 0 of 33 cold.</li>
      </ul>
    </div>
    <div class="box">
      <h3>Funnel model</h3>
      <table><thead><tr><th>Stage</th><th class="n">2025 <span class="S">S</span></th><th class="n">Base</th><th class="n">Stretch</th></tr></thead>
      <tbody>{''.join(f"<tr><td>{a}</td><td class='n'>{b}</td><td class='n'>{c}</td><td class='n'>{d}</td></tr>" for a, b, c, d in funnel_rows)}</tbody></table>
      <p class="muted" style="margin-top:6px; font-size:9.5pt">Warm close planned at 80% (96% in 2025) · ₹1.0L mean cash deal · 10-day median cycle <span class="S">S</span></p>
    </div>
    <div class="box">
      <h3>Why believe it, and the risk</h3>
      <ul>
        <li>Base needs fewer prospects than 2025 (140 vs 180), moved to channels that closed 96%.</li>
        <li>Worst case on any single input still collects ≥ {L(worst)}.</li>
        <li><b>Risk:</b> a signature is not cash (one ₹80k deal was withdrawn). Fix: 50% due at signing <span class="A">A</span>.</li>
      </ul>
    </div>
  </div>
  {LINKS}
  <div class="foot">S = Sourced from the 2025 sponsor workbook (deduplicated, snapshot 20 Apr 2025) · A = Assumed planning input · Market sources and full model in the README and strategy/model.</div>
</section>"""

# ---------- slide 2 ----------
bet_rows = "".join(
    f"<tr><td class='n'><b>{i + 1}</b></td><td><b>{e(b['name'])}</b><br><span class='muted'>{e(b['pitch'])}</span></td>"
    f"<td class='n'><b>{L(wf['base'][b['id']]) if wf['base'][b['id']] else '—'}</b><br><span class='muted'>{L(wf['stretch'][b['id']])}</span></td>"
    f"<td class='n'>{K(b['budget_inr'])}</td><td>{e(b['owner'])}<br><span class='muted'>{e(b['timeline'])}</span></td>"
    f"<td class='n'>{AN['scores_inr_per_week'][b['id']] / 1e3:.0f}k</td></tr>"
    for i, b in enumerate(order))
sb, ss = AN["scenarios"]["base"], AN["scenarios"]["stretch"]
s2 = f"""
<section class="slide s2">
  <div class="kicker">Where we place our bets · {L(AN['budget_allocated_inr'])} budget <span class="A">Assumed</span></div>
  <h1>Five bets lift cash collected from {L(sb['baseline_collected_inr'])} to {L(sb['target_collected_inr'])} (stretch {L(ss['target_collected_inr'])})</h1>
  <div class="sub">Ranked by ₹ per effort-week (contribution × confidence ÷ person-weeks); contributions add up exactly to the target.</div>
  <table>
    <thead><tr><th class="n">#</th><th style="width:47%">Bet</th><th class="n">Adds: base<br>(stretch)</th><th class="n">Budget</th><th style="width:20%">Owner and timing</th><th class="n">Score<br>₹/week</th></tr></thead>
    <tbody>{bet_rows}</tbody>
  </table>
  <div class="cols" style="grid-template-columns: 1fr 1fr 1fr; margin-top:10px">
    <div class="box"><h3>Double down</h3><p>Backlog, terms and renewals give {L(wf['base']['backlog'] + wf['base']['terms'] + wf['base']['renewal'])} of the {L(sb['target_collected_inr'] - sb['baseline_collected_inr'])} uplift with no new sourcing.</p></div>
    <div class="box"><h3>Deprioritize</h3><p>Cold outreach: 0 of 33 closed in 2025. Cut to a gated 60-brand test ({K(BETS['deprioritized'][0]['budget_inr'])}).</p></div>
    <div class="box"><h3>Reject</h3><p>Scaling cold email, a 4th deal owner, early-payment discounts, title-sponsor auction.</p></div>
  </div>
  {LINKS}
  <div class="foot">Constraints: 3 deal owners; results pack ready by 7 Dec; finance sign-off on payment terms; new deals must open by about 31 Mar. Full evidence, tests and KPIs: strategy/model/bets.json and the app's Plan screen.</div>
</section>"""

# ---------- slide 3 ----------
def act(cls, cond, action):
    return f"<span class='{cls}'>{e(cond)}</span><br><span class='muted'>{e(action)}</span>"


sig_rows = "".join(
    f"<tr><td><b>{e(b['name'])}</b></td><td>{e(b['signal']['metric'])}</td><td class='n'>{b['signal']['check_date'][5:]}</td>"
    f"<td>{act('ok', b['signal']['scale'], b['signal']['scale_action'])}</td>"
    f"<td>{act('warn', b['signal']['change'], b['signal']['change_action'])}</td>"
    f"<td>{act('bad', b['signal']['stop'], b['signal']['stop_action'])}</td></tr>"
    for b in order)
s3 = f"""
<section class="slide s3">
  <div class="kicker">How we will know what is working · season {BETS['season']['start']} to festival {BETS['season']['event']}</div>
  <h1>One leading signal per bet, with a pre-agreed scale, change or stop call</h1>
  <div class="sub">Signals are read weekly and decided on the check date (2027), before new deals stop opening around 31 Mar.</div>
  <table>
    <thead><tr><th style="width:18%">Bet</th><th style="width:15%">Leading signal</th><th class="n">Check</th><th style="width:20%">Scale if</th><th style="width:20%">Change if</th><th style="width:20%">Stop if</th></tr></thead>
    <tbody>{sig_rows}</tbody>
  </table>
  <div class="cols" style="grid-template-columns: 1fr 1fr 1fr; margin-top:10px">
    <div class="box"><h3>See it: dashboard</h3><p>Confirmed vs target, cash vs in-kind, stalled deals and reversals, at any date.</p></div>
    <div class="box"><h3>Decide it: Plan screen</h3><p>Log a reading; the app applies these thresholds and shows the agreed action.</p></div>
    <div class="box"><h3>Act on it: AI analyst</h3><p>Answers from live data, never guesses numbers, and drafts tasks for confirmation.</p></div>
  </div>
  {LINKS}
  <div class="foot">Thresholds anchor on 2025 where possible (warm intake about 5 brands/week, ₹1.0L mean deal, 96% warm close) <span class="S">S</span>; renewal, backlog and payment-timing thresholds are plan assumptions <span class="A">A</span>.</div>
</section>"""

page = f"<!doctype html><html><head><meta charset='utf-8'><title>CampusFest Sponsorship Strategy, Himavarsha</title><style>{CSS}</style></head><body>{s1}{s2}{s3}</body></html>"
(HERE / "slides.html").write_text(page, encoding="utf-8")

chrome = next((p for p in [r"C:\Program Files\Google\Chrome\Application\chrome.exe", r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", shutil.which("google-chrome"), shutil.which("chromium")] if p and Path(p).exists()), None)
if not chrome:
    sys.exit("slides.html written; no Chrome/Edge found to print the PDF.")
pdf = ROOT / "strategy" / "Strategy.pdf"
subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={pdf}", (HERE / "slides.html").as_uri()], check=True, capture_output=True, timeout=120)
print("wrote", pdf)
