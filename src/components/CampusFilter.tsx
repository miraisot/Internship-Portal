import { CAMPUSES, type Campus } from '../lib/types'

/** College dropdown for super admins. '' = all colleges. */
export default function CampusFilter({ value, onChange, allLabel = 'All colleges' }: {
  value: Campus | ''; onChange: (v: Campus | '') => void; allLabel?: string
}) {
  return (
    <select className="input max-w-[11rem]" value={value} onChange={e => onChange(e.target.value as Campus | '')}>
      <option value="">{allLabel}</option>
      {CAMPUSES.map(c => <option key={c} value={c}>{c}</option>)}
    </select>
  )
}
