// What's on each court right now. The host puts a match on a court (drag it there, or pick it
// from the court's list); it comes off when its result is entered, or when the host takes it off.
// Saved in the tournament as
//   playing:     { [matchId]: since }  when the match went on court (host's clock, ms)
//   matchCourts: { [matchId]: court }  its court (the same field the Time & court editor sets)
import { BYE, readyToPlay, roundName, drawsOf } from './bracket'
import { groupWord } from './groups'
import { MAX_COURTS, MAX_COURT_NAME } from './courts'

// Where each match sits, e.g. "Quarterfinals" or "Group A · Round 2", in the order the
// tournament shows them (groups, then Main Draw, then Consolation; or the flights: "Gold Final")
export function matchPlaces(brackets, advance) {
  const places = new Map()
  const word = groupWord(advance)
  for (const g of brackets.groups || [])
    g.rounds.forEach((pairs, r) => pairs.forEach((m) => places.set(m.id, `${word} ${g.name} · Round ${r + 1}`)))
  for (const d of drawsOf(brackets)) {
    const prefix = d.key === 'main' && !brackets.flights ? '' : `${d.title} `
    for (const matches of d.rounds) for (const m of matches) places.set(m.id, `${prefix}${roundName(matches.length)}`)
  }
  return places
}

// The courts and what's on them:
//   byCourt: Map court -> { match, since } (only courts with a match on)
//   byMatch: { [matchId]: court }
//   busy:    Map player -> court, for everyone on court right now
//   all:     Map matchId -> match
export function courtBoard(t, brackets) {
  const courts = t.courts || []
  const byCourt = new Map()
  const playing = t.playing || {}
  for (const m of brackets.all) {
    const since = playing[m.id]
    const court = t.matchCourts?.[m.id]
    if (!since || !readyToPlay(m) || !courts.includes(court)) continue
    // two on one court can't be made here, but keep the latest if a hand-edited save has it
    if (!byCourt.has(court) || byCourt.get(court).since < since) byCourt.set(court, { match: m, since })
  }
  const byMatch = {}
  const busy = new Map()
  for (const [court, { match }] of byCourt) {
    byMatch[match.id] = court
    busy.set(match.a, court)
    busy.set(match.b, court)
  }
  return { byCourt, byMatch, busy, all: new Map(brackets.all.map((m) => [m.id, m])) }
}

// Why a match can't go on a court right now (or null if it can)
export function placeProblem(board, m, court, words) {
  if (!readyToPlay(m)) return m?.winner ? 'This match is already played' : `This match needs both ${words?.many || 'players'}`
  if (board.byMatch[m.id] === court) return `Already on ${court}`
  const there = board.byCourt.get(court)
  if (there) return `${court} is in use`
  for (const p of [m.a, m.b]) {
    const other = board.busy.get(p)
    if (other && board.byMatch[m.id] !== other) return `${p} is on ${other}`
  }
  return null
}

// Put a match on a court (or move it to another one: it keeps its start time)
export function withOnCourt(t, matchId, court, now = Date.now()) {
  return {
    ...t,
    matchCourts: { ...t.matchCourts, [matchId]: court },
    playing: { ...t.playing, [matchId]: t.playing?.[matchId] || now },
  }
}

// Take a match off its court without a result (it keeps its court as the planned one)
export function withOffCourt(t, matchId) {
  const playing = { ...t.playing }
  delete playing[matchId]
  return { ...t, playing }
}

// The host's edited court list: rows [{ from: old name | null (new court), name }], in order.
// Renamed courts keep their matches; a removed court's matches lose their court (and any
// match on it comes off).
export function withCourtList(t, rows) {
  const courts = rows.map((r) => r.name.trim()).slice(0, MAX_COURTS)
  const rename = new Map(rows.filter((r) => r.from != null).map((r) => [r.from, r.name.trim()]))
  const matchCourts = {}
  const playing = { ...t.playing }
  for (const [id, court] of Object.entries(t.matchCourts || {})) {
    if (rename.has(court)) matchCourts[id] = rename.get(court)
    else if (courts.includes(court)) matchCourts[id] = court
    else delete playing[id] // its court was removed: the match loses its court and comes off
  }
  return { ...t, courts, matchCourts, ...(t.playing ? { playing } : {}) }
}

// Check the host's edited list: null if it's fine, or what to fix
export function courtListProblem(rows) {
  const names = rows.map((r) => r.name.trim())
  if (names.some((n) => !n)) return 'Give every court a name'
  if (names.some((n) => n.length > MAX_COURT_NAME)) return `Court names can be up to ${MAX_COURT_NAME} characters`
  const lower = names.map((n) => n.toLowerCase())
  const dupe = names.find((n, i) => lower.indexOf(n.toLowerCase()) !== i)
  if (dupe) return `There are two courts called "${dupe}"`
  return null
}

// "Alcaraz vs de Minaur": surnames are enough on a court; teams and one-word names stay whole.
// Looks like a team: "Smith & Jones", "OSU A" (a short code like OSU), "Club 2", "Team B"
export function shortName(name) {
  if (!name || name === BYE) return name
  const parts = name.trim().split(/\s+/)
  if (parts.length < 2 || /[&/+]| and /i.test(name)) return name
  if (parts.some((p) => /^[A-Z]{2,}\d*$/.test(p))) return name
  if (/^([a-z]|\d+|[ivx]+|jr\.?|sr\.?)$/i.test(parts[parts.length - 1])) return name
  // keep "de Minaur", "van de Zandschulp", "Del Potro"
  let i = parts.length - 1
  while (i > 1 && /^(de|da|del|della|di|du|van|von|der|den|la|le|st\.?|mac|ter)$/i.test(parts[i - 1])) i--
  return parts.slice(i).join(' ')
}

// Both sides of a match, short, unless that makes them look the same: then their full names
export function shortNames(a, b) {
  const x = shortName(a)
  const y = shortName(b)
  return x && y && x.toLowerCase() === y.toLowerCase() ? [a, b] : [x, y]
}

// How long a match has been on, e.g. "18 min" or "1 h 05" (null for under a minute)
export function elapsed(since, now) {
  const mins = Math.floor((now - since) / 60000)
  if (mins < 1) return null
  if (mins < 60) return `${mins} min`
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}`
}
