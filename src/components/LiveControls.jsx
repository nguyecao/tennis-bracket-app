import { useEffect, useRef, useState } from 'react'
import { useHost, makeCode, roomLink, cleanCode, claimCode } from '../lib/live'
import Modal from './Modal'
import { useWakeLock } from '../lib/wakeLock'
import { useLeaveWarning } from '../lib/leaveWarning'
import { trayFor } from '../lib/cheers'
import { CheerButton, CheerLayer } from './Cheers'
import { TvSetup, TvIcon } from './TvSetup'
import { QrCode, QrModal } from './QrShare'

// Host side of a live room, in two parts:
// - useLiveRoom runs the room. Host calls it, so the room keeps going while the page changes
//   (e.g. from the bracket to the setup page after New tournament).
// - LiveCard shows it: Go live, or the QR code, room pill (copies the link), Stop, TV and Cheers.
// cheers: whether viewers may send cheers. scoring: the match whose score box the host has open
// (viewers hold that match's alerts). roomSince: when this host went live with room (see useHost).
export function useLiveRoom({ room, roomSince = 0, lastRoom = null, tournament, theme, onRoomChange, cheers = true, scoring = null }) {
  const { status, viewers, sendCheer } = useHost(room, tournament, theme, cheers, scoring, roomSince)

  // While this tab is hosting a room, keep the screen awake so viewers don't lose
  // the connection when the phone would normally auto-lock.
  const hosting = !!room && status !== 'elsewhere' && status !== 'off' && status !== 'taken'
  useWakeLock(hosting)
  // Closing this tab ends the room for everyone watching, so the browser asks first
  useLeaveWarning(hosting)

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

  // Always on the page while live: the Go live box, the floating cheers and the host's Cheer button
  const extras = (
    <>
      {picking && (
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
      )}
      {room && <CheerLayer />}
      {room && cheers && status === 'live' && tournament && <CheerButton tray={trayFor(theme)} onSend={sendCheer} />}
    </>
  )
  return { status, viewers, goLive: () => setPicking(true), extras }
}

// Everything live in one card, beside the tournament name: Go live when not live; once live,
// the QR code to scan, the room pill (tap to copy the link) and the room's buttons.
export function LiveCard({ room, status, viewers, onGoLive, onStop, cheers, onCheersChange }) {
  const [tvOpen, setTvOpen] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [manualCopy, setManualCopy] = useState(false) // clipboard blocked: show the link instead

  function copyLink() {
    navigator.clipboard
      .writeText(roomLink(room))
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => setManualCopy(true))
  }

  if (!room) {
    return (
      <section className="live-card live-off" aria-label="Go live">
        <div className="live-off-text">
          <strong>Share it live</strong>
          <span>Everyone follows the results on their phone, or on a TV at the venue.</span>
        </div>
        <button className="primary go-live" onClick={onGoLive}>
          Go live
        </button>
      </section>
    )
  }

  return (
    <section className="live-card" aria-label="Live room">
      <div className="live-top">
        <button className="live-qr" onClick={() => setQrOpen(true)} title="Enlarge the QR code" aria-label="Enlarge the QR code">
          <QrCode text={roomLink(room)} />
        </button>
        <div className="live-info">
          <strong>Scan to watch live</strong>
          <button className={`pill ${status}`} onClick={copyLink} title="Copy the viewer link" aria-label={`Room ${room}. Copy the viewer link`}>
            <span className="pill-text">
              <span className="wide-only">Room </span>
              {room} ·{' '}
              {copied ? (
                <span role="status">Link copied!</span>
              ) : status === 'live' ? (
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
            {!copied && <CopyIcon />}
          </button>
          <span className="live-hint">Tap the QR code to enlarge it</span>
        </div>
      </div>
      <div className="live-buttons">
        <button className="stop-button" onClick={onStop} title="Stop sharing: viewers are disconnected">
          <StopIcon />
          Stop
        </button>
        <button className="tv-button" onClick={() => setTvOpen(true)} title="Show the live bracket on a TV at the venue">
          <TvIcon />
          TV
        </button>
        <CheersToggle cheers={cheers} onChange={onCheersChange} />
      </div>
      {qrOpen && <QrModal room={room} onClose={() => setQrOpen(false)} />}
      {tvOpen && <TvSetup room={room} onClose={() => setTvOpen(false)} />}
      {manualCopy && (
        <Modal title="Share this link" onClose={() => setManualCopy(false)}>
          <p>Your browser blocked copying. Select the link and copy it yourself:</p>
          <input className="link-box" readOnly value={roomLink(room)} onFocus={(e) => e.target.select()} autoFocus />
        </Modal>
      )}
    </section>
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

// The Cheers on/off switch: whether viewers may send cheers
function CheersToggle({ cheers, onChange }) {
  return (
    <button
      className={`cheers-toggle${cheers ? '' : ' off'}`}
      role="switch"
      aria-checked={cheers}
      aria-label="Cheers" // the word is hidden on narrower screens, leaving only the emoji
      title={cheers ? 'Viewers can send cheers. Click to turn off.' : 'Cheers are off. Click to turn on.'}
      onClick={() => onChange(!cheers)}
    >
      <span aria-hidden="true">👏</span>
      <span className="wide-only">Cheers</span>
      <span className="switch" aria-hidden="true" />
    </button>
  )
}

// A media "stop" square, so Stop reads at a glance
function StopIcon() {
  return (
    <svg className="stop-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="5" width="14" height="14" rx="2.5" />
    </svg>
  )
}

// Two overlapping sheets: tap the room pill to copy the link
function CopyIcon() {
  return (
    <svg className="pill-copy" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h8" />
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
