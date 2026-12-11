import { useEffect, useRef, useState } from 'react'
import { useViewer } from '../lib/live'
import { useTheme, findTheme } from '../lib/theme'
import { savedRoom } from '../lib/storage'
import Header from './Header'
import ThemePicker from './ThemePicker'
import Footer from './Footer'
import { TvSetup, TvIcon } from './TvSetup'
import Tournament from './Tournament'
import { CheerButton, CheerLayer, CheerNotice } from './Cheers'
import { trayFor } from '../lib/cheers'

const LABELS = { connecting: 'Connecting…', live: 'Live', offline: 'Host offline, retrying…' }

// Read-only view of someone else's live room.
export default function Viewer({ code, onLeave, onHost }) {
  const { status, tournament, theme: hostTheme, cheersOn, sendCheer, hostScoring, clockSkew, stuck, noRelay, serverOk, retry } = useViewer(code)

  // Let viewers know when the host switches cheers off (not when they first arrive)
  const [cheersOffNote, setCheersOffNote] = useState(false)
  const wasOn = useRef(false)
  useEffect(() => {
    if (wasOn.current && !cheersOn) setCheersOffNote(true)
    if (cheersOn) setCheersOffNote(false)
    wasOn.current = cheersOn
  }, [cheersOn])
  useEffect(() => {
    if (!cheersOffNote) return
    const t = setTimeout(() => setCheersOffNote(false), 3000)
    return () => clearTimeout(t)
  }, [cheersOffNote])

  // Follow the host's theme when you join and whenever the host changes it.
  // You can still pick another theme; it isn't saved, so your own choice stays intact.
  const [theme, setTheme] = useTheme({ persist: false })
  useEffect(() => {
    if (hostTheme) setTheme(hostTheme)
  }, [hostTheme, setTheme])

  const [tvOpen, setTvOpen] = useState(false)

  // This browser is the host of this room (e.g. you opened your own share link)
  const ownRoom = savedRoom() === code

  return (
    <div className="app">
      <Header>
        <span className={`pill ${status}`}>
          <span className="wide-only">Room </span>
          {code} ·{' '}
          {stuck ? "Can't connect" : <span className={status === 'live' ? '' : 'loading'}>{LABELS[status]}</span>}
        </span>
        {tournament && (
          <button className="tv-button" onClick={() => setTvOpen(true)} title="Show this bracket on a TV">
            <TvIcon />
            TV
          </button>
        )}
        <button onClick={onLeave}>Leave</button>
        <ThemePicker theme={theme} onChange={setTheme} hostTheme={hostTheme} />
      </Header>

      {ownRoom && status !== 'live' && (
        <div className="notice-bar own-room">
          This is your room. You're viewing it as a spectator.
          <button className="primary" onClick={onHost}>
            Go to host view
          </button>
        </div>
      )}

      {/* Connected before but can't get back in: say so above the (last seen) bracket */}
      {stuck && tournament !== undefined && (
        <div className="notice-bar cant-connect-bar" role="alert">
          <span>Can't reach the host right now. Results may be out of date.</span>
          <button className="primary" onClick={retry}>
            Retry
          </button>
        </div>
      )}

      {tvOpen && <TvSetup room={code} onClose={() => setTvOpen(false)} viewer />}
      <CheerLayer />
      {status === 'live' && tournament && cheersOn && (
        // The tray's last emoji follows the host's theme
        <CheerButton tray={trayFor(hostTheme ?? theme.id)} onSend={sendCheer} />
      )}
      {cheersOffNote && <CheerNotice>The host has turned cheers off</CheerNotice>}

      {tournament ? (
        // An unnamed tournament is named after the host's theme, so everyone sees the same name
        <Tournament
          key={tournament.created}
          t={tournament}
          shareRoom={code}
          hostScoring={hostScoring}
          clockSkew={clockSkew}
          defaultName={findTheme(hostTheme ?? theme.id).defaultName}
        />
      ) : stuck && tournament === undefined ? (
        // The host is there, but this network won't let us connect to them
        <div className="waiting">
          <div className="cant-connect" role="alert">
            <div className="cant-connect-icon" aria-hidden="true">
              📡
            </div>
            <h2>Can't connect to the host</h2>
            <p>
              {serverOk
                ? "The room is there, but this device can't open a connection to the host's."
                : "This device can't reach the room server. This network or browser may be blocking live connections."}
            </p>
            <ul>
              <li>Switch between Wi-Fi and mobile data, then retry</li>
              <li>Turn off any VPN or private browsing mode</li>
              <li>Make sure the host still has the bracket open</li>
              <li>On the host's own computer, open it in the same browser the host is using</li>
            </ul>
            {noRelay && <p className="cant-connect-note">No relay server is available right now, so the two devices have to reach each other directly.</p>}
            <button className="primary" onClick={retry}>
              Retry
            </button>
          </div>
        </div>
      ) : (
        // Nothing to show yet: a bouncing ball, centered in the space below the header
        <div className="waiting" role="status">
          <div className="bounce" aria-hidden="true">
            <div className="bounce-ball">
              <span className="ball" />
            </div>
            <span className="bounce-shadow" />
          </div>
          <p className="notice loading">
            {tournament === null ? 'The host is setting up a new bracket…' : 'Waiting for the host…'}
          </p>
        </div>
      )}
      <Footer />
    </div>
  )
}
