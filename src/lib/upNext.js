// Up next: the matches coming up, for the TV view and the host's Up next panel. Pure functions.
//
// Matches the host dragged into Up next come first, in their order (t.queue). Then scheduled
// matches (with a time or a planned court): timed ones by time, then those with only a court.
// When nothing is scheduled, suggestions fill the rest of the list (the host can turn that off,
// or have them follow scheduled matches too): matches ready to play, earliest round first,
// skipping anyone who's on court right now or already in the list, so every suggestion could
// actually start.
import { readyToPlay, drawsOf } from './bracket'
import { formatTime } from './times'

export const UP_NEXT_MAX = 4 // what fits on the TV
export const UP_NEXT_HOST_MAX = 8 // the host's panel shows a few more (the rest of their own order)

// t.suggest: when to suggest matches. Saved in the tournament so viewers' TVs follow the host.
export const SUGGEST_MODES = [
  ['empty', 'When nothing is scheduled'],
  ['fill', 'After scheduled matches'],
  ['off', 'Off'],
]
export const suggestMode = (t) => (SUGGEST_MODES.some(([v]) => v === t?.suggest) ? t.suggest : 'empty')

// Where each match falls in the order of play: groups before the draws, then by round (round 1
// of every group before round 2 of any), then the Main Draw before the Consolation, then its
// place in the round.
export function playOrder(brackets) {
  const order = new Map()
  ;(brackets.groups || []).forEach((g, gi) =>
    g.rounds.forEach((pairs, r) => pairs.forEach((m, j) => order.set(m.id, [0, r, gi, j])))
  )
  drawsOf(brackets).forEach((d, side) =>
    d.rounds.forEach((matches, r) => matches.forEach((m, j) => order.set(m.id, [1, r, side, j])))
  )
  return order
}

export const byKey = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

// [{ m, time, court, where, queued, suggested }] in the order to show them:
// the host's own order (t.queue) first, then scheduled matches, then suggestions
export function upNext(t, brackets, board, places, max = UP_NEXT_MAX) {
  const open = brackets.all.filter((m) => readyToPlay(m) && !board.byMatch[m.id] && places.has(m.id))
  const byId = new Map(open.map((m) => [m.id, m]))
  const item = (m, kind) => ({
    m,
    time: t.times?.[m.id] || null,
    court: t.matchCourts?.[m.id] || null,
    where: places.get(m.id),
    queued: kind === 'queued',
    suggested: kind === 'suggested',
  })

  // Matches the host put in Up next themselves, in their order (finished ones, ones on court
  // and ones that lost a player to a changed result simply drop out)
  const queued = queueIds(t)
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((m) => item(m, 'queued'))
  const inQueue = new Set(queued.map((x) => x.m.id))

  const order = playOrder(brackets)
  const key = (m) => order.get(m.id) || [9]
  const scheduled = open
    .filter((m) => !inQueue.has(m.id) && (t.times?.[m.id] || t.matchCourts?.[m.id]))
    .map((m) => item(m, 'scheduled'))
    .sort((x, y) => (x.time ? 0 : 1) - (y.time ? 0 : 1) || (x.time || '').localeCompare(y.time || '') || byKey(key(x.m), key(y.m)))
  const planned = [...queued, ...scheduled].slice(0, max)

  const mode = suggestMode(t)
  // (matches the host put in Up next themselves don't count as scheduled: the rest still fills in)
  if (mode === 'off' || (mode === 'empty' && scheduled.length) || planned.length >= max) return planned

  // Suggestions: only matches whose players are free and not already listed
  const taken = new Set(board.busy.keys())
  for (const { m } of planned) taken.add(m.a).add(m.b)
  const list = [...planned]
  const candidates = open
    .filter((m) => !inQueue.has(m.id) && !t.times?.[m.id] && !t.matchCourts?.[m.id])
    .sort((x, y) => byKey(key(x), key(y)))
  for (const m of candidates) {
    if (list.length >= max) break
    if (taken.has(m.a) || taken.has(m.b)) continue
    list.push(item(m, 'suggested'))
    taken.add(m.a).add(m.b)
  }
  return list
}

export const MAX_QUEUE = 64
const queueIds = (t) => (Array.isArray(t.queue) ? t.queue : [])

// The host's Up next order after dropping a match at position `at` of the list as shown: it
// goes there, and the matches shown above it stay above it (they join the host's order, so a
// suggestion above the drop point can't slide below it later). Matches already in the order
// below the drop point keep their places after it. Ids of matches no longer waiting are dropped.
export function queueWith(t, list, matchId, at, stillWaiting) {
  const above = list.slice(0, at).map((x) => x.m.id).filter((id) => id !== matchId)
  const rest = queueIds(t).filter((id) => id !== matchId && !above.includes(id))
  return [...above, matchId, ...rest].filter((id, i, all) => stillWaiting(id) && all.indexOf(id) === i).slice(0, MAX_QUEUE)
}

// The host's order without one match
export const queueWithout = (t, matchId) => queueIds(t).filter((id) => id !== matchId)

// What an Up next row shows in place of a time: its time, else where it stands in the host's own
// order ("Next", "2nd", "3rd"…), "Ready" for a suggestion, or "Soon" for one with only a court.
// short: without AM/PM (the TV, the drag pop-up).
const ORDINALS = ['Next', '2nd', '3rd']
export function whenLabel({ time, queued, suggested }, position, short = false) {
  if (time) return short ? formatTime(time).replace(/ ?[AP]M$/i, '') : formatTime(time)
  if (suggested) return 'Ready'
  if (queued) return ORDINALS[position] || `${position + 1}th`
  return 'Soon'
}
