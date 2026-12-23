import type { ReactNode } from 'react'
import type { DriveTone, Snapshot } from '../lib/pipeline'
import { POLICY } from '../lib/policy'

const toneText: Record<DriveTone, string> = {
  ok: 'text-emerald-200', bad: 'text-rose-200', info: 'text-sky-200', warn: 'text-amber-200', mute: 'text-vs-mute',
}

function Tile({ label, children, tone = 'mute', title }: { label: string; children: ReactNode; tone?: DriveTone; title?: string }) {
  return (
    <div className="min-w-0 px-3 py-1.5 rounded border border-vs-border bg-vs-panel/60" title={title}>
      <div className="text-[10px] uppercase tracking-wide text-vs-mute">{label}</div>
      <div className={`text-sm font-medium truncate ${toneText[tone]}`}>{children}</div>
    </div>
  )
}

/**
 * Quick snapshot of one student: eligibility, attendance, CGPA, selection
 * stage, company pipeline and pending approvals. Shown in the student header
 * on every page, and in the admin student snapshot.
 */
export default function SnapshotBar({ s, compact }: { s: Snapshot | null; compact?: boolean }) {
  if (!s) return <div className="text-xs text-vs-mute py-2">Loading your snapshot…</div>
  const att = s.attendance
  const first = s.activeDrives[0]
  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'}`}>
      <Tile label="Eligibility" tone={s.eligible ? 'ok' : 'bad'} title={s.failedRules.join('; ')}>
        {s.eligible ? (s.eligibleFor ? `Eligible · ${s.eligibleFor}` : 'Eligible') : `Not eligible${s.failedRules.length ? ` · ${s.failedRules[0]}` : ''}`}
      </Tile>
      <Tile label="Attendance" tone={att == null ? 'mute' : att >= POLICY.minAttendancePct ? 'ok' : 'bad'}>
        {att == null ? '—' : `${att}%`}
      </Tile>
      <Tile label="CGPA" tone={s.cgpa == null ? 'mute' : s.cgpa >= POLICY.minCgpa ? 'ok' : 'warn'}>{s.cgpa ?? '—'}</Tile>
      <Tile label="Selection cycle" tone={s.cycleStage ? 'info' : 'mute'}>{s.cycleStage ?? 'No active application'}</Tile>
      <Tile label="Hiring pipeline" tone={first ? first.tone : 'mute'}
        title={s.activeDrives.map(d => `${d.position.company}: ${d.where} · ${d.status}`).join('\n')}>
        {first ? `${first.position.company} · ${first.status}${s.activeDrives.length > 1 ? ` (+${s.activeDrives.length - 1})` : ''}` : 'No active drives'}
      </Tile>
      <Tile label="Documents" tone={s.pendingApprovals ? 'warn' : s.resumeApproved ? 'ok' : 'mute'}>
        {s.pendingApprovals ? `${s.pendingApprovals} awaiting approval` : s.resumeApproved ? 'Resume approved' : s.hasResume ? 'Resume not approved' : 'No resume yet'}
      </Tile>
    </div>
  )
}
