// Connection check: tests, step by step, what a live room needs from this browser and network,
// so "can't connect" turns into a specific answer. Each step resolves to
// { ok: true | false | null, note } (null: skipped).
import Peer from 'peerjs'
import { rtcConfig, hasRelay, relayConfigured } from './ice'

const STEP_MS = 8000
const host = import.meta.env.VITE_PEER_HOST
const OPTIONS = host
  ? { host: host.split(':')[0], port: +host.split(':')[1] || 443, secure: !host.includes('localhost') }
  : {}

const withTimeout = (promise, ms = STEP_MS) =>
  Promise.race([promise, new Promise((r) => setTimeout(() => r({ ok: false, note: 'timed out' }), ms))])

// Can this browser register with the room server (the one that introduces host and viewers)?
function roomServer(config) {
  return withTimeout(
    new Promise((resolve) => {
      const p = new Peer({ ...OPTIONS, config })
      const done = (r) => {
        p.destroy()
        resolve(r)
      }
      p.on('open', () => done({ ok: true }))
      p.on('error', (e) => done({ ok: false, note: e?.type || 'error' }))
    }),
  )
}

// Wait until a connection has gathered its network addresses (ICE candidates), so they all
// travel inside its description (no trickling: a candidate that arrives before the other side
// is ready would be lost, and Firefox-based browsers send them early)
function gathered(pc, ms = 6000) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(t)
        resolve()
      }
    })
  })
}

// Which kinds of address a description offers: host (this computer), srflx (as seen from the
// internet, via STUN), relay (on the relay server). None at all: this browser hides them.
function candidateTypes(sdp = '') {
  const kinds = new Set([...sdp.matchAll(/ typ (host|srflx|prflx|relay)/g)].map((m) => m[1]))
  return kinds.size ? [...kinds].join(', ') : 'no addresses'
}

// Two connections inside this page, talking to each other. relayOnly: only through the relay,
// which is what a viewer on another network (or a browser that hides its address) depends on.
function loopback(config, relayOnly) {
  if (typeof RTCPeerConnection !== 'function') return Promise.resolve({ ok: false, note: 'WebRTC is turned off in this browser' })
  const conf = { iceServers: config.iceServers, ...(relayOnly ? { iceTransportPolicy: 'relay' } : {}) }
  let a, b
  let found = '' // the address kinds this browser came up with, for the note
  return withTimeout(
    new Promise((resolve) => {
      try {
        a = new RTCPeerConnection(conf)
        b = new RTCPeerConnection(conf)
      } catch (e) {
        return resolve({ ok: false, note: e?.message || 'WebRTC unavailable' })
      }
      const ch = a.createDataChannel('check')
      ch.onopen = () => resolve({ ok: true, note: found })
      ;(async () => {
        await a.setLocalDescription(await a.createOffer())
        await gathered(a)
        found = candidateTypes(a.localDescription.sdp)
        await b.setRemoteDescription(a.localDescription)
        await b.setLocalDescription(await b.createAnswer())
        await gathered(b)
        await a.setRemoteDescription(b.localDescription)
      })().catch((e) => resolve({ ok: false, note: e?.message || 'error' }))
    }),
    16000,
  )
    .then((r) => (r.ok === false && found && r.note === 'timed out' ? { ok: false, note: `timed out; found: ${found}` } : r))
    .finally(() => {
      a?.close()
      b?.close()
    })
}

// Runs every step; onStep(name, result) is called as each one finishes
export async function runCheck(onStep) {
  const config = await rtcConfig()
  const relay = hasRelay(config)
  onStep('relay', relay ? { ok: true } : { ok: false, note: relayConfigured ? "couldn't load it" : 'none set up' })
  onStep('server', await roomServer(config))
  onStep('direct', await loopback(config, false))
  onStep('viaRelay', relay ? await loopback(config, true) : { ok: null, note: 'no relay' })
}

export const CHECK_STEPS = [
  ['server', 'Room server'],
  ['relay', 'Relay server'],
  ['direct', 'Direct connection'],
  ['viaRelay', 'Connection through the relay'],
]
