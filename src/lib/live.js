import { useEffect, useRef, useState } from 'react'
import Peer from 'peerjs'
import { isTournament } from './bracket'
import { isCheer, viewerAllowance, showCheer } from './cheers'
import { rtcConfig, hasRelay, relayConfigured } from './ice'

// Rooms use the free PeerJS cloud server only to introduce browsers to each other.
// Bracket data goes directly from the host's browser to viewers. Nothing is stored.
const PREFIX = 'tennis-bracket-'
const host = import.meta.env.VITE_PEER_HOST // optional: your own PeerJS server, e.g. "localhost:9000"
const OPTIONS = host
  ? { host: host.split(':')[0], port: +host.split(':')[1] || 443, secure: !host.includes('localhost') }
  : {}

// PeerJS options plus the network settings (STUN + our relay; see ice.js). PeerJS's own
// built-in relay no longer exists, so it's always replaced.
const peerOptions = async () => ({ ...OPTIONS, config: await rtcConfig() })

// If the relay couldn't be loaded when the peer started (a blip, Metered slow to answer), keep
// trying in the background. PeerJS reads peer.options.config for every new connection, so
// once it arrives, the next viewer connections use it without restarting the room.
const RELAY_RETRY_MS = 20000
function keepTryingRelay(peer) {
  if (!relayConfigured || hasRelay(peer.options.config)) return () => {}
  const timer = setInterval(async () => {
    const config = await rtcConfig()
    if (!hasRelay(config) || peer.destroyed) return
    peer.options.config = config
    clearInterval(timer)
  }, RELAY_RETRY_MS)
  return () => clearInterval(timer)
}

const CONNECT_TIMEOUT_MS = 20000 // a viewer's connection attempt that hasn't opened by then starts over
export const STUCK_MS = 15000 // trying this long without success: tell the viewer (see Viewer.jsx)

export function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O or 1/I mix-ups
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

// Claim a room code before going live: registers it with the room server, which only lets one
// browser hold a code at a time. Resolves 'ok' (the code is ours: the claimed peer is handed
// to useHost, so the room starts without a gap), 'taken' (someone else is live with it right
// now) or 'error' (couldn't reach the server). signal: abort if the host gives up.
const CLAIM_TIMEOUT_MS = 12000
const claimed = new Map() // code -> Peer, waiting for useHost to pick it up
export async function claimCode(code, signal) {
  const options = await peerOptions()
  if (signal?.aborted) return 'aborted'
  return new Promise((resolve) => {
    const p = new Peer(PREFIX + code, options)
    let done = false
    const finish = (result) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      if (result === 'ok') {
        claimed.get(code)?.destroy()
        claimed.set(code, p)
      } else p.destroy()
      resolve(result)
    }
    const abort = () => finish('aborted')
    const timer = setTimeout(() => finish('error'), CLAIM_TIMEOUT_MS)
    signal?.addEventListener('abort', abort)
    p.on('open', () => finish('ok'))
    p.on('error', (err) => finish(err?.type === 'unavailable-id' ? 'taken' : 'error'))
  })
}

// Refused because the code is held: after a refresh (or a phone that slept) that's usually our
// own old connection, which the server can keep for up to ~90 s, so keep retrying. Refused this
// long in a row: someone else took the code while we were away.
const TAKEN_MS = 120000

export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

export const roomLink = (code) => `${location.origin}${location.pathname}#room=${code}`

// If the peer loses the server but isn't destroyed, reconnect (after a pause, so we
// never try to revive a peer that is in the middle of being destroyed).
function keepAlive(peer, isStopped, onRetry) {
  peer.on('disconnected', () => {
    setTimeout(() => {
      if (isStopped() || peer.destroyed || !peer.disconnected) return
      onRetry()
      peer.reconnect()
    }, 2000)
  })
}

// Message sent to viewers: { tournament, theme, cheers, scoring, clock }. tournament is null while the
// host is setting up a new bracket; cheers says whether the host allows cheering; scoring is the
// match whose score box the host has open (or null); clock is the host's Date.now() when sent.
// Cheers travel separately as { cheer: '👏' }.
const isMessage = (m) =>
  !!m && (m.tournament === null || isTournament(m.tournament)) && typeof m.theme === 'string'

// Host: broadcast the tournament (and theme) to everyone in the room. The only thing viewers
// can send back is a cheer, so only the host can change results.
// status: 'off', 'connecting', 'live', 'elsewhere' (another tab of this browser is hosting it),
// or 'taken' (someone else holds the code; pick a new one).
export function useHost(code, tournament, theme, cheers = true, scoring = null) {
  const [status, setStatus] = useState('off')
  const [viewers, setViewers] = useState(0)
  const conns = useRef([])
  const latest = useRef(null)
  latest.current = { tournament, theme, cheers, scoring }

  useEffect(() => {
    if (!code) return
    let peer, timer
    let stopped = false
    let stopRelayRetry = () => {}
    let refusedSince = null // when the server first refused the code (in this run of refusals)
    const sync = () => setViewers(conns.current.length)

    async function start() {
      setStatus('connecting')
      // Just claimed in the Go live box: use that peer, already open, instead of a new one
      const ready = claimed.get(code)
      claimed.delete(code)
      const p = (peer = ready && !ready.destroyed ? ready : new Peer(PREFIX + code, await peerOptions()))
      if (stopped) return p.destroy()
      stopRelayRetry()
      stopRelayRetry = keepTryingRelay(p)
      const opened = () => {
        refusedSince = null
        setStatus('live')
      }
      if (p.open) opened()
      p.on('open', opened)
      keepAlive(p, () => stopped, () => setStatus('connecting'))
      p.on('error', (err) => {
        if (err?.type === 'unavailable-id') {
          refusedSince ??= Date.now()
          if (Date.now() - refusedSince > TAKEN_MS) {
            stopped = true // stop retrying; the host picks a new code
            p.destroy()
            setStatus('taken')
            return
          }
        }
        // Fatal errors destroy the peer (e.g. the code is still held from a refresh):
        // start over in a few seconds. Other errors only affect one viewer.
        setTimeout(() => {
          if (stopped || !p.destroyed) return
          setStatus('connecting')
          clearTimeout(timer)
          timer = setTimeout(start, 3000)
        })
      })
      p.on('connection', (conn) => {
        // A viewer's cheer: check it, show it here, and pass it on to everyone else.
        // Each viewer has their own allowance, so nobody can flood the room.
        const allowance = viewerAllowance()
        conn.on('data', (m) => {
          if (!latest.current.cheers || !isCheer(m) || !allowance.take()) return
          showCheer(m.cheer)
          conns.current.forEach((c) => c !== conn && c.open && c.send({ cheer: m.cheer }))
        })
        conn.on('open', () => {
          conns.current.push(conn)
          sync()
          conn.send({ ...latest.current, clock: Date.now() })
        })
        const drop = () => {
          conns.current = conns.current.filter((c) => c !== conn)
          sync()
        }
        conn.on('close', drop)
        conn.on('error', drop) // viewer vanished without a clean goodbye
      })
    }

    // Only one tab in this browser can host a room. Other tabs wait quietly and
    // take over automatically if the hosting tab closes.
    let release
    const ctrl = new AbortController()
    if (navigator.locks) {
      // Only say "live in another tab" if we don't get the lock straight away
      let acquired = false
      setStatus('connecting')
      const waiting = setTimeout(() => !acquired && !stopped && setStatus('elsewhere'), 400)
      navigator.locks
        .request(PREFIX + code, { signal: ctrl.signal }, () => {
          acquired = true
          clearTimeout(waiting)
          if (stopped) return
          start()
          return new Promise((r) => (release = r))
        })
        .catch(() => {}) // aborted on cleanup
    } else {
      start()
    }

    return () => {
      stopped = true
      clearTimeout(timer)
      ctrl.abort()
      release?.()
      stopRelayRetry()
      peer?.destroy()
      conns.current = []
      setViewers(0)
      setStatus('off')
    }
  }, [code])

  useEffect(() => {
    const clock = Date.now() // lets viewers line up "on court for 18 min" with the host's clock
    conns.current.forEach((c) => c.open && c.send({ tournament, theme, cheers, scoring, clock }))
  }, [tournament, theme, cheers, scoring])

  // The host's own cheer (already shown on the host's screen) goes to every viewer
  const sendCheer = (emoji) => conns.current.forEach((c) => c.open && c.send({ cheer: emoji }))

  return { status, viewers, sendCheer }
}

// Viewer: connect to a room and keep retrying if the host isn't there.
// status: 'connecting' (trying to reach the host), 'live', or 'offline' (the host isn't
// online, or the connection dropped). stuck: still 'connecting' after STUCK_MS, which means
// the host is there but this network won't let the two connect. retry(): start over.
export function useViewer(code) {
  const [status, setStatus] = useState('connecting')
  const [message, setMessage] = useState(null) // latest { tournament, theme, cheers } from the host
  const connRef = useRef(null)
  const [attempt, setAttempt] = useState(0) // bumped by retry() to start over from scratch
  const [stuck, setStuck] = useState(false)

  useEffect(() => {
    let peer, conn, connectTimer, peerTimer, openTimer
    let stopped = false
    let stopRelayRetry = () => {}

    // next: the status to show while waiting to try again
    const retryConnect = (next) => {
      if (stopped) return
      clearTimeout(openTimer)
      setStatus(next)
      clearTimeout(connectTimer)
      connectTimer = setTimeout(connect, 4000)
    }

    function connect() {
      if (stopped || conn?.open || !peer?.open) return // !open: runs again on 'open'
      const c = peer.connect(PREFIX + code, { reliable: true })
      const old = conn
      conn = connRef.current = c
      old?.close()
      let opened = false
      c.on('open', () => {
        if (c !== conn) return
        opened = true
        clearTimeout(openTimer)
        setStatus('live')
      })
      c.on('data', (m) => {
        if (c !== conn) return
        if (isMessage(m)) setMessage({ ...m, skew: Number.isFinite(m.clock) ? Date.now() - m.clock : 0 })
        else if (isCheer(m)) showCheer(m.cheer)
      })
      // A connection that was working and dropped: the host went away. One that never opened:
      // the host is there but we couldn't get through yet, so keep saying "Connecting".
      const failed = () => c === conn && retryConnect(opened ? 'offline' : 'connecting')
      c.on('close', failed)
      c.on('error', failed)
      // Some blocked networks never report a failure: give up on this attempt and try again
      clearTimeout(openTimer)
      openTimer = setTimeout(() => {
        if (c !== conn || c.open) return
        c.close()
        retryConnect('connecting')
      }, CONNECT_TIMEOUT_MS)
    }

    async function start() {
      const options = await peerOptions()
      if (stopped) return
      const p = (peer = new Peer(options))
      stopRelayRetry()
      stopRelayRetry = keepTryingRelay(p)
      p.on('open', connect)
      keepAlive(p, () => stopped, () => {})
      p.on('error', (err) => {
        if (err.type === 'peer-unavailable') return retryConnect('offline') // host not online
        setTimeout(() => {
          if (stopped || !p.destroyed) return
          setStatus('offline')
          clearTimeout(peerTimer)
          peerTimer = setTimeout(start, 4000)
        })
      })
    }

    setStatus('connecting')
    start()
    return () => {
      stopped = true
      clearTimeout(connectTimer)
      clearTimeout(peerTimer)
      clearTimeout(openTimer)
      stopRelayRetry()
      peer?.destroy()
    }
  }, [code, attempt])

  // Still connecting after a while: let the viewer know (and offer to retry)
  useEffect(() => {
    if (status !== 'connecting') return setStuck(false)
    const t = setTimeout(() => setStuck(true), STUCK_MS)
    return () => clearTimeout(t)
  }, [status, attempt])

  const retry = () => {
    setStuck(false)
    setAttempt((n) => n + 1)
  }

  // This viewer's cheer (already shown on their own screen) goes to the host to pass on
  const sendCheer = (emoji) => connRef.current?.open && connRef.current.send({ cheer: emoji })

  // tournament: undefined = nothing received yet, null = host is setting up
  return {
    status,
    tournament: message?.tournament,
    theme: message?.theme,
    cheersOn: message?.cheers === true,
    hostScoring: typeof message?.scoring === 'string' ? message.scoring : null,
    // how far this device's clock is ahead of the host's (ms), for match timers
    clockSkew: message?.skew || 0,
    sendCheer,
    stuck,
    retry,
  }
}
