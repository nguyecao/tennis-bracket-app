# CLAUDE.md — Bracquet.net

Tennis bracket app (formerly TENNiiS.net). Vite + React 19 SPA, no backend yet (another dev is working on that project): host state lives in localStorage, and live rooms go browser-to-browser over PeerJS/WebRTC with a Metered TURN relay. Deployed to GitHub Pages on push to `main`. README.md has the full feature list and file map.

## Commands

`npm run dev` (5173) · `npm run build` · `npm run preview` (4173). No tests, linter or TypeScript.

## Working with Jacob

- He commits himself. Don't commit or push unless asked; commit messages are one line.
- He has two machines: the Mac (LF line endings) and a Windows ThinkPad (CRLF). Keep each file's line endings.
- After a feature, review it for bugs, edge cases and enhancements, and report briefly.
- Mockups go in `Claude outputs/NN Description/` (next number after the highest), with descriptive file names. Never leave loose files there.
- Never read or commit `.env.local` (it holds `VITE_TURN_CREDENTIALS_URL`, which is also a GitHub secret). Don't edit `.github/workflows/` unless asked.

## Architecture

- `App.jsx` routes on the URL hash:
  - no hash → Host
  - `#room=CODE` → Viewer (read-only)
  - `#room=CODE&tv=1` → TvView
- `Host.jsx` owns all state via `useSavedState()` (`lib/storage.js`). Every tournament change goes through `change(next, label)` from `lib/history.js`, which is what makes undo/redo work.
- `lib/` is pure logic, `components/` is UI. Write updates as immutable `withX(t, …) → t` functions, like `withPick` and `withScore`.
- **Tournament document:**
  - Validated by `isTournament()` in `lib/bracket.js`, on load and on every live message.
  - Any new field must be added there as optional and bounded, or old saves and older viewers break.
  - Results live only in `winners` ({ matchId: name }); the rounds are rebuilt by `getBrackets(t)`.
  - `drawsOf()` lists the knockout draws.
- **Match id prefixes:**
  - `g` groups
  - `m` Main Draw/Gold
  - `c` Consolation
  - `s`/`b`/`k` Silver/Bronze/Copper
- **Don't rename** the `tennis-bracket*` localStorage keys or the PeerJS prefix `tennis-bracket-`. Renaming wipes users' saved data and breaks older viewers.
- For the app's name, use `BRAND` from `lib/brand.js`.

## Styling

- All CSS is in `src/App.css`. Themes are `[data-theme='…']` variable blocks; use the variables, never fixed colors.
- Theme ids: `default`, `dark`, `forest`, `timber`, `ocean`, plus these, whose display names differ:
  - `wimbledon` = Strawberry
  - `australian-open` = Kangaroo
  - `us-open` = Liberty
  - `roland-garros` = Vino
- Check visual changes in every theme, on desktop and at phone width (~390px).
- Fonts: Lora for the logo and headings, Inter for the rest.
- Logo: BRAC**Q**UET with the Q drawn as a racquet (`lib/racquet.js`) in `--logo-accent`. The tab icon is the same racquet on `--icon-tile`.
- TV view: a 1920×1080 stage scaled to the screen; text uses `Fit` so it shrinks instead of clipping.

## Conventions

- UI copy and comments are plain, short English for club organisers. Comments explain why.
- Host-only controls never show for viewers or on the TV view.
- Every drag-and-drop action has a tap alternative.
- Update README.md's feature and file lists when adding features or files.

## Testing

- `npm run build`, then check in Playwright (Chromium) against preview. Take screenshots and look at them.
- Live features need host and viewer/TV contexts:
  - Build with `VITE_PEER_HOST=localhost:9000`.
  - Run `npx -p peer peerjs --port 9000`.
- Re-check after big changes: undo/redo, courts, Up next, TV view, groups/flights, alerts, cheers, celebration, rejoining a room, long names.