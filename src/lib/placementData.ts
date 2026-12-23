import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll } from './supabase'
import type {
  Application, HrLead, LeadLog, Position, PositionApplication, PositionNotes, Round, RoundResult, StudentDocument, StudentRecord,
} from './types'

export interface PlacementData {
  positions: Position[]
  apps: PositionApplication[]
  rounds: Round[]
  results: RoundResult[]
  records: StudentRecord[]
  cycleApps: Pick<Application, 'email' | 'stage' | 'pool_until'>[]
  /** Newest first, any approval status */
  resumes: Pick<StudentDocument, 'email' | 'path' | 'status'>[]
  leads: HrLead[]
  notes: PositionNotes[]
  /** Communication with HR leads; empty until the database update that adds it */
  logs: LeadLog[]
}

/**
 * Everything the placement pages (dashboard, drives, HR call details) read,
 * under the admin's own RLS. Read-only. HR leads and drive notes come from
 * tables added by the latest schema.sql: until it is applied they are empty
 * and newSchemaMissing is true, and the rest still works.
 */
export function usePlacementData() {
  const [d, setD] = useState<PlacementData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [newSchemaMissing, setMissing] = useState(false)

  const reload = useCallback(async () => {
    try {
      const all = <T,>(q: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) => fetchAll<T>(q)
      const [positions, apps, rounds, results, records, cycleApps, resumes] = await Promise.all([
        all<Position>((a, b) => supabase.from('ip_positions').select('*').order('created_at', { ascending: false }).range(a, b)),
        all<PositionApplication>((a, b) => supabase.from('ip_position_applications').select('*').order('created_at').range(a, b)),
        all<Round>((a, b) => supabase.from('ip_rounds').select('*').order('seq').range(a, b)),
        all<RoundResult>((a, b) => supabase.from('ip_round_results').select('*').range(a, b)),
        all<StudentRecord>((a, b) => supabase.from('ip_student_records').select('*').range(a, b)),
        all<PlacementData['cycleApps'][number]>((a, b) => supabase.from('ip_applications').select('email, stage, pool_until').range(a, b)),
        all<PlacementData['resumes'][number]>((a, b) => supabase.from('ip_documents').select('email, path, status').eq('kind', 'resume').order('created_at', { ascending: false }).order('id').range(a, b)),
      ])
      let leads: HrLead[] = [], notes: PositionNotes[] = [], missing = false
      try {
        [leads, notes] = await Promise.all([
          all<HrLead>((a, b) => supabase.from('ip_hr_leads').select('*').order('lead_date', { ascending: false }).range(a, b)),
          all<PositionNotes>((a, b) => supabase.from('ip_position_notes').select('*').range(a, b)),
        ])
      } catch { missing = true }
      let logs: LeadLog[] = []
      try { logs = await all<LeadLog>((a, b) => supabase.from('ip_lead_logs').select('*').order('happened_at', { ascending: false }).order('id').range(a, b)) } catch { /* table not there yet */ }
      setMissing(missing)
      setD({ positions, apps, rounds, results, records, cycleApps, resumes, leads, notes, logs })
      setError(null)
    } catch (e) { setError((e as Error).message) }
  }, [])

  useEffect(() => { reload() }, [reload])

  const campusOf = useMemo(() => new Map((d?.records ?? []).map(r => [r.email.toLowerCase(), r.campus])), [d])
  return { d, error, newSchemaMissing, reload, campusOf }
}

/** yyyy-mm-dd in the browser's own time zone (not UTC). */
export const localIso = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
export const todayIso = () => localIso()
