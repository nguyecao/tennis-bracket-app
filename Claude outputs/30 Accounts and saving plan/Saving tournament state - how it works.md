# Saving tournament state to an account: how it works

Reference for building cloud saving of tournament state (the paid feature). It goes with `Accounts and saving plan.md` in this folder, which covers the plans, the saved JSON format and the database tables.

Status: design only, nothing built yet. Written December 2026.

## 1. The idea in one paragraph

The device saves every change to localStorage straight away, as the app does now. Separately, a **sync step** sends the latest copy of the whole tournament to the server, after the host pauses for about 2 seconds. A 10-second cap stops non-stop tapping from delaying it forever, and it also saves at once when the page is hidden or closed. The server keeps a **version number** for each tournament. Every save says which version it was based on, so two devices can't silently overwrite each other. The network is never in the way: if a save fails, the app keeps working and tries again later.

## 2. Ground rules

1. **localStorage is the source of truth on the device.** The cloud copy is a backup and a way to reach other devices. Nothing in the app waits for the network.
2. **Only changes to the tournament count.** Opening panels, switching tabs, scrolling and the setup form send nothing. Results, scores, times, courts, Up next, players on court, name, date, info, undo and redo do count.
3. **Send the whole tournament, never individual edits.** It's a few KB. Replacing the whole copy means a failed save is fixed by the next one, and there's no queue of edits to replay.
4. **Only one save in flight at a time.** If more changes come in while a save is being sent, send again when it finishes.
5. **Only paid tournaments sync.** Free and signed-out users never send state. The server enforces this; the browser only hides the option.
6. **Live viewers don't touch the database.** Live rooms stay browser to browser over PeerJS. Only the host's device talks to the server.

## 3. What the device keeps

Store sync details **next to** the tournament in the host's saved state, under a new key such as `sync`, not inside the tournament object. This keeps them away from viewers, who receive the tournament over live rooms, and leaves `isTournament()` unchanged. `load()` in `src/lib/storage.js` must check the new key like every other field, and fall back to "not synced" if it's invalid.

| Field | Meaning |
|---|---|
| `cloudId` | The server's id for this tournament. Empty until it's first uploaded |
| `userId` | The account it belongs to. If a different account signs in on this device, the app doesn't upload under that account |
| `version` | The server version this device last saved or loaded |
| `dirty` | True when the device has changes the server hasn't confirmed. Kept in localStorage, so a reload or crash still retries |
| `lastSyncedAt` | Time of the last successful save, for the status label |
| `status` | `saved`, `saving`, `offline`, `conflict` or `stopped` (see section 6) |

The tournament's existing `created` timestamp stays its local id. `cloudId` links it to the server copy.

## 4. When a save happens

```
change to the tournament
  → saved to localStorage immediately (as now)
  → mark dirty
  → (re)start the 2-second quiet timer; start the 10-second cap if it isn't running

timer fires, or cap reached, or page hidden / closing, or back online, or app opened with dirty = true
  → if a save is already in flight: note "send again after this one" and stop
  → otherwise send the current tournament with the version it's based on
```

| Trigger | Why |
|---|---|
| 2 seconds after the last change | Groups a burst of taps or undos into one save |
| 10 seconds after the first unsaved change | A host tapping without pause still gets regular saves |
| Tab hidden, phone locked (`visibilitychange`) | The host may be switching to another device |
| Page closing (`pagehide`) | Last chance. Use `fetch` with `keepalive: true`, which allows auth headers (`sendBeacon` doesn't) and bodies up to 64 KB |
| Browser back online (`online` event) | Retry without waiting for the backoff |
| App opened with `dirty` still true | The last session ended before a save landed |

**Where it connects:** `Host.jsx` already saves through `useSavedState()` (`update({ tournament })`), and `useHistory` (`src/lib/history.js`) routes winners, scores, undo and redo through the same `setTournament`. The sync step should watch `state.tournament` changing. That catches every edit, including ones that skip `change()`, such as starting a new tournament.

**Expected volume:** a busy 32-player day has about 200–400 changes over 6–8 hours, so roughly 100–200 saves after grouping, each a few KB.

## 5. The server's side of a save

**Request:** `PUT /tournaments/:cloudId/state`. Use PUT because it replaces the whole copy, so sending it twice does no harm.

The body is the whole tournament object, unchanged, plus two small fields:

```json
{
  "schemaVersion": 1,
  "baseVersion": 41,
  "state": { ...the tournament object, exactly as in state.tournament... }
}
```

- **`state`** is what `state.tournament` holds on the device: the draw (`slots` or `groups`), `winners`, `scores`, `times`, `courts`, `matchCourts`, `queue`, `playing`, `created`, and the name, date and info the host can still edit. Nothing is removed or rearranged.
- **`baseVersion`** is the server version this device last saved or loaded. The server uses it to catch saves from two devices.
- **`schemaVersion`** tells the server which format the device is sending, so an old app version can't cause trouble after the format changes.

**Not in the body:**

- **Which tournament:** it's in the URL (`cloudId`).
- **Who is saving:** the server reads it from the sign-in token. It never trusts a user id sent in the body.
- **The setup:** it's fixed at the first upload. After Generate, the setup form on the device belongs to the next tournament, so it isn't sent. The setup fields the host can still change are copied inside the tournament object anyway.
- **Device-only data:** room codes, the `sync` details, undo history and theme.

**Size:** a typical tournament is a few KB; a 128-player draw with scores and times is maybe 20–40 KB. That's small enough to send whole every time, and the 256 KB limit leaves plenty of room. Compressing requests (gzip) can come later if ever needed.

The server checks, in order:

1. The user is signed in and owns this tournament.
2. The tournament is still paid for: a used pass, or an active subscription slot.
3. The body is under the size limit (e.g. 256 KB).
4. The body passes the shared validator (`isTournament` and the field checks), the same code the browser uses.
5. `baseVersion` equals the stored version.

If all pass, the server stores the copy, adds 1 to the version, updates `updated` and returns the new version.

| Response | Meaning | What the device does |
|---|---|---|
| 200 + new version | Saved | Store the version, clear `dirty`, status `saved` |
| 401 | Sign-in expired | Refresh the sign-in and retry. If that fails, keep `dirty` and ask the host to sign in again |
| 402 / 403 | Not paid for any more, or not the owner | Status `stopped`, stop retrying, keep the local copy, explain why |
| 404 | Deleted on the server | Status `stopped`. Offer to upload it again as a new tournament (needs a pass or a free slot) |
| 409 + server's version | Another device saved first | Status `conflict` (see section 7) |
| 413 | Too large | Status `stopped`, log it. Shouldn't happen with real data |
| 422 | Failed validation | Status `stopped`, log it. This means a bug, so retrying won't help |
| 5xx, timeout, no network | Temporary | Keep `dirty`, retry after a growing wait (see section 6) |

**First upload** (buying a pass, or starting a premium tournament): `POST /tournaments`. This is the only request that sends the full saved format from the plan file, setup included:

```json
{
  "kind": "bracquet.tournament",
  "schemaVersion": 1,
  "setup": { ...the setup fields... },
  "state": { ...the tournament object... }
}
```

It uses up the pass or slot and returns `cloudId` and version 1. After that, every save is the smaller PUT above.

## 6. Failures and the status label

- **Retry waits:** 5s, 15s, 30s, then every 60s. Reset after a success. Also retry immediately on `online` and when the app is opened.
- **No pile-up:** after a failure, only one retry is ever waiting. Every save carries the latest full copy, so nothing builds up.
- **Status label** (host only, never shown to viewers or on the TV view):

| Status | Label |
|---|---|
| `saved` | "Saved to account" (with time on hover) |
| `saving` | "Saving…" |
| `offline` | "Not synced yet, will retry" |
| `conflict` | "Changed on another device" with a button to sort it out |
| `stopped` | A short reason, e.g. "No longer saved to your account" |

Keep it quiet. A flash of "Saving…" after every tap is noise; showing it only if the save takes longer than about 1 second is enough.

## 7. More than one device

**Opening a tournament on another device:**
- `GET /tournaments/:cloudId` returns the tournament and its version.
- That copy becomes this device's local tournament, with `dirty` false.
- The undo history starts empty, because it stays per tab and isn't synced.

**Checking for newer copies:**
- When the app regains focus or is opened, ask the server for the current version (a cheap request).
- If it's newer and this device has no unsaved changes, load it quietly.
- If this device has unsaved changes too, it's a conflict.
- Live server push isn't needed for one host moving between devices. It could come later.

**Conflict (409):** show a short choice:
- **Use the other device's version:** load the server copy and drop this device's unsaved changes. This is the safer default.
- **Keep this device's version:** send again using the server's current version as the base, overwriting it.

Possible later improvement: results are stored by match id (`winners`, `scores`), so most conflicts could merge automatically, for example device A entered match 3 and device B entered match 5. This isn't needed for the first version.

**Live room hand-off:** if the second device goes live on the same room code, the existing rule (the later host keeps the code) passes the room over and the first device gives way. Nothing new is needed.

**Two tabs on the same device:** both see the same localStorage (the existing `storage` event keeps them in sync), so both could try to save. Let only one tab sync: use the browser's Web Locks API (`navigator.locks`), or keep the shared `version` in localStorage so the second tab picks up the first tab's result instead of causing a conflict.

## 8. Edge cases

- **Undo and redo:** just another change, saved the normal way. Undoing back to an older state is saved as a new version.
- **Starting a new tournament** (`newTournament` sets the tournament to null):
  - Save any unsent changes first.
  - Don't delete the cloud copy. Mark it finished or leave it active (product decision).
- **Signing out with unsaved changes:** warn, or save first. On signing back in as the same user, carry on. A different user never uploads it (checked through `sync.userId`).
- **The pass runs out or the subscription lapses mid-day:** the server returns 402. The device keeps working locally and shows why it's no longer saving to the account.
- **Clock differences:** never compare device times. Only the server's version number decides which copy is newer.
- **Old saves:** a tournament saved before this feature has no `sync` key and is treated as local-only. It can be uploaded when the host buys a pass.
- **Very old app versions:** they don't know about sync and just ignore the key. The `tennis-bracket` localStorage key and the PeerJS prefix stay unchanged.

## 9. Not in the first version

- Sending individual edits instead of the whole tournament
- Live server push between the host's devices
- Merging conflicts automatically
- Restoring earlier versions (needs the optional `tournament_snapshots` table)
- The server serving viewers when the host is offline

## 10. Build checklist

**Shared**
- [ ] Move the tournament validator and field checks into a module the server can import
- [ ] Add `schemaVersion` handling (see the plan file)

**Server**
- [ ] `POST /tournaments`: first upload, uses up a pass or slot in one transaction
- [ ] `GET /tournaments/:id` and a lightweight version check
- [ ] `PUT /tournaments/:id/state`: owner, paid, size, validation and version checks; returns the new version
- [ ] Responses as in section 5

**Device**
- [ ] `sync` key in the host's saved state, checked in `load()` (`src/lib/storage.js`)
- [ ] Sync step: watch `state.tournament`, 2-second quiet timer, 10-second cap, one save in flight
- [ ] Save at once on `visibilitychange` (hidden) and `pagehide` (with `keepalive`)
- [ ] Retry with growing waits; on `online`; on opening with `dirty` set
- [ ] One syncing tab per device
- [ ] Check for newer copies on focus and on opening
- [ ] Conflict choice dialog
- [ ] Status label (host only)
- [ ] README: feature and file lists

## 11. Testing

- **Basic save:** enter results quickly and check that one save goes out about 2 seconds after the last tap.
- **Non-stop tapping:** keep tapping and check that saves still go out about every 10 seconds.
- **Offline:** go offline (Playwright `context.setOffline(true)`) and enter results. The app keeps working and the label says "Not synced yet". Go back online and it saves within a few seconds.
- **Closing with unsaved changes:** make a change and close the tab within 2 seconds. Check that the server has it, or that it's sent on the next open.
- **Two devices:** use two browser contexts on one account. Save on A, then focus B: B loads it. Change both without syncing to get the conflict dialog, then try both choices.
- **Two tabs, one device:** only one tab sends saves, and there are no conflicts.
- **Lapsed payment:** make the server return 402. Saving stops, the app keeps working and the reason is shown.
- **Undo/redo:** undo a burst of changes and check that it's sent as one save.
- **Live room still works:** viewers and the TV view are unaffected while syncing. They don't see the status label or any sync fields.
- **Checks from CLAUDE.md:** undo/redo, courts, Up next, TV view, groups/flights, alerts, cheers, celebration, rejoining a room, long names.
