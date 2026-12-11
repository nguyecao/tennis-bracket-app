import { useCallback } from 'react'

// What opened each pop-up: remembered the first time only, as React runs the ref twice while
// developing (the second time, focus is already inside the pop-up)
const openers = new WeakMap()

// Closing animations for pop-ups and menus. The parent removes them straight away (Cancel, Save,
// Escape, picking an option...), so when one leaves the page a copy of it stays for a moment and
// plays its closing animation (the .closing styles in App.css), then goes. The copy can't be
// clicked or read by screen readers.
//
// useExit(ref, { modal }) returns a ref to put on the element; ref (optional) is still filled in.
// modal: it's a <dialog> opened with showModal(). Focus then goes back to whatever opened it.
export function useExit(ref = null, { modal = false } = {}) {
  return useCallback(
    (node) => {
      if (ref) ref.current = node
      if (!node) return
      if (modal && !openers.has(node)) openers.set(node, document.activeElement) // before the dialog takes focus
      return () => {
        if (ref) ref.current = null
        const parent = node.parentNode
        const next = node.nextSibling
        // Wait for React to finish: if the element is still there it wasn't closed (React runs
        // this twice while developing), and if its parent went too there's nowhere to show it
        queueMicrotask(() => {
          if (node.isConnected) return
          const restore = () => {
            const lost = !document.activeElement || document.activeElement === document.body
            const opener = openers.get(node)
            if (lost && opener?.isConnected) opener.focus({ preventScroll: true })
          }
          if (!parent?.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return restore()
          // Another pop-up opened in its place: switch straight to it
          if (modal && document.querySelector('dialog:modal')) return
          play(node, parent, next, modal).then(restore)
        })
      }
    },
    [ref, modal]
  )
}

function play(node, parent, next, modal) {
  const ghost = node.cloneNode(true)
  // A copy keeps what its boxes started with, so copy what's in them now
  const from = node.querySelectorAll('input, textarea, select')
  ghost.querySelectorAll('input, textarea, select').forEach((box, i) => {
    box.value = from[i].value
    box.checked = from[i].checked
  })
  for (const el of [ghost, ...ghost.querySelectorAll('[id]')]) el.removeAttribute('id')
  ghost.classList.add('closing')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.inert = true
  if (modal) ghost.removeAttribute('open') // showModal() refuses a dialog that's already open
  parent.insertBefore(ghost, next?.parentNode === parent ? next : null)
  if (modal) ghost.showModal()
  const done = Promise.all(ghost.getAnimations().map((a) => a.finished)).catch(() => {})
  const timeout = new Promise((resolve) => setTimeout(resolve, 600)) // in case an animation never ends
  return Promise.race([done, timeout]).then(() => ghost.remove())
}
