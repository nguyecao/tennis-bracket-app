import { BYE } from '../lib/bracket'
import { formatTime } from '../lib/times'
import { useArrange } from './Arrange'

// One match: two player buttons. Clickable only when both players are known.
// labels (optional): text for empty spots, e.g. "Group A · 1st" in a Main Draw fed by groups.
// arriving (optional): [top, bottom] — true for a player who just advanced into this match.
// followed (optional): Set of highlighted players.
// onScore (optional, host with scoring on): opens the score editor for this match.
// time (optional): { value: "HH:MM" | null, court: name | null, addLabel, onEdit (host),
//   live: court | null, onLive (host), onDragStart (host, with a mouse) }.
//   Shown just above the match, e.g. "🕘 9:30 AM · Court 2", or "● Live · Court 2" while it's on
//   court (the host can click that to move it or take it off). onDragStart(event, element): the
//   host can drag the match onto a court.
// arrange (optional, setup preview): { slots: [itemA, itemB], match: item } to move this match's
//   players, or the whole match by its handle (see Arrange.jsx)
export default function Match({ match, onPick, seedOf, labels, arriving, followed, onScore, time, arrange }) {
  const { id, a, b, winner, score } = match
  const playable = a && b && a !== BYE && b !== BYE && !!onPick
  const hasBye = a === BYE || b === BYE
  const ctx = useArrange()
  const arr = arrange && ctx
  const grip = arr && arrange.match && arr.props(arrange.match, `Move the match ${a === BYE ? 'Bye' : a} vs ${b === BYE ? 'Bye' : b}`)
  const matchBox = arr && arrange.match && arr.box(arrange.match)
  const live = time?.live && !hasBye ? time.live : null
  const isSet = !live && !!(time?.value || time?.court)
  // Host: "+ Time" on matches still to be played (finished ones keep theirs if they have one)
  const canAdd = time?.onEdit && !live && !isSet && !winner && !hasBye
  const text = time?.value
    ? `🕘 ${formatTime(time.value)}${time.court ? ` · ${time.court}` : ''}`
    : `📍 ${time?.court}`

  return (
    // A bye shows no time or score bar but keeps their space, so it's the same height as the
    // matches beside it and the bracket lines still meet where the next match is
    <div
      className={`match${score ? ' scored' : ''}${time ? ' timed' : ''}${live ? ' on-court' : ''}${onScore && hasBye ? ' bar-space' : ''}${matchBox ? ` ${matchBox.className}` : ''}`}
      data-match={id}
      data-arr-match={matchBox?.['data-arr-match']}
      onPointerDown={time?.onDragStart ? (e) => time.onDragStart(e, e.currentTarget) : undefined}
    >
      {live &&
        (time.onLive ? (
          <button className="match-time live" onClick={time.onLive} title={`On ${live} now: move it or take it off`}>
            <i aria-hidden="true" />
            <span>Live · {live}</span>
          </button>
        ) : (
          <span className="match-time live" title={`Being played on ${live}`}>
            <i aria-hidden="true" />
            <span>Live · {live}</span>
          </span>
        ))}
      {isSet && !hasBye && (
        time.onEdit ? (
          <button className="match-time" onClick={time.onEdit} title="Change the time or court">
            <span>{text}</span>
          </button>
        ) : (
          <span className="match-time" title={text}>
            <span>{text}</span>
          </span>
        )
      )}
      {canAdd && (
        <button className="match-time add" onClick={time.onEdit} title="Schedule this match">
          {time.addLabel || '+ Time'}
        </button>
      )}
      {grip && (
        <button {...grip} className="arrange-grip" title="Drag to move this match (or tap it, then tap another match's handle)">
          <GripIcon />
        </button>
      )}
      {[a, b].map((p, k) => {
        const real = p && p !== BYE
        const cls = !real ? 'empty' : !winner ? '' : winner === p ? 'won' : 'lost'
        const move = arr && arrange.slots && arr.props(arrange.slots[k], `Move ${p === BYE ? 'bye' : p}`)
        return (
          <button
            key={k}
            disabled={!playable && !move}
            onClick={() => onPick(id, p)}
            title={real ? p : undefined}
            {...move}
            className={`player ${cls}${real && arriving?.[k] ? ' arrive' : ''}${real && followed?.has(p) ? ' followed' : ''}${move ? ` ${move.className}` : ''}`}
          >
            {real && seedOf(p) && <span className="seed">{seedOf(p)}</span>}
            <span className="name">{p === BYE ? 'BYE' : p || labels?.[k] || 'TBD'}</span>
            {score && (
              // Set scores, scoreboard style; the set winner's number is bold
              <span className="sets">
                {score.map((set, i) => (
                  <span key={i} className={set[k] > set[1 - k] ? 'set-won' : ''}>
                    {set[k]}
                  </span>
                ))}
              </span>
            )}
          </button>
        )
      })}
      {onScore && playable && (
        <button className="score-bar" onClick={() => onScore(match)}>
          {score ? 'Edit score' : '+ Add score'}
        </button>
      )}
    </div>
  )
}

// Six dots: the handle for dragging a whole match
function GripIcon() {
  return (
    <svg className="grip-icon" viewBox="0 0 10 16" aria-hidden="true">
      {[3, 8, 13].map((y) => [2.5, 7.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" />))}
    </svg>
  )
}
