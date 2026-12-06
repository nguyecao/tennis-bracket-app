import { useEffect, useState } from 'react'
import { cleanCode } from './lib/live'
import Host from './components/Host'
import Viewer from './components/Viewer'
import TvView from './components/TvView'

const hashParams = () => new URLSearchParams(location.hash.slice(1))
const hashRoom = () => cleanCode(hashParams().get('room') || '')
const hashTv = () => hashParams().get('tv') === '1'

// A link with #room=CODE opens the read-only viewer (#room=CODE&tv=1: the TV view);
// otherwise you're the host.
export default function App() {
  const [watching, setWatching] = useState(hashRoom)
  const [tv, setTv] = useState(hashTv)
  const [leftRoom, setLeftRoom] = useState(false)

  // Leaving a room: drop the #room=... from the URL and go to the home page.
  function leave() {
    history.replaceState(null, '', location.pathname + location.search)
    setWatching('')
    setLeftRoom(true)
  }

  // Opened your own room's link: switch to hosting it instead of watching
  function hostInstead() {
    history.replaceState(null, '', location.pathname + location.search)
    setWatching('')
    setLeftRoom(false)
  }

  useEffect(() => {
    const onHash = () => {
      setWatching(hashRoom())
      setTv(hashTv())
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // Leaving the TV view: back to the room as a normal viewer
  function leaveTv() {
    history.replaceState(null, '', `${location.pathname}${location.search}#room=${watching}`)
    setTv(false)
  }

  if (watching && tv) return <TvView key={`tv-${watching}`} code={watching} onExit={leaveTv} />
  return watching ? (
    <Viewer key={watching} code={watching} onLeave={leave} onHost={hostInstead} />
  ) : (
    <Host startAtHome={leftRoom} />
  )
}
