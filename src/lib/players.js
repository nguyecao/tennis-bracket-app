import { BYE, roundName, drawsOf } from './bracket'
import { isPoolPlay } from './groups'

const isReal = (p) => p && p !== BYE

// Where a player stands in one bracket (main draw or consolation):
//   { state: 'champion' } | { state: 'out', round } | { state: 'in', round, opponent, matchId } | null (not in it)
function bracketStatus(rounds, name) {
  if (!rounds) return null
  let last = null
  rounds.forEach((matches, r) =>
    matches.forEach((m) => {
      if (m.a === name || m.b === name) last = { r, m }
    })
  )
  if (!last) return null
  const { r, m } = last
  const round = roundName(rounds[r].length)
  if (m.winner === name) return { state: 'champion' } // won their latest match = won the final
  if (isReal(m.winner)) return { state: 'out', round }
  const opponent = m.a === name ? m.b : m.a
  return { state: 'in', round, opponent: isReal(opponent) ? opponent : null, matchId: m.id }
}

// One summary per player, for the Players tab.
export function playerSummaries(t, brackets) {
  const { groups, main } = brackets
  const draws = drawsOf(brackets)
  // Everyone in the tournament: seed order when ranked, otherwise A–Z
  const everyone = groups
    ? groups.flatMap((g) => g.players)
    : t.slots.filter(isReal)
  const names = t.seeds ? [...t.seeds] : [...everyone].sort((a, b) => a.localeCompare(b))

  const allMatches = [
    ...(groups || []).flatMap((g) => g.matches),
    ...draws.flatMap((d) => d.rounds.flat()),
  ].filter((m) => isReal(m.a) && isReal(m.b) && isReal(m.winner))

  return names.map((name) => {
    const played = allMatches.filter((m) => m.a === name || m.b === name)
    const wins = played.filter((m) => m.winner === name).length

    let group = null
    const g = groups?.find((x) => x.players.includes(name))
    if (g) {
      const place = g.table.findIndex((r) => r.name === name)
      group = {
        name: g.name,
        place: place + 1,
        wins: g.table[place].w,
        losses: g.table[place].l,
        done: g.done,
        // group matches still to play: [{ id, opponent }]
        // flights: share of games won in pool play
        pct: t.flights ? g.table[place] : null,
        upcoming: g.matches
          .filter((m) => !m.winner && (m.a === name || m.b === name))
          .map((m) => ({ id: m.id, opponent: m.a === name ? m.b : m.a })),
        out: g.done && !isPoolPlay(t.advance) && place >= t.advance && !!main, // didn't make the Main Draw
        // Round robin with no Main Draw: the group winner is the champion (once any tie at the top is settled)
        champion:
          !main && groups.length === 1 && g.done && place === 0 &&
          !(g.openTie && g.table[0].tieKey && g.table[0].tieKey === g.table[1]?.tieKey),
      }
    }

    return {
      name,
      wins,
      losses: played.length - wins,
      group,
      // where they stand in each draw they're in: [{ title, label, short, status }]
      draws: draws
        .map((d) => ({
          // the Main Draw needs no label; others say which: "Consolation: ", "Gold: "
          label: d.key === 'main' && !brackets.flights ? '' : `${d.title}: `,
          short: d.key === 'main' && !brackets.flights ? '' : d.key === 'consolation' ? 'Cons. ' : `${d.title}: `,
          status: bracketStatus(d.rounds, name),
        }))
        .filter((d) => d.status),
    }
  })
}
