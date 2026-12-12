import { useEffect, useState } from 'react'
import { isTournament } from './bracket'
import { GROUP_SIZES, FLIGHT_COUNTS, FLIGHT_SPLITS } from './groups'
import { MAX_COURTS, MAX_COURT_NAME } from './courts'

// The host's state (names, options, bracket, room code), saved in localStorage.
const KEY = 'tennis-bracket'
export const START = {
  name: '', // tournament name; empty = default name
  date: '', // "YYYY-MM-DD"; empty = today
  info: '', // tournament info (free text, optional)
  courts: [], // court names for the next tournament (optional)
  entrants: 'players', // or 'teams': only changes the wording
  text: '',
  mode: 'shuffle',
  consolation: false,
  scoring: false, // enter scores for matches
  format: 'knockout', // or 'groups', or 'flights' (pool play, then Gold / Silver / Bronze playoffs)
  groupFormat: 'groups', // what "Groups first" brings back after Knockout: 'groups' or 'flights'
  flights: 3, // with 'flights': how many playoff brackets (2–4)
  flightSplit: 'full', // ...and how they're sized (see flightSizes)
  groupSize: 4, // a number, or 'all' for one group
  advance: 2,
  tournament: null,
  draft: null, // the setup preview's draw: { key, seed, t, original } (see Preview.jsx)
  room: null,
  roomSince: 0, // when we went live with room (Date.now()); of two hosts on one code, the later keeps it
  lastRoom: null, // the code last used to go live, suggested again next time
  cheers: true, // viewers can send cheers while live
}

// The setup page's fields: what an exported setup holds (see transfer.js). Not the tournament,
// the draw preview or the room, which are kept apart.
export const SETUP_FIELDS = Object.keys(START).filter((k) => !['tournament', 'draft', 'room', 'roomSince', 'lastRoom'].includes(k))

function load() {
  try {
    return clean({ ...START, ...JSON.parse(localStorage.getItem(KEY)) })
  } catch {
    return START
  }
}

// Check every field of a saved state (from localStorage, or a file being imported). Anything
// from an older version, or edited by hand, falls back to its default. saved is changed in place.
export function clean(saved) {
  if (!isTournament(saved.tournament)) saved.tournament = null
  if (typeof saved.text !== 'string') saved.text = ''
  if (typeof saved.name !== 'string') saved.name = ''
  if (typeof saved.info !== 'string') saved.info = ''
  if (!Array.isArray(saved.courts) || saved.courts.length > MAX_COURTS || !saved.courts.every((c) => typeof c === 'string' && c.length <= MAX_COURT_NAME))
    saved.courts = []
  if (!/^\d{4}-\d{2}-\d{2}$/.test(saved.date)) saved.date = ''
  // Settings from an older version, or edited by hand, fall back to defaults
  const allowed = (value, options, fallback) => (options.includes(value) ? value : fallback)
  saved.mode = allowed(saved.mode, ['shuffle', 'rank'], START.mode)
  saved.entrants = allowed(saved.entrants, ['players', 'teams'], START.entrants)
  saved.format = allowed(saved.format, ['knockout', 'groups', 'flights'], START.format)
  saved.groupFormat = saved.format !== 'knockout' ? saved.format : allowed(saved.groupFormat, ['groups', 'flights'], START.groupFormat)
  saved.flights = allowed(saved.flights, FLIGHT_COUNTS, START.flights)
  saved.flightSplit = allowed(saved.flightSplit, FLIGHT_SPLITS, START.flightSplit)
  saved.groupSize = allowed(saved.groupSize, [...GROUP_SIZES, 'all'], START.groupSize)
  saved.advance = allowed(saved.advance, [1, 2, 3, 'all'], START.advance)
  saved.consolation = saved.consolation === true
  saved.scoring = saved.scoring === true
  delete saved.scoreTiebreak // now always on when scores are kept in groups (see withSetup)
  if (typeof saved.room !== 'string') saved.room = null
  if (!Number.isFinite(saved.roomSince) || saved.roomSince < 0) saved.roomSince = 0
  const d = saved.draft
  if (!d || typeof d.key !== 'string' || typeof d.seed !== 'number' || !isTournament(d.t) || !isTournament(d.original))
    saved.draft = null
  if (typeof saved.lastRoom !== 'string' || !/^[A-Z0-9]{6}$/.test(saved.lastRoom)) saved.lastRoom = null
  saved.cheers = saved.cheers !== false
  return saved
}

// The room this browser hosts (used to spot someone opening their own room link)
export function savedRoom() {
  try {
    return JSON.parse(localStorage.getItem(KEY))?.room || null
  } catch {
    return null
  }
}

export function useSavedState() {
  const [state, setState] = useState(load)
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      // storage full or blocked (e.g. some private modes): keep working without saving
    }
  }, [state])
  // Another tab changed the saved state: pick it up so tabs never overwrite each other.
  useEffect(() => {
    const onStorage = (e) => e.key === KEY && setState(load())
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  // patch: the changes, or a function of the current state that returns them
  const update = (patch) => setState((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }))
  return [state, update]
}
