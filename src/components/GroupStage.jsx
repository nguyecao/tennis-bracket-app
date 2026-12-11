import { useLayoutEffect, useRef } from 'react'
import Match from './Match'
import { useArrange } from './Arrange'
import { isPoolPlay, groupWord, roundRobinChampion, overallRanking, flightSizes, pctText } from '../lib/groups'

// All groups: standings table + round-robin matches for each.
// scoreTiebreak: standings also use set and game difference (shown as extra columns).
// timeFor (optional): (match, where) -> the time shown above a match (see Match)
// flights (pool play then flights): the playoff draws [{ key, title }]; pools are ranked by share
// of games won, and an overall table shows where everyone is headed. entryOrder: the entry list
// (the last tiebreak across pools).
export default function GroupStage({ groups, words: w, advance, hasMainDraw, onPick, onReorder, seedOf, followed, onScore, onShowMain, scoreTiebreak, timeFor, flights = null, flightSplit, entryOrder = null }) {
  const allDone = groups.every((g) => g.done)
  const champion = roundRobinChampion(groups, hasMainDraw)
  const pools = isPoolPlay(advance) // everyone goes on; results only decide seeding
  const word = groupWord(advance)

  return (
    <section className="card">
      <h2>
        {groups.length === 1 ? 'Round Robin' : 'Group Stage'}
        {champion && <span className="champ">🏆 {champion}</span>}
      </h2>
      <p className="muted group-help">
        {flights ? (
          <>
            Everyone goes on to the playoffs: {flights.map((f) => f.title).join(', ')}. {w.Many} are ranked by the share of
            games they win in the groups (then wins, then game difference), and split in that order: the best to{' '}
            {flights[0].title}, the next to {flights[1].title}
            {flights.length > 2 ? ', and so on' : ''}.{' '}
            {onReorder ? `Use ▲▼ to order ${w.many} still tied within a group.` : ''}
          </>
        ) : pools
          ? 'Everyone goes on to the Main Draw; group results decide the seeds (all group winners first, then 2nd places, and so on). '
          : hasMainDraw
            ? `Top ${advance} in each group advance to the Main Draw. `
            : 'Everyone plays everyone; the best record wins. '}
        {!flights && (
          <>
            Ties are broken by head-to-head{scoreTiebreak ? ', then set difference, then game difference' : ''}
            {onReorder ? `; use ▲▼ to order ${w.many} who are still tied.` : '.'}
          </>
        )}
      </p>

      {allDone && hasMainDraw && (
        <div className="notice-bar">
          {groups.length === 1 ? 'Round robin' : 'Group stage'} complete. {flights ? 'The playoffs are set.' : 'The Main Draw is set.'}
          <button className="primary" onClick={onShowMain}>
            {flights ? 'View playoffs →' : 'View Main Draw →'}
          </button>
        </div>
      )}

      <div className="groups">
        {groups.map((g) => (
          <GroupCard
            key={g.index}
            w={w}
            group={g}
            advance={pools ? 0 : hasMainDraw ? advance : 1}
            word={word}
            followed={followed}
            onScore={onScore}
            scoreTiebreak={scoreTiebreak}
            pct={!!flights}
            timeFor={timeFor}
            onPick={onPick}
            onReorder={onReorder}
            seedOf={seedOf}
          />
        ))}
      </div>

      {flights && <PlayoffSeeding groups={groups} flights={flights} split={flightSplit} w={w} word={word} entryOrder={entryOrder} followed={followed} done={allDone} />}
    </section>
  )
}

// Pool play then flights: everyone ranked across all pools, and the playoff bracket each place
// goes to. Until every pool is finished it's the standings so far ("if pool play ended now").
function PlayoffSeeding({ groups, flights, split, w, word, entryOrder, followed, done }) {
  const ranking = overallRanking(groups, entryOrder || groups.flatMap((g) => g.players))
  const sizes = flightSizes(ranking.length, flights.length, split)
  const flightOf = (rank) => {
    let end = 0
    for (let f = 0; f < sizes.length; f++) if (rank <= (end += sizes[f])) return f
    return sizes.length - 1
  }
  const started = groups.some((g) => g.played > 0)
  // A winner picked without a score adds no games, so it can't count toward the ranking
  const unscored = groups.reduce((n, g) => n + g.matches.filter((m) => m.winner && !m.score?.length).length, 0)
  return (
    <div className="playoff-seeding">
      <h3>Playoff seeding</h3>
      {unscored > 0 && (
        <p className="tie-note">
          {unscored === 1 ? '1 group result has' : `${unscored} group results have`} no score, so {unscored === 1 ? 'it doesn\'t' : 'they don\'t'}{' '}
          count toward games won. Tap “+ Add score” on {unscored === 1 ? 'it' : 'them'} to include {unscored === 1 ? 'it' : 'them'}.
        </p>
      )}
      <p className="muted">
        {done
          ? 'Final order after the groups.'
          : started
            ? "As it stands now. It's set once every group is finished."
            : `${sizes.map((n, f) => `${n} to ${flights[f].title}`).join(', ')}. The order is set by the groups.`}
      </p>
      {started && (
        <table className="standings seeding-table">
          <thead>
            <tr>
              <th className="num-col">#</th>
              <th className="player-col">{w.One}</th>
              <th className="num-col">{word}</th>
              <th className="num-col">W–L</th>
              <th className="num-col" title="Share of games won">Games</th>
              <th className="flight-col">Playoffs</th>
            </tr>
          </thead>
          <tbody>
            {ranking.map((r, i) => {
              const f = flightOf(r.rank)
              const first = i > 0 && flightOf(r.rank - 1) !== f
              return (
                <tr key={r.name} className={`${first ? 'flight-start' : ''}${followed?.has(r.name) ? ' followed' : ''}`}>
                  <td>{r.rank}</td>
                  <td className="player-col" title={r.name}>
                    <div className="player-cell">
                      <span className="name">{r.name}</span>
                    </div>
                  </td>
                  <td>{r.group}</td>
                  <td>
                    {r.w}–{r.l}
                  </td>
                  <td title={`${r.won}–${r.lost} in games`}>{pctText(r)}</td>
                  <td className="flight-col">
                    <span className={`flight-chip flight-${flights[f].key}`}>{flights[f].title}</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}

// +3 / 0 / −2 for set and game difference
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

// Smoothly slide table rows to their new position whenever the order changes
// (tie arrows, or a result that changes the standings). Returns a ref setter per row.
function useRowSlide(order) {
  const rows = useRef(new Map())
  const before = useRef(new Map())
  useLayoutEffect(() => {
    const now = new Map()
    rows.current.forEach((el, key) => now.set(key, el.offsetTop))
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!calm) {
      now.forEach((top, key) => {
        const was = before.current.get(key)
        if (was != null && was !== top) {
          rows.current.get(key).animate(
            [{ transform: `translateY(${was - top}px)` }, { transform: 'none' }],
            { duration: 320, easing: 'cubic-bezier(.2,.7,.3,1)' }
          )
        }
      })
    }
    before.current = now
  }, [order])
  return (key) => (el) => (el ? rows.current.set(key, el) : rows.current.delete(key))
}

// advance: how many rows to mark as going through (0 in pool play, where everyone does)
function GroupCard({ group, w, advance, word, onPick, onReorder, seedOf, followed, onScore, scoreTiebreak, pct, timeFor }) {
  const { table, rounds, played, matches, done, tiesSet } = group
  const rowRef = useRowSlide(table.map((r) => r.name).join('|'))

  // Swap a still-tied player with the one above/below, saving the new order for this group
  function swap(e, i, dir) {
    const order = table.map((r) => r.name)
    ;[order[i], order[i + dir]] = [order[i + dir], order[i]]
    onReorder(group.index, order)
    // A player moved to the end of their tie has this arrow switched off, which would drop
    // keyboard focus to the page: hand it to the row's other arrow instead
    const button = e.currentTarget
    requestAnimationFrame(() => {
      if (button.disabled) button.parentElement?.querySelector('button:not(:disabled)')?.focus()
    })
  }
  // Ties only matter once every match in the group is played. The host can reorder tied
  // players with the arrows; once they have, everyone sees plain positions instead of "=".
  const tied = (i) => done && !!table[i]?.tieKey
  const tiedWith = (i, j) => tied(i) && tied(j) && table[i].tieKey === table[j].tieKey
  const showEquals = (i) => tied(i) && !tiesSet
  // Only make room for the ▲▼ column when there is a tie to order
  const showArrows = onReorder && done && table.some((r) => r.tieKey)
  // Setup preview: players can be moved to another spot in this group or another group
  const arr = useArrange()
  const moveProps = (name) => {
    if (!arr) return null
    const p = arr.props({ kind: 'gp', group: group.index, name }, `Move ${name}`)
    return {
      ...p,
      role: 'button',
      tabIndex: 0,
      onKeyDown: (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        p.onClick()
      },
    }
  }

  return (
    <div className={`group${done ? ' done' : ''}`} data-group={group.index}>
      <div className="group-head">
        <h3>
          {word} {group.name}
        </h3>
        <span className="muted">
          {done ? 'Complete' : `${played}/${matches.length} played`}
        </span>
      </div>

      {/* Kept in the page while hidden so it can slide open and closed, easing the table and
          matches below into place instead of making them jump */}
      {onReorder && (
        <div className={`tie-reveal${group.openTie ? ' open' : ''}`} inert={!group.openTie}>
          <div>
            <p className="tie-note">{w.Many} marked = are still tied. Use ▲▼ to set their order.</p>
          </div>
        </div>
      )}

      <table className="standings">
        <thead>
          <tr>
            <th className="num-col">#</th>
            <th className="player-col">{w.One}</th>
            <th className="num-col">W</th>
            <th className="num-col">L</th>
            {pct && <th className="diff-col" title="Share of games won">Games</th>}
            {scoreTiebreak && (
              <>
                <th className="diff-col" title="Set difference">Sets</th>
                <th className="diff-col" title="Game difference">Games</th>
              </>
            )}
            {showArrows && <th className="tie-col" aria-label="Order ties" />}
          </tr>
        </thead>
        <tbody>
          {table.map((r, i) => {
            const move = moveProps(r.name)
            return (
            <tr
              key={r.name}
              ref={rowRef(r.name)}
              {...move}
              className={`${i < advance ? 'advancing' : ''}${followed?.has(r.name) ? ' followed' : ''}${move ? ` ${move.className}` : ''}`}
            >
              <td title={showEquals(i) ? 'Tied' : undefined}>{showEquals(i) ? '=' : i + 1}</td>
              <td className="player-col" title={r.name}>
                <div className="player-cell">
                  {seedOf(r.name) && <span className="seed">{seedOf(r.name)}</span>}
                  <span className="name">{r.name}</span>
                  {done && i < advance && <span className="q">✓</span>}
                </div>
              </td>
              <td>{r.w}</td>
              <td>{r.l}</td>
              {pct && <td className="diff" title={`${r.won}–${r.lost} in games`}>{pctText(r)}</td>}
              {scoreTiebreak && (
                <>
                  <td className="diff">{signed(r.sets)}</td>
                  <td className="diff">{signed(r.games)}</td>
                </>
              )}
              {showArrows && (
                <td className="tie-arrows">
                  {/* Both spots are always there so arrows line up in columns. A tied player already
                      at the top (or bottom) of their tie gets a faded, disabled arrow. */}
                  {tied(i) ? (
                    <button
                      aria-label={`Move ${r.name} up`}
                      disabled={!tiedWith(i, i - 1)}
                      onClick={(e) => swap(e, i, -1)}
                    >
                      ▲
                    </button>
                  ) : (
                    <span className="arrow-spot" />
                  )}
                  {tied(i) ? (
                    <button
                      aria-label={`Move ${r.name} down`}
                      disabled={!tiedWith(i, i + 1)}
                      onClick={(e) => swap(e, i, 1)}
                    >
                      ▼
                    </button>
                  ) : (
                    <span className="arrow-spot" />
                  )}
                </td>
              )}
            </tr>
            )
          })}
        </tbody>
      </table>

      <div className="group-matches">
        {rounds.map((pairs, r) => (
          <div key={r}>
            <h4>Round {r + 1}</h4>
            {pairs.map((m) => (
              <Match
                key={m.id}
                match={m}
                onPick={onPick}
                seedOf={seedOf}
                followed={followed}
                onScore={onScore}
                time={timeFor?.(m, `${word} ${group.name} · Round ${r + 1}`)}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
