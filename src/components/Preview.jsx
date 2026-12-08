import { useEffect, useMemo, useRef, useState } from 'react'
import Tournament from './Tournament'
import { ArrangeProvider, useArrange } from './Arrange'
import { BYE } from '../lib/bracket'
import { drawKey, drawTournament, newSeed, sameDraw, withSetup } from '../lib/draw'
import { swap, swapProblem } from '../lib/arrange'
import { withSchedule } from '../lib/courts'
import { useHistory, useUndoKeys } from '../lib/history'
import { entrantWords } from '../lib/entrants'

// The setup page's preview: the draw as it will be generated. The host can swap players (and
// whole first-round matches in a knockout), schedule matches, undo / redo / reset, then generate.
//
// Saved with the setup as state.draft = { key, seed, t, original }:
//   key: the setup the draw was made from (players, seeding, format, group size; see drawKey)
//   seed: for shuffling, so typing names doesn't reshuffle everything each time
//   t: the draw as arranged; original: as first drawn (for Reset)
// Until the host moves something, the draw follows the setup as it changes. After that, a
// change to the players or format asks before redrawing, so an arrangement is never lost by accident.
export default function Preview({ state, update, names, onGenerate }) {
  const key = drawKey(state, names)
  const draft = state.draft
  const arranged = !!draft && !sameDraw(draft.t, draft.original)
  const redraw = !draft || (draft.key !== key && !arranged)
  // A fresh draw when there's none yet, or the setup changed and nothing has been arranged
  const fresh = useMemo(() => {
    if (!redraw) return null
    const seed = draft?.seed ?? newSeed()
    const t = drawTournament(state, names, seed)
    return { key, seed, t, original: t }
  }, [redraw, key]) // key covers everything the draw depends on
  useEffect(() => {
    if (fresh) update({ draft: fresh })
  }, [fresh])
  const current = fresh || draft
  const stale = !fresh && draft.key !== key // arranged, then the players or format changed

  const setDraw = (t) => update((s) => (s.draft ? { draft: { ...s.draft, t } } : {}))
  const steps = useHistory(current.t, setDraw, 'tennis-bracket-draft-history')
  // The preview doesn't scroll to what an undo changed, so a short notice says what it did
  const [notice, setNotice] = useState(null)
  const tell = (text) => setNotice({ text, n: Date.now() })
  const history = {
    ...steps,
    undo: () => steps.undoLabel && (steps.undo(), tell(`Undid ${steps.undoLabel}`)),
    redo: () => steps.redoLabel && (steps.redo(), tell(`Redid ${steps.redoLabel}`)),
  }
  useUndoKeys(history.undo, history.redo)

  const t = current.t
  const shown = withSetup(t, state)
  const w = entrantWords(state.entrants)
  const groups = t.format === 'groups'
  const groupWord = t.advance === 'all' ? 'pool' : 'group'

  const name = (p) => (p === BYE ? 'Bye' : p)
  const describe = (item) =>
    item.kind === 'match' ? `${name(t.slots[item.index * 2])} vs ${name(t.slots[item.index * 2 + 1])}` : item.kind === 'gp' ? item.name : name(t.slots[item.index])

  function onSwap(a, b) {
    const label = a.kind === 'match' ? `moving ${describe(a)}` : `swapping ${describe(a)} and ${describe(b)}`
    history.change(swap(t, a, b), label)
  }
  const onTime = (matchId, value) =>
    history.change(withSchedule(t, matchId, value), shown.courts.length ? 'time & court' : 'match time')

  // New random order (shuffle mode). Same id as before, so it can be undone.
  function reshuffle() {
    const seed = newSeed()
    const next = { ...drawTournament(state, names, seed), created: t.created }
    update((s) => ({ draft: { ...s.draft, key, seed, original: next } }))
    history.change(next, 'reshuffle')
    tell('Reshuffled: a new random draw')
  }
  const reset = () => {
    history.change(current.original, 'reset')
    tell('Reset to the original draw')
  }
  const redrawNow = () => {
    const fresh = drawTournament(state, names, current.seed)
    update({ draft: { key, seed: current.seed, t: fresh, original: fresh } })
  }

  const count = names.length
  const courts = shown.courts.length
  const summary = [
    `${count} ${count === 1 ? w.one : w.many}`,
    groups && `${t.groups.length} ${t.advance === 'all' ? (t.groups.length === 1 ? 'pool' : 'pools') : t.groups.length === 1 ? 'group' : 'groups'}`,
    shown.flights && `${shown.flights} playoff brackets`,
    courts && `${courts} ${courts === 1 ? 'court' : 'courts'}`,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <section className="card preview" id="preview" aria-labelledby="preview-title">
      <ArrangeProvider
        problem={(a, b) => swapProblem(t, a, b)}
        onSwap={onSwap}
        describe={describe}
        nouns={{ slot: w.one, match: 'match', gp: w.one }}
        draw={t}
        notice={notice}
      >
        <div className="preview-head">
          <h2 id="preview-title">Preview</h2>
          <div className="preview-tools">
            <ToolButton icon={<UndoIcon />} label="Undo" tip={history.undoLabel && `Undo ${history.undoLabel}`} onClick={history.undo} />
            <ToolButton icon={<RedoIcon />} label="Redo" tip={history.redoLabel && `Redo ${history.redoLabel}`} onClick={history.redo} />
            {state.mode === 'shuffle' && (
              <ToolButton icon={<ShuffleIcon />} label="Reshuffle" tip="Draw a new random order" onClick={reshuffle} />
            )}
            <ToolButton
              icon={<ResetIcon />}
              label="Reset"
              tip={arranged && 'Put everyone back where the draw placed them, and clear times set here'}
              onClick={reset}
            />
          </div>
          <p className="preview-help muted">
            {/* Mouse: drag. Phones: tap one, then another. */}
            <span className="wide-only">
              {groups
                ? `Drag a ${w.one} onto another to swap them, within a ${groupWord} or between ${groupWord}s.`
                : `Drag a ${w.one} onto another to swap them, or move a whole match by its handle ⠿.`}{' '}
              You can also click one, then another.
            </span>
            <span className="narrow-only">
              {groups
                ? `Tap a ${w.one}, then another, to swap them (within a ${groupWord} or between ${groupWord}s).`
                : `Tap a ${w.one}, then another, to swap them. Tap a match's handle ⠿, then another match, to move it.`}
            </span>{' '}
            Tap “+ Time” to schedule a match.
          </p>
        </div>

        {stale && (
          <div className="notice-bar preview-stale" role="status">
            <span>
              Your {w.many} or format changed after you arranged this draw. Redraw to include the changes (your
              arrangement will be replaced), or change the setup back to keep it.
            </span>
            <button className="primary" onClick={redrawNow}>
              Redraw
            </button>
          </div>
        )}

        <Status />

        <div className={`preview-draw${stale ? ' is-stale' : ''}`} inert={stale}>
          {/* A new format starts on its first tab (Group Stage, or the draw) */}
          <Tournament key={t.format || 'knockout'} t={shown} preview onTime={onTime} />
        </div>

        <div className="preview-foot">
          <span className="muted">{summary}</span>
          <button className="primary big" disabled={stale} onClick={() => onGenerate(shown)}>
            Generate bracket
          </button>
        </div>
      </ArrangeProvider>
    </section>
  )
}

// What's picked up, or why a swap can't happen: a notice floating at the bottom of the screen,
// so the draw never moves when it comes and goes (read out by screen readers too)
function Status() {
  const { message } = useArrange()
  const last = useRef('') // keep the words while the notice fades out
  if (message) last.current = message
  const text = message || last.current
  return (
    <p
      className={`preview-status${message ? ' on' : ''}${text.startsWith("Can't") ? ' blocked' : ''}`}
      role="status"
      aria-live="polite"
    >
      {message}
      <span aria-hidden="true">{message ? '' : text}</span>
    </p>
  )
}

function ToolButton({ icon, label, tip, onClick }) {
  return (
    <button className="preview-tool" onClick={onClick} disabled={!tip} title={tip || `Nothing to ${label.toLowerCase()}`}>
      {icon}
      <span className="preview-tool-label">{label}</span>
    </button>
  )
}

// Line icons, drawn like the pencil and download icons
const Icon = ({ d }) => (
  <svg className="preview-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
)
const UndoIcon = () => <Icon d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
const RedoIcon = () => <Icon d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
const ResetIcon = () => <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" />
const ShuffleIcon = () => <Icon d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
