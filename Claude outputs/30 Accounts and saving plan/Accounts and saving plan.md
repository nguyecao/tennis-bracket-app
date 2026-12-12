# Bracquet.net: accounts, saving and premium plan

Draft for review, December 2026. This is a proposal, not a final decision. Section 9 lists the questions that are still open.

## 1. Summary

- **One JSON format** holds both a tournament's **setup** and its **state** (draw, results, scores). A saved setup is that format with `state` left empty.
- **Free accounts** save setups to their account. Tournament state stays on the device in localStorage, as it does today.
- **A paid tournament** (one-time pass) also saves its state to the account, so it can be opened on another device.
- **Premium** (subscription) allows several active tournaments with saved state at once, plus other features still to be decided.
- **The server enforces these rules.** The browser only shows or hides buttons; the server decides what can be saved. Free users never get a state row in the database.

## 2. How the app saves today

There is no backend yet. Everything is stored in the browser as JSON.

| What | Where | Key |
|---|---|---|
| Setup form and the current tournament | localStorage | `tennis-bracket` |
| Undo/redo history | sessionStorage (one tab) | `tennis-bracket-history` |
| Device settings (theme, TV, alerts, followed players) | localStorage | separate keys |

- **Saving:** `useSavedState()` in `src/lib/storage.js` writes the whole host state with `JSON.stringify` on every change.
- **Loading:** on load, it parses the JSON and checks every field; anything invalid falls back to its default.
- **Live rooms:** viewers get the same `tournament` object over PeerJS (browser to browser). There is no server in between.
- **Rounds aren't stored.** The saved tournament holds only the draw and the results (`winners`, a map of match id to winner's name). `getBrackets(t)` rebuilds every round each time. Saved data is therefore small (a few KB) and always consistent.
- **There's already a validator.** `isTournament()` in `src/lib/bracket.js` checks the tournament object whenever it's loaded or received from a live room.

### Setup fields (the form before Generate)

`name`, `date`, `info`, `text` (the entrant list as typed), `entrants` (players or teams), `mode` (shuffle or rank), `format` (knockout, groups or flights), `groupFormat`, `groupSize`, `advance`, `flights`, `flightSplit`, `consolation`, `scoring`, `courts`, `cheers`.

### State fields (the `tournament` object made by Generate)

- **Draw:**
  - Knockout: `slots`
  - Groups: `groups` (plus `advance`, `tieOrder` and `flights`)
  - Ranked draws: `seeds`
- **Results:** `winners`, `scores`
- **Scheduling:** `times`, `courts`, `matchCourts`, `queue`, `playing`
- **Copies of setup fields**, which the host can edit later: `name`, `date`, `info`, `scoring`, `consolation`
- **Id:** `created`, a timestamp also used as the tournament's local id

Match id prefixes: `g` groups, `m` Main Draw/Gold, `c` Consolation, `s`/`b`/`k` Silver/Bronze/Copper.

## 3. The shared saved format

Every saved item, whether a database row, a downloaded file or a cloud save, has the same shape:

| Field | Contents |
|---|---|
| `kind` | `"bracquet.tournament"`, so the format can be recognised |
| `schemaVersion` | Starts at 1. Older saves are upgraded on load |
| `setup` | Always present. The setup fields above |
| `state` | `null` for a setup-only save. Otherwise the tournament object exactly as the app stores it now |

Why one format and not two:

- **One set of code.** Saving, loading, checking and upgrading each exist once.
- **Starting or upgrading is just filling in `state`.** "Start from a saved setup" works the same way as Generate does today. Buying a pass mid-tournament uploads the local state into the same record.
- **Same format everywhere.** File export/import, the database and live rooms all use it.

**Never saved to the account:**

- Room codes (`room`, `roomSince`, `lastRoom`)
- The setup preview's undo state
- Undo/redo history
- Device settings: theme, TV layout, alerts, followed players

**Proposed: a prepared draw counts as setup** (decision 1 in section 9). An organiser can arrange the draw the night before (shuffle, drag players around, set times and courts) and open it at the club. This is allowed only while nothing has been played: no winners, no scores, nobody on court, nothing queued. The server checks those four things.

## 4. Plans and what they save

| | Signed out | Free account | Paid tournament (one-time pass) | Premium (subscription) |
|---|---|---|---|---|
| Run a tournament on this device | Yes | Yes | Yes | Yes |
| Save setups to the account | No | Yes (possible cap, e.g. 10) | Yes | Yes |
| Save state to the account (open on another device) | No | No | Yes, for that one tournament | Yes |
| Active tournaments with saved state | None | None | One per pass | Several (number to decide) |

- **A pass is a credit.** Buying it gives an unused credit, and starting or upgrading a tournament uses it up.
- **Premium limits active tournaments.** Finished or archived tournaments stay viewable and don't count toward the limit.
- **Expired subscriptions.** Tournaments become read-only and are never deleted on lapse.

## 5. Database layout

Suggested: Postgres with JSON columns. Supabase would cover Postgres, sign-in and per-user access rules for a static site on GitHub Pages, but any SQL database works with this layout.

### `users`

- id, email, sign-in provider, created
- plan is worked out from `entitlements`; the browser never sets it

### `setups` (all accounts)

- id, user_id, title
- data: the saved format, with `state` always null
- schemaVersion, created, updated

### `tournaments` (paid only; free users never get a row)

- id, user_id
- setup_id: the setup it started from, if any
- title, status (active, finished or archived)
- data: the saved format, with setup and state
- version: a number that goes up on every save, used to catch conflicting saves
- created, updated
- paid_by: the entitlement that pays for it

### `entitlements` (written only by the payment webhook)

- id, user_id
- type: tournament pass or subscription
- status: unused, used, active, cancelled or expired
- payment reference (Stripe ids)
- tournament_id: which tournament a pass was used on
- period_end, for subscriptions

### Optional: `tournament_snapshots`

A copy of the state every N saves, for a later "restore an earlier version" feature.

## 6. Server endpoints

| Endpoint | Who | Notes |
|---|---|---|
| List / read / create / update / delete setups | Any signed-in user | The server refuses a setup that contains results |
| Create tournament (setup plus optional state) | Needs an unused pass or a free premium slot | Records the pass or slot as used, in the same transaction |
| List / read tournaments | Owner only | |
| Save state (new state plus the version it was based on) | Owner, and the tournament must still be paid for | See below |
| Start checkout (pass or subscription) | Signed-in user | Stripe Checkout |
| Payment webhook | Stripe only | The only place entitlements are granted or changed. A successful redirect alone grants nothing |

**Saving state when two devices are open:**

1. The device sends the new state with the version it last loaded.
2. If another device saved in between, the versions no longer match, so the server refuses the save.
3. The device reloads the latest state and tells the host.

This stops two phones silently overwriting each other's results.

## 7. Checks and security

- **One validator for browser and server.** The checks in `src/lib/bracket.js` (`isTournament`) and `src/lib/storage.js` are plain JavaScript with no browser dependencies. A Node backend can import the same files, so browser and server never disagree about what's valid. They would move into a small shared module.
- **Size limit.** Reject saves over a set size, e.g. 256 KB. A real tournament is a few KB.
- **Owner-only access.** Every row is readable and writable only by its owner. Supabase row-level security does this directly.
- **Paid status checked on every save.** The server checks on every state save, not only when the tournament is created.
- **No account data in the URL.** Live room links stay as they are (`#room=CODE`).

## 8. Front-end changes

1. **Local first, cloud second.** Club WiFi is unreliable, so localStorage stays the source of truth on the device.
   - Cloud saves for paid tournaments run in the background, a second or two after each change, and retry when they fail.
   - A small label shows "Saved to account" or "Not synced yet."
2. **Several tournaments per device.** Today localStorage holds exactly one tournament. Premium needs a list of tournaments and a pointer to the current one. These are added beside the existing `tennis-bracket` key, which must not be renamed, so current users keep their data.
3. **Signed-out mode stays.** Everything that works today keeps working without an account. Signing in only adds saving.
4. **Live rooms stay peer-to-peer for now.** When a paid tournament is opened on a second device and goes live, the existing rule hands the room to the newer host and the old device gives way. A later premium idea: the server keeps serving the bracket to viewers while the host is offline.

### Suggested order

1. **Front end only:**
   - the shared format and `schemaVersion`, with an upgrade step for old saves
   - splitting setup from state
   - JSON file export/import

   This is useful on its own, and it fixes the data contract with the backend.
2. **Accounts and saved setups** (the free tier).
3. **Payments, tournament passes and cloud state saving.**
4. **Subscription:** the tournament list and active-tournament limits.

## 9. Open decisions

1. **Does a prepared but unplayed draw count as setup?** Proposed: yes.
2. **Can free users export state as a JSON file?** A file lets anyone carry a tournament to another device by hand, which undercuts the pass. Options:
   - setup export only for free users
   - state export as a paid feature
   - accept it as a minor workaround
3. **On a shared device, what happens to the local tournament when someone signs out or switches accounts?** Keep it per device (simplest) or per account?
4. **Limits:**
   - How many setups can a free account save?
   - How many active tournaments does premium allow?
   - How long are finished tournaments kept?
5. **Can a pass be bought mid-tournament to upgrade the current one?** Proposed: yes.
6. **Which backend stack?** Supabase is suggested above, but the backend dev's existing choice takes priority.
