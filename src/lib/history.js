import { useEffect, useRef, useState } from 'react'

// Undo / redo for the host's changes to the tournament (winners, scores, tie order, times and
// courts, name, date, info, Clear results). Each step keeps the tournament as it was before the
// change, plus a few words for the button's tooltip ("Taylor Fritz's win").
// Kept for this browser tab only (sessionStorage), so a refresh keeps it; a new tournament
// starts a fresh history.
const DEFAULT_KEY = 'tennis-bracket-history'
const MAX = 50

function load(created, key) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key))
    if (saved?.created === created && Array.isArray(saved.past) && Array.isArray(saved.future)) return saved
  } catch {
    // nothing saved, or storage blocked
  }
  return { created, past: [], future: [] }
}

// tournament: the current one. setTournament(t): saves it (and sends it to viewers).
// key: where it's kept (the setup preview keeps its own history).
// Returns { change(next, label), undo(), redo(), undoLabel, redoLabel }.
export function useHistory(tournament, setTournament, key = DEFAULT_KEY) {
  const created = tournament?.created ?? null
  const [h, setH] = useState(() => load(created, key))

  // A different tournament (new one, or another tab started one): fresh history
  const history = h.created === created ? h : { created, past: [], future: [] }

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(history))
    } catch {
      // storage full or blocked: undo still works until the page is closed
    }
  }, [history, key])

  // Always act on the latest tournament, even from a keyboard shortcut set up earlier
  const latest = useRef(tournament)
  latest.current = tournament

  function change(next, label) {
    const before = latest.current
    if (!before || next === before) return setTournament(next)
    setH({ created, past: [...history.past, { t: before, label }].slice(-MAX), future: [] })
    setTournament(next)
  }

  function undo() {
    const step = history.past.at(-1)
    if (!step) return
    setH({ created, past: history.past.slice(0, -1), future: [...history.future, { t: latest.current, label: step.label }] })
    setTournament(step.t)
  }

  function redo() {
    const step = history.future.at(-1)
    if (!step) return
    setH({ created, past: [...history.past, { t: latest.current, label: step.label }], future: history.future.slice(0, -1) })
    setTournament(step.t)
  }

  return {
    change,
    undo,
    redo,
    undoLabel: history.past.at(-1)?.label ?? null,
    redoLabel: history.future.at(-1)?.label ?? null,
  }
}

// Ctrl+Z / ⌘Z to undo, Ctrl+Shift+Z / ⌘⇧Z / Ctrl+Y to redo. Left alone while typing in a box
// or while a popup is open, so text fields keep their own undo.
export function useUndoKeys(undo, redo, enabled = true) {
  const actions = useRef({ undo, redo })
  actions.current = { undo, redo }
  useEffect(() => {
    if (!enabled) return
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const t = e.target
      if (t.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('dialog[open]')) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) actions.current.undo()
      else if ((key === 'z' && e.shiftKey) || key === 'y') actions.current.redo()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [enabled])
}
