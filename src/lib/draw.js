// The draw shown in the setup page's preview, before the tournament starts.
// A draw is a full tournament object (see Host), so the preview can show it with the same
// components as the real bracket. Setup choices that don't move anyone (name, date, info,
// scoring, consolation, courts, how many advance) are laid on top with withSetup(), so changing
// them never undoes the host's arrangement.
import { makeSlots, BYE } from './bracket'
import { makeGroups, maxFlights } from './groups'
import { cleanCourts } from './courts'
import { today } from './dates'

// A shuffle that gives the same order for the same seed, so the preview doesn't jump around
// while names are typed (Reshuffle picks a new seed).
export function seededShuffle(list, seed) {
  let s = seed >>> 0
  const random = () => {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0
    let x = s
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const newSeed = () => Math.floor(Math.random() * 2 ** 32)

// What decides where everyone goes. When it changes, the draw has to be made again.
export const drawKey = (state, names) =>
  JSON.stringify([names, state.mode, state.format, state.format !== 'knockout' ? state.groupSize : null])

// A fresh draw for these names. created doubles as the preview's undo-history id.
export function drawTournament(state, names, seed) {
  const players = state.mode === 'shuffle' ? seededShuffle(names, seed) : names
  const base = {
    created: Date.now(),
    seeds: state.mode === 'rank' ? players : null,
    winners: {},
    scores: {},
    times: {},
    matchCourts: {},
  }
  // Pool play then flights is a group stage where everyone goes on (advance 'all') into flights
  if (state.format === 'flights')
    return { ...base, format: 'groups', groups: makeGroups(players, state.groupSize), advance: 'all', flights: state.flights, tieOrder: {} }
  return state.format === 'groups'
    ? { ...base, format: 'groups', groups: makeGroups(players, state.groupSize), advance: state.advance, tieOrder: {} }
    : { ...base, slots: makeSlots(players) }
}

// The draw with the rest of the setup applied: what the preview shows and what Generate starts.
export function withSetup(t, state) {
  const courts = cleanCourts(state.courts)
  const matchCourts = Object.fromEntries(Object.entries(t.matchCourts || {}).filter(([, c]) => courts.includes(c)))
  const groups = t.format === 'groups'
  const players = groups ? t.groups.reduce((n, g) => n + g.players.length, 0) : t.slots.filter((s) => s !== BYE).length
  // Pool play then flights: ranked by share of games won, so scores are always kept; everyone
  // already gets playoff matches, so there's no Consolation
  const flights = groups && state.format === 'flights' ? Math.min(state.flights, Math.max(2, maxFlights(players))) : null
  const next = {
    ...t,
    name: state.name.trim(),
    date: state.date || today(), // not changed in setup = today
    info: state.info.trim(),
    scoring: state.scoring || !!flights, // keep score for this tournament
    // kept scores always break group ties (sets, then games, after head-to-head)
    scoreTiebreak: !!state.scoring && groups && !flights,
    courts, // the tournament's courts (may be none)
    matchCourts, // each match's court (only courts that still exist)
    consolation: !flights && state.consolation && (groups || players >= 4),
    ...(groups && { advance: flights ? 'all' : state.advance }),
  }
  if (flights) {
    next.flights = flights
    next.flightSplit = state.flightSplit
  } else {
    delete next.flights
    delete next.flightSplit
  }
  if (state.entrants === 'teams') next.entrants = 'teams' // players unless set
  else delete next.entrants
  return next
}

// Has the host moved anyone or scheduled anything since this draw was made?
const arrangement = (t) => JSON.stringify([t.slots ?? t.groups, t.times, t.matchCourts])
export const sameDraw = (a, b) => arrangement(a) === arrangement(b)
