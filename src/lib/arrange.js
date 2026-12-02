// Moving things around in the preview, before the tournament starts.
// Items: { kind: 'slot', index } a first-round spot in a knockout draw (a player or a bye)
//        { kind: 'match', index } a whole first-round match in a knockout draw
//        { kind: 'gp', group, name } a player in a group
import { BYE } from './bracket'

export const itemKey = (item) => (item.kind === 'gp' ? `gp:${item.group}:${item.name}` : `${item.kind}:${item.index}`)

// No match may end up with a bye on both sides
const byePairs = (slots) => slots.some((s, i) => i % 2 === 0 && s === BYE && slots[i + 1] === BYE)

function swappedSlots(slots, i, j) {
  const next = [...slots]
  ;[next[i], next[j]] = [next[j], next[i]]
  return next
}

// Why a swap can't happen ('' when it can)
export function swapProblem(t, a, b) {
  if (a.kind !== b.kind || itemKey(a) === itemKey(b)) return 'same'
  if (a.kind === 'slot') {
    if (t.slots[a.index] === t.slots[b.index]) return 'same' // two byes
    if (byePairs(swappedSlots(t.slots, a.index, b.index))) return 'That would put two byes in one match.'
  }
  return ''
}

export function swap(t, a, b) {
  if (a.kind === 'slot') return { ...t, slots: swappedSlots(t.slots, a.index, b.index) }

  if (a.kind === 'match') {
    // The two players of each match change places; the match's time and court go with it
    const slots = [...t.slots]
    const [i, j] = [a.index * 2, b.index * 2]
    ;[slots[i], slots[i + 1], slots[j], slots[j + 1]] = [slots[j], slots[j + 1], slots[i], slots[i + 1]]
    const move = (map) => {
      const next = { ...map }
      const [x, y] = [`m0-${a.index}`, `m0-${b.index}`]
      delete next[x]
      delete next[y]
      if (map?.[y]) next[x] = map[y]
      if (map?.[x]) next[y] = map[x]
      return next
    }
    return { ...t, slots, times: move(t.times), matchCourts: move(t.matchCourts) }
  }

  // Group players: each takes the other's place (same group or not), so group sizes stay the same
  const groups = t.groups.map((g) => ({ ...g, players: [...g.players] }))
  const ia = groups[a.group].players.indexOf(a.name)
  const ib = groups[b.group].players.indexOf(b.name)
  groups[a.group].players[ia] = b.name
  groups[b.group].players[ib] = a.name
  return { ...t, groups }
}
