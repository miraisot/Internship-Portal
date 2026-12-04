import { downloadCsv, supabase } from '../../../lib/supabase'
import { localIso } from '../../../lib/placementData'
import type { Table } from '../../../lib/reports'

/**
 * Records the export in the audit log, then downloads the CSV. If the audit
 * entry can't be written, nothing is downloaded and the error is returned.
 */
export async function exportReport(key: string, title: string, college: string, t: Table): Promise<string | null> {
  const { error } = await supabase.rpc('ip_log_export', {
    p_entity: 'report', p_entity_id: key, p_summary: `${title}: ${t.rows.length} rows · ${college || 'All colleges'}`,
  })
  if (error) return `Could not record the export in the audit log, so nothing was downloaded: ${error.message}`
  downloadCsv(`${key}-${(college || 'all-colleges').replace(/\s+/g, '_')}-${localIso()}.csv`, t.header, t.rows)
  return null
}
