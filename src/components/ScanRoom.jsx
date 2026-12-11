import { useEffect, useRef, useState } from 'react'
import Modal from './Modal'
import { codeFromText } from '../lib/live'

// Scan a room's QR code (on the host's screen or the TV view) with the camera, to watch it.
// Uses the browser's own QR reader where there is one (Android, Mac); elsewhere (iPhone,
// Windows) a small decoder that loads the first time the scanner opens.
// onCode(code): a room code was read. Nothing but the code is taken from the QR code.
export default function ScanRoom({ onCode, onClose }) {
  const video = useRef(null)
  const [status, setStatus] = useState('starting') // starting | scanning | failed
  const [problem, setProblem] = useState(null)
  const [wrong, setWrong] = useState(false) // read a QR code that isn't a room's
  const [mirror, setMirror] = useState(false)
  const [attempt, setAttempt] = useState(0) // Try again restarts the camera
  const latest = useRef(onCode)
  latest.current = onCode

  useEffect(() => {
    let stream = null
    let stopped = false
    let timer = 0
    let wrongTimer = 0
    const stop = () => {
      stopped = true
      clearTimeout(timer)
      clearTimeout(wrongTimer)
      stream?.getTracks().forEach((track) => track.stop())
    }
    const reader = makeReader() // loads while the camera starts
    reader.catch(() => {}) // handled below; this only stops an "unhandled" warning if the camera fails first
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        if (stopped) return stop()
        const v = video.current
        v.srcObject = stream
        await v.play().catch(() => {}) // autoplay is allowed for a muted video; if not, frames still come
        // A front or laptop camera is shown mirrored, like a mirror, so it's easier to aim
        setMirror(stream.getVideoTracks()[0]?.getSettings?.().facingMode !== 'environment')
        const read = await reader
        if (stopped) return
        setStatus('scanning')
        const tick = async () => {
          if (stopped) return
          if (v.readyState >= 2 && v.videoWidth) {
            const text = await read(v).catch(() => null)
            if (stopped) return
            if (text) {
              const code = codeFromText(text)
              if (code) {
                stop()
                navigator.vibrate?.(40)
                latest.current(code)
                return
              }
              setWrong(true)
              clearTimeout(wrongTimer)
              wrongTimer = setTimeout(() => setWrong(false), 3000)
            }
          }
          timer = setTimeout(tick, 150)
        }
        tick()
      } catch (e) {
        if (stopped) return
        stop()
        setProblem(cameraProblem(e))
        setStatus('failed')
      }
    })()
    return stop
  }, [attempt])

  return (
    <Modal title="Scan to watch" onClose={onClose} className="scan-modal">
      {status === 'failed' ? (
        <div className="scan-failed" role="alert">
          <p>{problem}</p>
          <button
            onClick={() => {
              setStatus('starting') // brings the video back before the camera starts again
              setAttempt((n) => n + 1)
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className={`scan-view${status === 'scanning' ? ' on' : ''}`}>
            <video ref={video} className={mirror ? 'mirror' : undefined} muted playsInline autoPlay aria-label="Camera" />
            <span className="scan-frame" aria-hidden="true" />
            {status === 'starting' && <span className="scan-wait">Starting the camera…</span>}
          </div>
          <p className={`scan-hint${wrong ? ' wrong' : ''}`} role="status">
            {wrong
              ? "That QR code isn't for a live bracket. Scan the one on the host's screen or the TV."
              : "Point your camera at the QR code on the host's screen or the TV."}
          </p>
        </>
      )}
    </Modal>
  )
}

// A function that reads a QR code from the video (its text, or null)
async function makeReader() {
  if ('BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats()
      if (formats.includes('qr_code')) {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        return async (v) => (await detector.detect(v)).find((c) => c.rawValue)?.rawValue || null
      }
    } catch {
      // not usable here: use the decoder below
    }
  }
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return async (v) => {
    // A smaller copy of the frame is plenty for a QR code, and much quicker to read
    const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight))
    const w = Math.round(v.videoWidth * scale)
    const h = Math.round(v.videoHeight * scale)
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
    ctx.drawImage(v, 0, 0, w, h)
    return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null
  }
}

function cameraProblem(e) {
  switch (e?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access is blocked. Allow the camera for this site in your browser settings, or type the room code instead.'
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found. Type the room code instead.'
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera is being used by another app. Close it, then try again.'
    default:
      // e.g. the decoder didn't load (no connection)
      return "The scanner couldn't start. Check your connection and try again, or type the room code instead."
  }
}

// Whether this device has a camera the page may use (it needs a secure https page).
// Phones and tablets always do; some (iPhones) don't list their cameras until the camera
// has been allowed once. A computer shows the scan button once it has a webcam. Never goes
// back to false: a camera in use can drop out of the list, and the button shouldn't vanish.
export function useHasCamera() {
  const [has, setHas] = useState(false)
  useEffect(() => {
    const devices = navigator.mediaDevices
    if (!window.isSecureContext || !devices?.getUserMedia) return
    if (!devices.enumerateDevices || matchMedia('(pointer: coarse)').matches) return setHas(true)
    let alive = true
    const check = () =>
      devices.enumerateDevices().then(
        (list) => alive && list.some((d) => d.kind === 'videoinput') && setHas(true),
        () => alive && setHas(true)
      )
    check()
    devices.addEventListener?.('devicechange', check) // a webcam plugged in
    return () => {
      alive = false
      devices.removeEventListener?.('devicechange', check)
    }
  }, [])
  return has
}
