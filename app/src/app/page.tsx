import Link from "next/link";
import { load, resolveAsOf } from "@/lib/store";
import { snapshot, overview, weekly, openDeals } from "@/lib/data/metrics";
import { inr, pct, num, STAGE_LABEL } from "@/lib/format";
import { HBarChart, VBarChart } from "@/components/BarChart";
import { Tag } from "@/components/Tag";

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function Overview({ searchParams }: { searchParams: SP }) {
  const l = await load();
  const asOf = resolveAsOf((await searchParams).asOf, l);
  const snap = snapshot(l.dataset, asOf);
  const o = overview(snap);
  const wk = weekly(snap);
  const stale = openDeals(snap).filter((d) => d.days_in_stage > 14);
  const f = o.funnel;
  const eventDay = l.dataset.event.event_starts_at.slice(0, 10);
  const daysToEvent = Math.round((Date.parse(eventDay) - Date.parse(asOf)) / 86400000);
  const stages = [
    ["Brands in research", f.brandsInResearch], ["Reached", f.brandsReached], ["Responded", f.brandsResponded], ["Met", f.brandsMet],
    ["Qualified", f.brandsQualified], ["Opportunities", f.opportunities], ["Reached proposal", f.opportunitiesReachedProposal], ["Confirmed", f.partnershipsConfirmed],
  ] as const;
  const funnel = stages.map(([label, value], i) => ({
    label, value, display: num(value),
    detail: i ? `${label}: ${num(value)} (${pct(value / (stages[i - 1]![1] || NaN))} of previous stage)` : `${label}: ${num(value)}`,
  }));
  const t = o.vsTarget;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p className="muted">
            {l.dataset.event.event_name} · snapshot at end of {asOf} (IST) ·{" "}
            {daysToEvent > 0 ? `${daysToEvent} days to the festival` : daysToEvent === 0 ? "festival day" : `${-daysToEvent} days after the festival`}
          </p>
        </div>
        <div className="small muted">Target: {o.target ? `${o.target.target_version} (from ${o.target.effective_at.slice(0, 10)})` : "none in effect yet"}</div>
      </div>
      {!snap.inHistory && (
        <div className="callout warn small">
          This date is outside the workbook history ({l.dataset.event.history_start.slice(0, 10)} to {l.dataset.event.history_end.slice(0, 10)}). Only records dated on or before it are counted.
        </div>
      )}

      <div className="grid grid-4">
        <div className="card tile">
          <div className="label">Confirmed partnerships <Tag kind="sourced" edited={l.appRecordCount} /></div>
          <div className="value">{f.partnershipsConfirmed}{t && <span className="muted" style={{ fontSize: 15 }}> / {t.confirmed.goal}</span>}</div>
          <div className="sub">{t ? `${pct(t.confirmed.pct)} of target` : "no target in effect"}</div>
          {t && <div className="meter"><span style={{ width: `${Math.min(100, (t.confirmed.pct ?? 0) * 100)}%` }} /></div>}
        </div>
        <div className="card tile">
          <div className="label">Qualified brands <Tag kind="sourced" edited={l.appRecordCount} /></div>
          <div className="value">{f.brandsQualified}{t && <span className="muted" style={{ fontSize: 15 }}> / {t.qualified.goal}</span>}</div>
          <div className="sub">{t ? `${pct(t.qualified.pct)} of target` : "no target in effect"}</div>
          {t && <div className="meter"><span style={{ width: `${Math.min(100, (t.qualified.pct ?? 0) * 100)}%` }} /></div>}
        </div>
        <div className="card tile">
          <div className="label">Confirmed cash, reported <Tag kind="sourced" edited={l.appRecordCount} /></div>
          <div className="value">{inr(o.value.confirmedCashReportedInr)}</div>
          <div className="sub">
            {o.value.confirmedCashDeals} cash deals · avg {inr(o.value.averageConfirmedCashDealInr)} · plus {inr(o.value.confirmedInKindReportedInr)} in-kind (not cash)
          </div>
        </div>
        <div className="card tile">
          <div className="label">Cash collected</div>
          <div className="value muted">Not in data</div>
          <div className="sub">The workbook reports deal value, not bank receipts. Collection is modelled in the plan <Tag kind="assumed" /></div>
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>Funnel <span className="small muted">(brands, then opportunities)</span></h2>
          <HBarChart title="Sponsorship funnel" bars={funnel} />
          <p className="small muted">Brands and opportunities are different units. A reply is not qualification; qualification is not a deal.</p>
        </div>
        <div className="card">
          <h2>Pipeline by current stage</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Stage</th><th className="num">Opportunities</th></tr></thead>
              <tbody>
                {["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn", "unstaged"]
                  .filter((s) => o.stageCounts[s])
                  .map((s) => <tr key={s}><td>{STAGE_LABEL[s]}</td><td className="num">{o.stageCounts[s]}</td></tr>)}
              </tbody>
            </table>
          </div>
          <p className="small" style={{ marginTop: 8 }}>
            Open cash pipeline (unweighted proposed value): <b>{inr(o.value.openCashProposedInr)}</b> across {o.pipelineCounts.open} deals.
          </p>
          {stale.length > 0 && (
            <div className="callout warn small">
              {stale.length} open deal(s) have not moved for over 14 days. <Link href={`/diagnose?asOf=${asOf}#stalled`}>See stalled deals</Link>.
            </div>
          )}
          {o.reversedAfterConfirmation.length > 0 && (
            <div className="callout bad small">
              {o.reversedAfterConfirmation.map((r) => `${r.brand_name} was confirmed at ${inr(r.confirmed_value_inr)} on ${r.confirmed_at.slice(0, 10)} and is now ${STAGE_LABEL[r.current_stage]?.toLowerCase()} (${r.reversed_at.slice(0, 10)}).`).join(" ")}{" "}
              Confirmed is not collected.
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h2>New confirmations per week</h2>
          {wk.length ? (
            <VBarChart title="Confirmations per week" bars={wk.map((w) => ({ label: w.week.slice(5), value: w.confirmations, display: String(w.confirmations), detail: `Week of ${w.week}: ${w.confirmations} confirmed${w.reversals ? `, ${w.reversals} reversed` : ""}` }))} />
          ) : <p className="muted">No activity yet at this date.</p>}
        </div>
        <div className="card">
          <h2>Replies per week</h2>
          {wk.length ? (
            <VBarChart title="Replies per week" bars={wk.map((w) => ({ label: w.week.slice(5), value: w.replies, display: String(w.replies), detail: `Week of ${w.week}: ${w.replies} replies, ${w.meetingsHeld} meetings held` }))} />
          ) : <p className="muted">No activity yet at this date.</p>}
        </div>
      </div>

      <div className="card">
        <h2>Activity and rates</h2>
        <div className="table-wrap">
          <table>
            <tbody>
              <tr><td>Outreach attempts (distinct)</td><td className="num">{num(o.activity.outreachAttempts)}</td><td>Response rate (brands responded ÷ reached)</td><td className="num">{pct(o.rates.responseRate)}</td></tr>
              <tr><td>Replies received</td><td className="num">{num(o.activity.replies)}</td><td>Meeting rate (met ÷ responded)</td><td className="num">{pct(o.rates.meetingRate)}</td></tr>
              <tr><td>Meetings held</td><td className="num">{num(o.activity.meetingsHeld)}</td><td>Proposal → confirmed</td><td className="num">{pct(o.rates.proposalToConfirmed)}</td></tr>
              <tr><td>Contacts opted out</td><td className="num">{num(o.activity.optOutContacts)}</td><td>Win rate (closed deals only)</td><td className="num">{pct(o.rates.opportunityWinRate)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
