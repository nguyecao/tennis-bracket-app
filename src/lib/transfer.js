// Export / import as JSON files (a hidden tool for the site's owner; see DataTools.jsx).
// One format for both kinds of file:
//   kind, schemaVersion, app, exportedAt
//   setup:  the setup page's fields (SETUP_FIELDS in storage.js)
//   draft:  the setup page's draw preview as arranged, or null
//   state:  the tournament (draw + results), or null for a setup-only file
// Room codes are left out: they belong to this browser, not the tournament.
// Each part is checked on import with the same checks as loading from localStorage.
import { BRAND } from './brand'
import { isTournament, BYE } from './bracket'
import { clean, START, SETUP_FIELDS } from './storage'
import { parseNames } from './names'
import { today } from './dates'

export const KIND = 'bracquet.tournament'
export const SCHEMA_VERSION = 1

// withState: include the tournament (setup + state), or just the setup
export function exportData(state, { withState }) {
  return {
    kind: KIND,
    schemaVersion: SCHEMA_VERSION,
    app: BRAND,
    exportedAt: new Date().toISOString(),
    setup: Object.fromEntries(SETUP_FIELDS.map((k) => [k, state[k]])),
    draft: state.draft ?? null,
    state: withState ? state.tournament : null,
  }
}

// e.g. "spring-open-tournament-2026-12-11.json"
export function fileName(data) {
  const name = data.state?.name || data.setup.name || ''
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  const day = data.state?.date || data.setup.date || today()
  return `${slug || 'bracquet'}-${data.state ? 'tournament' : 'setup'}-${day}.json`
}

export function toJson(data) {
  return JSON.stringify(data, null, 2) + '\n'
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v)

// Read a file's text. Returns { setup, tournament, warnings, summary }, where setup holds the
// setup fields plus draft, ready to save; or throws an Error whose message can be shown as is.
export function readImport(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error("This file isn't JSON.")
  }
  if (!isObject(data) || data.kind !== KIND) throw new Error(`This isn't a ${BRAND} export.`)
  if (!Number.isInteger(data.schemaVersion) || data.schemaVersion < 1) throw new Error('This file has no valid schemaVersion.')
  if (data.schemaVersion > SCHEMA_VERSION)
    throw new Error('This file is from a newer version of the app. Reload the page to update, then try again.')
  if (!isObject(data.setup)) throw new Error('This file has no setup.')
  if (data.state != null && !isTournament(data.state)) throw new Error('The tournament in this file is damaged or incomplete.')

  // Only the known setup fields, checked like a saved state. A field that's missing or fails its
  // check gets its default, and is listed so nothing changes silently.
  const given = Object.fromEntries(SETUP_FIELDS.filter((k) => k in data.setup).map((k) => [k, data.setup[k]]))
  const checked = clean({ ...structuredClone(START), ...structuredClone(given), draft: data.draft ?? null, tournament: null })
  const warnings = []
  const missing = SETUP_FIELDS.filter((k) => !(k in given))
  const reset = Object.keys(given).filter((k) => JSON.stringify(checked[k]) !== JSON.stringify(given[k]))
  if (missing.length) warnings.push(`Not in the file, so set to default: ${missing.join(', ')}`)
  if (reset.length) warnings.push(`Invalid, so set to default: ${reset.join(', ')}`)
  if (data.draft != null && !checked.draft) warnings.push('The draw preview was damaged, so a fresh draw will be made.')

  const setup = Object.fromEntries([...SETUP_FIELDS, 'draft'].map((k) => [k, checked[k]]))
  // created is the tournament's id (undo history, ★ highlights); keep it so the import is the same tournament
  const tournament = data.state
    ? { ...structuredClone(data.state), created: Number.isFinite(data.state.created) ? data.state.created : Date.now() }
    : null
  return { setup, tournament, warnings, summary: summarise(setup, tournament, data.exportedAt) }
}

// What the confirm box says about the file
function summarise(setup, t, exportedAt) {
  const players = t
    ? t.format === 'groups'
      ? t.groups.reduce((n, g) => n + g.players.length, 0)
      : t.slots.filter((s) => s !== BYE).length
    : parseNames(setup.text).length
  const format = t
    ? t.format === 'groups'
      ? t.flights
        ? `groups, then ${t.flights} flights`
        : `${t.groups.length} ${t.groups.length === 1 ? 'group' : 'groups'}`
      : `${t.slots.length}-draw knockout`
    : { knockout: 'knockout', groups: 'groups first', flights: 'groups, then flights' }[setup.format]
  const when = typeof exportedAt === 'string' && !Number.isNaN(Date.parse(exportedAt)) ? new Date(exportedAt).toLocaleString() : null
  return {
    kind: t ? 'Tournament (setup + state)' : 'Setup',
    name: (t ? t.name : setup.name) || '(no name)',
    players: `${players} ${(t ? t.entrants : setup.entrants) === 'teams' ? 'teams' : 'players'}, ${format}`,
    results: t ? Object.keys(t.winners).length : null,
    when,
  }
}
