import { useEffect, useRef } from 'react'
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
export default function Setup({ state, update, onGenerate, onResume, defaultName }) {
  const { name, date, text, mode, consolation, scoring, scoreTiebreak, format, groupSize, advance } = state
  const names = parseNames(text)
  const w = entrantWords(state.entrants)
  const flights = format === 'flights'
  const groupInfo =
    format === 'groups' ? describeGroups(names.length, groupSize, advance, w) : flights ? describeFlights(names.length, groupSize, state.flights, state.flightSplit, w) : null
  const error = nameError(names) || groupInfo?.error || ''
  const ready = !error

  // Numbers shown beside each name (blank lines get none), kept scrolled with the box
  const PLACEHOLDER = state.entrants === 'teams' ? 'Smith / Jones\nLee / Park\nRiver City TC\nNorth High' : 'Roger\nRafa\nNovak\nSerena'
  const gutter = useRef(null)
  let count = 0
  const numbers = (text || PLACEHOLDER).split('\n').map((line) => (line.trim() ? ++count : null))

  return (
    <section className="setup">
      {onResume && (
        <button className="resume" onClick={onResume}>
          ← Back to your bracket
        </button>
      )}
      {/* Left: who and when. Right: how it's played. Side by side on wide screens. */}
      <div className="setup-cols">
        <div className="setup-side setup-who">
          <div className="name-date">
            <div>
              <label htmlFor="tournament-name">
                Tournament name <span className="muted">(optional)</span>
              </label>
              <input
                id="tournament-name"
                className="name-input"
                value={name}
                maxLength={80}
                placeholder={defaultName}
                onChange={(e) => update({ name: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="tournament-date">Date</label>
              <input
                id="tournament-date"
                type="date"
                className="name-input"
                value={date || today()}
                onChange={(e) => update({ date: isDay(e.target.value) ? e.target.value : '' })}
              />
            </div>
          </div>

          <label htmlFor="tournament-info">
            Tournament info <span className="muted">(optional)</span>
          </label>
          <textarea
            id="tournament-info"
            className="info-input"
            rows={2}
            maxLength={MAX_INFO}
            value={state.info}
            placeholder="Where and when, format, prizes, contact… Links work too."
            onChange={(e) => update({ info: e.target.value })}
          />

          <div className="entrant-choice" role="radiogroup" aria-label="Who's entering">
            <span className="option-title">Entering</span>
            {['players', 'teams'].map((kind) => (
              <label key={kind}>
                <input
                  type="radio"
                  name="entrants"
                  checked={(state.entrants || 'players') === kind}
                  onChange={() => update({ entrants: kind })}
                />
                {kind === 'teams' ? 'Teams' : 'Players'}
              </label>
            ))}
          </div>

          <label>
            {w.Many} <span className="muted">({names.length} / 128, one per line)</span>
          </label>
          <div className="name-editor">
            <div className={`line-numbers${text ? '' : ' placeholder'}`} ref={gutter} aria-hidden="true">
              {numbers.map((n, i) => (
                <div key={i} className={n > 128 ? 'over' : ''}>
                  {n}
                </div>
              ))}
            </div>
            <textarea
              rows={12}
              wrap="off"
              value={text}
              placeholder={PLACEHOLDER}
              onChange={(e) => update({ text: e.target.value })}
              onScroll={(e) => (gutter.current.scrollTop = e.target.scrollTop)}
            />
          </div>
        </div>
        <div className="setup-side setup-how">
          <div className="options">
            <span className="option-title">Seeding</span>
            <label>
              <input
                type="radio"
                checked={mode === 'shuffle'}
                onChange={() => update({ mode: 'shuffle' })}
              />
              Shuffle {w.many}
            </label>
            <label>
              <input type="radio" checked={mode === 'rank'} onChange={() => update({ mode: 'rank' })} />
              Rank by list order (1st line = top seed)
            </label>
          </div>

          <div className="options">
            <span className="option-title">Format</span>
            <label>
              <input
                type="radio"
                checked={format === 'knockout'}
                onChange={() => update({ format: 'knockout' })}
              />
              Knockout
            </label>
            <label>
              <input
                type="radio"
                checked={format === 'groups'}
                onChange={() => update({ format: 'groups' })}
              />
              Group stage, then knockout
            </label>
            <label>
              <input type="radio" checked={flights} onChange={() => update({ format: 'flights' })} />
              <span>
                Pool play, then flights <span className="muted">(Gold, Silver, Bronze playoffs)</span>
              </span>
            </label>

            <Reveal open={format === 'groups'}>
              <div className="group-options">
                <label>
                  Group size
                  <select
                    value={groupSize}
                    onChange={(e) =>
                      update({ groupSize: e.target.value === 'all' ? 'all' : Number(e.target.value) })
                    }
                  >
                    {GROUP_SIZES.map((n) => (
                      <option key={n} value={n}>
                        Up to {n} {w.many}{n === RECOMMENDED_GROUP_SIZE ? ' (recommended)' : ''}
                      </option>
                    ))}
                    <option value="all">One group (everyone plays everyone)</option>
                  </select>
                </label>
                <label>
                  Advancing
                  <select
                    value={advance}
                    onChange={(e) =>
                      update({ advance: e.target.value === 'all' ? 'all' : Number(e.target.value) })
                    }
                  >
                    {[1, 2, 3].map((n) => (
                      <option key={n} value={n}>
                        Top {n} from each group
                      </option>
                    ))}
                    <option value="all">Everyone (pool play for seeding)</option>
                  </select>
                </label>
                {format === 'groups' && groupInfo?.summary && names.length >= 2 && <p className="muted">{groupInfo.summary}</p>}
              </div>
            </Reveal>

            {/* College club style: pools, then everyone into Gold / Silver / Bronze by % of games won */}
            <Reveal open={flights}>
              <div className="group-options">
                <label>
                  Pool size
                  <select
                    value={groupSize}
                    onChange={(e) =>
                      update({ groupSize: e.target.value === 'all' ? 'all' : Number(e.target.value) })
                    }
                  >
                    {GROUP_SIZES.map((n) => (
                      <option key={n} value={n}>
                        Up to {n} {w.many}{n === RECOMMENDED_GROUP_SIZE ? ' (recommended)' : ''}
                      </option>
                    ))}
                    <option value="all">One pool (everyone plays everyone)</option>
                  </select>
                </label>
                <label>
                  Playoff brackets
                  <select value={state.flights} onChange={(e) => update({ flights: Number(e.target.value) })}>
                    {FLIGHT_COUNTS.map((n) => (
                      <option key={n} value={n}>
                        {n}: {FLIGHT_NAMES.slice(0, n).join(', ')}
                      </option>
                    ))}
                  </select>
                </label>
                {names.length >= state.flights * 2 && (
                  <label>
                    Bracket sizes
                    <select value={state.flightSplit} onChange={(e) => update({ flightSplit: e.target.value })}>
                      <option value="full">Full brackets, best first ({flightSizes(names.length, state.flights, 'full').join(' · ')})</option>
                      <option value="even">As even as possible ({flightSizes(names.length, state.flights, 'even').join(' · ')})</option>
                    </select>
                  </label>
                )}
                {flights && groupInfo?.summary && <p className="muted">{groupInfo.summary}</p>}
              </div>
            </Reveal>
          </div>

          <div className="options">
            {/* Flights: every team already plays on, so no Consolation; and the ranking needs scores */}
            {!flights && (
            <label>
              <input
                type="checkbox"
                checked={consolation}
                onChange={(e) => update({ consolation: e.target.checked })}
              />
              Include consolation bracket
            </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={scoring || flights}
                disabled={flights}
                onChange={(e) => update({ scoring: e.target.checked })}
              />
              <span>
                Keep score{' '}
                <span className="muted">
                  {flights ? '(always on here: pools are ranked by the share of games won)' : '(enter set scores for each match)'}
                </span>
              </span>
            </label>
            <Reveal open={scoring && format === 'groups'}>
              <label className="sub-option">
                <input
                  type="checkbox"
                  checked={scoreTiebreak}
                  onChange={(e) => update({ scoreTiebreak: e.target.checked })}
                />
                <span>
                  Use scores to break ties in {advance === 'all' ? 'pools' : 'groups'}{' '}
                  <span className="muted">(set difference, then game difference)</span>
                </span>
              </label>
            </Reveal>
          </div>

          <Courts courts={state.courts || []} onChange={(courts) => update({ courts })} />

          {error && text.trim() && <p className="error">{error}</p>}
          {ready ? (
            // The draw is just below: arrange it there, then generate
            <button
              className="primary big"
              onClick={() =>
                document.getElementById('preview')?.scrollIntoView({
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                  block: 'start',
                })
              }
            >
              Preview the draw ↓
            </button>
          ) : (
            <button className="primary big" disabled>
              Generate bracket
            </button>
          )}
        </div>
      </div>

      {ready && <Preview state={state} update={update} names={names} onGenerate={onGenerate} />}

      <JoinRoom />
    </section>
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
  const dupes = new Set(
    courts.map((c) => c.trim().toLowerCase()).filter((c, i, all) => c && all.indexOf(c) !== i),
  )

  return (
    <div className="court-setup">
      <span className="option-title">
        Courts <span className="muted">(optional)</span>
      </span>
      {courts.length === 0 && (
        <p className="muted court-hint">Add courts to show where each match is played.</p>
      )}
      {courts.length > 0 && (
        <ol className="court-list" ref={list}>
          {courts.map((c, i) => (
            <li key={i}>
              <input
                value={c}
                maxLength={MAX_COURT_NAME}
                aria-label={`Court ${i + 1} name`}
                placeholder={`Court ${i + 1}`}
                className={dupes.has(c.trim().toLowerCase()) ? 'dupe' : ''}
                onChange={(e) => set(i, e.target.value)}
                // Enter in the last box: on to the next court
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return
                  e.preventDefault()
                  if (i === courts.length - 1 && courts.length < MAX_COURTS) add()
                  else list.current?.querySelectorAll('input')[i + 1]?.focus()
                }}
              />
              <button
                className="court-remove"
                aria-label={`Remove ${c.trim() || `court ${i + 1}`}`}
                title="Remove"
                onClick={() => onChange(courts.filter((_, k) => k !== i))}
              >
                ×
              </button>
            </li>
          ))}
        </ol>
      )}
      {dupes.size > 0 && <p className="muted court-hint">Courts with the same name are combined.</p>}
      {courts.length < MAX_COURTS && (
        <button className="text-button add-court" onClick={add}>
          + Add court
        </button>
      )}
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

// Plain-English summary of pool play then flights, or what's wrong with it
function describeFlights(count, size, flights, split, w) {
  if (count < 2) return null
  if (count < flights * 2)
    return {
      error: `${flights} playoff brackets need at least ${flights * 2} ${w.many} (2 in each). Choose fewer brackets.`,
    }
  const { groups, smallest, largest } = planGroups(count, size)
  if (groups === 1 && count > MAX_SINGLE_GROUP)
    return {
      error: `One pool works for up to ${MAX_SINGLE_GROUP} ${w.many} (that's already ${(MAX_SINGLE_GROUP * (MAX_SINGLE_GROUP - 1)) / 2} matches). Choose a pool size instead.`,
    }
  const pools =
    groups === 1 ? `1 pool of ${count}` : smallest === largest ? `${groups} pools of ${smallest}` : `${groups} pools of ${smallest}–${largest}`
  const matchesEach = smallest === largest ? `${largest - 1}` : `${smallest - 1}–${largest - 1}`
  const sizes = flightSizes(count, flights, split)
    .map((n, f) => `${FLIGHT_NAMES[f]} ${n}`)
    .join(' · ')
  return {
    summary: `${pools} · each ${w.one} plays ${matchesEach} pool matches. Then everyone goes on, ranked by share of games won: ${sizes}.`,
  }
}

// Plain-English summary of the group setup, or an error if the groups are too small.
function describeGroups(count, size, advance, w) {
  if (count < 2) return null
  const { groups, sizes, smallest, largest } = planGroups(count, size)
  const pools = advance === 'all'
  if (groups === 1 && count > MAX_SINGLE_GROUP) {
    return {
      error: `One group works for up to ${MAX_SINGLE_GROUP} ${w.many} (that's already ${(MAX_SINGLE_GROUP * (MAX_SINGLE_GROUP - 1)) / 2} matches). Choose a group size instead.`,
    }
  }
  if (!pools && smallest <= advance) {
    return {
      error: `Each group needs more than ${advance} ${advance > 1 ? w.many : w.one}. Choose bigger groups or fewer advancing.`,
    }
  }
  const qualifiers = pools ? count : groups * advance
  const word = pools ? 'pool' : 'group'
  const groupText =
    groups === 1
      ? `1 ${word} of ${count}`
      : smallest === largest
        ? `${groups} ${word}s of ${smallest}`
        : `${groups} ${word}s of ${smallest}–${largest}`
  const matchesEach = smallest === largest ? `${largest - 1}` : `${smallest - 1}–${largest - 1}`
  const after = pools
    ? `Then all ${count} play the Main Draw, seeded by pool results.`
    : qualifiers < 2
      ? 'Best record wins; no knockout.'
      : `Top ${advance} advance to a ${qualifiers}-${w.one} Main Draw.`
  return { summary: `${groupText} · each ${w.one} plays ${matchesEach} matches. ${after}`, sizes }
}
