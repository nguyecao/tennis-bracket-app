import { BYE } from '../lib/bracket'
import { formatTime } from '../lib/times'

// One match: two player buttons. Clickable only when both players are known.
// labels (optional): text for empty spots, e.g. "Group A · 1st" in a Main Draw fed by groups.
// arriving (optional): [top, bottom] — true for a player who just advanced into this match.
// followed (optional): Set of highlighted players.
// onScore (optional, host with scoring on): opens the score editor for this match.
// time (optional): { value: "HH:MM" | null, court: name | null, addLabel, onEdit (host) }.
//   Shown just above the match, e.g. "🕘 9:30 AM · Court 2".
export default function Match({ match, onPick, seedOf, labels, arriving, followed, onScore, time }) {
  const { id, a, b, winner, score } = match
  const playable = a && b && a !== BYE && b !== BYE && !!onPick
  const hasBye = a === BYE || b === BYE
  const isSet = !!(time?.value || time?.court)
  // Host: "+ Time" on matches still to be played (finished ones keep theirs if they have one)
  const canAdd = time?.onEdit && !isSet && !winner && !hasBye
  const text = time?.value
    ? `🕘 ${formatTime(time.value)}${time.court ? ` · ${time.court}` : ''}`
    : `📍 ${time?.court}`

  return (
    // A bye shows no time or score bar but keeps their space, so it's the same height as the
    // matches beside it and the bracket lines still meet where the next match is
    <div
      className={`match${score ? ' scored' : ''}${time ? ' timed' : ''}${onScore && hasBye ? ' bar-space' : ''}`}
      data-match={id}
    >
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
      {[a, b].map((p, k) => {
        const real = p && p !== BYE
        const cls = !real ? 'empty' : !winner ? '' : winner === p ? 'won' : 'lost'
        return (
          <button
            key={k}
            className={`player ${cls}${real && arriving?.[k] ? ' arrive' : ''}${real && followed?.has(p) ? ' followed' : ''}`}
            disabled={!playable}
            onClick={() => onPick(id, p)}
            title={real ? p : undefined}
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
