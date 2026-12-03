import { useState } from 'react'

const OTHER = '__other__'

/**
 * A dropdown of fixed options (plus any values already in use). "Other…"
 * switches to a text box for anything not on the list.
 */
export default function ChoiceField({ value, onChange, options, placeholder = 'Select…' }: {
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  placeholder?: string
}) {
  const known = value === '' || options.includes(value)
  const [custom, setCustom] = useState(!known)
  if (custom) {
    return (
      <div className="flex gap-1">
        <input className="input" autoFocus value={value} placeholder="Type it" onChange={e => onChange(e.target.value)} />
        <button type="button" className="btn-ghost text-xs" title="Back to the list"
          onClick={() => { setCustom(false); if (!options.includes(value)) onChange('') }}>List</button>
      </div>
    )
  }
  return (
    <select className="input" value={value} onChange={e => {
      if (e.target.value === OTHER) { setCustom(true); onChange('') } else onChange(e.target.value)
    }}>
      <option value="">{placeholder}</option>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
      <option value={OTHER}>Other…</option>
    </select>
  )
}
