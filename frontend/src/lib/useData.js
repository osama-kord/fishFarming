import { useCallback, useEffect, useState } from 'react'
import { bootstrap } from './api'

// One loading state for every screen: data, a readable error, and a retry.
// A dead session drops back to the login screen instead of hanging on "بيتحمّل…".
export function useData() {
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => {
    setError(null)
    bootstrap()
      .then((x) => setD(x))
      .catch((e) => setError(e?.message || 'مش قادر أجيب بيانات المزرعة'))
  }, [])
  useEffect(() => { load() }, [load])
  return { d, error, reload: load, setD }
}
