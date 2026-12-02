import { useEffect } from 'react'

// While active, closing the tab or window, refreshing or going to another site makes the browser
// ask "Leave site?" first. Browsers show their own wording; a page can't change it.
// Not every browser supports this (iPhone Safari ignores it).
export function useLeaveWarning(active) {
  useEffect(() => {
    if (!active) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need this as well
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])
}
