// Up next: the matches coming up, for the TV view and the host's Up next panel. Pure functions.
//
// Scheduled matches (with a time or a planned court) come first: timed ones by time, then those
// with only a court. When nothing is scheduled, the list suggests matches instead (the host can
// turn that off, or have suggestions fill the list after the scheduled ones): matches ready to
// play, earliest round first, skipping anyone who's on court right now or already in the list,
// so every suggestion could actually start.
import { readyToPlay } from './bracket'

export const UP_NEXT_MAX = 4 // what fits on the TV, and the host's list matches it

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
  for (const [rounds, side] of [
    [brackets.main, 0],
    [brackets.consolation, 1],
  ])
    (rounds || []).forEach((matches, r) => matches.forEach((m, j) => order.set(m.id, [1, r, side, j])))
  return order
}

export const byKey = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]
  return 0
}

// [{ m, time, court, where, suggested }] in the order to show them
export function upNext(t, brackets, board, places, max = UP_NEXT_MAX) {
  const open = brackets.all.filter((m) => readyToPlay(m) && !board.byMatch[m.id] && places.has(m.id))
  const item = (m, suggested) => ({
    m,
    time: t.times?.[m.id] || null,
    court: t.matchCourts?.[m.id] || null,
    where: places.get(m.id),
    suggested,
  })

  const order = playOrder(brackets)
  const key = (m) => order.get(m.id) || [9]
  const scheduled = open
    .map((m) => item(m, false))
    .filter((x) => x.time || x.court)
    .sort((x, y) => (x.time ? 0 : 1) - (y.time ? 0 : 1) || (x.time || '').localeCompare(y.time || '') || byKey(key(x.m), key(y.m)))
    .slice(0, max)

  const mode = suggestMode(t)
  if (mode === 'off' || (mode === 'empty' && scheduled.length) || scheduled.length >= max) return scheduled

  // Suggestions: only matches whose players are free and not already listed
  const taken = new Set(board.busy.keys())
  for (const { m } of scheduled) taken.add(m.a).add(m.b)
  const list = [...scheduled]
  const candidates = open.filter((m) => !t.times?.[m.id] && !t.matchCourts?.[m.id]).sort((x, y) => byKey(key(x), key(y)))
  for (const m of candidates) {
    if (list.length >= max) break
    if (taken.has(m.a) || taken.has(m.b)) continue
    list.push(item(m, true))
    taken.add(m.a).add(m.b)
  }
  return list
}
