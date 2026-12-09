import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useViewer, roomLink } from '../lib/live'
import { useTheme, findTheme } from '../lib/theme'
import { useWakeLock } from '../lib/wakeLock'
import { BYE, getBrackets } from '../lib/bracket'
import { groupWord, isPoolPlay, pctText } from '../lib/groups'
import { courtBoard, matchPlaces, shortNames } from '../lib/onCourt'
import { formatDay } from '../lib/dates'
import { formatTime } from '../lib/times'
import { onCheer } from '../lib/cheers'
import { tvPages, progress, stageLine, PAGE_SECONDS } from '../lib/tv'
import { upNext, whenLabel } from '../lib/upNext'
import Logo from './Logo'
import Bracket from './Bracket'
import { QrCode } from './QrShare'
import { CourtsPanel, useNow } from './Courts'
import { CheerLayer } from './Cheers'
import Celebration, { useCelebrations } from './Celebration'

// TV view: the live room on a big screen at the venue. Read-only, nothing to tap: the draw (or
// the groups), the courts, what's up next and a results ticker, all sized to the screen so 720p,
// 1080p and 4K look the same (other shapes get black bars). It connects like any viewer, so it
// works on a smart TV's browser, a laptop plugged into the TV, or a casting stick.
// Settings (theme, which page, how long each stays up) appear when the mouse moves or a key is
// pressed. Left / right arrows change the page (TV remotes have them).

const SETTINGS = 'tennis-bracket-tv'
const NO_STARS = new Set()

function useTvSettings() {
  const [s, setS] = useState(() => {
    try {
      const v = JSON.parse(localStorage.getItem(SETTINGS)) || {}
      return {
        theme: v.theme === 'dark' ? 'dark' : 'host',
        pin: typeof v.pin === 'string' ? v.pin : 'auto',
        seconds: PAGE_SECONDS.includes(v.seconds) ? v.seconds : 20,
      }
    } catch {
      return { theme: 'host', pin: 'auto', seconds: 20 }
    }
  })
  const update = (patch) =>
    setS((old) => {
      const next = { ...old, ...patch }
      try {
        localStorage.setItem(SETTINGS, JSON.stringify(next))
      } catch {
        // storage blocked: lasts for this visit
      }
      return next
    })
  return [s, update]
}

export default function TvView({ code, onExit }) {
  const { status, tournament: t, theme: hostTheme, clockSkew, stuck, noRelay, serverOk } = useViewer(code)
  const [settings, setSettings] = useTvSettings()

  // The TV's look: the host's theme, or Dark (easier to read in a dim hall)
  const [theme, setTheme] = useTheme({ persist: false })
  const want = settings.theme === 'dark' ? 'dark' : hostTheme
  useEffect(() => {
    if (want) setTheme(want)
  }, [want, setTheme])

  // Full screen-sized layout while the TV view is up
  useEffect(() => {
    document.documentElement.classList.add('tv-mode')
    return () => document.documentElement.classList.remove('tv-mode')
  }, [])
  useWakeLock(true)

  return (
    <div className="tv-stage">
      <div className="tv">
        {t ? (
          <TvBoard t={t} code={code} status={status} stuck={stuck} clockSkew={clockSkew} settings={settings} theme={theme} />
        ) : (
          <TvWaiting
            code={code}
            stuck={stuck && t === undefined}
            noRelay={noRelay}
            message={
              t === null
                ? 'The host is setting up a new bracket…'
                : stuck
                  ? serverOk
                    ? "Found the room, but can't connect to the host. Still trying…"
                    : "Can't reach the room server. Still trying…"
                  : status === 'offline'
                    ? 'Waiting for the host to go live…'
                    : 'Connecting to the host…'
            }
          />
        )}
      </div>
      <CheerLayer />
      <TvControls code={code} settings={settings} onChange={setSettings} onExit={onExit} t={t} hostThemeName={hostTheme ? findTheme(hostTheme).name : null} />
    </div>
  )
}

function TvWaiting({ code, message, stuck, noRelay }) {
  return (
    <div className="tv-waiting">
      <Logo className="tv-logo-big" />
      <p className="loading">{message}</p>
      <p className="tv-waiting-room">
        Room <b>{code}</b>
      </p>
      {/* Still not connected after a while: what to try */}
      {stuck && (
        <ul className="tv-waiting-help">
          <li>On the host's computer? Open the TV view with the host's TV button, in the same browser.</li>
          <li>Otherwise, try another network, or turn off any VPN or ad blocker that limits WebRTC.</li>
          {noRelay && <li>No relay server is available right now, so this screen has to reach the host directly.</li>}
        </ul>
      )}
    </div>
  )
}

function TvBoard({ t, code, status, stuck, clockSkew, settings, theme }) {
  const brackets = getBrackets(t)
  const board = courtBoard(t, brackets)
  const places = matchPlaces(brackets, t.advance)
  const now = useNow(clockSkew, board.byCourt.size > 0)
  const clock = useClock()
  const pages = tvPages(t, brackets)
  const page = usePage(pages, settings)
  const name = t.name?.trim() || findTheme(theme.id).defaultName
  const { played, total } = progress(brackets)
  const stage = stageLine(t, brackets)
  const next = upNext(t, brackets, board, places)
  const hasCourts = (t.courts || []).length > 0
  const celebration = useCelebrations(t, brackets)

  // Seeds: from the player list, or earned in the groups for the Main Draw
  const seedOf = (n) => (t.seeds ? t.seeds.indexOf(n) + 1 || null : null)
  const drawSeedOf = brackets.drawSeeds ? (n) => brackets.drawSeeds[n] || null : seedOf
  const seedFor = (m, p) => (m.id.startsWith('g') ? seedOf(p) : drawSeedOf(p))
  // Times and courts above matches, and "Live · Court 2" on matches being played
  // (nothing for a match with none of these, so it doesn't get the label's extra space)
  const timeFor = (m) => {
    const value = t.times?.[m.id] || null
    const court = t.matchCourts?.[m.id] || null
    const live = board.byMatch[m.id] || null
    return value || court || live ? { value, court, live } : null
  }

  const subtitle = [t.date ? formatDay(t.date) : null, stage, total ? `${played} of ${total} played` : null].filter(Boolean).join(' · ')

  return (
    <>
      <header className="tv-top">
        <Logo />
        <div className="tv-title">
          <h1>{name}</h1>
          <p>{subtitle}</p>
        </div>
        <div className="tv-clock">
          <b>{clock}</b>
          {status === 'live' && !stuck ? <span className="tv-live">LIVE</span> : <span className="tv-off">Reconnecting…</span>}
        </div>
        <div className="tv-join">
          <QrCode text={roomLink(code)} />
          <div>
            <b>Follow on your phone</b>
            <code>{code}</code>
            <small>Scan, or enter the code at {location.host}</small>
          </div>
        </div>
      </header>

      <main className={`tv-main${hasCourts || next.length ? '' : ' wide'}${(t.courts || []).length > 4 ? ' many-courts' : ''}`}>
        <section className="tv-panel tv-page">
          <div className="tv-page-head">
            <h2>{page?.kind === 'groups' ? page.label : page?.kind === 'both' ? 'Main Draw & Consolation' : page?.label || name}</h2>
            <PageDots pages={pages} page={page} seconds={settings.seconds} rotating={settings.pin === 'auto' || !pages.some((p) => p.key.split('-')[0] === settings.pin.split('-')[0])} />
          </div>
          {page && (
            <div className="tv-page-body" key={page.key}>
              {page.kind === 'groups' && <TvGroups t={t} groups={page.groups} board={board} hasMain={!!brackets.main} />}
              {page.kind === 'draw' && (
                <TvDraw section={page.section} title={page.title} seedOf={drawSeedOf} timeFor={timeFor} waiting={page.waiting} />
              )}
              {page.kind === 'both' && (
                <div className="tv-both">
                  <div className="tv-both-part">
                    <h3>Main Draw</h3>
                    <TvDraw section={page.main} title="Main Draw" seedOf={drawSeedOf} timeFor={timeFor} />
                  </div>
                  <div className="tv-both-part">
                    <h3>Consolation</h3>
                    <TvDraw section={page.cons} title="Consolation" seedOf={drawSeedOf} timeFor={timeFor} />
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {(hasCourts || next.length > 0) && (
          <aside className="tv-side">
            {hasCourts && (
              <Fit className="tv-courts" max={1.1} variants={courtLayouts(t.courts.length)} shrink>
                <CourtsPanel t={t} board={board} places={places} followed={NO_STARS} seedFor={seedFor} now={now} hidden={false} still />
              </Fit>
            )}
            {next.length > 0 && (
              <section className="tv-panel tv-next">
                <h2>
                  Up next
                  {next.every((x) => x.suggested) && <small className="tv-next-note">Suggested order</small>}
                </h2>
                <ol>
                  {next.map(({ m, time, court, where, queued, suggested }, i) => (
                    <li key={m.id} className={suggested ? 'suggested' : undefined}>
                      <time>{whenLabel({ time, queued, suggested }, i, true)}</time>
                      <div>
                        <b>
                          {shortNames(m.a, m.b)[0]} <span>vs</span> {shortNames(m.a, m.b)[1]}
                        </b>
                        <small>{[where, court].filter(Boolean).join(' · ')}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </aside>
        )}
      </main>

      <Ticker t={t} brackets={brackets} />

      {celebration.current && (
        <Celebration key={celebration.current.id} champion={celebration.current} title={name} onDone={celebration.done} />
      )}
    </>
  )
}

// The page on screen: rotating every few seconds, or the one the TV was set to
function usePage(pages, { pin, seconds }) {
  // A pinned page that no longer exists (a draw that narrowed from halves to one page) falls
  // back to the same kind of page: "Main Draw" stays the Main Draw
  const kind = (key) => key.split('-')[0]
  const pinned = pin === 'auto' ? null : pages.find((p) => p.key === pin) || pages.find((p) => kind(p.key) === kind(pin))
  const [index, setIndex] = useState(0)
  const [step, setStep] = useState(0) // arrow keys: move to the next / previous page now
  useEffect(() => {
    if (pinned || pages.length < 2) return
    const timer = setInterval(() => setIndex((i) => i + 1), seconds * 1000)
    return () => clearInterval(timer)
  }, [pinned, pages.length, seconds, step])
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.('.tv-controls')) return
      if (e.key === 'ArrowRight') setIndex((i) => i + 1)
      else if (e.key === 'ArrowLeft') setIndex((i) => i - 1 + pages.length)
      else return
      setStep((n) => n + 1) // restart the countdown
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pages.length])
  if (pinned) return pinned
  return pages.length ? pages[((index % pages.length) + pages.length) % pages.length] : null
}

// Which page is up, and a bar filling until the next one
function PageDots({ pages, page, seconds, rotating }) {
  if (pages.length < 2 || !page) return null
  const i = pages.indexOf(page)
  if (pages.length > 5)
    return (
      <span className="tv-pages">
        <span className={`on${rotating ? ' timed' : ''}`} key={page.key} style={{ '--sec': `${seconds}s` }}>
          {i + 1} / {pages.length}
        </span>
      </span>
    )
  return (
    <span className="tv-pages">
      {pages.map((p) => (
        <span
          key={p.key === page.key ? `${p.key}-on` : p.key}
          className={p.key === page.key ? `on${rotating ? ' timed' : ''}` : ''}
          style={{ '--sec': `${seconds}s` }}
        >
          {p.label}
        </span>
      ))}
    </span>
  )
}

// A section of a draw, scaled to fill the space, with the champion beside the final
function TvDraw({ section, title, seedOf, timeFor, waiting = false }) {
  const champion = section.hasFinal ? section.rounds.at(-1)[0].winner : null
  return (
    <Fit className="tv-draw" max={2}>
      <div className="tv-draw-row">
        <Bracket bare title={title} rounds={section.rounds} roundNames={section.names} labels={section.labels} seedOf={seedOf} followed={NO_STARS} timeFor={timeFor} waiting={waiting} />
        {section.hasFinal && (
          <div className={`tv-champ${champion && champion !== BYE ? ' won' : ''}`}>
            <span className="tv-cup" aria-hidden="true">
              {title === 'Consolation' ? '🥈' : '🏆'}
            </span>
            <b>{champion && champion !== BYE ? champion : title === 'Consolation' ? 'Consolation winner' : 'Champion'}</b>
            {champion && champion !== BYE && <small>{title === 'Consolation' ? 'Consolation winner' : 'Champion'}</small>}
          </div>
        )}
      </div>
    </Fit>
  )
}

// Group standings, two or three cards across
function TvGroups({ t, groups, board, hasMain }) {
  const word = groupWord(t.advance)
  const goOn = hasMain && !isPoolPlay(t.advance) ? t.advance : 0
  // flights: ranked by share of games won, so that's the column shown (not sets)
  const showPct = !!t.flights
  const showSets = !!t.scoring && !showPct
  return (
    <div className={`tv-groups n${groups.length}`}>
      {groups.map((g) => {
        // What's on in this group: a live match, else the next one with a time, else the next to play
        const left = g.matches.filter((m) => !m.winner)
        const live = left.find((m) => board.byMatch[m.id])
        const timed = left.filter((m) => t.times?.[m.id]).sort((x, y) => t.times[x.id].localeCompare(t.times[y.id]))[0]
        return (
          <div key={g.index} className={`tv-group${g.done ? ' done' : ''}`}>
            <h3>
              {word} {g.name}
              <small>{g.done ? 'Finished' : `${g.played} of ${g.matches.length} played`}</small>
            </h3>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t.entrants === 'teams' ? 'Team' : 'Player'}</th>
                  <th>W–L</th>
                  {showSets && <th>Sets</th>}
                  {showPct && <th>Games</th>}
                </tr>
              </thead>
              <tbody>
                {g.table.map((r, i) => (
                  <tr key={r.name} className={i < goOn ? 'q' : ''}>
                    <td>{i + 1}</td>
                    <td>{r.name}</td>
                    <td>
                      {r.w}–{r.l}
                    </td>
                    {showSets && <td>{r.sets > 0 ? `+${r.sets}` : r.sets}</td>}
                    {showPct && <td>{pctText(r)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="tv-group-now">
              {live ? (
                <>
                  <span className="tv-group-live">Live · {board.byMatch[live.id]}</span>
                  <span>
                    <b>{shortNames(live.a, live.b)[0]}</b> v <b>{shortNames(live.a, live.b)[1]}</b>
                  </span>
                </>
              ) : timed ? (
                <>
                  <span>
                    Next {formatTime(t.times[timed.id])}
                    {t.matchCourts?.[timed.id] ? ` · ${t.matchCourts[timed.id]}` : ''}
                  </span>
                  <span>
                    <b>{shortNames(timed.a, timed.b)[0]}</b> v <b>{shortNames(timed.a, timed.b)[1]}</b>
                  </span>
                </>
              ) : g.done ? (
                <span>All matches played</span>
              ) : (
                <span>
                  {left.length} {left.length === 1 ? 'match' : 'matches'} to play
                </span>
              )}
            </p>
          </div>
        )
      })}
    </div>
  )
}

// The results band along the bottom: the latest results first, plus the crowd's cheers.
// Results already in when the TV opened are listed latest round first; new ones go to the front.
function Ticker({ t, brackets }) {
  const decided = brackets.all.filter((m) => m.winner && m.winner !== BYE && m.a !== BYE && m.b !== BYE)
  const order = useRef(null)
  if (!order.current) {
    const rank = (m) => (m.id.startsWith('g') ? 0 : m.id.startsWith('c') ? 1 : 2) * 100 + +(/^[a-z](\d+)/.exec(m.id)?.[1] || 0)
    order.current = [...decided].sort((x, y) => rank(y) - rank(x)).map((m) => m.id)
  } else {
    const fresh = decided.filter((m) => !order.current.includes(m.id)).map((m) => m.id)
    if (fresh.length) order.current = [...fresh, ...order.current]
  }
  const byId = new Map(decided.map((m) => [m.id, m]))
  const places = matchPlaces(brackets, t.advance)
  const items = order.current.filter((id) => byId.has(id)).slice(0, 8).map((id) => byId.get(id))

  // Cheers seen since the TV opened
  const [cheers, setCheers] = useState(0)
  useEffect(() => onCheer(() => setCheers((n) => n + 1)), [])

  const parts = items.map((m) => {
    const loser = m.winner === m.a ? m.b : m.a
    const mine = m.winner === m.a
    const score = m.score?.map(([a, b]) => (mine ? `${a}–${b}` : `${b}–${a}`)).join(' ')
    return (
      <span key={m.id}>
        <b>{m.winner}</b> def. {loser}
        <em>{[score, short(places.get(m.id))].filter(Boolean).join(' · ')}</em>
      </span>
    )
  })
  if (cheers > 0) parts.push(<span key="cheers">👏 {cheers} {cheers === 1 ? 'cheer' : 'cheers'} from the crowd</span>)
  if (!parts.length) parts.push(<span key="none">Results will appear here as matches finish</span>)
  // Long enough to scroll: shown twice in a row, so it loops without a gap
  const scroll = items.length > 1 || (items.length > 0 && cheers > 0)
  return (
    <div className="tv-ticker">
      <strong>RESULTS</strong>
      <div className="tv-ticker-window">
        <div className={`tv-track${scroll ? ' moving' : ''}`} style={{ '--n': parts.length }}>
          {parts}
          {scroll && parts.map((p) => <span key={`${p.key}-2`} aria-hidden="true">{p.props.children}</span>)}
        </div>
      </div>
    </div>
  )
}
// "Quarterfinals" -> "QF" style short round names for the ticker
function short(where) {
  if (!where) return ''
  return where
    .replace('Quarterfinals', 'QF')
    .replace('Semifinals', 'SF')
    .replace(/Round of (\d+)/, 'R$1')
}

// How many courts across makes them biggest in the side panel: a court with its name and
// status is about 1.9 times as tall as it is wide; the panel is about 1.45 times as tall as it
// is wide on its own, or 0.8 with Up next below it
// The ways to lay out n courts, one per number of rows, each as narrow as that number of rows
// allows (Fit picks the one that shows them biggest in the space there is)
function courtLayouts(n) {
  const out = []
  let rows = 0
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c)
    if (r !== rows) out.push({ '--court-cols': c })
    rows = r
  }
  return out
}

// The time on this device's clock, e.g. "2:47 PM", updated every few seconds
function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000)
    return () => clearInterval(timer)
  }, [])
  return now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

// Scale content to fill its box, keeping its shape: smaller draws grow (up to max), bigger ones
// shrink. The content gets the box's full height, so bracket rounds spread out evenly.
// variants (optional): CSS variables to try on the content, e.g. column counts; the one that
// can be shown biggest wins. shrink: in a flex column, take only the height the scaled content
// needs and mark the column (data-fitted) so a sibling can grow into the rest.
function Fit({ className, max = 2, style, variants, shrink = false, children }) {
  const box = useRef(null)
  const inner = useRef(null)
  const fit = useRef(() => {})
  fit.current = () => {
    const b = box.current
    const el = inner.current
    if (!b || !el) return
    const column = shrink ? b.parentElement : null
    if (column) {
      // measure the full space it could have first
      b.style.flex = ''
      delete column.dataset.fitted
    }
    const bw = b.clientWidth
    const bh = b.clientHeight
    const measure = (vars) => {
      for (const [k, v] of Object.entries(vars || {})) el.style.setProperty(k, v)
      el.style.transform = 'none'
      el.style.height = 'auto'
      el.style.width = 'max-content'
      return { w: el.scrollWidth, h: el.scrollHeight }
    }
    let best = null
    for (const vars of variants?.length ? variants : [null]) {
      const { w, h } = measure(vars)
      const s = w && h && bw && bh ? Math.min(bw / w, bh / h, max) : 0
      if (!best || s > best.s + 1e-6) best = { vars, s }
    }
    if (variants?.length > 1) measure(best.vars) // put the winner back
    const w = el.scrollWidth
    const h = el.scrollHeight
    if (!w || !h || !bw || !bh) return
    const s = Math.min(bw / w, bh / h, max)
    el.style.height = `${bh / s}px`
    el.style.width = `${Math.max(w, Math.min(bw / s, w * 1.15))}px` // a little extra width spreads the rounds
    const used = el.offsetWidth * s
    el.style.transform = `translateX(${Math.max(0, (bw - used) / 2)}px) scale(${s})`
    if (column && h * s < bh - 1) {
      el.style.height = `${h}px`
      b.style.flex = `0 0 ${Math.ceil(h * s)}px`
      column.dataset.fitted = ''
    }
  }
  useLayoutEffect(() => fit.current())
  useEffect(() => {
    const watch = new ResizeObserver(() => fit.current())
    watch.observe(box.current)
    // shrink: its own size is set here, so watch the column and its other panels instead
    if (shrink) for (const el of [box.current.parentElement, ...box.current.parentElement.children]) el !== box.current && watch.observe(el)
    document.fonts?.ready.then(() => fit.current())
    return () => watch.disconnect()
  }, [])
  return (
    <div className={`tv-fit ${className || ''}`} ref={box} style={style}>
      <div className="tv-fit-inner" ref={inner}>
        {children}
      </div>
    </div>
  )
}

// Settings, shown when the mouse moves or a key is pressed; hidden again 2 seconds after the
// last activity. They stay while the pointer is over them, or while someone is moving through
// them with the keyboard; a dropdown just used with the mouse doesn't hold them open.
const CONTROLS_MS = 2000
function TvControls({ code, settings, onChange, onExit, t, hostThemeName }) {
  const [shown, setShown] = useState(true)
  const hideTimer = useRef(0)
  const panel = useRef(null)
  useEffect(() => {
    const hide = () => {
      const el = panel.current
      const focus = el?.contains(document.activeElement) ? document.activeElement : null
      if (el?.matches(':hover') || focus?.matches(':focus-visible')) {
        hideTimer.current = setTimeout(hide, CONTROLS_MS) // still in use: check again
        return
      }
      focus?.blur() // so the next key press doesn't change a setting nobody can see
      setShown(false)
    }
    const wake = () => {
      setShown(true)
      clearTimeout(hideTimer.current)
      hideTimer.current = setTimeout(hide, CONTROLS_MS)
    }
    wake()
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    return () => {
      clearTimeout(hideTimer.current)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
    }
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('tv-idle', !shown)
  }, [shown])
  useEffect(() => () => document.documentElement.classList.remove('tv-idle'), [])

  const pages = useMemo(() => (t ? tvPages(t, getBrackets(t)) : []), [t])
  // the pinned page, or the page of the same kind it now falls back to (see usePage)
  const kind = (key) => key.split('-')[0]
  const shownPin =
    settings.pin === 'auto'
      ? 'auto'
      : (pages.find((p) => p.key === settings.pin) || pages.find((p) => kind(p.key) === kind(settings.pin)))?.key || 'auto'
  const [full, setFull] = useState(!!document.fullscreenElement)
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const canFull = !!document.documentElement.requestFullscreen
  const toggleFull = () =>
    (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})

  return (
    <div className={`tv-controls${shown ? ' shown' : ''}`} ref={panel} aria-hidden={!shown}>
      <span className="tv-controls-title">TV view · Room {code}</span>
      {/* settings, then buttons: each stays on one line, so a narrow screen wraps between them */}
      <div className="tv-controls-set">
      <label>
        Look
        <select value={settings.theme} onChange={(e) => onChange({ theme: e.target.value })}>
          <option value="host">Host's theme{hostThemeName ? ` (${hostThemeName})` : ''}</option>
          <option value="dark">Dark</option>
        </select>
      </label>
      <label>
        Show
        <select value={shownPin} onChange={(e) => onChange({ pin: e.target.value })}>
          <option value="auto">Rotate through everything</option>
          {pages.map((p) => (
            <option key={p.key} value={p.key}>
              Only {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Each page
        <select value={settings.seconds} onChange={(e) => onChange({ seconds: +e.target.value })}>
          {PAGE_SECONDS.map((s) => (
            <option key={s} value={s}>
              {s} seconds
            </option>
          ))}
        </select>
      </label>
      </div>
      <div className="tv-controls-actions">
        {canFull && <button onClick={toggleFull}>{full ? 'Exit full screen' : 'Full screen'}</button>}
        <button onClick={onExit}>Leave TV view</button>
      </div>
    </div>
  )
}

