import { useLayoutEffect, useRef, useState } from 'react'
import { cleanCode, codeFromText } from '../lib/live'
import ScanRoom, { useHasCamera } from './ScanRoom'

// "Watching someone else's bracket?" — typing a code (or scanning the room's QR code)
// switches to viewer mode.
export default function JoinRoom() {
  const [code, setCode] = useState('')
  const ready = code.length === 6
  const hasCamera = useHasCamera()
  const [scanning, setScanning] = useState(false)

  // Join to watch (→ in the code box, or Enter), or (the TV button) open the room's TV view here
  function join(e) {
    e.preventDefault()
    if (!ready) return
    const tv = e.nativeEvent.submitter?.value === 'tv'
    location.hash = tv ? `room=${code}&tv=1` : `room=${code}`
  }

  // When the controls drop below the message, center everything
  const form = useRef(null)
  const [wrapped, setWrapped] = useState(false)
  useLayoutEffect(() => {
    const el = form.current
    const check = () => {
      const msg = el.firstElementChild.getBoundingClientRect()
      const controls = el.lastElementChild.getBoundingClientRect()
      setWrapped(controls.top >= msg.bottom - 1)
    }
    check()
    const watch = new ResizeObserver(check)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  return (
    <>
      <form className={`join${wrapped ? ' wrapped' : ''}`} onSubmit={join} ref={form}>
        <span className="muted">Watching someone else's bracket?</span>
        {/* The code box (with its → button), Scan and TV stay together; if they don't fit
            beside the message, they wrap to the next line as a group */}
        <span className="join-controls">
          <span className="join-code">
            <input
              value={code}
              placeholder="ROOM CODE"
              aria-label="Room code"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              // a pasted viewer link works too: just its code is kept
              onChange={(e) => setCode(codeFromText(e.target.value) ?? cleanCode(e.target.value))}
            />
            <button className="join-go" disabled={!ready} aria-label="Join to watch" title={ready ? 'Watch this room' : 'Type the 6-character room code'}>
              <ArrowIcon />
            </button>
          </span>
          {hasCamera && (
            <button
              type="button"
              className="join-scan"
              onClick={() => setScanning(true)}
              aria-label="Scan the room's QR code"
              title="Scan the room's QR code with your camera"
            >
              <ScanIcon />
              <span className="join-scan-label">Scan QR</span>
            </button>
          )}
          <button value="tv" className="join-tv" disabled={!ready} title="Show this room as a TV view on this screen" aria-label="TV view">
            <TvIcon />
            <span className="join-tv-label">TV view</span>
          </button>
        </span>
      </form>
      {scanning && (
        <ScanRoom
          onClose={() => setScanning(false)}
          onCode={(found) => {
            setScanning(false)
            location.hash = `room=${found}`
          }}
        />
      )}
    </>
  )
}

function ArrowIcon() {
  return (
    <svg className="join-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

// Corners of a viewfinder with a scan line across: "scan a QR code"
function ScanIcon() {
  return (
    <svg className="join-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16M4 12h16" />
    </svg>
  )
}

function TvIcon() {
  return (
    <svg className="join-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="5" width="18" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  )
}
