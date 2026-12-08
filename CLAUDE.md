# CLAUDE.md — Bracquet.net

Read this first. README.md lists every feature and file in detail; this file covers what you need to work on the code safely.

## What it is

**Bracquet.net** (bracket + racquet; formerly TENNiiS.net / "Tennis Bracket") is a tennis tournament bracket app.

- Vite + React 19 single-page app. No backend and no database.
- Host state is saved in localStorage. Live rooms send the bracket from the host's browser straight to viewers over WebRTC (PeerJS), with a Metered TURN relay.
- Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`. `vite.config.js` uses `base: './'`.
- Dependencies: react, react-dom, peerjs, jspdf (loaded on demand), qrcode-generator. Keep it lean: don't add libraries without a good reason.
- There is no TypeScript, no test runner and no linter config.

## Commands

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # → dist/
npm run preview   # serves dist/ on http://localhost:4173
```

## Who you're working with

- The owner is Jacob. He reviews and commits the changes himself. Don't commit or push unless asked; when asked for a commit message, give one line.
- He works on two machines:
  - **Mac:** `~/Documents/bracket-app` (git repo, LF line endings).
  - **Windows ThinkPad:** `C:\Users\Cao Duy Nguyen\Desktop\tennis-bracket-app` (CRLF line endings).
  - Keep each file's existing line endings.
  - Before overwriting a file, check it hasn't changed since you read it.
- After a feature, he usually wants a pass for bugs, edge cases and possible enhancements, and a short report of what changed.
- Mockups and screenshots for him go in `Claude outputs/` (it is committed to the repo):
  - Use a new numbered folder: `NN Short description/` (01–25 exist; continue from the highest).
  - Use descriptive file names, e.g. `host page - dark theme.png`. Never leave loose files at the top level.

## Secrets — never touch

- `VITE_TURN_CREDENTIALS_URL` (the Metered relay credentials address) lives in the GitHub repo secret of that name and in the gitignored `.env.local`. Don't read, print or commit `.env.local`.
- Don't edit `.github/workflows/` unless asked.

## Architecture

- `src/App.jsx` routes on the URL hash:
  - no hash → **Host** (`components/Host.jsx`)
  - `#room=CODE` → **Viewer**
  - `#room=CODE&tv=1` → **TvView** (big screen at the venue)
- **Host.jsx owns all state** through `useSavedState()` (`lib/storage.js`, localStorage key `tennis-bracket`). That state holds:
  - setup options (names text, mode, format, groupSize, advance, flights, courts, …)
  - `tournament`: the current tournament document
  - `draft`: the setup page's preview draw
  - `room`: the live room code
- **Every tournament change goes through `change(next, label, target)`** from `useHistory` (`lib/history.js`), so it can be undone and redone (up to 50 steps).
- `lib/` is pure logic; `components/` is UI. Prefer pure functions in lib that take a tournament and return a new one (the `withX(t, …)` pattern: `withPick`, `withScore`, `withSchedule`, `withOnCourt`, …). Never mutate.

### The tournament document

- It is one JSON object.
- It is validated by `isTournament()` in `lib/bracket.js`. This runs on load and on every live message a viewer receives.
- **Any new field must be added to `isTournament`**, as optional and bounded in size, or old saves and older viewers will break.

Key fields:

- `format`: `'knockout'` | `'groups'`
  - knockout uses `slots`, a power-of-2 list where `BYE = '__BYE__'`
  - groups uses `groups`, `advance` (number or `'all'` = pool play for seeding) and an optional `flights` (2–4) with `flightSplit` (`'full'` | `'even'`)
- `winners`: { matchId: name } — results are stored only here, and the rounds are rebuilt from it.
- `scores`, `tieOrder`, `seeds`, `consolation`, `scoring`, `scoreTiebreak`, `entrants` (`'players'` | `'teams'`).
- `name`, `date`, `info`, `times`, `courts`, `matchCourts`, `playing` (what's on court now), `queue` (Up next order), `suggest` (`'empty'` | `'fill'` | `'off'`), `created`.

Derived views:

- `getBrackets(t)` builds `{ groups, main, consolation, flights, labels, drawSeeds, all }`.
- `drawsOf(brackets)` lists the knockout draws as `[{ key, title, rounds, labels, prefix }]`.
- Match id prefixes:
  - `g` = group matches
  - `m` = Main Draw / Gold
  - `c` = Consolation
  - `s` / `b` / `k` = Silver / Bronze / Copper

### Live rooms (`lib/live.js`)

- PeerJS ids are `'tennis-bracket-' + CODE`; codes are 6 characters with no 0/O/1/I.
- The host pushes the whole tournament to viewers. Viewers are read-only, except for cheers, which are rate-limited by the host too (`lib/cheers.js`).
- A same-browser BroadcastChannel lets a TV view in another tab connect without WebRTC.
- `VITE_PEER_HOST=localhost:9000` points the app at a local PeerJS server, for testing.
- `?relay` in the URL forces the TURN relay.

### Kept on purpose — don't rename

- The localStorage keys all start with `tennis-bracket`: the state, theme, follow, history, alerts, tv, courts-hidden and upnext-hidden. Renaming them wipes users' saved tournaments and settings.
- The PeerJS prefix `tennis-bracket-` stays too, or viewers on older builds can't join.
- The display name lives in `src/lib/brand.js` (`BRAND = 'Bracquet.net'`) and `<title>` in `index.html`. Use `BRAND`; don't hard-code the name.

## Styling

- All CSS is in `src/App.css` (one large file). Themes are `[data-theme='…']` blocks of CSS variables.
- Theme ids (`lib/theme.js`) differ from their display names in some cases:
  - `default`, `dark`, `forest`, `timber`, `ocean`
  - `wimbledon` = Strawberry
  - `australian-open` = Kangaroo
  - `us-open` = Liberty
  - `roland-garros` = Vino
- Always use the theme variables (e.g. `--logo-accent` for the logo's accent letter), never fixed colors.
- Check any visual change in **every theme**, plus Dark, on desktop and on a phone width (~390px).
- Fonts: Lora for the logo and headings; Inter for everything else.
- Logo (`components/Logo.jsx`): BRAC**Q**UET in Lora, with the Q in italics and the accent color, and ".NET" set between two rules. A racquet-shaped Q is being considered (mockups in `Claude outputs/25 Bracquet.net logo ideas/`).
- The TV view (`TvView.jsx`, `lib/tv.js`) scales a fixed 1920×1080 stage to any screen. Text uses the `Fit` component so it shrinks instead of clipping.

## Conventions

- Comments and UI copy are plain, short English, written for a club organiser rather than a developer: "Put in Up next", "Start on Court 1". Match that tone.
- Comments explain *why*, in full sentences.
- Host-only controls must not appear for viewers or on the TV view.
- Touch matters: drag-and-drop always has a tap alternative (see `Arrange.jsx`, `Courts.jsx`, `UpNext.jsx`).
- Keep README.md's feature list and project-structure list up to date when you add features or files.

## Testing (no test suite)

- Run `npm run build` to catch errors.
- Verify behaviour in a real browser with Playwright (Chromium) against `npm run preview` or the dev server. Take screenshots and look at them.
- Live features need two browser contexts: a host and a viewer, or a TV.
  - Build with `VITE_PEER_HOST=localhost:9000 npx vite build`.
  - Run a local PeerJS server on port 9000 (`npx -p peer peerjs --port 9000`).
- Regression areas worth re-checking after big changes:
  - cheers
  - match alerts
  - champion celebration
  - leaving and rejoining a room
  - courts panel
  - TV view (sections, local channel)
  - undo/redo
  - Up next (drag, suggestions)
  - group stage
  - flights
  - very long names and titles
- Known browser quirk: Zen (a Firefox fork) can fail to connect to rooms hosted in the same browser; Chrome/Edge are fine.

## Docs and leftovers

- `docs/backend-plan.md` is the plan for accounts, paid tiers (Stripe), hosted rooms and a server. It's for discussion with the backend engineer; nothing is built yet. It still says "TENNiiS.net" in places.
- `src/lib/netcheck.js` and `src/components/ConnectionCheck.jsx` are leftover diagnostics from the Zen investigation. Nothing imports them, so they are safe to remove if Jacob agrees.
- Ideas not yet built:
  - a landing page (mockup in `Claude outputs/01`)
  - the undo button placement switch (`07`)
  - a racquet-Q favicon
  - a `CNAME` file for a custom bracquet.net domain on GitHub Pages
