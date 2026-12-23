// Where each drive applicant stands, for the Applicants page. Pure: no Supabase, no React.
import type { Applicant } from './reports.ts'
import type { Round, RoundResult } from './types.ts'

/** Every applicant is in exactly one step, so the counts add up to the total. `r2` = waiting for round 2. */
export type Step = 'applied' | `r${number}` | 'offer' | 'selected' | 'joined' | 'rejected' | 'other'

export function stepLabel(s: Step): string {
  switch (s) {
    case 'applied': return 'No rounds yet'
    case 'offer': return 'Awaiting offer'
    case 'selected': return 'Selected'
    case 'joined': return 'Joined'
    case 'rejected': return 'Rejected'
    case 'other': return 'Withdrawn / closed'
    default: return `Waiting for round ${s.slice(1)}`
  }
}

/** Finds the step of an applicant; index the rounds and results once, then ask per applicant. */
export function stepFinder(rounds: Round[], results: RoundResult[]) {
  const byDrive = new Map<string, Round[]>()
  for (const r of [...rounds].sort((a, b) => a.seq - b.seq)) byDrive.set(r.position_id, [...(byDrive.get(r.position_id) ?? []), r])
  const resultOf = new Map(results.map(x => [`${x.round_id} ${x.email.toLowerCase()}`, x.result]))
  const roundsOf = (a: Applicant) => (byDrive.get(a.position.id) ?? [])
    .map(round => ({ round, result: resultOf.get(`${round.id} ${a.app.email.toLowerCase()}`) ?? ('pending' as const) }))
  const stepOf = (a: Applicant): Step => {
    if (a.outcome !== 'process') return a.outcome
    const rs = roundsOf(a)
    if (!rs.length) return 'applied'
    const next = rs.findIndex(x => x.result === 'pending')
    return next < 0 ? 'offer' : `r${next + 1}`
  }
  return { roundsOf, stepOf }
}

/** Steps in pipeline order with their counts. Rounds appear only when someone is waiting for them. */
export function stepCounts(steps: Step[]): { step: Step; n: number }[] {
  const n = new Map<Step, number>()
  for (const s of steps) n.set(s, (n.get(s) ?? 0) + 1)
  const rounds = [...n.keys()].filter(s => /^r\d+$/.test(s)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
  const order: Step[] = ['applied', ...rounds, 'offer', 'selected', 'joined', 'rejected', 'other']
  return order.map(step => ({ step, n: n.get(step) ?? 0 }))
}
