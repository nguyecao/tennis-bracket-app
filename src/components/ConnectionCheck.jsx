import { useState } from 'react'
import { runCheck, CHECK_STEPS } from '../lib/netcheck'

// What the results mean, in one line
function verdict(r) {
  if (r.server?.ok === false)
    return "This browser can't reach the room server. An ad blocker, firewall or privacy setting may be blocking peerjs.com."
  if (r.direct?.ok === false && r.viaRelay?.ok !== true)
    return 'This browser is blocking live connections (WebRTC). Check its privacy settings and add-ons, or use another browser.'
  if (r.viaRelay?.ok === false || r.relay?.ok === false)
    return 'No working relay from here, so devices on other networks may not be able to connect.'
  return 'This browser looks fine. If it still won’t connect, run this check on the other device (host or viewer) too.'
}

// A button that tests this browser and network, step by step (see lib/netcheck.js)
export default function ConnectionCheck({ label = "Check this browser's connection" }) {
  const [results, setResults] = useState(null)
  const [running, setRunning] = useState(false)

  async function check() {
    setRunning(true)
    setResults({})
    await runCheck((step, r) => setResults((prev) => ({ ...prev, [step]: r })))
    setRunning(false)
  }

  return (
    <div className="conn-check">
      <button type="button" onClick={check} disabled={running}>
        {running ? 'Checking…' : results ? 'Check again' : label}
      </button>
      {results && (
        <ul className="conn-check-list" aria-live="polite">
          {CHECK_STEPS.map(([key, name]) => {
            const r = results[key]
            const mark = !r ? '…' : r.ok ? '✓' : r.ok === false ? '✗' : '–'
            return (
              <li key={key} className={r ? (r.ok ? 'ok' : r.ok === false ? 'bad' : 'skip') : 'pending'}>
                <span className="conn-check-mark" aria-hidden="true">{mark}</span>
                {name}
                {r?.note && <span className="conn-check-note"> ({r.note})</span>}
              </li>
            )
          })}
        </ul>
      )}
      {results && !running && <p className="conn-check-verdict">{verdict(results)}</p>}
    </div>
  )
}
