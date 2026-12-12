import { useState } from 'react'
import { withPick, withTieOrder, withScore, withoutResults } from '../lib/bracket'
import { useSavedState } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { newChampions } from '../lib/champions'
import { withSchedule } from '../lib/courts'
import { withOnCourt, withOffCourt, withCourtList } from '../lib/onCourt'
import { useHistory, useUndoKeys } from '../lib/history'
import Header from './Header'
import Footer from './Footer'
import Modal from './Modal'
import { useLiveRoom, LiveCard } from './LiveControls'
import ThemePicker from './ThemePicker'
import Setup from './Setup'
import Tournament from './Tournament'
import UndoRedo, { undoPlacement } from './UndoRedo'
import DataTools, { useDataToolsKey } from './DataTools'

// The person running the tournament: enters names, picks winners, can go live.
// startAtHome: show the home (setup) page even if a bracket is saved, e.g. after leaving a room.
export default function Host({ startAtHome = false }) {
  const [state, update] = useSavedState()
  const [theme, setTheme] = useTheme()
  const { tournament } = state
  const [home, setHome] = useState(startAtHome)
  const showBracket = tournament && !home

  // Undo / redo for changes to the tournament. Every change below goes through change(next, label).
  const base = useHistory(tournament, (t) => update({ tournament: t }))
  const { change } = base
  // Undoing (or redoing) a step shows where it happened: Tournament switches tab if needed,
  // scrolls there if it's off screen, and makes it glow for a moment
  const [focus, setFocus] = useState(null) // { match } | { group } | { title } | { upNext }…, plus n to repeat
  const show = (target) => target && setFocus({ ...target, n: Date.now() })
  const history = { ...base, undo: () => show(base.undo()), redo: () => show(base.redo()) }
  useUndoKeys(history.undo, history.redo, !!showBracket)

  // Going live remembers the code, so Go live suggests it next time. forget: the code was
  // taken by someone else, so don't suggest it again.
  const changeRoom = (room, { forget = false } = {}) =>
    update(room ? { room, lastRoom: room, roomSince: Date.now() } : { room: null, roomSince: 0, ...(forget && { lastRoom: null }) })

  // Start the tournament from the setup page's preview (arranged and scheduled as the host left it)
  function start(t) {
    setHome(false)
    setFocus(null) // a jump left over from the last tournament's undo mustn't carry over
    update({
      date: '', // the next tournament defaults to its own day again
      draft: null, // the next tournament gets a fresh draw
      tournament: { ...t, created: Date.now() },
    })
    // Generate is at the bottom of the setup page; the bracket starts at the top
    requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }))
  }

  // Click a player to make them the winner; click again to undo.
  // A result that decides a champion is checked with the host first: everyone watching
  // gets a celebration, so a mis-tap shouldn't crown the wrong player.
  function apply(next, label, target, { scored = false } = {}) {
    const crowned = newChampions(tournament, next)
    if (!crowned.length) return change(next, label, target)
    const [c] = crowned
    setConfirm({
      title: `Crown ${c.name}?`,
      message: (
        <>
          <strong>{c.name}</strong> {c.opponent ? `beats ${c.opponent} and ` : ''}wins the {c.event}
          {crowned.length > 1 ? ` (and ${crowned[1].name} wins the ${crowned[1].event})` : ''}.
          {state.room ? ' Everyone watching will see the celebration.' : ''}
          {scored ? ' Cancel to leave the score unsaved.' : ''}
        </>
      ),
      label: 'Crown champion',
      safe: true,
      action: () => change(next, label, target),
    })
  }

  // The label finishes "Undo …" / "Redo …" in the buttons' tooltips
  const pick = (id, name) =>
    apply(withPick(tournament, id, name), tournament.winners[id] === name ? `removing ${name}'s win` : `${name}'s win`, { match: id })

  const rename = (name) => change({ ...tournament, name }, 'name change', { title: true })
  const redate = (date) => change({ ...tournament, date }, 'date change', { title: true })
  const editInfo = (info) => change({ ...tournament, info }, 'info edit', { title: true })
  const setTime = (matchId, value) =>
    change(withSchedule(tournament, matchId, value), tournament.courts?.length ? 'time & court' : 'match time', { match: matchId })
  const saveScore = (id, sets) =>
    apply(withScore(tournament, id, sets), sets?.length ? 'score' : 'removing the score', { match: id }, { scored: true })

  // Courts panel: put a match on a court (or move it), take it off, rename / add courts
  const onCourt = {
    place: (id, court) =>
      change(withOnCourt(tournament, id, court), tournament.playing?.[id] ? `match moved to ${court}` : `match on ${court}`, { court, match: id }),
    off: (id) => change(withOffCourt(tournament, id), 'match off court', { court: tournament.matchCourts?.[id], match: id }),
    // from the Time & court box: save its time and court, and start it there
    start: (id, value) =>
      change(withOnCourt(withSchedule(tournament, id, value), id, value.court), `match on ${value.court}`, { court: value.court, match: id }),
    editCourts: (rows) => change(withCourtList(tournament, rows), 'court changes', { courts: true }),
  }
  // Up next: when to suggest matches (saved in the tournament, so the TV view follows it)
  // (undoing either shows the Up next panel: the setting, or the row of the match that moved)
  const setSuggest = (suggest) => change({ ...tournament, suggest }, 'suggestion setting', { upNext: true })
  // ...and the host's own order of what's next (matches dragged into Up next)
  const setQueue = (queue, matchId) => change({ ...tournament, queue }, 'Up next order', { upNext: true, match: matchId })

  // Host's order for group players still tied after head-to-head
  // Ordering tied players can decide (or change) a round robin's champion, so it's checked too
  const reorder = (group, order) => apply(withTieOrder(tournament, group, order), 'tie order', { group })

  // Ask before throwing away entered results.
  const hasResults = tournament && Object.keys(tournament.winners).length > 0
  const [scoringId, setScoringId] = useState(null) // match whose score box is open (told to viewers)
  const [confirm, setConfirm] = useState(null) // { title, message, label, action }
  const guard = (title, message, label, action) =>
    hasResults ? setConfirm({ title, message, label, action }) : action()

  const clearResults = () => change(withoutResults(tournament), 'Clear results')
  const newTournament = () => update({ tournament: null })

  // Hidden export / import (Ctrl + Alt + Shift + D; see DataTools.jsx)
  const [tools, setTools] = useState(false)
  useDataToolsKey(() => setTools(true))
  const [imported, setImported] = useState(0) // remounts the setup page, so it shows what came in
  function importFile({ setup, tournament: t }) {
    update(setup) // the setup page's fields and its draw preview
    setImported((n) => n + 1)
    setFocus(null)
    if (!t) return setHome(true) // a setup file: show it on the setup page
    // Through undo history: the same tournament imported back can be undone; a different one starts fresh
    change(t, 'import')
    setHome(false)
  }

  // The live room runs here, whichever page is showing (not on the home page, as before).
  const live = useLiveRoom({
    room: home ? null : state.room,
    roomSince: state.roomSince,
    lastRoom: state.lastRoom,
    tournament,
    theme: theme.id,
    onRoomChange: changeRoom,
    cheers: state.cheers,
    scoring: scoringId,
  })
  const liveCard = (
    <LiveCard
      room={state.room}
      status={live.status}
      viewers={live.viewers}
      onGoLive={live.goLive}
      onStop={() => changeRoom(null)}
      cheers={state.cheers}
      onCheersChange={(cheers) => update({ cheers })}
    />
  )

  return (
    <div className={`app${showBracket && undoPlacement === 'float' ? ' has-undo-float' : ''}`}>
      {/* The tournament's buttons and the theme menu. The live room's are in its card, by the title. */}
      <Header>
        {showBracket && (
          <>
            {undoPlacement === 'top' && <UndoRedo history={history} />}
            <button
              onClick={() =>
                guard('Clear results?', 'Every winner you picked will be removed.', 'Clear results', clearResults)
              }
            >
              Clear<span className="wide-only"> results</span>
            </button>
            <button
              className="primary"
              // Always confirm, even before any results are entered
              onClick={() =>
                setConfirm({
                  title: 'Start a new tournament?',
                  message: hasResults
                    ? `The current bracket and its results will be lost. Your ${state.entrants === 'teams' ? 'team' : 'player'} list is kept.`
                    : `The current bracket will be closed. Your ${state.entrants === 'teams' ? 'team' : 'player'} list is kept.`,
                  label: 'Start new',
                  action: newTournament,
                })
              }
            >
              New<span className="wide-only"> tournament</span>
            </button>
          </>
        )}
        <ThemePicker theme={theme} onChange={setTheme} />
      </Header>
      {live.extras}

      {showBracket ? (
        <Tournament
          key={tournament.created}
          t={tournament}
          onPick={pick}
          onReorder={reorder}
          onRename={rename}
          onRedate={redate}
          onInfo={editInfo}
          onTime={setTime}
          onScore={saveScore}
          onScoringChange={setScoringId}
          onCourt={onCourt}
          onSuggest={setSuggest}
          onQueue={setQueue}
          defaultName={theme.defaultName}
          shareRoom={state.room}
          live={liveCard}
          focus={focus}
        />
      ) : (
        <>
          {/* Live while setting up the next tournament: the room stays open, so Stop stays to hand */}
          {state.room && !home && <div className="setup-live">{liveCard}</div>}
          <Setup
            key={imported}
            state={state}
            update={update}
            defaultName={theme.defaultName}
            onGenerate={(t) =>
              guard(
                'Replace your bracket?',
                'You have a bracket with results saved. Generating a new one will replace it.',
                'Replace',
                () => start(t)
              )
            }
            onResume={tournament ? () => setHome(false) : null}
          />
        </>
      )}

      {showBracket && undoPlacement === 'float' && <UndoRedo history={history} floating />}

      {tools && <DataTools state={state} onImport={importFile} onClose={() => setTools(false)} />}
      {confirm && (
        <Modal
          title={confirm.title}
          confirmLabel={confirm.label}
          danger={!confirm.safe}
          onConfirm={() => {
            confirm.action()
            setConfirm(null)
          }}
          onClose={() => setConfirm(null)}
        >
          <p>{confirm.message}</p>
        </Modal>
      )}
      <Footer />
    </div>
  )
}
