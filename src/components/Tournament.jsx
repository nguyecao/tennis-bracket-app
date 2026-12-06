import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useFollowed } from '../lib/follow'
import Players from './Players'
import { BYE, getBrackets, readyToPlay } from '../lib/bracket'
import Bracket from './Bracket'
import GroupStage from './GroupStage'
import TournamentTitle from './TournamentTitle'
import QrCard from './QrShare'
import ScoreEditor from './ScoreEditor'
import TimeEditor from './TimeEditor'
import Celebration, { useCelebrations } from './Celebration'
import { AlertStack, useAlertsSetting, useMatchAlerts } from './MatchAlerts'
import { isPoolPlay, groupWord } from '../lib/groups'
import { entrantWords } from '../lib/entrants'
import { courtBoard, matchPlaces, placeProblem, shortName } from '../lib/onCourt'
import UpNextPanel from './UpNext'
import { upNext, playOrder, byKey } from '../lib/upNext'
import { CourtDock, CourtsPanel, CourtSheet, CourtsEditor, useCourtDrag, useCourtsHidden, useNow } from './Courts'

// Tabs: [Group Stage] · Main Draw · Players. Leave out onPick / onReorder for a read-only (viewer) view.
// defaultName: shown when the tournament has no name (depends on the theme).
// shareRoom: live room code, if any; shows a QR code people can scan to watch.
// onScore (host): save a match score; only used when the tournament keeps score.
// onScoringChange (host): told which match's score box is open (or null), so viewers can hold
// that match's alerts until the score is in. hostScoring (viewer): that match id, from the host.
// focus (host): { match } | { group } | { title } with a changing n: show that spot (after an undo)
// preview: the setup page's preview of the draw: just the draw (tabs only for group stages), no
// title, PDF, Players tab or live extras; first-round players and matches can be moved.
// onCourt (host): { place(matchId, court), off(matchId), start(matchId, { time, court }),
// editCourts(rows) } for the Courts panel. clockSkew (viewer): this device's clock minus the
// host's, so match timers agree.
export default function Tournament({
  t,
  onPick,
  onReorder,
  onRename,
  onRedate,
  onInfo,
  onTime,
  onScore,
  defaultName,
  shareRoom,
  onScoringChange,
  hostScoring = null,
  preview = false,
  focus = null,
  onCourt,
  onSuggest,
  clockSkew = 0,
}) {
  const brackets = getBrackets(t)
  const { groups, main, consolation, labels, drawSeeds } = brackets
  // Seeds from the player list (Rank mode). After a group stage, the Main Draw
  // uses the seeds players earned in their groups instead.
  const seedOf = (name) => (t.seeds ? t.seeds.indexOf(name) + 1 || null : null)
  const drawSeedOf = drawSeeds ? (name) => drawSeeds[name] || null : seedOf
  const stageName = isPoolPlay(t.advance) ? 'Pool Play' : groups?.length === 1 && !main ? 'Round Robin' : 'Group Stage'
  const stageShort = { 'Pool Play': 'Pools', 'Group Stage': 'Groups' }[stageName] || stageName // phone tab label
  const groupsDone = groups?.every((g) => g.done)

  // Confetti when a final (Main Draw or Consolation) is decided, on every screen at once
  const celebration = useCelebrations(t, brackets)

  // Download a PDF of the draw as it stands right now (the PDF code loads on first use)
  const [pdf, setPdf] = useState(null) // null | 'saving' | 'failed'
  async function savePdf() {
    setPdf('saving')
    try {
      const { downloadPdf } = await import('../lib/pdf')
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--court')
      await downloadPdf(t, { name: t.name?.trim() || defaultName, accent })
      setPdf(null)
    } catch (e) {
      console.error(e)
      setPdf('failed')
    }
  }

  // Match times and courts: shown once any match has one; the host can always add them (onTime)
  const [timing, setTiming] = useState(null) // { match, where }: the match being scheduled
  const courts = t.courts || []
  const words = entrantWords(t.entrants)

  // Courts panel: what's on each court right now. The host puts matches on courts (drag one
  // there with a mouse, or tap a court and pick one), moves them, takes them off; a match comes
  // off by itself when its result is entered. Viewers see the same, live.
  const board = courtBoard(t, brackets)
  const places = matchPlaces(brackets, t.advance)
  const hostCourts = onCourt && !preview ? onCourt : null
  const [courtsHidden, setCourtsHidden] = useCourtsHidden()
  const showCourts = courts.length > 0 && !preview
  const now = useNow(clockSkew, board.byCourt.size > 0) // ticks only while a match is on
  const [sheet, setSheet] = useState(null) // the court whose menu is open (host)
  const [editingCourts, setEditingCourts] = useState(false)
  const seedFor = (m, p) => (m.id.startsWith('g') ? seedOf(p) : drawSeedOf(p))
  const describe = (id, court) => {
    const m = board.all.get(id)
    const moving = board.byMatch[id]
    return `${moving ? 'Move' : 'Put'} ${shortName(m.a)} vs ${shortName(m.b)} ${moving ? 'to' : 'on'} ${court}`
  }
  const place = (id, court) => {
    hostCourts.place(id, court)
    setSheet(null)
    glowPlaced(court, id)
  }
  // Dragging a match while the Courts panel is out of sight (scrolled away, or hidden): a small
  // pop-up of the courts appears at the top of the window to drop it on
  const [dock, setDock] = useState(false)
  const drag = useCourtDrag({
    check: (id, court) => placeProblem(board, board.all.get(id), court, words),
    describe,
    onDrop: place,
    onBegin: () => {
      const show = !courtsInView()
      setDock(show)
      return show
    },
    onEnd: () => setDock(false),
  })
  const canDrag = !!hostCourts && showCourts

  // Up next (host): the TV view's list of what's coming up, with ways to start each match.
  // Shown once it's useful (there are courts to fill, or a live room's TV shows it), until
  // every match is decided.
  const showUpNext =
    !!onSuggest &&
    !!hostCourts &&
    (courts.length > 0 || !!shareRoom) &&
    brackets.all.some((m) => !m.winner && m.a !== BYE && m.b !== BYE)
  const nextList = showUpNext ? upNext(t, brackets, board, places) : []

  const timesOn =
    !!onTime ||
    Object.keys(t.times || {}).length > 0 ||
    Object.keys(t.matchCourts || {}).length > 0 ||
    Object.keys(board.byMatch).length > 0
  const timeFor = timesOn
    ? (m, where) => ({
        value: t.times?.[m.id] || null,
        court: t.matchCourts?.[m.id] || null,
        addLabel: courts.length ? '+ Time & court' : '+ Time',
        onEdit: onTime ? () => setTiming({ match: m, where }) : null,
        live: board.byMatch[m.id] || null,
        onLive: hostCourts ? () => setSheet(board.byMatch[m.id]) : null,
        onDragStart: canDrag && readyToPlay(m) ? (e, el) => drag(e, m.id, el) : null,
      })
    : null

  // Score entry (host, when this tournament keeps score)
  const [scoring, setScoring] = useState(null) // the match being scored
  const openScore = t.scoring && onScore && onPick ? setScoring : undefined
  const scoringId = scoring?.id ?? null
  useEffect(() => {
    onScoringChange?.(scoringId)
    return () => onScoringChange?.(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoringId])

  // Players highlighted with ★ (this device only)
  const { followed, toggle, clear } = useFollowed(t.created)

  // Start on whichever part is in progress; each person can switch freely after that.
  const [tab, setTab] = useState(groups && (!groupsDone || !main) ? 'groups' : 'main')

  // Tab order, so the content can slide in from the side you're moving towards
  const order = ['groups', 'main', 'players']
  const lastTab = useRef(tab)
  const direction = order.indexOf(tab) >= order.indexOf(lastTab.current) ? 'right' : 'left'
  const switchTab = (next) => {
    lastTab.current = tab
    setTab(next)
  }
  // Viewers: a heads-up when a ★ player's match finishes (the host entered the result, so
  // the host doesn't get them). Tapping one shows that match.
  const viewer = !onPick
  const [alertsOn, setAlertsOn] = useAlertsSetting()
  const alerts = useMatchAlerts(t, brackets, followed, viewer && alertsOn && !preview, hostScoring, board.byMatch, places)
  function openMatch(a) {
    alerts.dismissMatch(a.matchId) // both alerts, if both players are ★
    // a match going on court: show the court (if the panel is open), else the match
    const tile = a.kind === 'court' && courtTile(a.court)
    if (tile) return showAndGlow(tile, { always: true })
    showMatch(a.matchId)
  }
  // Switch to the match's tab, scroll it into view (sideways too, on phones) and glow
  function showMatch(id) {
    const target = id.startsWith('g') && groups ? 'groups' : 'main'
    if (tab !== target) switchTab(target)
    setTimeout(() => {
      const el = document.querySelector(`[data-match="${id}"]`)
      if (el) showAndGlow(el, { always: true })
    }, tab !== target ? 120 : 0)
  }

  // After an undo or redo: switch to the tab it happened on, bring it into view, glow.
  // Only for undos made while this bracket is showing, never one from before it opened.
  const openedWith = useRef(focus?.n)
  useEffect(() => {
    if (!focus || focus.n === openedWith.current) return
    // A court change: light up the court, if the panel is open (else the match, below)
    const tile = focus.court ? courtTile(focus.court) : focus.courts ? document.querySelector('.courts-card') : null
    if (tile) {
      showAndGlow(tile)
      return
    }
    if (focus.courts) return // the courts were all removed: nothing to show
    const want =
      focus.group != null || focus.match?.startsWith('g') ? (groups ? 'groups' : null) : focus.match ? (main ? 'main' : null) : null
    const switching = want && tab !== want
    if (switching) switchTab(want)
    const timer = setTimeout(() => {
      const el = focus.match
        ? document.querySelector(`[data-match="${focus.match}"]`)
        : focus.group != null
          ? document.querySelector(`[data-group="${focus.group}"]`)
          : document.querySelector('.tournament-title')
      if (el) showAndGlow(el) // gone after the undo (e.g. a match that no longer exists): stay put
    }, switching ? 120 : 0)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n])


  // Numbers shown on the tabs
  const played = groups ? groups.reduce((n, g) => n + g.played, 0) : 0
  const total = groups ? groups.reduce((n, g) => n + g.matches.length, 0) : 0
  const mainPlayed = main ? main.flat().filter((m) => m.winner && m.a !== BYE && m.b !== BYE).length : 0
  const playerCount = groups ? groups.reduce((n, g) => n + g.players.length, 0) : t.slots.filter((s) => s !== BYE).length

  // Sliding highlight behind the selected tab: measure the selected tab and move to it
  const tabsRef = useRef(null)
  const [pill, setPill] = useState(null)
  const placedTab = useRef(null)
  const moved = useRef(false) // no slide on first draw, only when switching
  useLayoutEffect(() => {
    const box = tabsRef.current
    if (!box) return
    // Slide only when switching tabs. When the selected tab just changes size (e.g. "Players 12"
    // becomes "Players ★ 1"), the tab bar itself resizes instantly, so the pill does too, in the
    // same frame, so the two are never out of step.
    let switching = placedTab.current !== tab
    placedTab.current = tab
    const place = () => {
      const on = box.querySelector('[aria-selected="true"]')
      if (!on) return
      const next = { left: on.offsetLeft, width: on.offsetWidth, height: on.offsetHeight, top: on.offsetTop }
      const slide = switching && moved.current // decide now; the update below runs later
      setPill((prev) => {
        const same = prev && ['left', 'width', 'height', 'top'].every((k) => prev[k] === next[k])
        return same ? prev : { ...next, slide }
      })
      switching = false
    }
    place()
    const watch = new ResizeObserver(place) // labels and counts change width; screens rotate
    watch.observe(box)
    box.querySelectorAll('button').forEach((b) => watch.observe(b))
    return () => watch.disconnect()
    // Re-measure right away (same frame) whenever a tab label can change width
  }, [tab, !!groups, !!main, followed.size, played, total, playerCount, groupsDone, mainPlayed === 0])
  useLayoutEffect(() => {
    if (pill) requestAnimationFrame(() => (moved.current = true))
  }, [pill])

  return (
    <>
      {/* Left: name, date and tabs. Right: QR code (when live). Stacks on phones. */}
      {(!preview || groups) && (
      <div className="title-row">
        <div className="title-main">
          {!preview && (
          <TournamentTitle
            name={t.name}
            date={t.date}
            created={t.created}
            onRename={onRename}
            onRedate={onRedate}
            info={t.info}
            onInfo={onInfo}
            defaultName={defaultName}
          />
          )}
          {/* Tabs on the left, Download PDF on the right */}
          <div className="tab-row">
            <div className="tabs" role="tablist" ref={tabsRef}>
              {pill && (
                <span
                  className={`tab-pill${pill.slide ? ' sliding' : ''}`}
                  style={{ transform: `translateX(${pill.left}px)`, width: pill.width, height: pill.height, top: pill.top }}
                  aria-hidden="true"
                />
              )}
              {groups && (
                <button role="tab" aria-selected={tab === 'groups'} onClick={() => switchTab('groups')}>
                  <span className="wide-only">{stageName}</span>
                  <span className="narrow-only">{stageShort}</span>
                  <span className="tab-meta">
                    {played}/{total}
                  </span>
                </button>
              )}
              {main && (
                <button role="tab" aria-selected={tab === 'main'} onClick={() => switchTab('main')}>
                  <span className="wide-only">Main Draw</span>
                  <span className="narrow-only">Draw</span>
                  {groups && groupsDone && mainPlayed === 0 && <span className="tab-meta tab-ready">Ready</span>}
                </button>
              )}
              {!preview && (
              <button role="tab" aria-selected={tab === 'players'} onClick={() => switchTab('players')}>
                {words.Many} <span className="tab-meta">{followed.size ? `★ ${followed.size}` : playerCount}</span>
              </button>
              )}
            </div>
            {hostCourts && !courts.length && (
              <button
                className="pdf-button courts-button"
                onClick={() => setEditingCourts(true)}
                title="Add courts, to show everyone which matches are being played where"
                aria-label="Add courts"
              >
                <CourtIcon />
                <span className="pdf-label">Add courts</span>
              </button>
            )}
            {!preview && (
            <button
              className="pdf-button"
              onClick={savePdf}
              disabled={pdf === 'saving'}
              title="Download a printable PDF of the draw"
              aria-label={pdf === 'saving' ? 'Preparing PDF' : 'Download PDF'}
            >
              <DownloadIcon />
              <span className="pdf-label">
                {pdf === 'saving' ? 'Preparing…' : pdf === 'failed' ? 'Try again' : 'Download PDF'}
              </span>
            </button>
            )}
          </div>
        </div>
        {shareRoom && !preview && <QrCard room={shareRoom} />}
      </div>
      )}

      {showCourts && (
        <CourtsPanel
          t={t}
          board={board}
          places={places}
          followed={followed}
          seedFor={seedFor}
          now={now}
          hidden={courtsHidden}
          onHiddenChange={setCourtsHidden}
          host={
            hostCourts && {
              onOpen: setSheet,
              onEdit: () => setEditingCourts(true),
              dragFrom: (e, court) => {
                const m = board.byCourt.get(court)?.match
                if (m) drag(e, m.id, e.currentTarget.querySelector('.ct-surface'))
              },
            }
          }
          onShow={showMatch}
        />
      )}

      {showUpNext && (
        <UpNextPanel
          t={t}
          list={nextList}
          board={board}
          words={words}
          onTv={!!shareRoom}
          host={{
            start: place,
            schedule: (match, where) => setTiming({ match, where }),
            drag: canDrag ? drag : null,
            onSuggest,
          }}
        />
      )}

      {/* Content fades and slides in from the side of the tab you picked */}
      <div key={tab} className={`tab-panel from-${direction}`}>
        {tab === 'players' ? (
          <Players
            t={t}
            words={words}
            brackets={brackets}
            groupWord={groupWord(t.advance)}
            seedOf={seedOf}
            followed={followed}
            onToggle={toggle}
            onClear={clear}
            alertsOn={viewer ? alertsOn : null}
            onAlertsChange={setAlertsOn}
            live={board.byMatch}
          />
        ) : groups && (tab === 'groups' || !main) ? (
          <GroupStage
            groups={groups}
            words={words}
            advance={t.advance}
            hasMainDraw={!!main}
            onPick={onPick}
            onReorder={onReorder}
            seedOf={seedOf}
            followed={followed}
            onScore={openScore}
            timeFor={timeFor}
            scoreTiebreak={!!(t.scoring && t.scoreTiebreak)}
            onShowMain={() => switchTab('main')}
          />
        ) : (
          <>
            <Bracket
              title="Main Draw"
              rounds={main}
              labels={labels}
              onPick={onPick}
              seedOf={drawSeedOf}
              followed={followed}
              onScore={openScore}
              timeFor={timeFor}
              waiting={groups ? !groupsDone : false}
              arrange={preview && !groups}
            />
            {consolation && (
              <Bracket
                title="Consolation"
                rounds={consolation}
                onPick={onPick}
                seedOf={drawSeedOf}
                followed={followed}
                onScore={openScore}
                timeFor={timeFor}
                waiting={groups ? !groupsDone : false}
              />
            )}
          </>
        )}
      </div>

      <AlertStack
        list={alerts.list}
        words={words}
        onDismiss={alerts.dismiss}
        onDismissAll={alerts.dismissAll}
        onOpen={openMatch}
        onMore={() => {
          alerts.dismissAll()
          switchTab('players')
        }}
      />
      {timing && (
        <TimeEditor
          match={timing.match}
          value={{ time: t.times?.[timing.match.id], court: t.matchCourts?.[timing.match.id] }}
          courts={courts}
          where={timing.where}
          start={
            hostCourts && readyToPlay(timing.match) && !board.byMatch[timing.match.id]
              ? {
                  problem: (court) => placeProblem(board, timing.match, court, words),
                  onStart: (value) => {
                    hostCourts.start(timing.match.id, value)
                    setTiming(null)
                    glowPlaced(value.court, timing.match.id)
                  },
                }
              : null
          }
          onClose={() => setTiming(null)}
          onSave={(value) => {
            onTime(timing.match.id, value)
            setTiming(null)
          }}
        />
      )}

      {dock && canDrag && <CourtDock courts={courts} board={board} />}
      {sheet && hostCourts && courts.includes(sheet) && (
        <CourtSheet
          court={sheet}
          t={t}
          board={board}
          ready={readyInPlayOrder(brackets, board, places)}
          places={places}
          words={words}
          now={now}
          onPlace={place}
          onMove={place}
          onOff={(id) => {
            hostCourts.off(id)
            setSheet(null)
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {editingCourts && hostCourts && (
        <CourtsEditor
          t={t}
          board={board}
          onClose={() => setEditingCourts(false)}
          onSave={(rows) => {
            hostCourts.editCourts(rows)
            setEditingCourts(false)
            if (rows.length) setCourtsHidden(false) // show the courts that were just added
          }}
        />
      )}

      {celebration.current && (
        <Celebration
          key={celebration.current.id}
          champion={celebration.current}
          title={t.name?.trim() || defaultName}
          onDone={celebration.done}
        />
      )}

      {scoring && (
        <ScoreEditor
          match={scoring}
          onClose={() => setScoring(null)}
          onSave={(sets) => {
            onScore(scoring.id, sets)
            setScoring(null)
          }}
        />
      )}
    </>
  )
}

// Scroll an element into view (only if it isn't already; always: even then), then make it glow.
// Leaves room for the header at the top and the floating buttons at the bottom.
function showAndGlow(el, { always = false } = {}) {
  const r = el.getBoundingClientRect()
  const tall = r.height > innerHeight * 0.6
  const box = el.closest('.bracket')?.getBoundingClientRect()
  const offScreen =
    r.top < 64 ||
    r.top > innerHeight - 120 ||
    (!tall && r.bottom > innerHeight - 90) ||
    (box && (r.left < box.left || r.right > box.right))
  if (always || offScreen) {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: tall ? 'start' : 'center', inline: 'center' })
  }
  // Only one thing glows at a time: a quick second undo moves the glow, it doesn't add one
  clearTimeout(glowTimer)
  document.querySelectorAll('.glow').forEach((other) => other.classList.remove('glow'))
  void el.offsetWidth // restart the glow if it's already running
  el.classList.add('glow')
  glowTimer = setTimeout(() => el.classList.remove('glow'), 2200)
}
let glowTimer = 0

// A court's tile in the Courts panel (null while the panel is hidden)
const courtTile = (court) => court && document.querySelector(`.courts-card [data-court="${CSS.escape(court)}"]`)

// Enough of the Courts panel's courts on screen to drop a match on (not hidden, not scrolled away)
function courtsInView() {
  const grid = document.querySelector('.courts-card .courts-grid')
  if (!grid) return false
  const r = grid.getBoundingClientRect()
  return Math.min(r.bottom, innerHeight) - Math.max(r.top, 0) >= Math.min(120, r.height)
}

// After a match goes on a court: light up the court if it's on screen, else the match itself,
// without scrolling away from where the host is working
function glowPlaced(court, matchId) {
  setTimeout(() => {
    const tile = courtTile(court)
    const r = tile?.getBoundingClientRect()
    const seen = r && r.bottom > 0 && r.top < innerHeight
    const el = seen ? tile : document.querySelector(`[data-match="${matchId}"]`)
    if (el) showAndGlow(el)
  }, 0)
}

// A court seen from above, for the Add courts button: thin lines so it reads as a court,
// with the net drawn a little heavier and wider than the court
function CourtIcon() {
  return (
    <svg className="download-icon court-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="0.5" />
      <path d="M6 7.5h12M6 16.5h12M12 7.5v9" />
      <path className="court-icon-net" d="M3.5 12h17" />
    </svg>
  )
}

function DownloadIcon() {
  return (
    <svg className="download-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  )
}

// Matches ready to go on a court, in the order Up next suggests them (earliest round first)
function readyInPlayOrder(brackets, board, places) {
  const order = playOrder(brackets)
  return [...places.keys()]
    .map((id) => board.all.get(id))
    .filter((m) => readyToPlay(m) && !board.byMatch[m.id])
    .sort((x, y) => byKey(order.get(x.id) || [9], order.get(y.id) || [9]))
    .map((m, i) => ({ m, i }))
}
