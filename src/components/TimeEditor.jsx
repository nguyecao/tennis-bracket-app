import { useState } from 'react'
import Modal from './Modal'
import { BYE } from '../lib/bracket'

// Host: set or change a match's time and court.
// value: { time: "HH:MM" | null, court: name | null }. courts: the tournament's courts (may be empty).
// onSave({ time, court }): '' for either one removes it.
// where: e.g. "Quarterfinals" or "Group A · Round 2", shown under the players.
// start (optional, a match ready to play): { problem(court), onStart({ time, court }) } to put it
// on the chosen court now (saving the time too).
// upNext (optional): { queued, onToggle() } to put the match in Up next or take it out (the way to
// do it without dragging, e.g. on a phone).
export default function TimeEditor({ match, value, courts = [], where, start, upNext, onSave, onClose }) {
  const [time, setTime] = useState(value?.time || '')
  const [court, setCourt] = useState(value?.court || '')
  const name = (p) => (p && p !== BYE ? p : 'TBD')
  const hasCourts = courts.length > 0
  // a court from before the list changed still shows as a choice
  const options = court && !courts.includes(court) ? [...courts, court] : courts
  const save = () => onSave({ time, court })
  const isSet = value?.time || value?.court

  return (
    <Modal title={hasCourts ? 'Time & court' : 'Match time'} confirmLabel="Save" onConfirm={save} onClose={onClose}>
      <p className="time-match">
        <strong>{name(match.a)}</strong> vs <strong>{name(match.b)}</strong>
        {where && <span className="muted"> · {where}</span>}
      </p>
      <div className="time-fields">
        <label className="time-field">
          Time
          <input
            type="time"
            value={time}
            autoFocus
            onChange={(e) => setTime(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
        </label>
        {hasCourts && (
          <label className="time-field">
            Court
            <select value={court} onChange={(e) => setCourt(e.target.value)}>
              <option value="">No court</option>
              {options.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {hasCourts && start && (
        <div className="start-now">
          <button
            className="start-court"
            disabled={!court || !!start.problem(court)}
            onClick={() => start.onStart({ time, court })}
          >
            <i aria-hidden="true" />
            {court ? `Start now on ${court}` : 'Start now on a court'}
          </button>
          <span className="muted">{!court ? 'Pick a court first' : start.problem(court) || 'Shows it as live to everyone'}</span>
        </div>
      )}
      {upNext && (
        <button className="text-button upnext-toggle" onClick={upNext.onToggle}>
          {upNext.queued ? 'Take out of Up next' : 'Put in Up next'}
        </button>
      )}
      {isSet && (
        <button className="text-button remove-time" onClick={() => onSave({ time: '', court: '' })}>
          {hasCourts ? 'Clear time & court' : 'Remove time'}
        </button>
      )}
    </Modal>
  )
}
