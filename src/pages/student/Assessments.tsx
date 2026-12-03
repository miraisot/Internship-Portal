import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useStudentData, fmtDate } from '../../lib/useStudentData'
import type { Assessment, AssessmentScore } from '../../lib/types'

const pct = (m: number | null, max: number) => (m == null || !max ? null : Math.round((m / max) * 1000) / 10)

/** Placement skilling assessment marks, plus selection-test scores from Mirai Evaluation. */
export default function Assessments() {
  const { record, applications, cycles } = useStudentData()
  const [list, setList] = useState<Assessment[] | null>(null)
  const [scores, setScores] = useState<AssessmentScore[]>([])
  useEffect(() => {
    Promise.all([
      supabase.from('ip_assessments').select('*').order('held_on', { ascending: false, nullsFirst: false }),
      supabase.from('ip_assessment_scores').select('*'),
    ]).then(([a, s]) => { setList((a.data as Assessment[]) ?? []); setScores((s.data as AssessmentScore[]) ?? []) })
  }, [])
  if (!list) return <p className="text-vs-mute">Loading…</p>

  const mine = list.filter(a => !a.batch || a.batch === record?.batch)
  const tested = applications.filter(a => a.webdev_score != null || a.agentic_score != null)
  return (
    <div className="space-y-6">
      <section className="card">
        <h1 className="text-lg font-semibold mb-3">Skilling assessments</h1>
        {mine.length === 0 ? <p className="text-sm text-vs-mute">No assessments yet.</p> : (
          <div className="overflow-auto"><table className="table min-w-[560px]">
            <thead><tr><th>Assessment</th><th>Category</th><th>Date</th><th>Marks</th><th>Score</th></tr></thead>
            <tbody>{mine.map(a => {
              const s = scores.find(x => x.assessment_id === a.id)
              const p = pct(s?.marks ?? null, a.max_marks)
              return (
                <tr key={a.id}>
                  <td className="font-medium">{a.name}{s?.remarks && <div className="text-xs text-vs-mute">{s.remarks}</div>}</td>
                  <td>{a.category || '—'}</td><td>{fmtDate(a.held_on)}</td>
                  <td>{s?.marks == null ? <span className="text-vs-mute">Not graded</span> : `${s.marks} / ${a.max_marks}`}</td>
                  <td>{p == null ? '—' : <div className="flex items-center gap-2"><div className="h-2 w-24 rounded bg-vs-panel"><div className={`h-2 rounded ${p >= 60 ? 'bg-emerald-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, p)}%` }} /></div><span>{p}%</span></div>}</td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}
      </section>

      {tested.length > 0 && (
        <section className="card">
          <h2 className="font-semibold mb-3">Selection tests (Mirai Evaluation)</h2>
          <div className="overflow-auto"><table className="table min-w-[560px]">
            <thead><tr><th>Cycle</th><th>Web Dev</th><th>Web Dev DSA</th><th>Agentic AI</th><th>Agentic DSA</th></tr></thead>
            <tbody>{tested.map(a => (
              <tr key={a.id}><td>{cycles.find(c => c.id === a.cycle_id)?.name ?? '—'}</td>
                {[a.webdev_score, a.webdev_dsa_score, a.agentic_score, a.agentic_dsa_score].map((v, i) => <td key={i}>{v == null ? '—' : `${v}%`}</td>)}</tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
    </div>
  )
}
