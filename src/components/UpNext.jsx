import { Fragment, useState } from 'react'
import { SUGGEST_MODES, suggestMode, whenLabel, UP_NEXT_MAX } from '../lib/upNext'
import { placeProblem } from '../lib/onCourt'
import { PanelReveal } from './Courts'

const HIDDEN = 'tennis-bracket-upnext-hidden'

// Host: the Up next list (the same one the TV view shows), with a way to start each match on
// a court, set its time & court, or drag it onto a court; and when to suggest matches.
// Matches can be dragged in (the whole card is a drop target, data-upnext) and rows dragged to a
// new place; a match put here by the host has a × to take it back out.
// list: from upNext(). host: { start(id, court), schedule(match, where), drag(e, id, el) | null,
// unqueue(id), moveUp(id, position), onSuggest(mode) }.
export default function UpNextPanel({ t, list, board, words, host, onTv }) {
  const [hidden, setHidden] = useHiddenPref(HIDDEN)
  const mode = suggestMode(t)
  const courts = t.courts || []
  const openCourts = courts.filter((c) => !board.byCourt.has(c))

  // Open courts another upcoming match is planned for (kept for it if there's a choice)
  const reservedFor = (m) =>
    new Set(
      Object.entries(t.matchCourts || {})
        .filter(([id]) => id !== m.id && !board.byMatch[id] && board.all.get(id) && !board.all.get(id).winner)
        .map(([, court]) => court)
    )

  // The court a match would start on: its planned court if that's free, else an open court,
  // ones nothing else is planned for first
  const target = (m, planned) => {
    const reserved = reservedFor(m)
    const free = [...openCourts].sort((a, b) => reserved.has(a) - reserved.has(b))
    const tryCourts = planned && courts.includes(planned) ? [planned, ...free] : free
    let problem = null
    for (const c of tryCourts) {
      const p = placeProblem(board, m, c, words)
      if (!p) return { court: c }
      problem ??= p
    }
    return { problem: problem || (courts.length ? 'All courts are in use' : null) }
  }

  const empty =
    mode === 'off'
      ? 'Nothing scheduled. Give a match a time or court, or turn on suggestions.'
      : `No matches are ready right now. A match is ready once both its ${words.many} are known and it has no result yet.`

  return (
    <section className={`upnext-card${hidden ? ' collapsed' : ''}`} aria-label="Up next" data-upnext={hidden ? undefined : ''}>
      <div className="upnext-head">
        <h2>Up next</h2>
        {!hidden && onTv && <span className="upnext-note fade-in">Also on the TV view</span>}
        <span className="upnext-head-actions">
          <button className="courts-toggle" aria-expanded={!hidden} onClick={() => setHidden(!hidden)}>
            {hidden ? 'Show' : 'Hide'}
          </button>
        </span>
      </div>
      <PanelReveal open={!hidden}>
          {list.length === 0 ? (
            <p className="upnext-empty muted">{empty}</p>
          ) : (
            <ol className="upnext-list">
              {list.map((x, i) => {
                const { m, court, where, queued, suggested } = x
                const go = courts.length ? target(m, court) : null
                return (
                  <Fragment key={m.id}>
                  {onTv && i === UP_NEXT_MAX && (
                    <li className="upnext-tv-cut" aria-hidden="true">
                      Not on the TV yet
                    </li>
                  )}
                  <li
                    data-upnext-row=""
                    data-match-id={m.id}
                    className={`upnext-row${suggested ? ' suggested' : ''}${host.drag ? ' draggable' : ''}`}
                    title={host.drag ? 'Drag to change the order, or onto a court to start it' : undefined}
                    onPointerDown={host.drag ? (e) => !e.target.closest('button') && host.drag(e, m.id, e.currentTarget.querySelector('.upnext-match')) : undefined}
                  >
                    <span className="upnext-when">{whenLabel(x, i)}</span>
                    <span className="upnext-match">
                      <b>
                        {m.a} <span className="muted">vs</span> {m.b}
                      </b>
                      <small>
                        {where}
                        {court && ` · 📍 ${court}`}
                        {suggested && ' · Suggested'}
                      </small>
                    </span>
                    <span className="upnext-actions">
                      {go?.court && (
                        <button className="start-court" onClick={() => host.start(m.id, go.court)} title={`Put this match on ${go.court} now`}>
                          <i aria-hidden="true" />
                          Start on {go.court}
                        </button>
                      )}
                      {go?.problem && <small className="busy">{go.problem}</small>}
                      <button className="text-button" onClick={() => host.schedule(m, where)}>
                        {courts.length ? 'Time & court' : 'Time'}
                      </button>
                      <span className="upnext-order">
                      {i > 0 && (
                        // no dragging on a touch screen: move a row up one place instead
                        <button className="upnext-up touch-only" onClick={() => host.moveUp(m.id, i)} aria-label={`Move ${m.a} vs ${m.b} up`} title="Move up">
                          ↑
                        </button>
                      )}
                      {queued && (
                        <button className="upnext-remove" onClick={() => host.unqueue(m.id)} aria-label={`Take ${m.a} vs ${m.b} out of Up next`} title="Take it out of Up next">
                          ×
                        </button>
                      )}
                      </span>
                    </span>
                  </li>
                  </Fragment>
                )
              })}
            </ol>
          )}
          {host.drag && <p className="upnext-hint mouse-only">Drag a match here to put it next, or drag the rows to change the order.</p>}
          <label className="upnext-setting">
            Suggest matches
            <select value={mode} onChange={(e) => host.onSuggest(e.target.value)}>
              {SUGGEST_MODES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
      </PanelReveal>
    </section>
  )
}

// A show/hide choice remembered on this device
function useHiddenPref(key) {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(key) === '1'
    } catch {
      return false
    }
  })
  const set = (value) => {
    setHidden(value)
    try {
      localStorage.setItem(key, value ? '1' : '0')
    } catch {
      // storage blocked: lasts for this visit
    }
  }
  return [hidden, set]
}
