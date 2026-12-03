import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { itemKey } from '../lib/arrange'

// Moving players and matches in the preview. Two ways, both always available:
// - Mouse: drag an item onto another of the same kind to swap them.
// - Tap or keyboard (phones, Enter/Space): tap one to pick it up, then tap another to swap,
//   or tap it again to put it down. Escape or a tap elsewhere puts it down too.
// Components ask for an item's props with useArrange()?.props(item); null outside the preview.
const ArrangeContext = createContext(null)
export const useArrange = () => useContext(ArrangeContext)

const DRAG_START = 6 // px the mouse has to move before a press becomes a drag
const EDGE = 64 // px from an edge where dragging scrolls

// problem(a, b): why a and b can't swap ('' if they can). onSwap(a, b). describe(item): a name.
// nouns: what each kind is called in messages, e.g. { slot: 'player', match: 'match', gp: 'player' }
// draw: the arrangement being shown; when it changes (undo, reset, redraw…) anything picked up is put down
// notice: { text, n } to show briefly (e.g. "Undid swapping Leon and Adam"); a new n shows it again
export function ArrangeProvider({ problem, onSwap, describe, nouns, draw, notice, children }) {
  const [selected, setSelected] = useState(null) // picked up by tapping
  const [drag, setDrag] = useState(null) // { key, target, blocked } while dragging
  // A short note ("Can't swap: …", "Undid …") shows for a moment, then the usual hint comes back
  const [note, setNote] = useState('')
  const noteTimer = useRef(0)
  const say = (text) => {
    clearTimeout(noteTimer.current)
    setNote(text)
    noteTimer.current = setTimeout(() => setNote(''), 2600)
  }
  useEffect(() => () => clearTimeout(noteTimer.current), [])
  useEffect(() => {
    if (notice?.text) say(notice.text)
  }, [notice?.n])
  const items = useRef(new Map()) // key -> item, for the items on screen
  const live = useRef({}) // latest callbacks, for the window listeners
  live.current = { problem, onSwap, describe, nouns }
  const justDragged = useRef(false)

  const putDown = () => setSelected(null)

  // The draw changed underneath (undo, redo, reset, redraw): what was picked up may have moved
  useEffect(() => putDown(), [draw])

  // Escape, or a tap anywhere that isn't an item, puts down what's picked up
  useEffect(() => {
    if (!selected) return
    const onKey = (e) => e.key === 'Escape' && putDown()
    const onDown = (e) => !e.target.closest?.('[data-arr]') && putDown()
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [selected])

  function tap(item) {
    if (justDragged.current) return // the click that ends a drag
    // With a match picked up, tapping either player of another match means that match
    if (selected?.kind === 'match' && item.kind === 'slot') item = { kind: 'match', index: Math.floor(item.index / 2) }
    const key = itemKey(item)
    if (!selected || selected.kind !== item.kind) {
      setNote('')
      setSelected(item)
      return
    }
    if (itemKey(selected) === key) return putDown()
    const why = live.current.problem(selected, item)
    if (why === 'same') return // e.g. a bye onto another bye: nothing would change
    if (why) return say(`Can't swap: ${why}`)
    live.current.onSwap(selected, item)
    putDown()
  }

  // What the notice says: a short note if there is one, otherwise how to finish a tap-swap
  const hint = selected
    ? `${describe(selected)} picked up. Tap another ${nouns[selected.kind]} to swap, or tap it again to put it down.`
    : ''
  const message = note || hint

  // Mouse dragging. A ghost copy follows the pointer; the item under it lights up.
  function press(e, item) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return // touch: tap to pick up instead
    const source = e.currentTarget
    const start = { x: e.clientX, y: e.clientY }
    let ghost = null
    let tag = null
    let target = null
    let pointer = start
    let frame = 0

    // A match is dropped anywhere on another match; players and spots on another player or spot
    const findTarget = (x, y) => {
      const under = document.elementFromPoint(x, y)
      const el = item.kind === 'match' ? under?.closest('[data-arr-match]') : under?.closest('[data-arr]')
      const other = el && items.current.get(item.kind === 'match' ? el.dataset.arrMatch : el.dataset.arr)
      if (!other || other.kind !== item.kind || itemKey(other) === itemKey(item)) return null
      const why = live.current.problem(item, other)
      return why === 'same' ? null : { item: other, why }
    }

    const scroll = () => {
      // Near an edge: scroll the page, or the bracket sideways
      const { x, y } = pointer
      if (y < EDGE) window.scrollBy(0, -Math.ceil((EDGE - y) / 4))
      else if (y > innerHeight - EDGE) window.scrollBy(0, Math.ceil((y - innerHeight + EDGE) / 4))
      const box = document.elementFromPoint(x, y)?.closest('.bracket')
      if (box) {
        const r = box.getBoundingClientRect()
        if (x < r.left + EDGE) box.scrollLeft -= Math.ceil((r.left + EDGE - x) / 4)
        else if (x > r.right - EDGE) box.scrollLeft += Math.ceil((x - r.right + EDGE) / 4)
      }
      frame = requestAnimationFrame(scroll)
    }

    const move = (ev) => {
      if (ghost && ev.buttons === 0) return end(ev) // released outside the window: drop nothing
      pointer = { x: ev.clientX, y: ev.clientY }
      if (!ghost) {
        if (Math.hypot(pointer.x - start.x, pointer.y - start.y) < DRAG_START) return
        // A whole match is dragged by its handle, but the ghost shows the match
        const shown = item.kind === 'match' ? source.closest('[data-arr-match]') || source : source
        const r = shown.getBoundingClientRect()
        ghost = shown.cloneNode(true)
        ghost.querySelectorAll('.match-time, .arrange-grip').forEach((el) => el.remove())
        ghost.removeAttribute('data-arr')
        ghost.removeAttribute('data-arr-match')
        ghost.classList.remove('arrange-candidate', 'arrange-target', 'arrange-picked', 'timed')
        ghost.classList.add('arrange-ghost')
        ghost.style.width = `${r.width}px`
        // Table rows need their table to look right; show the name instead
        if (source.tagName === 'TR') {
          ghost = document.createElement('div')
          ghost.className = 'arrange-ghost arrange-ghost-row'
          ghost.textContent = live.current.describe(item)
        }
        tag = document.createElement('div')
        tag.className = 'arrange-tag'
        document.body.append(ghost, tag)
        document.body.classList.add('arrange-dragging')
        setSelected(null)
        setNote('')
        frame = requestAnimationFrame(scroll)
      }
      ghost.style.transform = `translate(${pointer.x + 14}px, ${pointer.y - 18}px) rotate(-2deg)`
      target = findTarget(pointer.x, pointer.y)
      const name = live.current.describe(item)
      tag.textContent = !target
        ? `Drop on another ${live.current.nouns[item.kind]} to swap`
        : target.why
          ? `Can't swap: ${target.why}`
          : `⇄ Swap ${name} with ${live.current.describe(target.item)}`
      tag.classList.toggle('blocked', !!target?.why)
      tag.style.transform = `translate(${pointer.x + 18}px, ${pointer.y + ghost.offsetHeight - 6}px)`
      setDrag({ key: itemKey(item), target: target && itemKey(target.item), blocked: !!target?.why })
    }

    const end = (ev) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', end)
      cancelAnimationFrame(frame)
      if (!ghost) return // just a click: tap() handles it
      ghost.remove()
      tag.remove()
      document.body.classList.remove('arrange-dragging')
      setDrag(null)
      if (ev?.type === 'pointerup' && target && !target.why) live.current.onSwap(item, target.item)
      // The click that follows this pointerup isn't a tap
      justDragged.current = true
      setTimeout(() => (justDragged.current = false))
    }
    const escape = (ev) => ev.key === 'Escape' && end(ev)

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', end) // switched to another window mid-drag: drop nothing
  }

  // The state classes for an item: picked up, being dragged, could swap, under the pointer
  function classes(item) {
    const key = itemKey(item)
    const picked = selected && itemKey(selected) === key
    const candidate =
      (selected && selected.kind === item.kind && !picked) ||
      (drag && drag.key !== key && items.current.get(drag.key)?.kind === item.kind)
    return [
      'arrangeable',
      picked && 'arrange-picked',
      drag?.key === key && 'arrange-source',
      candidate && 'arrange-candidate',
      drag?.target === key && (drag.blocked ? 'arrange-blocked' : 'arrange-target'),
    ]
      .filter(Boolean)
      .join(' ')
  }

  // A whole match's box: where a dragged match is dropped, and where its state shows
  const box = (item) => ({ 'data-arr-match': itemKey(item), className: classes(item) })

  // Props for one item: data-arr (found under the pointer), state classes, and handlers
  function props(item, label) {
    const key = itemKey(item)
    items.current.set(key, item)
    return {
      'data-arr': key,
      className: classes(item),
      'aria-pressed': !!(selected && itemKey(selected) === key),
      'aria-label': label,
      onPointerDown: (e) => press(e, item),
      onClick: () => tap(item),
    }
  }

  return <ArrangeContext.Provider value={{ props, box, selected, message, putDown }}>{children}</ArrangeContext.Provider>
}
