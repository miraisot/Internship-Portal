import { useSearchParams } from 'react-router-dom'

/** List filters kept in the address, so the dashboard can link to a filtered list and Back returns to it. */
export function useUrlFilters() {
  const [params, setParams] = useSearchParams()
  return {
    /** The value if it is one of the allowed keys, else '' */
    pick: <K extends string>(key: string, allowed: Record<K, unknown>): K | '' => {
      const v = params.get(key) ?? ''
      return Object.hasOwn(allowed, v) ? (v as K) : ''
    },
    text: (key: string) => params.get(key) ?? '',
    set: (key: string, value: string) => setParams(p => {
      const n = new URLSearchParams(p)
      if (value) n.set(key, value); else n.delete(key)
      return n
    }, { replace: true }),
  }
}
