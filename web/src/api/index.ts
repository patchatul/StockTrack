import { httpApi } from './httpApi'
import { mockApi } from './mockApi'
export * from './types'

/** True when no backend is configured (VITE_API_URL unset): data stays in this browser. */
export const usingMockData = !import.meta.env.VITE_API_URL

export const api = usingMockData ? mockApi : httpApi
