// Which dashboard sections show, and in what order. Pure: no React, no storage.
export const SECTIONS = {
  headline: 'Placement summary', cards: 'Key numbers', funnel: 'HR lead progress', stages: 'Lead stage status',
  drives: 'Drive overview', students: 'Students and approvals', candidates: 'Drive candidates', outcomes: 'Candidate outcomes',
  colleges: 'By college', coordinators: 'Leads by coordinator', followups: 'Follow-ups due', upcoming: 'Coming up',
} as const
export type SectionId = keyof typeof SECTIONS
export interface Layout { order: SectionId[]; hidden: SectionId[] }

const ALL = Object.keys(SECTIONS) as SectionId[]
export const defaultLayout = (): Layout => ({ order: [...ALL], hidden: [] })

/** A saved layout made safe: unknown ids dropped, sections added since then put at the end. */
export function readLayout(saved: string | null): Layout {
  try {
    const v = JSON.parse(saved ?? 'null') as Partial<Record<keyof Layout, unknown>> | null
    const ids = (x: unknown) => [...new Set(Array.isArray(x) ? x : [])].filter((i): i is SectionId => (ALL as unknown[]).includes(i))
    const order = ids(v?.order)
    return { order: [...order, ...ALL.filter(i => !order.includes(i))], hidden: ids(v?.hidden) }
  } catch { return defaultLayout() }
}

export function moveSection(l: Layout, id: SectionId, by: -1 | 1): Layout {
  const i = l.order.indexOf(id), j = i + by
  if (i < 0 || j < 0 || j >= l.order.length) return l
  const order = [...l.order]
  ;[order[i], order[j]] = [order[j], order[i]]
  return { ...l, order }
}

export const toggleSection = (l: Layout, id: SectionId): Layout =>
  ({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter(x => x !== id) : [...l.hidden, id] })
