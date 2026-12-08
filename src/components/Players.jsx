import { useState } from 'react'
import { playerSummaries } from '../lib/players'
import { formatTime } from '../lib/times'
import { ordinal, pctText } from '../lib/groups'

// Every player with where they stand. Tap one to highlight them (★) across all tabs.
// alertsOn / onAlertsChange (viewers only): the Match alerts switch. Leave out to hide it.
// live: { [matchId]: court } for matches on court right now
export default function Players({ t, words: w, brackets, groupWord, seedOf, followed, onToggle, onClear, alertsOn = null, onAlertsChange, live = {} }) {
  const sched = { times: t.times || {}, courts: t.matchCourts || {}, live }
  const [search, setSearch] = useState('')
  const all = playerSummaries(t, brackets)
  const query = search.trim().toLowerCase()
  const shown = query ? all.filter((p) => p.name.toLowerCase().includes(query)) : all

  return (
    <section className="card">
      {/* "Clear highlights" lives in the heading row, which is always there, so showing or
          hiding it never moves the player list */}
      <h2>
        {w.Many}
        {followed.size > 0 && (
          <button className="text-button clear-highlights" onClick={onClear}>
            Clear highlights ({followed.size})
          </button>
        )}
      </h2>
      {alertsOn !== null && (
        <label className="alerts-row">
          <span>
            <b>🔔 Match alerts</b>
            <span className="muted">Get a heads-up when a ★ {w.one} finishes a match</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch-input"
            checked={alertsOn}
            onChange={(e) => onAlertsChange(e.target.checked)}
          />
        </label>
      )}
      <p className="muted group-help">
        Tap a {w.one} to highlight them with ★ in every tab. Highlights are only on this device.
      </p>

      {all.length > 8 && (
        <div className="players-tools">
          <input
            className="name-input"
            type="search"
            placeholder={`Search ${all.length} ${w.many}`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      <ul className="player-list">
        {shown.map((p) => {
          const on = followed.has(p.name)
          return (
            <li key={p.name}>
              <button
                className={`player-row${on ? ' followed' : ''}`}
                aria-pressed={on}
                onClick={() => onToggle(p.name)}
              >
                <span className="star" aria-hidden="true">{on ? '★' : '☆'}</span>
                <span className="pl-main">
                  <span className="pl-name">
                    {seedOf(p.name) && <span className="seed">{seedOf(p.name)}</span>}
                    <span className="name">{p.name}</span>
                  </span>
                  {statusLines(p, groupWord, sched).map((line, i) => (
                    <span key={i} className={`pl-status ${line.tone || ''}`} title={line.text}>
                      <span className="wide-only">{line.text}</span>
                      <span className="narrow-only">{line.short}</span>
                    </span>
                  ))}
                </span>
                <span className="pl-record" title="Wins–losses">
                  {p.wins}–{p.losses}
                </span>
              </button>
            </li>
          )
        })}
        {shown.length === 0 && <li className="muted">No {w.many} match “{search}”.</li>}
      </ul>
    </section>
  )
}

// Plain-English status, e.g. "In Semifinals · vs Rafa", "Out in Quarterfinals", "🏆 Champion".
// Each line also has a short form for phones, e.g. "SF vs Rafa", "Out in QF".
const SHORT_ROUND = { Final: 'Final', Semifinals: 'SF', Quarterfinals: 'QF' }
const shortRound = (round) => SHORT_ROUND[round] || round.replace('Round of ', 'R')

// sched: { times, courts, live } by match id; a player's next scheduled match shows its time and
// court, or the court they're on right now
function statusLines(p, word, { times, courts, live } = {}) {
  const lines = []
  // the time and court get their own line, so a narrow phone never cuts them off
  const timeLine = (matchId, opponent) => {
    if (live?.[matchId]) {
      const vs = opponent ? ` vs ${opponent}` : ''
      lines.push({
        text: `On court now${vs} 📍\u00a0${live[matchId]}`,
        short: `On court${vs} 📍\u00a0${live[matchId]}`,
        tone: 'time-line live-line',
      })
      return
    }
    const time = times?.[matchId] && formatTime(times[matchId])
    const court = courts?.[matchId]
    if (!time && !court) return
    const vs = opponent ? `vs ${opponent}` : ''
    lines.push(
      time
        ? {
            text: `🕘 Next match ${vs ? `${vs} ` : ''}at ${time}${court ? ` 📍\u00a0${court}` : ''}`,
            short: `🕘 ${time}${vs ? ` ${vs}` : ''}${court ? ` 📍\u00a0${court}` : ''}`,
            tone: 'time-line',
          }
        : {
            text: `📍 ${court} · Next match${vs ? ` ${vs}` : ''}`,
            short: `📍 ${court}${vs ? ` · ${vs}` : ''}`,
            tone: 'time-line',
          },
    )
  }

  if (p.group) {
    const g = p.group
    const record = `${g.wins}–${g.losses}${g.pct ? ` · ${pctText(g.pct)} games` : ''}`
    const where = `${word} ${g.name}`
    if (g.champion) lines.push({ text: `🏆 Champion · ${record}`, short: '🏆 Champion', tone: 'champ-line' })
    else if (!g.done) {
      // their earliest timed group match still to play; else one with just a court
      const upcoming = g.upcoming || []
      const next =
        upcoming.find((m) => live?.[m.id]) ||
        upcoming.filter((m) => times?.[m.id]).sort((x, y) => times[x.id].localeCompare(times[y.id]))[0] ||
        upcoming.find((m) => courts?.[m.id])
      lines.push({ text: `${where} · ${record} so far`, short: `${where} · ${record}` })
      if (next) timeLine(next.id, next.opponent)
    }
    else if (g.out)
      lines.push({
        text: `Out in ${word.toLowerCase()} stage · ${ordinal(g.place)} in ${where}`,
        short: `Out · ${ordinal(g.place)} in ${where}`,
        tone: 'out',
      })
    else lines.push({ text: `${ordinal(g.place)} in ${where} · ${record}`, short: `${ordinal(g.place)} in ${where}` })
  }

  const bracket = (s, label, shortLabel) => {
    if (!s) return
    if (s.state === 'champion')
      lines.push({ text: `🏆 ${label}Champion`, short: `🏆 ${shortLabel}Champion`, tone: 'champ-line' })
    else if (s.state === 'out')
      lines.push({ text: `${label}Out in ${s.round}`, short: `${shortLabel}Out in ${shortRound(s.round)}`, tone: 'out' })
    else {
      lines.push({
        text: `${label}In ${s.round} · ${s.opponent ? `vs ${s.opponent}` : 'opponent TBD'}`,
        short: `${shortLabel}${shortRound(s.round)} ${s.opponent ? `vs ${s.opponent}` : '· TBD'}`,
        tone: 'alive',
      })
      timeLine(s.matchId)
    }
  }
  for (const d of p.draws) bracket(d.status, d.label, d.short)

  return lines
}
