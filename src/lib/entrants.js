// Who's entered: players (singles) or teams (doubles, clubs, schools…). Only changes the words
// the app uses; brackets work the same. Saved in the tournament as entrants: 'teams' (or left out).
export const ENTRANTS = ['players', 'teams']

export const isEntrants = (e) => ENTRANTS.includes(e)

export function entrantWords(kind) {
  return kind === 'teams'
    ? { one: 'team', many: 'teams', One: 'Team', Many: 'Teams' }
    : { one: 'player', many: 'players', One: 'Player', Many: 'Players' }
}
