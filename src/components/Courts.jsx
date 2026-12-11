import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Modal from './Modal'
import { useExit } from './useExit'
import { MAX_COURTS, MAX_COURT_NAME, nextCourtName } from '../lib/courts'
import { courtListProblem, elapsed, placeProblem, shortNames } from '../lib/onCourt'
import { formatTime } from '../lib/times'
import { whenLabel } from '../lib/upNext'
import { BYE } from '../lib/bracket'

// The Courts panel above the draw: every court, and the match on it right now.
// board: courtBoard() (what's on each court). places: matchPlaces() (where each match sits).
// now: the time on the host's clock (for "Live · 18 min").
// host (host only): { onOpen(court), onEdit(), dragFrom(e, court) }. Viewers get onShow(matchId).
// hidden: folded away with Up next (the one Hide button is on the panels' card, in Tournament).
// still (TV view): nothing to click, no Edit
export function CourtsPanel({ t, board, places, followed, seedFor, now, hidden = false, host, onShow, still = false }) {
  const courts = t.courts || []
  const inUse = board.byCourt.size
  const count = !courts.length
    ? 'None yet'
    : inUse
      ? `${inUse} of ${courts.length} in use`
      : courts.length === 1
        ? 'Open'
        : `All ${courts.length} open`

  // The next match planned for each open court: the earliest timed one, else the first
  const next = new Map()
  for (const [id, court] of Object.entries(t.matchCourts || {})) {
    if (board.byCourt.has(court) || board.byMatch[id] || !places.has(id)) continue
    const m = board.all.get(id)
    if (!m || m.winner || m.a === BYE || m.b === BYE) continue
    const time = t.times?.[id] || '99:99'
    const best = next.get(court)
    if (!best || time < best.time) next.set(court, { m, time })
  }

  return (
    <section className="courts-card" aria-label="Courts">
      <div className="courts-head">
        <h2>Courts</h2>
        <span className="courts-count">
          {inUse > 0 && <i className="live-dot" aria-hidden="true" />}
          {count}
        </span>
        {host && !still && !hidden && courts.length > 0 && (
          <span className="courts-actions fade-in">
            <button className="courts-toggle" onClick={host.onEdit}>
              Edit
            </button>
          </span>
        )}
      </div>
      <PanelReveal open={!hidden}>
        <div className="courts-grid">
          {courts.map((court) => {
            const on = board.byCourt.get(court)
            const planned = next.get(court)
            return (
              <Court
                key={court}
                court={court}
                on={on}
                where={on && places.get(on.match.id)}
                planned={planned?.m}
                plannedWhere={planned && places.get(planned.m.id)}
                followed={followed}
                seedFor={seedFor}
                now={now}
                host={host}
                onShow={still ? null : onShow}
              />
            )
          })}
          {/* No courts yet (host): the outline of one, with a + to add courts */}
          {!courts.length && host && !still && (
            <button className="ct ct-add" onClick={host.onEdit} aria-label="Add courts" title="Add courts, to show everyone which matches are being played where">
              <span className="ct-head">
                <b>Add a court</b>
              </span>
              <span className="ct-surface ct-outline" aria-hidden="true">
                <span className="l l-outer" />
                <span className="l l-service" />
                <span className="l l-center" />
                <span className="net" />
                <span className="ct-plus" />
              </span>
            </button>
          )}
        </div>
      </PanelReveal>
    </section>
  )
}

// A panel's body that slides open and closed, so whatever is below glides along with it.
// It stays in the page while closed (0 tall, and inert: nothing in it can be clicked or focused).
// Clipped only while closed or sliding, so a court's glow isn't cut off once it's open.
export function PanelReveal({ open, children }) {
  const [moving, setMoving] = useState(false)
  const first = useRef(true)
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setMoving(true)
    const timer = setTimeout(() => setMoving(false), 350) // a little past the 0.3 s slide
    return () => clearTimeout(timer)
  }, [open])
  return (
    <div className={`panel-reveal${open ? ' open' : ''}${moving ? ' moving' : ''}`} inert={!open}>
      <div>{children}</div>
    </div>
  )
}

function Court({ court, on, where, planned, plannedWhere, followed, seedFor, now, host, onShow }) {
  const m = on?.match
  const time = m && elapsed(on.since, now)
  // Surnames fit on a court; if both players share one, use their full names
  const short = m && shortNames(m.a, m.b)
  const label = m
    ? `${court}: ${m.a} vs ${m.b}, ${where || 'live'}${time ? `, on for ${time}` : ''}`
    : `${court}: open${planned ? `, next ${planned.a && planned.b ? `${planned.a} vs ${planned.b}` : plannedWhere}` : ''}`
  // Host: open the court's menu (or drag its match to another court). Viewer: show the match.
  const click = host ? () => host.onOpen(court) : m && onShow ? () => onShow(m.id) : null
  const Tag = click ? 'button' : 'div'

  return (
    <Tag
      className={`ct ${m ? 'live' : 'open'}`}
      data-court={court}
      onClick={click || undefined}
      onPointerDown={host && m ? (e) => host.dragFrom(e, court) : undefined}
      aria-label={label}
      title={click ? (host ? (m ? 'Move this match or take it off' : 'Put a match on this court') : 'Show this match') : undefined}
    >
      <span className="ct-head">
        <b>{court}</b>
        <span className="ct-status">
          {m ? (
            <>
              <i aria-hidden="true" />
              Live{time ? ` · ${time}` : ''}
            </>
          ) : (
            'Open'
          )}
        </span>
      </span>
      <span className="ct-surface" aria-hidden="true">
        <span className="l l-outer" />
        <span className="l l-singles" />
        <span className="l l-service" />
        <span className="l l-center" />
        <span className="net" />
        {m && (
          // A rally: the ball crosses the net and bounces on each side. Each court starts at
          // its own point in the rally, so the courts don't all move in step.
          <span className="ct-rally" style={{ '--rally-delay': `${-rallyOffset(court)}ms` }}>
            <span className="ct-shadow" />
            <span className="ct-ball" />
          </span>
        )}
        {m ? (
          [m.a, m.b].map((p, k) => (
            <span key={k} className={`ct-side ${k ? 'b' : 'a'}${followed.has(p) ? ' starred' : ''}`}>
              <span>
                {seedFor(m, p) && <b className="sd">{seedFor(m, p)}</b>}
                {followed.has(p) && '★ '}
                {short[k]}
              </span>
            </span>
          ))
        ) : (
          <span className="ct-empty">
            <span>
              {host ? (
                <>
                  <span className="mouse-only">Drop a match</span>
                  <span className="touch-only">Tap to add</span>
                </>
              ) : (
                'Open'
              )}
            </span>
          </span>
        )}
      </span>
      <span className="ct-foot">
        {m ? (
          <>
            <span>{where}</span>
            {m.score?.length > 0 && <b>{m.score.map(([a, b]) => `${a}-${b}`).join(' ')}</b>}
          </>
        ) : planned ? (
          // players not known yet (e.g. a semifinal): say which match instead
          <span>Next: {planned.a && planned.b ? shortNames(planned.a, planned.b).join(' v ') : plannedWhere}</span>
        ) : (
          <span>&nbsp;</span>
        )}
      </span>
    </Tag>
  )
}

// Where in the rally (ms into its 2.6 s loop) a court's ball starts, from the court's name
const RALLY_MS = 2600
function rallyOffset(court) {
  let h = 0
  for (const ch of court) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % RALLY_MS
}

// Courts and Up next are open or hidden (one button for both), remembered on this device.
// Same key as when only the courts could be hidden, so that choice carries over.
const HIDDEN = 'tennis-bracket-courts-hidden'
export function usePanelsHidden() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDDEN) === '1'
    } catch {
      return false
    }
  })
  const set = (value) => {
    setHidden(value)
    try {
      localStorage.setItem(HIDDEN, value ? '1' : '0')
    } catch {
      // storage blocked: lasts for this visit
    }
  }
  return [hidden, set]
}

// The current time, updated every few seconds while running (for match timers). skew: how far
// this device's clock is ahead of the host's, so everyone sees the same number of minutes.
export function useNow(skew = 0, running = true, every = 10000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(timer)
  }, [running, every])
  return (running ? now : Date.now()) - skew
}

// Host: one court's menu. Open court: pick a match to put on it. Court in use: move its
// match to another court, or take it off.
// ready: the matches that can go on a court, in order: [{ m, where }]
export function CourtSheet({ court, t, board, ready, places, words, now, onPlace, onMove, onOff, onClose }) {
  const on = board.byCourt.get(court)
  const m = on?.match
  const time = m && elapsed(on.since, now)
  const courts = t.courts || []

  if (m) {
    const others = courts.filter((c) => c !== court)
    return (
      <Modal title={court} onClose={onClose} className="court-sheet">
        <p className="sheet-match">
          <strong>{m.a}</strong> vs <strong>{m.b}</strong>
          <span className="muted">
            {' '}
            · {places.get(m.id)} · <span className="sheet-live">Live{time ? ` for ${time}` : ''}</span>
          </span>
        </p>
        {others.length > 0 && (
          <>
            <h3 className="sheet-label">Move to</h3>
            <div className="sheet-options">
              {others.map((c) => {
                const there = board.byCourt.get(c)?.match
                return (
                  <button key={c} className="sheet-opt" disabled={!!there} onClick={() => onMove(m.id, c)}>
                    <span className="mini-court" aria-hidden="true" />
                    <span className="opt-name">{c}</span>
                    <small className={there ? 'busy' : 'free'}>
                      {there ? `In use · ${shortNames(there.a, there.b).join(' vs ')}` : 'Open'}
                    </small>
                  </button>
                )
              })}
            </div>
          </>
        )}
        <p className="muted sheet-hint">
          The match comes off the court by itself when you enter its result.
        </p>
        <button className="text-button sheet-off" onClick={() => onOff(m.id)}>
          Take off court
        </button>
      </Modal>
    )
  }

  // Matches planned for this court first, then by time, then in order of play (see upNext.js)
  const order = [...ready].sort((x, y) => {
    const here = (r) => (t.matchCourts?.[r.m.id] === court ? 0 : 1)
    const time = (r) => t.times?.[r.m.id] || '99:99'
    return here(x) - here(y) || time(x).localeCompare(time(y)) || x.i - y.i
  })
  return (
    <Modal title={court} onClose={onClose} className="court-sheet">
      <p className="sheet-match muted">Pick a match to put on {court}.</p>
      {order.length === 0 ? (
        <p className="sheet-empty">
          No matches are ready right now. A match is ready once both its {words.many} are known and it has no result yet.
        </p>
      ) : (
        <div className="sheet-options scroll">
          {order.map(({ m }) => {
            const problem = placeProblem(board, m, court, words)
            const planned = t.matchCourts?.[m.id]
            const time = t.times?.[m.id]
            return (
              <button key={m.id} className={`sheet-opt match-opt${planned === court ? ' planned' : ''}`} disabled={!!problem} onClick={() => onPlace(m.id, court)}>
                <span className="opt-name">
                  {m.a} <span className="muted">vs</span> {m.b}
                </span>
                <small>
                  {problem ? (
                    <span className="busy">{problem}</span>
                  ) : (
                    <>
                      {places.get(m.id)}
                      {time && ` · 🕘 ${formatTime(time)}`}
                      {planned && ` · 📍 ${planned === court ? 'Planned here' : planned}`}
                    </>
                  )}
                </small>
              </button>
            )
          })}
        </div>
      )}
    </Modal>
  )
}

// Host: rename, add or remove courts during the tournament
export function CourtsEditor({ t, board, onSave, onClose }) {
  // No courts yet: start with one, named and ready to save
  const fresh = !(t.courts || []).length
  const [rows, setRows] = useState(() =>
    fresh ? [{ key: 0, from: null, name: nextCourtName([]) }] : t.courts.map((name, i) => ({ key: i, from: name, name }))
  )
  const nextKey = useRef(rows.length)
  const list = useRef(null)
  const added = useRef(fresh) // select the new court's name, so typing replaces it
  useEffect(() => {
    if (!added.current) return
    added.current = false
    const inputs = list.current?.querySelectorAll('input')
    inputs?.[inputs.length - 1]?.select()
  }, [rows.length])
  const add = () => {
    added.current = true
    setRows((r) => [...r, { key: nextKey.current++, from: null, name: nextCourtName(r.map((x) => x.name)) }])
  }
  // Show what to fix only once Save is tried (or after a fix), not while the host is typing
  const [tried, setTried] = useState(false)
  const problem = courtListProblem(rows)
  // Nothing changed: just close, so it doesn't leave an empty step to undo
  const before = t.courts || []
  const same = rows.length === before.length && rows.every((r, i) => r.from === before[i] && r.name.trim() === before[i])
  const save = () => (problem ? setTried(true) : same ? onClose() : onSave(rows))
  const lower = rows.map((r) => r.name.trim().toLowerCase())
  const removedLive = (t.courts || []).filter((c) => board.byCourt.has(c) && !rows.some((r) => r.from === c))
  // Removing a court with a match on it is checked first, right in its row
  const [confirming, setConfirming] = useState(null) // the row's key
  const remove = (r) => {
    setConfirming(null)
    setRows((rs) => rs.filter((x) => x.key !== r.key))
  }

  return (
    <Modal title="Courts" confirmLabel="Save" onConfirm={save} onClose={onClose} className="courts-editor">
      <p className="muted">
        {fresh
          ? 'Add the courts you play on. Then put matches on them, so everyone can see where each match is.'
          : "Rename courts or add more. Matches stay on their court when it's renamed."}
      </p>
      {rows.length > 0 && (
        <ol className="court-list" ref={list}>
          {rows.map((r, i) => {
            const live = r.from != null && board.byCourt.get(r.from)?.match
            if (confirming === r.key && live)
              return (
                <li key={r.key} className="court-confirm" role="alert">
                  <p>
                    <strong>{r.from}</strong> has a match on right now ({shortNames(live.a, live.b).join(' vs ')}).
                    Removing it takes the match off.
                  </p>
                  <span className="court-confirm-actions">
                    <button autoFocus onClick={() => setConfirming(null)}>
                      Keep court
                    </button>
                    <button className="danger" onClick={() => remove(r)}>
                      Remove
                    </button>
                  </span>
                </li>
              )
            return (
              <li key={r.key}>
                <input
                  value={r.name}
                  maxLength={MAX_COURT_NAME}
                  aria-label={`Court ${i + 1} name`}
                  placeholder={`Court ${i + 1}`}
                  className={tried && (!r.name.trim() || lower.indexOf(r.name.trim().toLowerCase()) !== i) ? 'dupe' : ''}
                  onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    if (i === rows.length - 1 && rows.length < MAX_COURTS) add()
                    else list.current?.querySelectorAll('input')[i + 1]?.focus()
                  }}
                />
                <button
                  className="court-remove"
                  aria-label={`Remove ${r.name.trim() || `court ${i + 1}`}`}
                  title={live ? 'Remove (it has a match on right now)' : 'Remove'}
                  onClick={() => (live ? setConfirming(r.key) : remove(r))}
                >
                  ×
                </button>
              </li>
            )
          })}
        </ol>
      )}
      {rows.length < MAX_COURTS && (
        <button className="text-button add-court" onClick={add}>
          + Add court
        </button>
      )}
      {removedLive.length > 0 && (
        // a reminder until Save: Cancel still keeps them
        <p className="court-warn">
          When you save, the {removedLive.length > 1 ? 'matches' : 'match'} on {removedLive.join(', ')} {removedLive.length > 1 ? 'come' : 'comes'} off.
          Cancel to keep {removedLive.length > 1 ? 'them' : 'it'}.
        </p>
      )}
      {tried && problem && (
        <p className="court-warn" role="alert">
          {problem}
        </p>
      )}
    </Modal>
  )
}

// Host, with a mouse: drag a match from the draw (or from one court to another) onto a court.
// A press that doesn't move is still a normal click (picking a winner, opening a menu).
// check(matchId, court): why it can't go there, or null. describe(matchId, court): the hint
// shown while dragging. onDrop(matchId, court). onBegin(): the drag started; returns true if it
// put up the courts pop-up (CourtDock), so the window doesn't scroll up under it. onEnd().
// Dragging a match (host, with a mouse) onto a court or into Up next. Drop targets are marked in
// the page: a court tile or pop-up court has data-court; an Up next list has data-upnext, and its
// rows data-upnext-row (the drop position is worked out from where the pointer is among them).
// A target is { court } or { upNext: position }. check(id, target) returns why it can't go there
// (or null), describe(id, target) the label shown while over it, idle the label elsewhere.
export function useMatchDrag({ check, describe, onDrop, onBegin, onEnd, idle = 'Drop on a court' }) {
  const latest = useRef(null)
  latest.current = { check, describe, onDrop, onBegin, onEnd, idle }
  const stop = useRef(null)
  useEffect(() => () => stop.current?.(), [])

  return function start(e, matchId, source) {
    if (e.pointerType !== 'mouse' || e.button !== 0 || stop.current) return
    const x0 = e.clientX
    const y0 = e.clientY
    let drag = null // { ghost, tag, offX, offY } once the pointer has moved far enough
    let over = null // the drop target under the pointer (a court, or an Up next list)
    let mark = null // the Up next row the drop line is drawn at
    let pointer = { x: x0, y: y0 }
    let frame = 0
    let docked = false // the courts pop-up is up

    const unmark = () => {
      mark?.classList.remove('drop-before', 'drop-after')
      mark = null
    }
    const findTarget = () => {
      // the ghost ignores the pointer, so this finds what's underneath it
      const el = document.elementFromPoint(pointer.x, pointer.y)?.closest('[data-court], [data-upnext]')
      if (el !== over) {
        over?.classList.remove('drop-ok', 'drop-no')
        over = el
      }
      unmark()
      let target = null
      if (over?.dataset.court != null) target = { court: over.dataset.court }
      else if (over) {
        // Up next: the drop goes before the first row whose middle is below the pointer
        const rows = [...over.querySelectorAll('[data-upnext-row]')]
        const at = rows.filter((r) => {
          const b = r.getBoundingClientRect()
          return b.top + b.height / 2 < pointer.y
        }).length
        target = { upNext: at }
        mark = rows[at] || rows[rows.length - 1] || null
        mark?.classList.add(rows[at] ? 'drop-before' : 'drop-after')
      }
      const problem = target ? latest.current.check(matchId, target) : null
      over?.classList.toggle('drop-ok', !!target && !problem)
      over?.classList.toggle('drop-no', !!problem)
      if (problem) unmark()
      drag.tag.textContent = target ? problem || latest.current.describe(matchId, target) : latest.current.idle
      drag.tag.classList.toggle('no', !!problem)
      return target && !problem ? target : null
    }
    const place = () => {
      // Over the courts pop-up, the match shrinks and sits below the pointer, so the small
      // courts stay in sight
      const dock = docked && document.querySelector('.court-dock')?.getBoundingClientRect()
      const small = dock && pointer.y < dock.bottom + 24 && pointer.x > dock.left - 24 && pointer.x < dock.right + 24
      drag.ghost.style.transform = small
        ? `translate(${pointer.x + 10}px, ${pointer.y + 44}px) scale(0.45) rotate(-2deg)`
        : `translate(${pointer.x - drag.offX}px, ${pointer.y - drag.offY}px) rotate(-2deg)`
      drag.tag.style.transform = `translate(${pointer.x + 14}px, ${pointer.y + 18}px)`
    }
    // Near the top or bottom of the window: scroll, so the targets can be reached from far down the draw
    const scroll = () => {
      const edge = 70
      // with the pop-up up, it's the target at the top: only scroll down
      const speed =
        pointer.y < edge && !docked ? -(edge - pointer.y) / 3 : pointer.y > innerHeight - edge ? (pointer.y - innerHeight + edge) / 3 : 0
      if (speed) {
        window.scrollBy(0, Math.max(-24, Math.min(24, speed)))
        findTarget()
      }
      frame = requestAnimationFrame(scroll)
    }
    const begin = () => {
      const r = source.getBoundingClientRect()
      const ghost = source.cloneNode(true)
      ghost.removeAttribute('data-match')
      ghost.removeAttribute('data-court')
      ghost.removeAttribute('data-upnext-row')
      ghost.querySelectorAll('.match-time, .score-bar').forEach((x) => x.remove())
      ghost.classList.add('court-ghost')
      ghost.classList.remove('glow')
      ghost.style.width = `${r.width}px`
      const tag = document.createElement('div')
      tag.className = 'court-drag-tag'
      document.body.append(ghost, tag)
      source.classList.add('court-drag-source')
      document.body.classList.add('court-dragging')
      getSelection()?.removeAllRanges()
      docked = !!latest.current.onBegin?.()
      frame = requestAnimationFrame(scroll)
      return { ghost, tag, offX: Math.min(x0 - r.left, r.width / 2), offY: Math.min(y0 - r.top, 24) }
    }

    const move = (ev) => {
      pointer = { x: ev.clientX, y: ev.clientY }
      if (!drag) {
        if (Math.hypot(pointer.x - x0, pointer.y - y0) < 6) return
        drag = begin()
      }
      ev.preventDefault()
      place()
      findTarget()
    }
    const finish = (drop) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', cancel)
      stop.current = null
      if (!drag) return
      cancelAnimationFrame(frame)
      over?.classList.remove('drop-ok', 'drop-no')
      unmark()
      drag.ghost.remove()
      drag.tag.remove()
      source.classList.remove('court-drag-source')
      document.body.classList.remove('court-dragging')
      latest.current.onEnd?.()
      // The press ends with a click on whatever it started on: that's not a pick
      const swallow = (ev) => {
        ev.stopPropagation()
        ev.preventDefault()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      if (drop) latest.current.onDrop(matchId, drop)
    }
    const up = (ev) => {
      if (!drag) return finish(null)
      pointer = { x: ev.clientX, y: ev.clientY }
      finish(findTarget())
    }
    const cancel = () => finish(null)
    const key = (ev) => {
      if (ev.key !== 'Escape' || !drag) return
      ev.preventDefault()
      ev.stopPropagation()
      finish(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('keydown', key, true)
    window.addEventListener('blur', cancel)
    stop.current = cancel
  }
}

// While dragging a match with the Courts panel or the Up next panel out of sight: a small pop-up
// at the top of the window to drop it on. Each court works like its tile in the panel
// (data-court); the Up next list works like the panel's (data-upnext). courts: [] to leave the
// courts out; upNext: the list to show, or null to leave it out.
export function CourtDock({ courts, board, upNext = null }) {
  const exitRef = useExit() // fades away after the drop
  return createPortal(
    <div className="court-dock" ref={exitRef} role="presentation">
      {courts.length > 0 && (
      <div className="court-dock-part">
      <p className="court-dock-title">Drop on a court</p>
      <div className="court-dock-list">
        {courts.map((court) => {
          const m = board.byCourt.get(court)?.match
          return (
            <div key={court} className={`ct-mini ${m ? 'live' : 'open'}`} data-court={court}>
              <span className="ct-mini-court" aria-hidden="true">
                <span className="l l-outer" />
                <span className="l l-service" />
                <span className="l l-center" />
                <span className="net" />
              </span>
              <b>{court}</b>
              {/* full names, one per line: short ones can look alike ("OSU A" and "PSU A") */}
              {m ? (
                <small className="ct-mini-names">
                  <span>{m.a}</span>
                  <span>
                    <i>v</i> {m.b}
                  </span>
                </small>
              ) : (
                <small>Open</small>
              )}
            </div>
          )
        })}
      </div>
      </div>
      )}
      {upNext && (
        <div className="court-dock-part upnext-dock" data-upnext="">
          <p className="court-dock-title">Drop in Up next</p>
          {upNext.length === 0 ? (
            <p className="upnext-dock-empty">Nothing in Up next yet</p>
          ) : (
            <ol className="upnext-dock-list">
              {upNext.map((x, i) => (
                <li key={x.m.id} data-upnext-row="" className={x.suggested ? 'suggested' : undefined}>
                  <span>{whenLabel(x, i, true)}</span>
                  <b>
                    {x.m.a} <i>v</i> {x.m.b}
                  </b>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>,
    document.body,
  )
}
