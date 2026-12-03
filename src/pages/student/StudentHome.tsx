import { Link } from 'react-router-dom'
import { checkEligibility, interviewResult, testsResult } from '../../lib/eligibility'
import { useStudentData, fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { POLICY } from '../../lib/policy'
import { STAGE_LABELS, EXCEPTION_LABELS, type Application, type Cycle } from '../../lib/types'
import { WEB_EVALUATOR_URL } from '../../lib/supabase'
import StageTrack from '../../components/StageTrack'
import { useAuth } from '../../lib/auth'

const pct = (v: number | null) => (v == null ? '—' : `${v}%`)

export default function StudentHome() {
  const { record, applications, exceptions, cycles, loading, error } = useStudentData()
  const { staff } = useAuth()
  if (loading) return <p className="text-vs-mute">Loading…</p>

  const elig = checkEligibility(record, { applications, exceptions, campus: staff.campus })
  const now = new Date()
  const openCycle = cycles.find(c => c.status === 'open' && new Date(c.apply_until) > now)
  const active = applications.find(a => ['applied', 'test', 'interview', 'pool'].includes(a.stage))
  const cycleOf = (a: Application) => cycles.find(c => c.id === a.cycle_id)

  return (
    <div className="space-y-6">
      {error && <p className="text-rose-300 text-sm">{error}</p>}

      {active && <ActiveApplication app={active} cycle={cycleOf(active)} />}

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Eligibility</h2>
          {elig.eligible ? <span className="pill-ok">Eligible to apply</span> : <span className="pill-bad">Not eligible right now</span>}
          {elig.viaException && <span className="pill-info">Via exception: {EXCEPTION_LABELS[elig.viaException.kind]}</span>}
        </div>
        {record && <p className="text-xs text-vs-mute">Based on your record updated {fmtDate(record.imported_at)}. If something looks wrong, contact the Program Committee.</p>}

        {elig.blockers.length > 0 && (
          <ul className="space-y-1 text-sm">{elig.blockers.map(b => <li key={b} className="text-amber-200">• {b}</li>)}</ul>
        )}

        {elig.checks.length > 0 && (
          <table className="table">
            <thead><tr><th>Rule</th><th>Requirement</th><th>Status</th></tr></thead>
            <tbody>{elig.checks.map(c => (
              <tr key={c.rule}><td className="font-medium">{c.rule}</td><td className="text-vs-mute">{c.detail}</td>
                <td>{c.ok ? <span className="pill-ok">Met</span> : <span className="pill-bad">Not met</span>}</td></tr>
            ))}</tbody>
          </table>
        )}
        {!elig.formOk && !elig.viaException && record && (
          <p className="text-sm text-vs-mute">
            Don't meet the rules above? A recent GSoC, LFX, open-source maintainer role or national hackathon win
            (certificate within {POLICY.exceptionCertMaxAgeMonths} months) lets you skip them once. <Link className="text-vs-accent" to="/exceptions">Submit an exception</Link>.
          </p>
        )}

        <div className="pt-2 border-t border-vs-border">
          {openCycle ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-sm"><span className="font-medium">{openCycle.name}</span> is open. Apply by {fmtDateTime(openCycle.apply_until)}; tests {fmtDateTime(openCycle.test_starts_at)}.</div>
              {elig.eligible
                ? <Link to={`/apply/${openCycle.id}`} className="btn ml-auto">Apply for selection</Link>
                : <button className="btn ml-auto" disabled>Apply for selection</button>}
            </div>
          ) : <p className="text-sm text-vs-mute">No selection cycle is open right now. Cycles run every {POLICY.cycleDays} days.</p>}
        </div>
      </section>

      {cycles.length > 0 && (
        <section className="card">
          <h2 className="text-lg font-semibold mb-3">Eligibility by cycle</h2>
          <div className="overflow-auto">
            <table className="table min-w-[560px]">
              <thead><tr><th>Cycle</th><th>Apply by</th><th>Status</th><th>You</th></tr></thead>
              <tbody>{cycles.map(c => {
                const mine = applications.find(a => a.cycle_id === c.id)
                const isOpen = c.status === 'open' && new Date(c.apply_until) > now
                return (
                  <tr key={c.id}>
                    <td className="font-medium">{c.name}</td>
                    <td>{fmtDateTime(c.apply_until)}</td>
                    <td><span className={isOpen ? 'pill-ok' : 'pill-mute'}>{isOpen ? 'Open' : c.status === 'open' ? 'Applications closed' : c.status}</span></td>
                    <td>{mine ? <span className="pill-info">{STAGE_LABELS[mine.stage]}</span>
                      : !isOpen ? <span className="text-vs-mute text-xs">—</span>
                      : elig.eligible ? <span className="pill-ok">Eligible</span> : <span className="pill-bad">Not eligible</span>}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        </section>
      )}

      {applications.length > 0 && (
        <section className="card">
          <h2 className="text-lg font-semibold mb-3">History</h2>
          <table className="table">
            <thead><tr><th>Cycle</th><th>Applied</th><th>Result</th></tr></thead>
            <tbody>{applications.map(a => (
              <tr key={a.id}><td>{cycleOf(a)?.name ?? '—'}</td><td>{fmtDate(a.created_at)}</td><td>{STAGE_LABELS[a.stage]}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </div>
  )
}

function ActiveApplication({ app, cycle }: { app: Application; cycle?: Cycle }) {
  const tests = testsResult(app)
  const iv = interviewResult(app.interview ?? {})
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Your application</h2>
        <span className="pill-info">{STAGE_LABELS[app.stage]}</span>
        <span className="text-xs text-vs-mute">{cycle?.name}</span>
      </div>
      <StageTrack stage={app.stage} />

      {app.stage === 'applied' && <p className="text-sm text-vs-mute">Your application is in. You'll be moved to the test stage before {fmtDateTime(cycle?.test_starts_at)}.</p>}
      {app.stage === 'test' && (
        <p className="text-sm">
          Your Web Dev and Agentic AI tests run {fmtDateTime(cycle?.test_starts_at)} – {fmtDateTime(cycle?.test_ends_at)} on Mirai Evaluation.
          {WEB_EVALUATOR_URL && <> <a className="text-vs-accent" href={WEB_EVALUATOR_URL} target="_blank" rel="noreferrer">Open Mirai Evaluation →</a></>}
          <span className="block text-xs text-vs-mute mt-1">To pass: at least {POLICY.passPct}% on each test and {POLICY.passPct}% in each DSA section.</span>
        </p>
      )}
      {(app.stage === 'interview' || app.stage === 'pool') && tests !== null && (
        <p className="text-sm text-vs-mute">Tests: Web Dev {pct(app.webdev_score)} (DSA {pct(app.webdev_dsa_score)}) · Agentic AI {pct(app.agentic_score)} (DSA {pct(app.agentic_dsa_score)})</p>
      )}
      {app.stage === 'interview' && iv === null && <p className="text-sm">You passed the tests. The committee will schedule your Web Dev and Agentic AI interviews.</p>}
      {app.stage === 'pool' && (
        <p className="text-sm">You're in the talent pool until <b>{fmtDate(app.pool_until)}</b>. <Link className="text-vs-accent" to="/positions">Browse open positions →</Link></p>
      )}
    </section>
  )
}
