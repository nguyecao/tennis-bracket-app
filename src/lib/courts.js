// Courts: named in setup ("Court 1", "Court 2"… or anything, e.g. "Courts 3 & 4", "Stadium"),
// then the host can put a match on one. Saved in the tournament as
//   courts: ["Court 1", …]                 the tournament's courts, in order
//   matchCourts: { [matchId]: "Court 1" }  where each match is played
import { isTime } from './times'

export const MAX_COURTS = 40
export const MAX_COURT_NAME = 24

export const isCourtName = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= MAX_COURT_NAME

export const isCourtList = (l) => Array.isArray(l) && l.length <= MAX_COURTS && l.every(isCourtName)

export const isMatchCourts = (m) =>
  !!m &&
  typeof m === 'object' &&
  !Array.isArray(m) &&
  Object.keys(m).length <= 2000 &&
  Object.values(m).every(isCourtName)

// The next automatic name: "Court N", skipping numbers already used
export function nextCourtName(courts) {
  const taken = new Set(courts.map((c) => c.trim().toLowerCase()))
  let n = courts.length + 1
  while (taken.has(`court ${n}`)) n++
  return `Court ${n}`
}

// Setup's list as the tournament keeps it: trimmed, no blanks, no repeats
export function cleanCourts(courts) {
  const seen = new Set()
  const out = []
  for (const c of courts || []) {
    const name = String(c).trim().slice(0, MAX_COURT_NAME)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out.slice(0, MAX_COURTS)
}

// Set (or with empty values, remove) one match's time and court
export function withSchedule(t, matchId, { time, court }) {
  const times = { ...t.times }
  const matchCourts = { ...t.matchCourts }
  if (isTime(time)) times[matchId] = time
  else delete times[matchId]
  if (isCourtName(court)) matchCourts[matchId] = court
  else delete matchCourts[matchId]
  return { ...t, times, matchCourts }
}

// Matches being played right now: { [matchId]: since } (when it went on court, ms). Its court is
// matchCourts[matchId]. See onCourt.js.
export const isPlaying = (p) =>
  !!p &&
  typeof p === 'object' &&
  !Array.isArray(p) &&
  Object.keys(p).length <= 2000 &&
  Object.values(p).every((v) => Number.isFinite(v) && v > 0)
