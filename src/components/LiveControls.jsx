import { useEffect, useRef, useState } from 'react'
import { useHost, makeCode, roomLink, cleanCode, claimCode } from '../lib/live'
import Modal from './Modal'
import { useWakeLock } from '../lib/wakeLock'
import { useLeaveWarning } from '../lib/leaveWarning'
import { trayFor } from '../lib/cheers'
import { CheerButton, CheerLayer } from './Cheers'
import { TvSetup, TvIcon } from './TvSetup'

// Host side of a live room: Go live / room status / Copy link / Cheers on-off / Stop sharing.
// cheers: whether viewers may send cheers (the host can switch it off).
// scoring: the match whose score box the host has open (viewers hold that match's alerts).
// roomSince: when this host went live with room (see useHost).
export default function LiveControls({ room, roomSince = 0, lastRoom = null, tournament, theme, onRoomChange, cheers = true, onCheersChange, scoring = null }) {
  const { status, viewers, sendCheer } = useHost(room, tournament, theme, cheers, scoring, roomSince)
  const [tvOpen, setTvOpen] = useState(false)

  // While this tab is hosting a room, keep the screen awake so viewers don't lose
  // the connection when the phone would normally auto-lock.
  const hosting = !!room && status !== 'elsewhere' && status !== 'off' && status !== 'taken'
  useWakeLock(hosting)
  // Closing this tab ends the room for everyone watching, so the browser asks first
  useLeaveWarning(hosting)
  const [copied, setCopied] = useState(false)
  const [manualCopy, setManualCopy] = useState(false) // clipboard blocked: show the link instead

  function copyLink() {
    const url = roomLink(room)
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => setManualCopy(true))
  }

  // The Go live box. lostCode: our code, taken by someone else while we were away. The room is
  // closed at once (so the QR code and link stop pointing people at their tournament) and the
  // box explains what happened.
  const [picking, setPicking] = useState(false)
  const [lostCode, setLostCode] = useState(null)
  useEffect(() => {
    if (!room || status !== 'taken') return
    setLostCode(room)
    setPicking(true)
    onRoomChange(null, { forget: true })
  }, [room, status]) // only when the status changes
  const box = picking && (
    <GoLiveBox
      takenCode={lostCode}
      lastCode={lastRoom}
      onClose={() => {
        setPicking(false)
        setLostCode(null)
      }}
      onLive={(code) => {
        setPicking(false)
        setLostCode(null)
        onRoomChange(code)
      }}
    />
  )

  if (!room) {
    return tournament ? (
      <>
        <button onClick={() => setPicking(true)}>Go live</button>
        {box}
      </>
    ) : null
  }

  return (
    <>
      <span className={`pill ${status}`} title={`Room ${room}`}>
        <span className="wide-only">Room </span>
        {room} ·{' '}
        {status === 'live' ? (
          // phones: an eye stands in for "watching", so the buttons fit on fewer rows
          <span>
            {viewers}
            <span className="pill-watch"> watching</span>
            <span className="sr-only pill-watch-sr"> watching</span>
            <EyeIcon />
          </span>
        ) : (
          // Waiting states gently fade in and out
          <span className="loading">{status === 'elsewhere' ? 'live in another tab' : 'Connecting…'}</span>
        )}
      </span>
      <button onClick={copyLink}>
        {copied ? (
          'Copied!'
        ) : (
          <>
            Copy<span className="copy-link-word"> link</span>
          </>
        )}
      </button>
      <button className="tv-button" onClick={() => setTvOpen(true)} title="Show the live bracket on a TV at the venue">
        <TvIcon />
        TV
      </button>
      {tvOpen && <TvSetup room={room} onClose={() => setTvOpen(false)} />}
      <button onClick={() => onRoomChange(null)} title="Stop sharing: viewers are disconnected">
        Stop<span className="wide-only"> sharing</span>
      </button>
      <button
        className={`cheers-toggle${cheers ? '' : ' off'}`}
        role="switch"
        aria-checked={cheers}
        aria-label="Cheers" // the word is hidden on narrower screens, leaving only the emoji
        title={cheers ? 'Viewers can send cheers. Click to turn off.' : 'Cheers are off. Click to turn on.'}
        onClick={() => onCheersChange(!cheers)}
      >
        <span aria-hidden="true">👏</span>
        <span className="wide-only">Cheers</span>
        <span className="switch" aria-hidden="true" />
      </button>
      {/* Cheers float up here too; the host can cheer along while live */}
      <CheerLayer />
      {cheers && status === 'live' && tournament && <CheerButton tray={trayFor(theme)} onSend={sendCheer} />}
      {manualCopy && (
        <Modal title="Share this link" onClose={() => setManualCopy(false)}>
          <p>Your browser blocked copying. Select the link and copy it yourself:</p>
          <input className="link-box" readOnly value={roomLink(room)} onFocus={(e) => e.target.select()} autoFocus />
        </Modal>
      )}
    </>
  )
}

// Pick a room code (a random one to start with, or your own) and check nobody else is live
// with it before going live. takenCode: our old code, taken while we were away.
// lastCode: the code we last went live with.
function GoLiveBox({ takenCode, lastCode, onClose, onLive }) {
  // Your last code again (unless it was just taken from you), or a random one
  const [code, setCode] = useState(() => (!takenCode && lastCode) || makeCode())
  const [state, setState] = useState(null) // null, 'checking', 'taken', 'error'
  const [checked, setChecked] = useState('') // the code the message is about
  const input = useRef(null)
  const ctrl = useRef(null)
  const busy = useRef(false) // a second tap before "Checking…" shows mustn't claim the code twice

  // Ready to type over the suggestion (after the dialog has opened and focused its button)
  useEffect(() => {
    const t = setTimeout(() => input.current?.select())
    return () => {
      clearTimeout(t)
      ctrl.current?.abort() // closed while checking: let the code go
    }
  }, [])

  async function go() {
    if (code.length !== 6 || busy.current) return
    busy.current = true
    ctrl.current = new AbortController()
    setState('checking')
    setChecked(code)
    const result = await claimCode(code, ctrl.current.signal)
    busy.current = false
    if (result === 'aborted') return
    if (result === 'ok') return onLive(code)
    setState(result)
    setTimeout(() => input.current?.select()) // once the box is enabled again
  }

  const change = (next) => {
    setCode(next)
    if (state !== 'checking') setState(null)
  }

  return (
    <Modal
      title="Go live"
      confirmLabel={state === 'checking' ? 'Checking…' : 'Go live'}
      confirmDisabled={code.length !== 6 || state === 'checking'}
      onConfirm={go}
      onClose={onClose}
    >
      {takenCode && (
        <p className="code-notice" role="alert">
          Another device went live with room code <b>{takenCode}</b> while you were away, so your room was closed. Pick a new code to go live again.
        </p>
      )}
      <p className="muted code-help">Viewers join with this code or your link. Keep this one or type your own.</p>
      <label className="time-field" htmlFor="room-code">
        Room code
      </label>
      <div className="code-row">
        <input
          id="room-code"
          ref={input}
          className="code-input"
          value={code}
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={state === 'checking'}
          aria-describedby="room-code-msg"
          onChange={(e) => change(cleanCode(e.target.value))}
          onKeyDown={(e) => e.key === 'Enter' && go()}
        />
        <button
          className="code-shuffle"
          title="New random code"
          aria-label="New random code"
          disabled={state === 'checking'}
          onClick={() => {
            change(makeCode())
            input.current?.focus()
          }}
        >
          <ShuffleIcon />
        </button>
      </div>
      <p id="room-code-msg" className={`code-msg${state === 'taken' || state === 'error' ? ' error' : ''}`} role="status">
        {state === 'taken' ? (
          <>
            <b>{checked}</b> is already being used for another live tournament. Try a different code.
          </>
        ) : state === 'error' ? (
          "Couldn't reach the room server. Check your connection and try again."
        ) : code.length < 6 ? (
          `6 letters or numbers (${code.length}/6)`
        ) : (
          '\u00a0'
        )}
      </p>
    </Modal>
  )
}

// Two crossing arrows, drawn like the pencil and download icons
function ShuffleIcon() {
  return (
    <svg className="shuffle-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
    </svg>
  )
}

// An eye, for the number watching (phones)
function EyeIcon() {
  return (
    <svg className="pill-eye" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}
