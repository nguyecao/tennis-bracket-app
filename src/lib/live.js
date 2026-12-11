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
    // The server gave us the code. It should refuse a code that's in use, but don't count on it:
    // if another host answers on it, it's taken (see probeRoom). Our own check reaches us.
    p.on('open', async () => {
      const self = Math.random().toString(36).slice(2)
      const answer = (conn) => conn.metadata?.probe === 1 && answerAs(conn, { host: self })
      p.on('connection', answer)
      const found = await probeRoom(code, { host: self, ask: 1 }, signal)
      p.off('connection', answer)
      finish(found.other ? 'taken' : 'ok')
    })
    p.on('error', (err) => finish(err?.type === 'unavailable-id' ? 'taken' : 'error'))
  })
}

// Is another host live with this code? Connects to the room the way a viewer would, but says
// it's a check (metadata.probe), and the host answers { probe: 1, host, since } instead of
// sending the bracket. Never trusts the room server alone: it may not stop two browsers from
// holding the same code (e.g. one rejoining after it was closed without Stop sharing).
// me: { host, since } of a host asking about its own room, or { host, ask: 1 } from the Go live
// box (just asking: the host answering never gives way to it).
// Resolves { other: { host, since } } when another host answers, else {} (nobody there, our own
// room answered, or no answer in time: the server then decides).
const PROBE_MS = 6000
async function probeRoom(code, me, signal) {
  const options = await peerOptions()
  if (signal?.aborted) return {}
  return new Promise((resolve) => {
    const p = new Peer(options)
    let done = false
    const finish = (result) => {
      if (done) return
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      // in a moment: the host hangs up first, after its answer (see answerAs)
      setTimeout(() => p.destroy(), 1000)
      resolve(result)
    }
    const abort = () => finish({})
    const timer = setTimeout(abort, PROBE_MS)
    signal?.addEventListener('abort', abort)
    p.on('open', () => {
      const c = p.connect(PREFIX + code, { reliable: true, metadata: { probe: 1, ...me } })
      c.on('data', (m) => {
        if (m?.probe === 1) finish(me && m.host === me.host ? {} : { other: { host: String(m.host), since: Number(m.since) || 0 } })
        // a host from before this check existed sends the bracket: it can't give way, so it keeps the code
        else if (isMessage(m)) finish({ other: { host: '', since: Infinity } })
      })
    })
    // peer-unavailable: nobody holds the code. Anything else: we can't tell.
    p.on('error', abort)
  })
}

// Answer a check (see probeRoom) with who we are, then hang up
function answerAs(conn, me) {
  conn.on('open', () => {
    conn.send({ probe: 1, ...me })
    setTimeout(() => conn.close(), 1000)
  })
  conn.on('error', () => {})
}

// Two hosts on one code: the one that went live with it last keeps it (it was live while the
// other was away). Same moment: the higher host id, so both sides agree on the same answer.
const keepsCode = (a, b) => a.since > b.since || (a.since === b.since && a.host > b.host)

// Refused because the code is held: after a refresh (or a phone that slept) that's usually our
// own old connection, which the server can keep for up to ~90 s, so keep retrying. Refused this
// long in a row: someone else took the code while we were away.
const TAKEN_MS = 120000

export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)

// The room code in a viewer link (from a QR code, or pasted into the code box), or a bare
// 6-character code. null if there isn't one. Only the code is used, never the link itself,
// so a QR code pointing somewhere else can't send anyone off the site.
export function codeFromText(text) {
  const s = String(text || '').trim()
  const link = s.match(/[#?&]room=([A-Za-z0-9]{6})(?![A-Za-z0-9])/)
  if (link) return link[1].toUpperCase()
  return /^[A-Za-z0-9]{6}$/.test(s) ? s.toUpperCase() : null
}

export const roomLink = (code) => `${location.origin}${location.pathname}#room=${code}`
// The same room as a TV view, for a big screen at the venue
export const tvLink = (code) => `${roomLink(code)}&tv=1`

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
// Same browser, no network: a TV view (or viewer) opened in the same browser as the host talks
// to it over a BroadcastChannel, so it works even where the two can't connect over WebRTC.
// Viewer -> host: { t: 'hello' | 'ping' | 'bye', id } and { t: 'data', id, m } (a cheer).
// Host -> one viewer: { to: id, m } (m: a room message, a cheer, or { beat: 1 } to say it's still there).
// Host -> everyone: { t: 'host' } (just started: say hello) and { t: 'gone' } (stopped).
const LOCAL_BEAT_MS = 4000
const LOCAL_SILENT_MS = 12000
const localChannel = (code) => (typeof BroadcastChannel === 'function' ? new BroadcastChannel(PREFIX + code) : null)

const isMessage = (m) =>
  !!m && (m.tournament === null || isTournament(m.tournament)) && typeof m.theme === 'string'

// Host: broadcast the tournament (and theme) to everyone in the room. The only thing viewers
// can send back is a cheer, so only the host can change results.
// status: 'off', 'connecting', 'live', 'elsewhere' (another tab of this browser is hosting it),
// or 'taken' (someone else holds the code; pick a new one).
// since: when this host went live with the code (Date.now()), so that of two hosts on one
// code, the one that went live last keeps it (see keepsCode). 0 if not known.
const CHECK_MS = 60000 // while live, how often to check no other host is live with our code
export function useHost(code, tournament, theme, cheers = true, scoring = null, since = 0) {
  const [status, setStatus] = useState('off')
  const [viewers, setViewers] = useState(0)
  const conns = useRef([])
  const latest = useRef(null)
  latest.current = { tournament, theme, cheers, scoring }
  const sinceRef = useRef(since)
  sinceRef.current = since

  useEffect(() => {
    if (!code) return
    let peer, timer, check
    let stopped = false
    let stopRelayRetry = () => {}
    let refusedSince = null // when the server first refused the code (in this run of refusals)
    const sync = () => setViewers(conns.current.length)
    let local = null // the same-browser channel (see localChannel)
    let beat = 0
    const me = () => ({ host: session, since: sinceRef.current })
    const session = Math.random().toString(36).slice(2) // tells our own room apart from another host's

    // Another host went live with this code after us: close the room; the host picks a new code
    const giveUp = () => {
      if (stopped) return
      stopped = true
      clearTimeout(timer)
      clearInterval(check)
      peer?.destroy()
      setStatus('taken')
    }
    // Ask the room whether another host is live with the code; give up if it keeps it.
    // Resolves true if we gave up. (If we keep it, the other host gives way when it hears from us.)
    let probing = false // one check at a time (refusals while reconnecting can come every few seconds)
    const lostCode = async () => {
      if (probing) return stopped
      probing = true
      const found = await probeRoom(code, me())
      probing = false
      if (found.other && keepsCode(found.other, me())) giveUp()
      return stopped
    }
    // Someone checking the room (see probeRoom): say who we are, and give way if they keep it
    // (A check from the Go live box is only asking: we never give way to it.)
    const answerProbe = (conn) => {
      const them = conn.metadata
      answerAs(conn, me())
      if (them.ask || !them.host || them.host === session) return
      conn.on('open', () => {
        // after a moment, so our answer gets there before the room closes
        if (keepsCode({ host: String(them.host), since: Number(them.since) || 0 }, me())) setTimeout(giveUp, 500)
      })
    }

    // A viewer's cheer: check it, show it here, and pass it on to everyone else
    const onCheerFrom = (conn, allowance, m) => {
      if (!latest.current.cheers || !isCheer(m) || !allowance.take()) return
      showCheer(m.cheer)
      conns.current.forEach((c) => c !== conn && c.open && c.send({ cheer: m.cheer }))
    }

    function startLocal() {
      local = localChannel(code)
      if (!local) return
      const byId = new Map() // viewer id -> { conn, allowance, seen }
      const drop = (id) => {
        const v = byId.get(id)
        if (!v) return
        byId.delete(id)
        v.conn.open = false
        conns.current = conns.current.filter((c) => c !== v.conn)
        sync()
      }
      local.onmessage = ({ data: d }) => {
        if (!d || typeof d.id !== 'string') return
        if (d.t === 'hello' && !byId.has(d.id)) {
          const conn = { open: true, local: true, send: (m) => local?.postMessage({ to: d.id, m }) }
          byId.set(d.id, { conn, allowance: viewerAllowance(), seen: Date.now() })
          conns.current.push(conn)
          sync()
          conn.send({ ...latest.current, clock: Date.now() })
        } else if (d.t === 'hello' || d.t === 'ping') {
          const v = byId.get(d.id)
          if (v) v.seen = Date.now()
        } else if (d.t === 'bye') drop(d.id)
        else if (d.t === 'data') {
          const v = byId.get(d.id)
          if (v) onCheerFrom(v.conn, v.allowance, d.m)
        }
      }
      // Say we're here (viewers waiting say hello), then keep saying so; forget silent viewers
      local.postMessage({ t: 'host' })
      beat = setInterval(() => {
        for (const [id, v] of byId) {
          if (Date.now() - v.seen > LOCAL_SILENT_MS) drop(id)
          else v.conn.send({ beat: 1 })
        }
      }, LOCAL_BEAT_MS)
    }

    async function start() {
      setStatus('connecting')
      if (!local) startLocal()
      // Just claimed in the Go live box: use that peer, already open, instead of a new one
      const ready = claimed.get(code)
      claimed.delete(code)
      const fresh = ready && !ready.destroyed
      const p = (peer = fresh ? ready : new Peer(PREFIX + code, await peerOptions()))
      if (stopped) return p.destroy()
      stopRelayRetry()
      stopRelayRetry = keepTryingRelay(p)
      const opened = () => {
        refusedSince = null
        setStatus('live')
        // Coming back to a room (reopened or refreshed): the server gave us the code, but it may
        // have let another host in with it while we were away. Check now (the Go live box just
        // did for a new code), and every so often while live.
        if (!fresh) lostCode()
        clearInterval(check)
        check = setInterval(() => p.open && !stopped && lostCode(), CHECK_MS)
      }
      if (p.open) opened()
      p.on('open', opened)
      keepAlive(p, () => stopped, () => setStatus('connecting'))
      p.on('error', (err) => {
        if (err?.type === 'unavailable-id') {
          refusedSince ??= Date.now()
          // stop retrying; the host picks a new code
          if (Date.now() - refusedSince > TAKEN_MS) return giveUp()
          // Usually our own old connection, still held by the server (see TAKEN_MS). But if
          // another host answers, it went live with the code while we were away: give up now.
          lostCode()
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
        if (conn.metadata?.probe === 1) return answerProbe(conn)
        // A viewer's cheer: check it, show it here, and pass it on to everyone else.
        // Each viewer has their own allowance, so nobody can flood the room.
        const allowance = viewerAllowance()
        conn.on('data', (m) => onCheerFrom(conn, allowance, m))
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
      clearInterval(check)
      ctrl.abort()
      release?.()
      stopRelayRetry()
      peer?.destroy()
      clearInterval(beat)
      local?.postMessage({ t: 'gone' })
      local?.close()
      local = null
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
  const localSend = useRef(null) // set while talking to a host in this browser
  const [noRelay, setNoRelay] = useState(false) // no relay server to fall back on (see ice.js)
  const [attempt, setAttempt] = useState(0) // bumped by retry() to start over from scratch
  const [stuck, setStuck] = useState(false)
  // false while this device can't reach the room server; true once it has (stuck then means
  // the host is there but the direct connection to it won't open)
  const [serverOk, setServerOk] = useState(null)

  useEffect(() => {
    setServerOk(null)
    let peer, conn, connectTimer, peerTimer, openTimer
    let stopped = false
    let stopRelayRetry = () => {}
    // Same browser as the host: use the local channel, and only fall back to WebRTC without it
    const local = localChannel(code)
    const id = Math.random().toString(36).slice(2)
    let localSeen = 0 // when the host last spoke on the local channel
    let ping = 0
    const localLive = () => Date.now() - localSeen < LOCAL_SILENT_MS
    const handle = (m) => {
      if (isMessage(m)) setMessage({ ...m, skew: Number.isFinite(m.clock) ? Date.now() - m.clock : 0 })
      else if (isCheer(m)) showCheer(m.cheer)
    }
    if (local) {
      local.onmessage = ({ data: d }) => {
        if (stopped || !d) return
        if (d.t === 'host') return local.postMessage({ t: 'hello', id }) // the host (re)started
        if (d.t === 'gone') {
          if (!localSeen) return // not talking to it (e.g. connected over the network instead)
          localSeen = 0
          setStatus('offline')
          return startWebRtc()
        }
        if (d.to !== id) return
        const first = !localLive()
        localSeen = Date.now()
        if (first) {
          // Found the host in this browser: no need for a network connection
          setStatus('live')
          stopWebRtc()
        }
        handle(d.m)
      }
      local.postMessage({ t: 'hello', id })
      ping = setInterval(() => {
        local.postMessage({ t: localLive() ? 'ping' : 'hello', id })
        if (localSeen && !localLive()) {
          // the host's tab went quiet (closed, or asleep): back to the network
          localSeen = 0
          setStatus('offline')
          startWebRtc()
        }
      }, LOCAL_BEAT_MS)
      // Only while talking to the host in this browser (otherwise cheers go over the network)
      localSend.current = (m) => {
        if (!localLive()) return false
        local.postMessage({ t: 'data', id, m })
        return true
      }
    }
    let webrtc = false // the network connection is wanted (started, or starting)
    const stopWebRtc = () => {
      webrtc = false
      clearTimeout(connectTimer)
      clearTimeout(peerTimer)
      clearTimeout(openTimer)
      stopRelayRetry()
      peer?.destroy()
      peer = conn = connRef.current = null
    }
    const startWebRtc = () => {
      if (stopped || webrtc) return
      webrtc = true
      start()
    }

    // next: the status to show while waiting to try again
    const retryConnect = (next) => {
      if (stopped) return
      clearTimeout(openTimer)
      setStatus(next)
      clearTimeout(connectTimer)
      connectTimer = setTimeout(connect, 4000)
    }

    function connect() {
      if (stopped || localLive() || conn?.open || !peer?.open) return // !open: runs again on 'open'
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
      c.on('data', (m) => c === conn && handle(m))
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
      if (stopped || !webrtc || localLive()) return
      setNoRelay(relayConfigured ? !hasRelay(options.config) : true)
      const p = (peer = new Peer(options))
      stopRelayRetry()
      stopRelayRetry = keepTryingRelay(p)
      p.on('open', () => {
        setServerOk(true)
        connect()
      })
      keepAlive(p, () => stopped, () => {})
      p.on('error', (err) => {
        if (err.type === 'peer-unavailable') return retryConnect('offline') // host not online
        if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(err.type)) setServerOk(false)
        setTimeout(() => {
          if (stopped || !webrtc || !p.destroyed || p !== peer) return
          setStatus('connecting') // couldn't reach the room server: we don't know if the host is live
          clearTimeout(peerTimer)
          peerTimer = setTimeout(start, 4000)
        })
      })
    }

    setStatus('connecting')
    // A moment for a host in this browser to answer before going to the network
    const startTimer = setTimeout(startWebRtc, local ? 700 : 0)
    return () => {
      stopped = true
      clearTimeout(startTimer)
      clearInterval(ping)
      local?.postMessage({ t: 'bye', id })
      local?.close()
      localSend.current = null
      stopWebRtc()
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
  const sendCheer = (emoji) =>
    localSend.current?.({ cheer: emoji }) || (connRef.current?.open && connRef.current.send({ cheer: emoji }))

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
    noRelay,
    // stuck without ever reaching the room server: the problem is this device's connection
    serverOk,
    retry,
  }
}
