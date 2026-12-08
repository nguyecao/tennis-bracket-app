// TV view: what goes on the big screen, page by page. Pure functions, no React.
import { BYE, roundName, drawsOf } from './bracket'
import { isPoolPlay, groupWord } from './groups'

export const MAX_TALL = 4 // most matches stacked in one column before a draw is split into sections
// (more than this and the names get too small to read from across a room)
export const PAGE_SECONDS = [10, 20, 40] // how long each page stays up when rotating

const real = (p) => p && p !== BYE

// The rounds still worth showing: from the round in progress to the final. A finished draw
// shows its last three rounds (or all, if fewer).
function liveRounds(rounds) {
  const current = rounds.findIndex((ms) => ms.some((m) => !m.winner))
  const start = current === -1 ? Math.max(0, rounds.length - 3) : current
  return { start, shown: rounds.slice(start) }
}

// A draw split into equal sections so no column has more than MAX_TALL matches. Later rounds
// with fewer matches than sections are left out until the draw narrows (they come back as the
// early rounds finish and drop off).
// Each section: { rounds, names, labels, part, parts, hasFinal }
// names: each shown round's real name (a half of the Round of 32 is still the Round of 32)
export function bracketSections(rounds, labels = null) {
  const { start, shown } = liveRounds(rounds)
  let parts = 1
  while (shown[0].length / parts > MAX_TALL) parts *= 2
  const sections = []
  for (let p = 0; p < parts; p++) {
    const kept = shown.filter((ms) => ms.length >= parts)
    const sliced = kept
      .map((ms) => {
        const each = ms.length / parts
        return ms.slice(each * p, each * (p + 1))
      })
    const each0 = shown[0].length / parts
    sections.push({
      rounds: sliced,
      names: kept.map((ms) => roundName(ms.length)),
      // first-round placeholders ("Group A · 1st") only apply to the draw's own first round
      labels: start === 0 && labels ? labels.slice(2 * each0 * p, 2 * each0 * (p + 1)) : null,
      part: p,
      parts,
      hasFinal: sliced.at(-1).length === 1 && sliced.length === shown.length,
    })
  }
  return sections
}

const sectionName = (part, parts) =>
  parts === 1 ? '' : parts === 2 ? (part === 0 ? 'Top half' : 'Bottom half') : `Section ${part + 1} of ${parts}`

const finished = (rounds) => !!rounds?.at(-1)?.[0]?.winner

// Every page the TV can show, in order: [{ key, label, kind, ... }]
// kind: 'groups' (groups: [...]), 'draw' (title, section), 'both' (main + consolation sections)
export function tvPages(t, brackets) {
  const { groups, main, consolation, labels } = brackets
  const pages = []
  const groupsDone = groups?.every((g) => g.done)

  if (groups && (!groupsDone || !main)) {
    const word = groupWord(t.advance)
    // 2 × 2 cards; 3 × 2 when the groups are small enough to stay readable
    const per = groups.length <= 4 ? 4 : Math.max(...groups.map((g) => g.players.length)) <= 4 ? 6 : 4
    for (let i = 0; i < groups.length; i += per) {
      const chunk = groups.slice(i, i + per)
      const label =
        groups.length <= per
          ? groups.length === 1
            ? isPoolPlay(t.advance) ? 'Pool Play' : 'Round Robin'
            : `${word}s`
          : `${word}s ${chunk[0].name}–${chunk.at(-1).name}`
      pages.push({ key: `groups-${i / per}`, label, kind: 'groups', groups: chunk })
    }
  }

  if (brackets.flights) {
    // Each flight's pages once pool play is done (before then nobody knows who's in which).
    // A flight that's finished leaves the rotation while others are still playing.
    if (groupsDone) {
      const all = drawsOf(brackets)
      const live = all.filter((d) => !finished(d.rounds))
      for (const d of live.length ? live : all)
        bracketSections(d.rounds, d.labels).forEach((s) =>
          pages.push({
            key: `${d.key}-${s.part}-${s.parts}`,
            label: [d.title, sectionName(s.part, s.parts)].filter(Boolean).join(' · '),
            kind: 'draw',
            title: d.title,
            section: s,
          })
        )
    }
  } else if (main) {
    const mainSections = bracketSections(main, labels)
    // During the group stage, only a draw that fits on one page is worth showing (as a preview)
    const showMain = groupsDone || !groups || mainSections.length === 1
    const consSections = consolation ? bracketSections(consolation) : []
    // A decided Consolation leaves the screen while the Main Draw is still going
    const showCons = consolation && !groups?.some((g) => !g.done) && !(finished(consolation) && !finished(main))

    const fitsTogether =
      showMain &&
      showCons &&
      mainSections.length === 1 &&
      consSections.length === 1 &&
      // both readable side by side only once each starts at its semifinals (or later)
      mainSections[0].rounds[0].length <= 2 &&
      consSections[0].rounds[0].length <= 2
    if (fitsTogether) {
      pages.push({ key: 'both', label: 'Both draws', kind: 'both', main: mainSections[0], cons: consSections[0] })
    } else {
      if (showMain)
        mainSections.forEach((s) =>
          pages.push({
            key: `main-${s.part}-${s.parts}`,
            label: ['Main Draw', sectionName(s.part, s.parts)].filter(Boolean).join(' · '),
            kind: 'draw',
            title: 'Main Draw',
            section: s,
            waiting: groups ? !groupsDone : false,
          })
        )
      if (showCons)
        consSections.forEach((s) =>
          pages.push({
            key: `cons-${s.part}-${s.parts}`,
            label: ['Consolation', sectionName(s.part, s.parts)].filter(Boolean).join(' · '),
            kind: 'draw',
            title: 'Consolation',
            section: s,
          })
        )
    }
  }
  return pages
}

// How far along the tournament is: { played, total } over matches with two real players
export function progress(brackets) {
  const all = brackets.all.filter((m) => !(m.a === BYE || m.b === BYE))
  return { played: all.filter((m) => real(m.winner)).length, total: all.length }
}

// A short "where the tournament is" line: "Group Stage", "Quarterfinals", "Final", "Complete"
export function stageLine(t, brackets) {
  const { groups, main } = brackets
  if (groups && (!groups.every((g) => g.done) || !main)) {
    if (groups.every((g) => g.done)) return 'Complete'
    return isPoolPlay(t.advance) ? 'Pool Play' : groups.length === 1 ? 'Round Robin' : 'Group Stage'
  }
  if (!main) return ''
  if (brackets.flights) {
    // the round each flight is on: "Gold Final · Silver Semifinals"
    const on = drawsOf(brackets)
      .map((d) => {
        const r = d.rounds.findIndex((ms) => ms.some((m) => !m.winner))
        return r === -1 ? null : `${d.title} ${roundName(d.rounds[r].length)}`
      })
      .filter(Boolean)
    return on.length ? on.join(' · ') : 'Complete'
  }
  const r = main.findIndex((ms) => ms.some((m) => !m.winner))
  if (r !== -1) return roundName(main[r].length)
  const c = brackets.consolation?.findIndex((ms) => ms.some((m) => !m.winner)) ?? -1
  return c === -1 ? 'Complete' : `Consolation ${roundName(brackets.consolation[c].length)}`
}
