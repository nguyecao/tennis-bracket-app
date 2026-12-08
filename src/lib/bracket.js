import { getGroups, mainDrawFromGroups, flightsFromGroups, FLIGHT_COUNTS, FLIGHT_SPLITS } from './groups'
import { scoreWinner, isScore } from './scores'
import { isInfo } from './info'
import { isTimes } from './times'
import { isCourtList, isMatchCourts, isPlaying } from './courts'
import { isEntrants } from './entrants'
export const BYE = '__BYE__'

// Standard seeding order, e.g. size 8 -> [1, 8, 4, 5, 2, 7, 3, 6]
export function seedOrder(size) {
  let order = [1]
  while (order.length < size) {
    const sum = order.length * 2 + 1
    order = order.flatMap((s) => [s, sum - s])
  }
  return order
}

// "Final", "Semifinals", "Quarterfinals", "Round of 16"... from the number of matches in a round
export function roundName(matches) {
  if (matches === 1) return 'Final'
  if (matches === 2) return 'Semifinals'
  if (matches === 4) return 'Quarterfinals'
  return `Round of ${matches * 2}`
}

export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Players in seed order -> first-round slots (padded to a power of 2 with byes).
// Top seeds get the byes.
export function makeSlots(players) {
  let size = 2
  while (size < players.length) size *= 2
  return seedOrder(size).map((seed) => players[seed - 1] ?? BYE)
}

// Who wins a match? null = not decided yet
function decide(a, b, picked) {
  if (a === BYE && b === BYE) return BYE
  if (a === BYE) return b
  if (b === BYE) return a
  if (a && b && (picked === a || picked === b)) return picked
  return null
}

// Build every round from the first-round slots and the saved winners.
export function buildRounds(slots, winners, prefix) {
  const rounds = []
  let entries = slots
  for (let r = 0; entries.length >= 2; r++) {
    const matches = []
    for (let i = 0; i < entries.length; i += 2) {
      const id = `${prefix}${r}-${i / 2}`
      const [a, b] = [entries[i], entries[i + 1]]
      matches.push({ id, a, b, winner: decide(a, b, winners[id]) })
    }
    rounds.push(matches)
    entries = matches.map((m) => m.winner)
  }
  return rounds
}

function loserOf(m) {
  if (m.a === BYE || m.b === BYE) return BYE
  if (!m.winner) return null
  return m.winner === m.a ? m.b : m.a
}

// Consolation = everyone who loses their FIRST match
// (round 1, or round 2 for players who had a bye).
export function consolationSlots(main) {
  const [r1, r2] = main
  return r1.map((m, i) => {
    if (m.a !== BYE && m.b !== BYE) return loserOf(m)
    const p = m.winner // player who got the bye
    if (p === BYE || !r2) return BYE
    const lost = loserOf(r2[Math.floor(i / 2)])
    if (lost === null) return null
    return lost === p ? p : BYE
  })
}

// Everything the screen needs, worked out from the saved tournament:
// groups (group stage only), main draw rounds, consolation rounds, and placeholder labels
// for Main Draw spots still waiting on a group.
// flights (pool play then flights): [{ key, name, rounds, labels }] for Gold, Silver..., where
// Gold is also `main` (its match ids start with 'm' like the Main Draw's).
export function getBrackets(t) {
  let groups = null
  let slots = t.slots
  let labels = null
  let drawSeeds = null // Main Draw seeds earned in the group stage
  let flights = null
  if (t.format === 'groups') {
    groups = getGroups(t)
    if (t.flights) {
      const fs = flightsFromGroups(groups, t.flights, t.seeds || groups.flatMap((g) => g.players), t.flightSplit)
      flights = fs.map((f) => ({ key: f.key, name: f.name, rounds: buildRounds(f.slots, t.winners, f.prefix), labels: f.labels }))
      drawSeeds = Object.assign({}, ...fs.map((f) => f.seeds))
      slots = fs[0].slots
      labels = fs[0].labels
    } else {
      const draw = mainDrawFromGroups(groups, t.advance)
      slots = draw?.slots ?? null
      labels = draw?.labels ?? null
      drawSeeds = draw?.seeds ?? null
    }
  }
  const main = flights ? flights[0].rounds : slots ? buildRounds(slots, t.winners, 'm') : null
  const consolation =
    main && !flights && t.consolation && slots.length >= 4
      ? buildRounds(consolationSlots(main), t.winners, 'c')
      : null
  // Attach each match's score (only if it still belongs to the same two players)
  const draws = flights ? flights.map((f) => f.rounds) : [main, consolation]
  const all = [...(groups || []).flatMap((g) => g.matches), ...draws.flatMap((rounds) => (rounds || []).flat())]
  for (const m of all) {
    const s = t.scores?.[m.id]
    m.score = s && s.a === m.a && s.b === m.b ? s.sets : null
  }
  return { groups, main, consolation, flights, labels, drawSeeds, all }
}

// The tournament's knockout draws, in order: the Main Draw and Consolation, or the flights
// (Gold, Silver...). Each: { key, title, rounds, labels, prefix } where prefix starts the match
// ids and `title` is what the draw is called ("Main Draw", "Consolation", "Gold").
export function drawsOf(brackets) {
  if (brackets.flights)
    return brackets.flights.map((f) => ({ key: f.key, title: f.name, rounds: f.rounds, labels: f.labels, prefix: f.rounds[0]?.[0]?.id.replace(/\d.*$/, '') }))
  return [
    brackets.main && { key: 'main', title: 'Main Draw', rounds: brackets.main, labels: brackets.labels, prefix: 'm' },
    brackets.consolation && { key: 'consolation', title: 'Consolation', rounds: brackets.consolation, labels: null, prefix: 'c' },
  ].filter(Boolean)
}

// The draw a knockout match belongs to (null for group matches)
export const drawOfMatch = (brackets, id) => drawsOf(brackets).find((d) => d.rounds.some((ms) => ms.some((m) => m.id === id))) || null

// Drop any picks that no longer apply (e.g. an earlier result or a group's order changed
// and that player is no longer in the match).
function prune(t) {
  const { all } = getBrackets(t)
  const kept = {}
  const scores = {}
  for (const m of all) {
    if (t.winners[m.id] && t.winners[m.id] === m.winner) kept[m.id] = m.winner
    if (m.score) scores[m.id] = t.scores[m.id]
  }
  return { ...t, winners: kept, ...(t.scores ? { scores } : {}), ...(t.playing ? { playing: stillPlaying(t.playing, all) } : {}) }
}

// A match leaves its court once it has a result, or if it no longer has its two players
// (an earlier result changed)
export const readyToPlay = (m) => !!m && !!m.a && !!m.b && m.a !== BYE && m.b !== BYE && !m.winner
function stillPlaying(playing, all) {
  const out = {}
  for (const m of all) if (playing[m.id] && readyToPlay(m)) out[m.id] = playing[m.id]
  return out
}

// Clear results: every match back to unplayed (matches on court that still have their players stay on)
export const withoutResults = (t) => prune({ ...t, winners: {}, tieOrder: {}, scores: {} })

// Save a match score (an empty list clears it). If the score shows who won,
// that player is set as the winner automatically.
export function withScore(t, id, sets) {
  const m = getBrackets(t).all.find((x) => x.id === id)
  if (!m) return t
  const scores = { ...t.scores }
  if (sets.length) scores[id] = { a: m.a, b: m.b, sets }
  else delete scores[id]
  let next = { ...t, scores }
  // A new group score can change set/game tiebreaks, so the host's tie order for that group resets
  const group = /^g(\d+)-/.exec(id)?.[1]
  if (group != null && next.tieOrder?.[group]) {
    next.tieOrder = { ...next.tieOrder }
    delete next.tieOrder[group]
  }
  const w = scoreWinner(sets, m.a, m.b)
  if (w && next.winners[id] !== w) next = withPick(next, id, w)
  return prune(next)
}

// Toggle a winner (click again to undo), then tidy up anything that depended on it.
export function withPick(t, id, name) {
  const winners = { ...t.winners }
  if (winners[id] === name) delete winners[id]
  else winners[id] = name

  // A saved score that says someone else won (or the pick was undone) no longer fits
  let scores = t.scores
  const s = scores?.[id]
  if (s && scoreWinner(s.sets, s.a, s.b) && scoreWinner(s.sets, s.a, s.b) !== winners[id]) {
    scores = { ...scores }
    delete scores[id]
  }

  // A changed group result can create different ties, so the host's tie order for that
  // group no longer applies.
  let tieOrder = t.tieOrder
  const group = /^g(\d+)-/.exec(id)?.[1]
  if (group != null && tieOrder?.[group]) {
    tieOrder = { ...tieOrder }
    delete tieOrder[group]
  }
  return prune({ ...t, winners, tieOrder, ...(scores ? { scores } : {}) })
}

// Host put tied group players in order. This can change who advances, so tidy the Main Draw.
export function withTieOrder(t, group, order) {
  return prune({ ...t, tieOrder: { ...t.tieOrder, [group]: order } })
}

// Sanity-check a tournament from localStorage or from a live room.
const isNameList = (l) => Array.isArray(l) && l.every((s) => typeof s === 'string')

export function isTournament(t) {
  if (!t || typeof t !== 'object' || !t.winners || typeof t.winners !== 'object') return false
  if (t.seeds != null && !isNameList(t.seeds)) return false
  if (t.name != null && (typeof t.name !== 'string' || t.name.length > 100)) return false
  if (t.date != null && !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return false
  if (t.info != null && !isInfo(t.info)) return false
  if (t.times != null && !isTimes(t.times)) return false
  if (t.courts != null && !isCourtList(t.courts)) return false
  if (t.entrants != null && !isEntrants(t.entrants)) return false
  if (t.matchCourts != null && !isMatchCourts(t.matchCourts)) return false
  if (t.playing != null && !isPlaying(t.playing)) return false
  if (t.scoring != null && typeof t.scoring !== 'boolean') return false
  if (t.scoreTiebreak != null && typeof t.scoreTiebreak !== 'boolean') return false
  if (t.suggest != null && !['empty', 'fill', 'off'].includes(t.suggest)) return false
  if (t.queue != null && !(Array.isArray(t.queue) && t.queue.length <= 64 && t.queue.every((id) => typeof id === 'string' && id.length <= 24))) return false
  if (t.scores != null && (typeof t.scores !== 'object' || !Object.values(t.scores).every(isScore))) return false

  if (t.format === 'groups') {
    return (
      Array.isArray(t.groups) &&
      t.groups.length >= 1 &&
      t.groups.every((g) => typeof g?.name === 'string' && isNameList(g.players) && g.players.length >= 2) &&
      (t.advance === 'all' ||
        (Number.isInteger(t.advance) &&
          t.advance >= 1 &&
          t.groups.every((g) => g.players.length > t.advance || t.groups.length * t.advance === 1))) &&
      (t.tieOrder == null || Object.values(t.tieOrder).every(isNameList)) &&
      // flights: only after pool play, and every flight needs at least 2
      (t.flights == null ||
        (t.advance === 'all' &&
          FLIGHT_COUNTS.includes(t.flights) &&
          (t.flightSplit == null || FLIGHT_SPLITS.includes(t.flightSplit)) &&
          t.groups.reduce((n, g) => n + g.players.length, 0) >= t.flights * 2))
    )
  }

  const n = t.slots?.length
  return isNameList(t.slots) && n >= 2 && (n & (n - 1)) === 0
}
