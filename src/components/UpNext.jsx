import { Fragment, useId, useLayoutEffect, useRef } from 'react'
import { SUGGEST_MODES, suggestMode, whenLabel, UP_NEXT_MAX } from '../lib/upNext'
import { placeProblem } from '../lib/onCourt'
import { PanelReveal } from './Courts'

// Host: the Up next list (the same one the TV view shows), with a way to start each match on
// a court, set its time & court, or drag it onto a court; and when to suggest matches.
// Matches can be dragged in (the whole card is a drop target, data-upnext) and rows dragged to a
// new place; a match put here by the host has a × to take it back out.
// list: from upNext(). host: { start(id, court), schedule(match, where), drag(e, id, el) | null,
// unqueue(id), moveUp(id, position), moveDown(id, position), onSuggest(mode) }. hidden: folded away with the courts.
export default function UpNextPanel({ t, list, board, words, host, onTv, hidden = false }) {
  const mode = suggestMode(t)
  const suggestId = useId()
  const courts = t.courts || []
  const openCourts = courts.filter((c) => !board.byCourt.has(c))
  const listRef = useRef(null)
  const slide = useRowSlide(listRef, list.map((x) => x.m.id).join(' '))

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
    <section className="upnext-card" aria-label="Up next" data-upnext={hidden ? undefined : ''}>
      <div className="upnext-head">
        <h2>Up next</h2>
        {!hidden && onTv && <span className="upnext-note fade-in">Also on the TV view</span>}
      </div>
      <PanelReveal open={!hidden}>
        {list.length === 0 ? (
          <p className="upnext-empty muted">{empty}</p>
        ) : (
          <ol className="upnext-list" ref={listRef} onPointerDownCapture={() => slide.measure()}>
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
                  className={`upnext-row${suggested ? ' suggested' : ''}${queued ? ' queued' : ''}${host.drag ? ' draggable' : ''}`}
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
                      {suggested && (
                        <>
                          {' · '}
                          <em className="upnext-suggested">Suggested</em>
                        </>
                      )}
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
                  </span>
                  {/* No dragging on a touch screen: move a row up or down one place instead. Both
                      arrows always show (greyed at the ends) so they sit in the same spot on every row. */}
                  {list.length > 1 && (
                    <span className="upnext-order touch-only">
                      <button
                        className="upnext-move"
                        disabled={i === 0}
                        onClick={() => (slide.measure(m.id), host.moveUp(m.id, i))}
                        aria-label={`Move ${m.a} vs ${m.b} up`}
                        title="Move up"
                      >
                        ↑
                      </button>
                      <button
                        className="upnext-move"
                        disabled={i === list.length - 1}
                        onClick={() => (slide.measure(m.id), host.moveDown(m.id, i))}
                        aria-label={`Move ${m.a} vs ${m.b} down`}
                        title="Move down"
                      >
                        ↓
                      </button>
                    </span>
                  )}
                  {/* In the row's top-right corner, like closing a card */}
                  {queued && (
                    <button className="upnext-remove" onClick={() => host.unqueue(m.id)} aria-label={`Take ${m.a} vs ${m.b} out of Up next`} title="Take it out of Up next">
                      ×
                    </button>
                  )}
                </li>
                </Fragment>
              )
            })}
          </ol>
        )}
        {host.drag && <p className="upnext-hint mouse-only">Drag a match here to put it next, or drag the rows to change the order.</p>}
        {/* Not a <label>: that made the whole row open the menu, not just the menu itself */}
        <div className="upnext-setting">
          <span id={suggestId}>Suggest matches</span>
          <select aria-labelledby={suggestId} value={mode} onChange={(e) => host.onSuggest(e.target.value)}>
            {SUGGEST_MODES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </PanelReveal>
    </section>
  )
}

// When the order changes (an arrow, a drag, a match starting or joining), each row slides from
// where it was to its new place rather than jumping. Positions are kept relative to the list, so
// the page scrolling or the panel moving doesn't count as a row moving. measure() takes them
// again just before a change, in case the layout changed since the last render (a resize);
// measure(id) also names the row being moved with an arrow, which lifts above the others as it
// goes, so it's easy to follow which match moved.
function useRowSlide(listRef, order) {
  const where = useRef(new Map())
  const lastOrder = useRef(order)
  const mover = useRef(null)
  const positions = () => {
    const ol = listRef.current
    const out = new Map()
    if (!ol) return out
    const top = ol.getBoundingClientRect().top
    for (const row of ol.querySelectorAll('[data-upnext-row]')) out.set(row.dataset.matchId, row.getBoundingClientRect().top - top)
    return out
  }
  useLayoutEffect(() => {
    const now = positions()
    const moved = order !== lastOrder.current
    lastOrder.current = order
    if (moved && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)'
      for (const row of listRef.current?.querySelectorAll('[data-upnext-row]') || []) {
        const id = row.dataset.matchId
        const from = where.current.get(id)
        const dy = from == null ? 0 : from - now.get(id)
        if (id === mover.current && Math.abs(dy) > 1) {
          // picked up (a little bigger, with the card shadow), carried over the others, set down
          const lift = getComputedStyle(row).getPropertyValue('--shadow').trim() || 'none'
          row.animate(
            [
              { transform: `translateY(${dy}px)`, boxShadow: 'none', zIndex: 2 },
              { transform: `translateY(${dy * 0.6}px) scale(1.035)`, boxShadow: lift, zIndex: 2, offset: 0.3 },
              { transform: 'none', boxShadow: 'none', zIndex: 2 },
            ],
            { duration: 450, easing: ease }
          )
        } else if (Math.abs(dy) > 1) {
          row.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: ease })
        } else if (from == null && where.current.size) {
          // a match that just joined the list fades in
          row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' })
        }
      }
    }
    where.current = now
    if (moved) mover.current = null
  })
  return {
    measure: (id = null) => {
      where.current = positions()
      mover.current = id
    },
  }
}
