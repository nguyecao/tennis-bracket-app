import { useState } from 'react'
import { withPick, withTieOrder, withScore } from '../lib/bracket'
import { useSavedState } from '../lib/storage'
import { useTheme } from '../lib/theme'
import { newChampions } from '../lib/champions'
import { withSchedule } from '../lib/courts'
import { useHistory, useUndoKeys } from '../lib/history'
import Header from './Header'
import Modal from './Modal'
import LiveControls from './LiveControls'
import Setup from './Setup'
import Tournament from './Tournament'
import UndoRedo, { undoPlacement } from './UndoRedo'

// The person running the tournament: enters names, picks winners, can go live.
// startAtHome: show the home (setup) page even if a bracket is saved, e.g. after leaving a room.
export default function Host({ startAtHome = false }) {
  const [state, update] = useSavedState()
  const [theme, setTheme] = useTheme()
  const { tournament } = state
  const [home, setHome] = useState(startAtHome)
  const showBracket = tournament && !home

  // Undo / redo for changes to the tournament. Every change below goes through change(next, label).
  const history = useHistory(tournament, (t) => update({ tournament: t }))
  const { change } = history
  useUndoKeys(history.undo, history.redo, !!showBracket)

  // Going live remembers the code, so Go live suggests it next time. forget: the code was
  // taken by someone else, so don't suggest it again.
  const changeRoom = (room, { forget = false } = {}) =>
    update(room ? { room, lastRoom: room } : { room: null, ...(forget && { lastRoom: null }) })

  // Start the tournament from the setup page's preview (arranged and scheduled as the host left it)
  function start(t) {
    setHome(false)
    update({
      date: '', // the next tournament defaults to its own day again
      draft: null, // the next tournament gets a fresh draw
      tournament: { ...t, created: Date.now() },
    })
  }

  // Click a player to make them the winner; click again to undo.
  // A result that decides a champion is checked with the host first: everyone watching
  // gets a celebration, so a mis-tap shouldn't crown the wrong player.
  function apply(next, label, { scored = false } = {}) {
    const crowned = newChampions(tournament, next)
    if (!crowned.length) return change(next, label)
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
      action: () => change(next, label),
    })
  }

  // The label finishes "Undo …" / "Redo …" in the buttons' tooltips
  const pick = (id, name) =>
    apply(withPick(tournament, id, name), tournament.winners[id] === name ? `removing ${name}'s win` : `${name}'s win`)

  const rename = (name) => change({ ...tournament, name }, 'name change')
  const redate = (date) => change({ ...tournament, date }, 'date change')
  const editInfo = (info) => change({ ...tournament, info }, 'info edit')
  const setTime = (matchId, value) =>
    change(withSchedule(tournament, matchId, value), tournament.courts?.length ? 'time & court' : 'match time')
  const saveScore = (id, sets) => apply(withScore(tournament, id, sets), sets?.length ? 'score' : 'removing the score', { scored: true })

  // Host's order for group players still tied after head-to-head
  // Ordering tied players can decide (or change) a round robin's champion, so it's checked too
  const reorder = (group, order) => apply(withTieOrder(tournament, group, order), 'tie order')

  // Ask before throwing away entered results.
  const hasResults = tournament && Object.keys(tournament.winners).length > 0
  const [scoringId, setScoringId] = useState(null) // match whose score box is open (told to viewers)
  const [confirm, setConfirm] = useState(null) // { title, message, label, action }
  const guard = (title, message, label, action) =>
    hasResults ? setConfirm({ title, message, label, action }) : action()

  const clearResults = () => change({ ...tournament, winners: {}, tieOrder: {}, scores: {} }, 'Clear results')
  const newTournament = () => update({ tournament: null })

  return (
    <div className={`app${showBracket && undoPlacement === 'float' ? ' has-undo-float' : ''}`}>
      <Header theme={theme} onThemeChange={setTheme}>
        {!home && (
          <LiveControls
            room={state.room}
            lastRoom={state.lastRoom}
            tournament={tournament}
            theme={theme.id}
            onRoomChange={changeRoom}
            cheers={state.cheers}
            scoring={scoringId}
            onCheersChange={(cheers) => update({ cheers })}
          />
        )}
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
      </Header>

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
          defaultName={theme.defaultName}
          shareRoom={state.room}
        />
      ) : (
        <Setup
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
      )}

      {showBracket && undoPlacement === 'float' && <UndoRedo history={history} floating />}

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
    </div>
  )
}
