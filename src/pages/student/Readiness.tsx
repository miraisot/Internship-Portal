import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/useStudentData'
import { READINESS_LABELS, type ReadinessPost } from '../../lib/types'

/** Courses, eligibility criteria and announcements from the placement cell. */
export default function Readiness() {
  const [posts, setPosts] = useState<ReadinessPost[] | null>(null)
  const [kind, setKind] = useState<ReadinessPost['kind'] | ''>('')
  useEffect(() => {
    supabase.from('ip_readiness_posts').select('*').order('created_at', { ascending: false })
      .then(({ data }) => setPosts((data as ReadinessPost[]) ?? []))
  }, [])
  if (!posts) return <p className="text-vs-mute">Loading…</p>
  const shown = posts.filter(p => !kind || p.kind === kind)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold">Placement readiness</h1>
        <select className="input max-w-[14rem] ml-auto" value={kind} onChange={e => setKind(e.target.value as typeof kind)}>
          <option value="">Everything</option>
          {Object.entries(READINESS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {shown.length === 0 && <p className="text-sm text-vs-mute">Nothing posted yet.</p>}
      {shown.map(p => <PostCard key={p.id} p={p} />)}
    </div>
  )
}

export function PostCard({ p, actions }: { p: ReadinessPost; actions?: React.ReactNode }) {
  return (
    <article className="card space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={p.kind === 'course' ? 'pill-info' : p.kind === 'criteria' ? 'pill-warn' : 'pill-mute'}>{READINESS_LABELS[p.kind]}</span>
        <h2 className="font-semibold">{p.title}</h2>
        <span className="text-xs text-vs-mute ml-auto">{fmtDate(p.created_at)}</span>
        {actions}
      </div>
      {p.body && <p className="text-sm whitespace-pre-line">{p.body}</p>}
      {p.link && <a className="text-sm text-vs-accent break-all" href={p.link} target="_blank" rel="noreferrer">{p.link}</a>}
    </article>
  )
}
