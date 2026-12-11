import { useEffect, useId, useRef, useState } from 'react'
import { parseNames, nameError } from '../lib/names'
import { planGroups, GROUP_SIZES, RECOMMENDED_GROUP_SIZE, MAX_SINGLE_GROUP, FLIGHT_COUNTS, FLIGHT_NAMES, flightSizes } from '../lib/groups'
import JoinRoom from './JoinRoom'
import Preview from './Preview'
import { today, isDay } from '../lib/dates'
import { MAX_INFO } from '../lib/info'
import { MAX_COURTS, MAX_COURT_NAME, nextCourtName } from '../lib/courts'
import { entrantWords } from '../lib/entrants'

// Name entry + options, then a preview of the draw (see Preview.jsx). Calls onGenerate(tournament).
// onResume (optional): shown when a saved bracket exists but we're on the home page.
//
// The format is shown as Knockout | Groups first, then "Then" for what follows the groups. Under
// the hood it's still the saved format ('knockout' | 'groups' | 'flights') and advance (1–3 | 'all'),
// so old saves and the draw code are unchanged.
export default function Setup({ state, update, onGenerate, onResume, defaultName }) {
  const { name, date, text, mode, consolation, scoring, format, groupSize, advance } = state
  const names = parseNames(text)
  const w = entrantWords(state.entrants)
  const flights = format === 'flights'
  const groupsFirst = format !== 'knockout'
  const plan =
    format === 'groups'
      ? describeGroups(names.length, groupSize, advance, w)
      : flights
        ? describeFlights(names.length, groupSize, state.flights, state.flightSplit, w)
        : describeKnockout(names.length, w)
  const error = nameError(names) || plan?.error || ''
  const ready = !error

  // Info starts as a link; open once there's text or the host asks for it
  const [infoOpen, setInfoOpen] = useState(!!state.info)
  const infoBox = useRef(null)
  const openInfo = () => {
    setInfoOpen(true)
    requestAnimationFrame(() => infoBox.current?.focus())
  }

  // Numbers shown beside each name (blank lines get none), kept scrolled with the box
  const PLACEHOLDER = state.entrants === 'teams' ? 'Smith / Jones\nLee / Park\nRiver City TC\nNorth High' : 'Roger\nRafa\nNovak\nSerena'
  const gutter = useRef(null)
  let count = 0
  const numbers = (text || PLACEHOLDER).split('\n').map((line) => (line.trim() ? ++count : null))

  // "Then", after the groups: '1' | '2' | '3' | 'all' | 'flights'
  const then = flights ? 'flights' : String(advance)
  const setThen = (v) =>
    update(v === 'flights' ? { format: 'flights', groupFormat: 'flights' } : { format: 'groups', groupFormat: 'groups', advance: v === 'all' ? 'all' : Number(v) })

  return (
    <>
    {/* Watch someone else's room: a small line just above setup, lined up with its left edge */}
    <div className="join-row">
      <JoinRoom />
    </div>
    <section className="setup">
      {onResume && (
        <button className="resume" onClick={onResume}>
          ← Back to your bracket
        </button>
      )}
      {/* Left: who and when. Right: how it's played. Side by side on wide screens. */}
      <div className="setup-cols">
        <div className="setup-side setup-who">
          <div className="setup-namedate">
            <label className="setup-field">
              <span>Tournament name</span>
              <input
                className="name-input"
                value={name}
                maxLength={80}
                placeholder={defaultName}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <label className="setup-field">
              <span>Date</span>
              <input
                type="date"
                className="name-input"
                value={date || today()}
                onChange={(e) => update({ date: isDay(e.target.value) ? e.target.value : '' })}
              />
            </label>
          </div>

          {infoOpen ? (
            <div className="setup-info">
              <div className="setup-row">
                <label htmlFor="tournament-info" className="setup-label">
                  Info <span className="muted">(shown under the title)</span>
                </label>
                <button
                  className="text-button"
                  onClick={() => {
                    update({ info: '' })
                    setInfoOpen(false)
                  }}
                >
                  Remove
                </button>
              </div>
              <textarea
                id="tournament-info"
                ref={infoBox}
                className="info-input"
                rows={2}
                maxLength={MAX_INFO}
                value={state.info}
                placeholder="Where, prizes, contact… Links work too."
                onChange={(e) => update({ info: e.target.value })}
              />
            </div>
          ) : (
            <p className="setup-add-info">
              <button className="text-button" onClick={openInfo}>
                + Add info
              </button>
              <span className="muted">Where, prizes, contact…</span>
            </p>
          )}

          <div className="setup-names">
            <div className="setup-row">
              <label htmlFor="names" className="setup-label">
                {w.Many} <span className="muted">{names.length} / 128</span>
              </label>
              <Choice
                label="Who's entering"
                small
                value={state.entrants || 'players'}
                onChange={(entrants) => update({ entrants })}
                options={[
                  ['players', 'Players'],
                  ['teams', 'Teams'],
                ]}
              />
            </div>
            <div className="name-editor">
              <div className={`line-numbers${text ? '' : ' placeholder'}`} ref={gutter} aria-hidden="true">
                {numbers.map((n, i) => (
                  <div key={i} className={n > 128 ? 'over' : ''}>
                    {n}
                  </div>
                ))}
              </div>
              <textarea
                id="names"
                rows={12}
                wrap="off"
                value={text}
                placeholder={PLACEHOLDER}
                onChange={(e) => update({ text: e.target.value })}
                onScroll={(e) => (gutter.current.scrollTop = e.target.scrollTop)}
              />
            </div>
          </div>

          <div className="setup-order">
            <div className="setup-row">
              <span className="setup-label">Order</span>
              <Choice
                label="Order"
                small
                value={mode}
                onChange={(mode) => update({ mode })}
                options={[
                  ['shuffle', 'Random'],
                  ['rank', 'Seeded'],
                ]}
              />
            </div>
            {/* Slides open under the choice, like the other extra options */}
            <Reveal open={mode === 'rank'}>
              <p className="setup-hint">Top of the list is the 1st seed.</p>
            </Reveal>
          </div>
        </div>

        <div className="setup-side setup-how">
          <div className="setup-field">
            <span>Format</span>
            <Choice
              label="Format"
              wide
              value={groupsFirst ? 'groups' : 'knockout'}
              // Back to Groups first: whichever kind (groups or flights) was picked last
              onChange={(v) => update({ format: v === 'knockout' ? 'knockout' : state.groupFormat })}
              options={[
                ['knockout', 'Knockout', 'Straight into the draw'],
                ['groups', 'Groups first', 'Round robin to start'],
              ]}
            />
          </div>

          <Reveal open={groupsFirst}>
            <div className="setup-groups">
              <div className="setup-pair">
                <label className="setup-field">
                  <span>Group size</span>
                  <select value={groupSize} onChange={(e) => update({ groupSize: e.target.value === 'all' ? 'all' : Number(e.target.value) })}>
                    {GROUP_SIZES.map((n) => (
                      <option key={n} value={n}>
                        Up to {n}
                        {n === RECOMMENDED_GROUP_SIZE ? ' (best)' : ''}
                      </option>
                    ))}
                    <option value="all">One group, all play all</option>
                  </select>
                </label>
                <label className="setup-field">
                  <span>Then</span>
                  <select value={then} onChange={(e) => setThen(e.target.value)}>
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        Top {n} go{n === 1 ? 'es' : ''} through
                      </option>
                    ))}
                    <option value="all">All into one draw</option>
                    <option value="flights">Split into flights</option>
                  </select>
                </label>
              </div>

              {/* Flights (college club style): everyone into Gold / Silver / Bronze by share of games won */}
              <Reveal open={flights}>
                <div className="setup-pair">
                  <label className="setup-field">
                    <span>Flights</span>
                    <select value={state.flights} onChange={(e) => update({ flights: Number(e.target.value) })}>
                      {FLIGHT_COUNTS.map((n) => (
                        <option key={n} value={n}>
                          {n < 4 ? FLIGHT_NAMES.slice(0, n).join(', ') : `${FLIGHT_NAMES[0]} to ${FLIGHT_NAMES[n - 1]}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  {/* Sizes only differ once every flight can have 2 */}
                  {names.length >= state.flights * 2 && (
                    <label className="setup-field">
                      <span>Sizes</span>
                      <select value={state.flightSplit} onChange={(e) => update({ flightSplit: e.target.value })}>
                        <option value="full">Full, best first: {flightSizes(names.length, state.flights, 'full').join('·')}</option>
                        <option value="even">Even: {flightSizes(names.length, state.flights, 'even').join('·')}</option>
                      </select>
                    </label>
                  )}
                </div>
              </Reveal>

              {groupsFirst && <Summary parts={plan?.summary} />}
            </div>
          </Reveal>
          {!groupsFirst && <Summary parts={plan?.summary} />}

          <div className="setup-checks">
            {/* Flights: everyone already plays on, so no Consolation */}
            {!flights && (
              <label>
                <input type="checkbox" checked={consolation} onChange={(e) => update({ consolation: e.target.checked })} />
                Consolation draw
              </label>
            )}
            {/* Flights rank by share of games won, so scores are always kept there.
                In groups, kept scores also break ties (sets, then games, after head-to-head). */}
            <label>
              <input
                type="checkbox"
                checked={scoring || flights}
                disabled={flights}
                onChange={(e) => update({ scoring: e.target.checked })}
              />
              Keep scores
              {flights && <span className="muted setup-note">needed for flights</span>}
            </label>
          </div>

          <Courts courts={state.courts || []} onChange={(courts) => update({ courts })} />

          <div className="setup-go">
            {error && text.trim() && <p className="error">{error}</p>}
            {/* The draw is just below: arrange it there, then generate */}
            <button
              className="primary big"
              disabled={!ready}
              onClick={() =>
                document.getElementById('preview')?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                  block: 'start',
                })
              }
            >
              Preview the draw ↓
            </button>
          </div>
        </div>
      </div>

      {ready && <Preview state={state} update={update} names={names} onGenerate={onGenerate} />}
    </section>
    </>
  )
}

// A row of pill buttons for one choice. Real radio buttons underneath, so the keyboard
// (arrow keys) and screen readers treat it as one. options: [value, label, subtitle?]
function Choice({ label, value, options, onChange, small = false, wide = false }) {
  const group = useId()
  return (
    <div className={`choice${small ? ' small' : ''}${wide ? ' wide' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(([v, text, sub]) => (
        <label key={v} className={v === value ? 'on' : ''}>
          <input type="radio" name={group} checked={v === value} onChange={() => onChange(v)} />
          <span>{text}</span>
          {sub && <small>{sub}</small>}
        </label>
      ))}
    </div>
  )
}

// e.g. "4 groups of 3–4 · 2–3 matches each · Top 2 → 8-player Main Draw"
function Summary({ parts }) {
  if (!parts) return null
  return (
    <p className="setup-summary">
      {parts.map((p, i) => (
        <span key={i}>{p}</span>
      ))}
    </p>
  )
}

// Courts (optional): each new one is named "Court N"; rename freely ("Courts 3 & 4", "Stadium").
// The host can then put matches on them.
function Courts({ courts, onChange }) {
  const list = useRef(null)
  const added = useRef(false)
  useEffect(() => {
    if (!added.current) return
    added.current = false
    const inputs = list.current?.querySelectorAll('input')
    inputs?.[inputs.length - 1]?.select() // ready to rename
  }, [courts.length])
  const set = (i, name) => onChange(courts.map((c, k) => (k === i ? name : c)))
  const add = () => {
    added.current = true
    onChange([...courts, nextCourtName(courts)])
  }
  const dupes = new Set(courts.map((c) => c.trim().toLowerCase()).filter((c, i, all) => c && all.indexOf(c) !== i))

  return (
    <div className="setup-field">
      <span>
        Courts <span className="muted">(optional)</span>
      </span>
      <ul className="court-chips" ref={list}>
        {courts.map((c, i) => (
          <li key={i} className={dupes.has(c.trim().toLowerCase()) ? 'dupe' : ''}>
            <input
              value={c}
              maxLength={MAX_COURT_NAME}
              // as wide as the name, so short names make small chips
              size={Math.max(4, c.length || `Court ${i + 1}`.length)}
              aria-label={`Court ${i + 1} name`}
              placeholder={`Court ${i + 1}`}
              onChange={(e) => set(i, e.target.value)}
              // Enter in the last box: on to the next court
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                if (i === courts.length - 1 && courts.length < MAX_COURTS) add()
                else list.current?.querySelectorAll('input')[i + 1]?.focus()
              }}
            />
            <button aria-label={`Remove ${c.trim() || `court ${i + 1}`}`} title="Remove" onClick={() => onChange(courts.filter((_, k) => k !== i))}>
              ×
            </button>
          </li>
        ))}
        {courts.length < MAX_COURTS && (
          <li className="add">
            <button onClick={add}>+ Add</button>
          </li>
        )}
      </ul>
      {courts.length === 0 && <p className="setup-hint">Add courts to show where each match is played.</p>}
      {dupes.size > 0 && <p className="setup-hint">Courts with the same name are combined.</p>}
    </div>
  )
}

// Extra options that slide open below the choice that shows them. Kept in the page while
// closed (but unreachable), so they can animate both ways.
function Reveal({ open, children }) {
  return (
    <div className={`reveal${open ? ' open' : ''}`} inert={!open}>
      <div>{children}</div>
    </div>
  )
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
// "4 groups of 3–4", "1 group of 6"
function groupText(groups, count, smallest, largest) {
  if (groups === 1) return `1 group of ${count}`
  return `${groups} groups of ${smallest === largest ? smallest : `${smallest}–${largest}`}`
}
// "2–3 matches each", "1 match each"
function matchesText(smallest, largest) {
  return smallest === largest ? `${plural(largest - 1, 'match', 'matches')} each` : `${smallest - 1}–${largest - 1} matches each`
}

// Knockout: "16-draw · 2 byes"
function describeKnockout(count) {
  if (count < 2) return null
  let size = 2
  while (size < count) size *= 2
  const byes = size - count
  return { summary: [`${size}-draw`, byes ? plural(byes, 'bye', 'byes') : 'no byes'] }
}

// Groups, then flights: the plan in short, or what's wrong with it
function describeFlights(count, size, flights, split, w) {
  if (count < 2) return null
  if (count < flights * 2) return { error: `${flights} flights need at least ${flights * 2} ${w.many}. Pick fewer flights.` }
  const { groups, smallest, largest } = planGroups(count, size)
  if (groups === 1 && count > MAX_SINGLE_GROUP) return { error: tooBig(w) }
  const sizes = flightSizes(count, flights, split)
    .map((n, f) => `${FLIGHT_NAMES[f]} ${n}`)
    .join(' · ')
  return { summary: [groupText(groups, count, smallest, largest), matchesText(smallest, largest), sizes] }
}

// Groups, then a knockout (or everyone into one draw): the plan in short, or what's wrong with it
function describeGroups(count, size, advance, w) {
  if (count < 2) return null
  const { groups, smallest, largest } = planGroups(count, size)
  const everyone = advance === 'all'
  if (groups === 1 && count > MAX_SINGLE_GROUP) return { error: tooBig(w) }
  if (!everyone && smallest <= advance)
    return { error: `Each group needs more than ${advance} ${advance > 1 ? w.many : w.one}. Pick bigger groups or fewer going through.` }
  const qualifiers = everyone ? count : groups * advance
  const after = everyone ? `All ${count} → Main Draw` : qualifiers < 2 ? 'Best record wins' : `Top ${advance} → ${qualifiers}-${w.one} Main Draw`
  return { summary: [groupText(groups, count, smallest, largest), matchesText(smallest, largest), after] }
}

const tooBig = (w) =>
  `One group is for up to ${MAX_SINGLE_GROUP} ${w.many} (already ${(MAX_SINGLE_GROUP * (MAX_SINGLE_GROUP - 1)) / 2} matches). Pick a group size.`
