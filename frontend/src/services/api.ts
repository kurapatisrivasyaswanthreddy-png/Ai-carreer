import axios, { AxiosError } from 'axios'

const TOKEN_KEY = 'aicip.access_token'

export const tokenStore = {
  get: (): string | null => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000/api'

export const api = axios.create({
  baseURL: API_BASE_URL,
  // AI workflows (embeddings, multi-agent validation) can take a while on CPU.
  timeout: 120000,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    const url = error.config?.url ?? ''
    if (error.response?.status === 401 && tokenStore.get() && !url.includes('/auth/login') && !url.includes('/auth/logout')) {
      tokenStore.clear()
      window.dispatchEvent(new Event('aicip:session-expired'))
    }
    return Promise.reject(error)
  },
)

/** Turn an Axios/FastAPI error into a single human-readable message. */
export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (error instanceof AxiosError) {
    if (!error.response) return 'Cannot reach the server. Check that the backend is running.'
    const detail = (error.response.data as { detail?: unknown } | undefined)?.detail
    if (typeof detail === 'string') return detail
    if (detail && typeof detail === 'object' && 'message' in detail && typeof (detail as { message: unknown }).message === 'string') {
      return (detail as { message: string }).message
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string; loc?: unknown[] }
      if (first?.msg) {
        const field = Array.isArray(first.loc) ? first.loc[first.loc.length - 1] : undefined
        const msg = first.msg.replace(/^Value error, /, '')
        return typeof field === 'string' && !['body', 'query'].includes(field) ? `${field.replace(/_/g, ' ')}: ${msg}` : msg
      }
    }
    // No JSON body from an API route means the request never reached the backend (e.g. static hosting only).
    if ([404, 405, 502, 503, 504].includes(error.response.status) && detail === undefined) {
      return 'The backend server is not reachable right now, so sign-in and AI features are unavailable. Please try again later.'
    }
    if (error.response.status === 403) return 'You do not have permission to do this.'
    if (error.response.status === 404) return 'Not found.'
  }
  return fallback
}

/** Download a protected file (e.g. offer PDF) with the bearer token and open it. */
export async function openProtectedFile(path: string, filename: string): Promise<void> {
  const res = await api.get(path, { responseType: 'blob' })
  const url = URL.createObjectURL(res.data as Blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
