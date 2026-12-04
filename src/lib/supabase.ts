import { createClient } from '@supabase/supabase-js'
import { csvSafe } from './reports'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabaseConfigured = Boolean(url && key)
export const WEB_EVALUATOR_URL = (import.meta.env.VITE_WEB_EVALUATOR_URL as string | undefined) || ''

export const supabase = createClient(
  url || 'https://placeholder.supabase.co',
  key || 'placeholder-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true } },
)

/**
 * Supabase returns at most 1000 rows per request. Pages through a query so
 * admin views with many students get every row.
 *   const rows = await fetchAll<T>((from, to) => supabase.from('t').select('*').range(from, to))
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const size = 1000
  const out: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < size) return out
  }
}

/** Signed URL for a private file in the ip-resumes bucket (1 hour). */
export async function fileUrl(path: string): Promise<string | null> {
  if (!path) return null
  if (/^https?:\/\//.test(path)) return path
  const { data } = await supabase.storage.from('ip-resumes').createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}

/** Student-typed links: only http(s) becomes a link, so a "javascript:" value can't run in an admin's browser. */
export const safeHref = (u: string | null | undefined) => (u && /^https?:\/\//i.test(u) ? u : undefined)

/** Opens a private file in a new tab. */
export async function openFile(path: string) {
  const url = await fileUrl(path)
  if (url) window.open(url, '_blank', 'noopener')
}

/** Downloads rows as a CSV file. Cells that a spreadsheet would run as a formula are quoted (see csvSafe). */
export function downloadCsv(name: string, header: string[], rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: string | number | null | undefined) => {
    const s = csvSafe(v)
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const text = [header, ...rows].map(r => r.map(esc).join(',')).join('\n') + '\n'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  a.download = name; a.click()
}
