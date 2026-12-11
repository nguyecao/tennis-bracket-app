import { BYE, seedOrder } from './bracket'

// ---------- Group stage (round robin) ----------
// A tournament with format 'groups' stores:
//   groups:  [{ name: 'A', players: [...] }, ...]
//   advance: how many from each group go into the Main Draw
//   tieOrder: { [groupIndex]: [names...] }   host's order for players still tied
//   flights: 2–4 (optional, with advance 'all'): after pool play everyone goes into one of that
//            many playoff brackets (Gold, Silver, Bronze, Copper) by their overall ranking, which
//            is by percentage of games won (the college club / Tennis on Campus format)
//   flightSplit: 'full' | 'even' (see flightSizes)
// Group match winners live in the same `winners` map as the bracket (ids "g<group>-<round>-<n>").

export const RECOMMENDED_GROUP_SIZE = 4
export const GROUP_SIZES = [3, 4, 5, 6, 8]
// One group of n players means n×(n−1)/2 matches: 16 players is already 120
export const MAX_SINGLE_GROUP = 16

const groupName = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1))
// 1st, 2nd, 3rd, 4th… 11th, 12th, 13th… 21st, 22nd (overall places can pass 20)
export const ordinal = (n) => {
  const teen = n % 100 >= 11 && n % 100 <= 13
  return `${n}${teen ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`
}

// How players split for a given group size ('all' = one group).
export function planGroups(count, size) {
  const groups = size === 'all' ? 1 : Math.max(1, Math.ceil(count / size))
  const base = Math.floor(count / groups)
  const extra = count % groups
  const sizes = Array.from({ length: groups }, (_, i) => base + (i < extra ? 1 : 0))
  return { groups, sizes, smallest: Math.min(...sizes), largest: Math.max(...sizes) }
}

// Players in seed (or shuffled) order -> groups, "snake" style so seeds are spread evenly:
// A B C D D C B A A B C D ...
export function makeGroups(players, size) {
  const { groups } = planGroups(players.length, size)
  const result = Array.from({ length: groups }, (_, i) => ({ name: groupName(i), players: [] }))
  players.forEach((p, i) => {
    const row = Math.floor(i / groups)
    const col = i % groups
    result[row % 2 ? groups - 1 - col : col].players.push(p)
  })
  return result
}

// Everyone plays everyone once, arranged in rounds (circle method).
function roundRobin(players) {
  const list = players.length % 2 ? [...players, null] : [...players]
  const n = list.length
  const rounds = []
  for (let r = 0; r < n - 1; r++) {
    const pairs = []
    for (let i = 0; i < n / 2; i++) {
      const [a, b] = [list[i], list[n - 1 - i]]
      if (a && b) pairs.push([a, b])
    }
    rounds.push(pairs)
    list.splice(1, 0, list.pop()) // rotate everyone except the first player
  }
  return rounds
}

// Standings: most wins first; ties broken by head-to-head among the tied players; then,
// if the tournament uses scores for tiebreaks, set difference and then game difference
// (from all of a player's group matches); anyone still tied is ordered by the host
// (tieOrder), otherwise by seed/list order.
// byGames (flights): highest percentage of games won first instead, then most wins, then the
// same head-to-head and host order.
function standings(players, matches, tieOrder = [], useScores = false, byGames = false) {
  const rows = players.map((name) => ({ name, w: 0, l: 0, sets: 0, games: 0, won: 0, lost: 0 }))
  const row = Object.fromEntries(rows.map((r) => [r.name, r]))
  for (const m of matches) {
    if (m.winner) {
      row[m.winner].w++
      row[m.winner === m.a ? m.b : m.a].l++
    }
    // Set and game difference: +1 per set won, −1 per set lost; same for games.
    // Only finished matches count, so a half-entered score can't move anyone.
    for (const [x, y] of (m.winner && m.score) || []) {
      if (x !== y) {
        row[m.a].sets += x > y ? 1 : -1
        row[m.b].sets += y > x ? 1 : -1
      }
      row[m.a].games += x - y
      row[m.b].games += y - x
      row[m.a].won += x
      row[m.a].lost += y
      row[m.b].won += y
      row[m.b].lost += x
    }
  }
  for (const r of rows) r.pct = gamePct(r)
  const bySets = (x, y) => (useScores ? y.sets - x.sets || y.games - x.games : 0)

  const manual = (name) => {
    const i = tieOrder.indexOf(name)
    return i === -1 ? 1000 + players.indexOf(name) : i
  }

  const result = []
  // The level players are first compared on: wins, or (flights) game percentage then wins
  const levelOf = (r) => (byGames ? `${r.pct}|${r.w}` : `${r.w}`)
  const levels = [...new Set(rows.map(levelOf))].sort((x, y) => {
    const [px, wx] = byGames ? x.split('|').map(Number) : [0, +x]
    const [py, wy] = byGames ? y.split('|').map(Number) : [0, +y]
    return py - px || wy - wx
  })
  for (const w of levels) {
    const level = rows.filter((r) => levelOf(r) === w)
    const names = new Set(level.map((r) => r.name))
    const h2h = (name) =>
      matches.filter((m) => m.winner === name && names.has(m.a) && names.has(m.b)).length
    level.forEach((r) => (r.h2h = h2h(r.name)))
    level.sort((x, y) => y.h2h - x.h2h || bySets(x, y) || manual(x.name) - manual(y.name))
    for (const r of level) {
      // still tied after head-to-head (and scores, when used)
      const key = useScores ? `${w}|${r.h2h}|${r.sets}|${r.games}` : `${w}|${r.h2h}`
      const same = level.filter((o) => (useScores ? `${w}|${o.h2h}|${o.sets}|${o.games}` : `${w}|${o.h2h}`) === key)
      r.tieKey = same.length > 1 ? key : null
      result.push(r)
    }
  }
  return result
}

// Everything about each group, worked out from the saved tournament.
export function getGroups(t) {
  return t.groups.map((g, gi) => {
    const rounds = roundRobin(g.players).map((pairs, r) =>
      pairs.map(([a, b], i) => {
        const id = `g${gi}-${r}-${i}`
        const pick = t.winners[id]
        const s = t.scores?.[id]
        return {
          id,
          a,
          b,
          winner: pick === a || pick === b ? pick : null,
          score: s && s.a === a && s.b === b ? s.sets : null,
        }
      })
    )
    const matches = rounds.flat()
    const done = matches.every((m) => m.winner)
    const tiesSet = !!t.tieOrder?.[gi]
    const table = standings(g.players, matches, t.tieOrder?.[gi], t.scoring && t.scoreTiebreak && !t.flights, !!t.flights)
    return {
      ...g,
      index: gi,
      rounds,
      matches,
      played: matches.filter((m) => m.winner).length,
      done,
      tiesSet, // host has put tied players in order
      table,
      // finished, but some players are still level after head-to-head and the host hasn't ordered them
      openTie: done && !tiesSet && table.some((r) => r.tieKey),
    }
  })
}

// One group and nobody goes on: a pure round robin, and the group winner is the champion.
// Not while players are still level at the top and the host hasn't put them in order.
export function roundRobinChampion(groups, hasMainDraw) {
  if (hasMainDraw || !groups.every((g) => g.done)) return null
  const top = groups[0].table
  if (groups[0].openTie && top[0].tieKey && top[0].tieKey === top[1]?.tieKey) return null
  return top[0].name
}

// advance is 1–3, or 'all' for pool play for seeding (everyone goes on to the Main Draw).
export const isPoolPlay = (advance) => advance === 'all'
// Always "Group", to match the setup page (it used to say "Pool" when everyone goes on).
// Kept as a function so the wording stays in one place.
export const groupWord = () => 'Group'

// Where each qualifier goes in the Main Draw. Group winners take the top seeds (and any
// byes); then each next place is placed so players from the same group meet as late as possible.
// sizes: players per group (groups can differ by one). Each entry: { group, place, seed }.
// Returns null when only one player goes on in total (pure round robin: no Main Draw).
function qualifierLayout(sizes, advance) {
  const places = isPoolPlay(advance) ? Math.max(...sizes) : advance
  const total = sizes.reduce((n, s) => n + Math.min(s, places), 0)
  if (total < 2) return null
  let size = 2
  while (size < total) size *= 2
  const posOfSeed = []
  seedOrder(size).forEach((seed, pos) => (posOfSeed[seed] = pos))
  const slots = Array(size).fill(BYE)
  const placed = []
  // Round in which two draw positions would meet (1 = first round)
  const meets = (p, q) => Math.floor(Math.log2(p ^ q)) + 1

  let seed = 1
  for (let place = 0; place < places; place++) {
    // Groups that have a player in this place (a smaller group has no last place)
    const left = sizes.map((s, g) => (s > place ? g : -1)).filter((g) => g >= 0)
    while (left.length) {
      const pos = posOfSeed[seed]
      let best = left[0]
      let bestScore = -1
      for (const g of left) {
        const mates = placed.filter((p) => p.group === g)
        const score = mates.length ? Math.min(...mates.map((p) => meets(p.pos, pos))) : 99
        if (score > bestScore) [best, bestScore] = [g, score]
      }
      left.splice(left.indexOf(best), 1)
      placed.push({ group: best, pos })
      slots[pos] = { group: best, place, seed }
      seed++
    }
  }
  return slots
}

// Main Draw first-round slots: a player's name once their group is finished,
// otherwise null with a label such as "Group A · 1st". Also returns the Main Draw seed
// each finished player earned from the group stage.
export function mainDrawFromGroups(groups, advance) {
  const layout = qualifierLayout(groups.map((g) => g.players.length), advance)
  if (!layout) return null
  const word = groupWord(advance)
  const seeds = {}
  const slots = layout.map((s) => {
    if (s === BYE) return BYE
    const g = groups[s.group]
    if (!g.done) return null
    const name = g.table[s.place].name
    seeds[name] = s.seed
    return name
  })
  return {
    slots,
    seeds,
    labels: layout.map((s) => (s === BYE ? null : `${word} ${groups[s.group].name} · ${ordinal(s.place + 1)}`)),
  }
}

// ---------- Flights: pool play, then Gold / Silver / Bronze playoffs ----------

export const FLIGHT_NAMES = ['Gold', 'Silver', 'Bronze', 'Copper']
export const FLIGHT_COUNTS = [2, 3, 4]
// Each flight's key (used in tab/page keys) and the prefix of its match ids. Gold uses the Main
// Draw's 'm', so everything that works on the Main Draw works on Gold. ('g' is taken by groups,
// 'c' by the Consolation.)
export const FLIGHT_KEYS = ['main', 'silver', 'bronze', 'copper']
export const FLIGHT_PREFIXES = ['m', 's', 'b', 'k']

// Share of games won, 0–1 (0 before any games are in). Rounded so that equal shares compare equal.
export function gamePct(r) {
  const all = r.won + r.lost
  return all ? Math.round((r.won / all) * 1e6) / 1e6 : 0
}
// "62.5%" (or "–" with no games yet)
export const pctText = (r) => (r.won + r.lost ? `${Math.round(gamePct(r) * 1000) / 10}%` : '–')

// How many go into each flight. split:
//   'full' (default): the higher flights are full brackets (4, 8, 16: no byes), the last takes
//      the rest. e.g. 16 teams in 3 flights -> [8, 4, 4]; 18 -> [8, 4, 6]; 20 -> [8, 8, 4]; 24 -> [8, 8, 8]
//   'even': as even as possible, the higher flights taking any extra. e.g. 16 -> [6, 5, 5]
export const FLIGHT_SPLITS = ['full', 'even']
export function flightSizes(count, flights, split = 'full') {
  if (split === 'even') {
    const base = Math.floor(count / flights)
    const extra = count % flights
    return Array.from({ length: flights }, (_, i) => base + (i < extra ? 1 : 0))
  }
  const sizes = []
  let left = count
  for (let f = 0; f < flights - 1; f++) {
    const after = flights - 1 - f // flights still to fill after this one, 2 each at least
    const share = left / (after + 1)
    let size = 2
    while (size < share) size *= 2 // the full bracket that fits an even share...
    // ...unless that leaves the later flights less than half as big: then the next size down
    if (size > 2 && (left - size) / after < size / 2) size /= 2
    while (size > 2 && left - size < after * 2) size /= 2 // and at least 2 for each later flight
    sizes.push(size)
    left -= size
  }
  sizes.push(left)
  return sizes
}

// Most flights that still give every flight at least 2 (so each has a final)
export const maxFlights = (count) => Math.min(4, Math.floor(count / 2))

// Everyone after pool play, best first: game percentage, then wins, then game difference, then
// place in their pool (which includes the host's order for ties), then the original list order.
// Each: { name, group, place, w, l, won, lost, pct, rank }
export function overallRanking(groups, entryOrder = []) {
  const entry = (name) => {
    const i = entryOrder.indexOf(name)
    return i === -1 ? Infinity : i
  }
  const all = groups.flatMap((g) => g.table.map((r, place) => ({ ...r, group: g.name, groupIndex: g.index, place })))
  all.sort(
    (x, y) =>
      y.pct - x.pct ||
      y.w - x.w ||
      y.won - y.lost - (x.won - x.lost) ||
      x.place - y.place ||
      entry(x.name) - entry(y.name) ||
      x.groupIndex - y.groupIndex
  )
  return all.map((r, i) => ({ ...r, rank: i + 1 }))
}

// The flights' first-round slots. Until every pool is finished the spots are placeholders
// labelled by overall place ("9th overall"); then each flight is seeded 1, 2, 3... by overall
// rank, top seeds getting any byes. Returns [{ key, name, prefix, slots, labels, seeds, size }].
export function flightsFromGroups(groups, flights, entryOrder, split) {
  const count = groups.reduce((n, g) => n + g.players.length, 0)
  const sizes = flightSizes(count, flights, split)
  const done = groups.every((g) => g.done)
  const ranking = done ? overallRanking(groups, entryOrder) : null
  let start = 0
  return sizes.map((size, f) => {
    let bracket = 2
    while (bracket < size) bracket *= 2
    const seeds = {}
    const slots = []
    const labels = []
    for (const seed of seedOrder(bracket)) {
      if (seed > size) {
        slots.push(BYE)
        labels.push(null)
        continue
      }
      const rank = start + seed
      const name = ranking ? ranking[rank - 1].name : null
      if (name) seeds[name] = seed
      slots.push(name)
      labels.push(`${ordinal(rank)} overall`)
    }
    start += size
    return { key: FLIGHT_KEYS[f], name: FLIGHT_NAMES[f], prefix: FLIGHT_PREFIXES[f], slots, labels, seeds, size }
  })
}
