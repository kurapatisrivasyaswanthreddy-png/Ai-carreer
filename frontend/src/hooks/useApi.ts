import { useCallback, useEffect, useRef, useState } from 'react'
import { api, getErrorMessage } from '../services/api'

interface State<T> {
  data: T | null
  error: string | null
  loading: boolean
}

/** GET a URL and track loading/error state. Pass `null` to skip. */
export function useApi<T>(url: string | null) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: url !== null })
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (url === null) return
    const id = ++seq.current
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const { data } = await api.get<T>(url)
      if (id === seq.current) setState({ data, error: null, loading: false })
    } catch (err) {
      if (id === seq.current) setState({ data: null, error: getErrorMessage(err), loading: false })
    }
  }, [url])

  useEffect(() => {
    // Fetching on URL change is the purpose of this hook; state updates happen after the request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
  }, [load])

  return { ...state, reload: load, setData: (data: T) => setState((s) => ({ ...s, data })) }
}

/** Run a mutation and track pending/error state. */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(
    async (...args: A): Promise<R | undefined> => {
      setPending(true)
      setError(null)
      try {
        return await fn(...args)
      } catch (err) {
        setError(getErrorMessage(err))
        return undefined
      } finally {
        setPending(false)
      }
    },
    [fn],
  )
  return { run, pending, error, setError }
}
