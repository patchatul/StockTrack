import { create } from 'zustand'

/** True while a request is unusually slow: the free backend is probably waking up. */
export const useServer = create<{ waking: boolean }>()(() => ({ waking: false }))

let slow = 0
export function trackSlow<T>(p: Promise<T>, afterMs = 2500): Promise<T> {
  const timer = setTimeout(() => {
    slow += 1
    useServer.setState({ waking: true })
  }, afterMs)
  let counted = false
  const done = () => {
    clearTimeout(timer)
    if (!counted && useServer.getState().waking) {
      counted = true
      slow = Math.max(0, slow - 1)
      if (slow === 0) useServer.setState({ waking: false })
    }
  }
  return p.finally(done)
}
