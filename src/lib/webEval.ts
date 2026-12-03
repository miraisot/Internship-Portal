// Bridge to Web-Evaluator. Both apps share one Supabase project. College
// admins are not Web-Evaluator admins, so every call goes through a checked
// database function (see "Web-Evaluator bridge" in supabase/schema.sql):
//   ip_list_projects    -> projects that can be linked as tests
//   ip_push_assignments -> INSERT-ONLY: missing assignments for students at the test stage
//   ip_pull_scores      -> graded results (read-only)
import { supabase } from './supabase'
import type { Cycle, WebEvalProject } from './types'

export async function listWebEvalProjects(): Promise<WebEvalProject[]> {
  const { data, error } = await supabase.rpc('ip_list_projects')
  if (error) throw error
  return (data ?? []) as WebEvalProject[]
}

/** Never changes or deletes existing assignments, drafts, submissions or grades. */
export async function pushAssignments(cycle: Cycle): Promise<{ created: number; skipped: number }> {
  const { data, error } = await supabase.rpc('ip_push_assignments', { p_cycle: cycle.id })
  if (error) throw error
  return data as { created: number; skipped: number }
}

export interface PulledScore { email: string; webdev?: Score; agentic?: Score }
interface Score { pct: number; dsaPct: number | null }
interface Row { email: string; kind: 'webdev' | 'agentic'; total: number; max_total: number; scores: Record<string, number> | null }

/**
 * Overall % = total/max_total. DSA % comes from the evaluation's per-criterion
 * scores when the rubric has a "dsa" key (scores.dsa and scores.dsa_max, or dsa
 * out of 100); otherwise null and the admin enters it by hand.
 */
export async function pullScores(cycle: Cycle): Promise<PulledScore[]> {
  const { data, error } = await supabase.rpc('ip_pull_scores', { p_cycle: cycle.id })
  if (error) throw error
  const out = new Map<string, PulledScore>()
  for (const r of (data ?? []) as Row[]) {
    if (!r.max_total) continue
    const sc = r.scores ?? {}
    const dsa = typeof sc.dsa === 'number'
      ? (typeof sc.dsa_max === 'number' && sc.dsa_max > 0 ? (sc.dsa / sc.dsa_max) * 100 : sc.dsa)
      : null
    const rec = out.get(r.email) ?? { email: r.email }
    rec[r.kind] = { pct: Math.round((Number(r.total) / Number(r.max_total)) * 1000) / 10, dsaPct: dsa == null ? null : Math.round(dsa * 10) / 10 }
    out.set(r.email, rec)
  }
  return [...out.values()]
}
