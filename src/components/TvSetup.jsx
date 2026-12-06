import { useState } from 'react'
import Modal from './Modal'
import { tvLink } from '../lib/live'

// How to put the live room on a big screen (host or viewer): open the TV view on this
// computer, on the TV's own browser, or cast it.
export function TvSetup({ room, onClose, viewer = false }) {
  const [copied, setCopied] = useState(false)
  const link = tvLink(room)
  const copy = () =>
    navigator.clipboard?.writeText(link).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      },
      () => {}
    )
  return (
    <Modal title="Show it on a TV" onClose={onClose} className="tv-setup">
      <p className="muted">A big-screen view of the live room for the venue: the draw, the courts, what's up next and the latest results. It updates by itself.</p>
      <ol className="tv-steps">
        <li>
          <b>This computer is connected to the TV</b>
          <span>Open the TV view, move the window to the TV and choose Full screen.</span>
          <button className="primary" onClick={() => window.open(link, '_blank', 'noopener')}>
            Open TV view
          </button>
        </li>
        <li>
          <b>A smart TV, or another computer</b>
          <span>
            Open its web browser, go to <strong>{location.host}</strong>, type room code <strong className="tv-code">{room}</strong> and choose <strong>TV view</strong>. Or open this link:
          </span>
          <span className="qr-actions">
            <input className="link-box" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="TV view link" />
            <button onClick={copy}>{copied ? 'Copied!' : 'Copy'}</button>
          </span>
        </li>
        <li>
          <b>Casting</b>
          <span>Open the TV view in Chrome on a laptop or phone, then cast the tab to your TV (Chromecast, Google TV, AirPlay).</span>
        </li>
      </ol>
      {!viewer && <p className="muted tv-setup-note">Keep this page open: the TV gets its updates from you while you're live.</p>}
    </Modal>
  )
}

// A TV-screen icon, for the TV view buttons
export function TvIcon() {
  return (
    <svg className="download-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2.5" y="4.5" width="19" height="12.5" rx="1.5" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  )
}
