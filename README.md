# 🎾 Bracquet.net

Tennis brackets, live. (Bracquet = bracket + racquet.)


Enter 2–128 names and generate a single-elimination bracket. No database — everything is saved in your browser's localStorage.

- **Setup page**: name, date, optional info (+ Add info) and the list on the left; format, scores, consolation and courts on the right. **Order**: **Random** shuffles the draw; **Seeded** seeds players in the order you typed them (top seeds get any byes). **Format**: **Knockout**, or **Groups first** with a **Group size** and **Then** (Top 1–3 go through, All into one draw, or Split into flights). A short summary shows the plan (e.g. "4 groups of 3–4 · 2–3 matches each · Top 2 → 8-player Main Draw"), or what to change if it can't work.
- **Group stage** (optional): players are split into round-robin groups (4 per group recommended); the top 1–3 from each group advance into the knockout Main Draw. Choose "One group" + "Top 1" for a plain round robin. Choose "All into one draw" under Then for **groups for seeding**: nobody is eliminated, and group results decide each player's Main Draw seed. Hosts and viewers switch between **Group Stage** and **Main Draw** tabs.
- **Flights** (Groups first → Split into flights; the college club / invitational format): teams play round-robin groups, then everyone goes on to playoff brackets: **Gold**, **Silver**, **Bronze** (2–4 brackets; a 4th is Copper). Teams are ranked across all groups by **share of games won** (then wins, game difference, group place, entry order); the best go to Gold, the next to Silver, and so on, each bracket seeded by that ranking. Bracket sizes are either full brackets from the top (e.g. 16 teams: 8 · 4 · 4) or as even as possible (6 · 5 · 5). Scores are always kept (the ranking needs games); a **Playoff seeding** table under the groups shows where every team stands and which bracket they're headed for.
- **Preview the draw** (setup page): once the list is valid, the draw appears below the setup exactly as it will be generated. Drag a player onto another to swap them (in a group stage, within or between groups), or move a whole first-round match by its handle ⠿ (its time and court go with it). On phones, tap one and then another. Swaps that would put two byes in one match are blocked. Schedule matches with "+ Time" here too. **Undo / Redo** (Ctrl+Z / Ctrl+Shift+Z), **Reset** back to the original draw, and **Reshuffle** (shuffle mode). Until you move someone, the preview follows your setup as you type; after that, changing the players, seeding, format or group size shows a **Redraw** prompt instead, so your arrangement is never lost by accident. Then **Generate bracket**.
- **Consolation bracket** (optional) collects every player who loses their first match.
- Click a player to advance them; click again to undo.
- **TV view** (live rooms): a big-screen view for the venue, with no buttons. It shows the draw (or the group standings), the courts with their rallies, what's up next, a results ticker, the room's QR code and the time, and it scales to any TV: 720p, 1080p and 4K look the same, other shapes get black bars. Big draws are split into sections, and finished early rounds drop off, so names stay readable; pages (groups, sections, Main Draw, Consolation) rotate every 10, 20 or 40 seconds, or one can be pinned. Main Draw and Consolation share a screen once both reach their semifinals. Open it with the host's **TV** button (on this computer, on a smart TV's browser via the room code and **TV view** on the home page, or by casting); move the mouse or press a key for its settings (host's theme or Dark, which pages, Full screen); left / right arrows change the page. Champion celebrations and cheers show on the TV too.
- **Up next**: the matches coming up, on the TV view and in the host's **Up next** panel (shown until every match is decided, with or without courts). Matches with a time or court come first; when nothing is scheduled, it suggests matches that are ready to play, earliest round first, skipping anyone on court or already listed. The host can drag matches into Up next (or tap **Put in Up next** in a match's Time & court box) and drag the rows to set the order the TV shows (↑ ↓ arrows on touch screens and narrow windows; the moved row lifts and slides into place, then glows; a pop-up takes the drop when the panel is scrolled away), start each one on an open court (its planned court, or one nothing else is planned for), drag it onto a court, or set its time & court, and choose when to suggest: when nothing is scheduled, after scheduled matches, or off.
- **Undo / Redo** (host): undo winners, scores, tie order, times and courts, matches put on courts, court edits, Up next order and suggestion setting, name/date/info edits and Clear results, one step at a time (up to 50); each undo or redo scrolls to what changed and makes it glow; Ctrl+Z / Ctrl+Shift+Z work too. Viewers see the change instantly. The history lasts for the browser tab and resets with a new tournament.
- **Tournament name and date** are optional and editable on the bracket (✎). With no name, the theme's name is used.
- **Tournament info** (optional): free text shown under the name and date (where and when, format, prizes, contact). Line breaks are kept and web addresses become links; long info shows a few lines with "Show more". The host can edit it any time, and viewers see changes live.
- **Players or teams**: choose what's entered in setup. With teams (doubles pairs, clubs, schools…) the app says "teams" everywhere: setup, the Teams tab, alerts and the PDF.
- **Courts** (optional): add courts in setup. Each new one is named "Court 1", "Court 2"… and can be renamed (e.g. "Courts 3 & 4" for team matches, or "Stadium"). The host can then put any match on a court alongside its time.
- **Courts panel** (above the draw; for viewers, once the tournament has courts): every court drawn from above, showing the match being played on it, how long it's been on ("Live · 18 min"), and what's next on the open ones. The host puts a match on a court by dragging it there (with a mouse; if the panel is scrolled out of sight or hidden, a small pop-up of the courts appears at the top of the window to drop it on), by tapping an open court and picking a match, or with **Start now** in the Time & court box. Tap a court in use to move its match or take it off; entering the result takes it off by itself. A match's players can't be on two courts at once. **Edit** renames, adds or removes courts mid-tournament (with none yet, the host's panel shows a dotted outline of a court with a **+** that opens the editor with "Court 1" ready to save; while the panel is hidden, an **Add courts** button by the tabs does the same). Viewers see it all live, with "Live · Court 2" on the match in the draw and "On court now" on the Players tab; a ★ player's match going on court (or moving) sends them an alert. Courts and Up next share one card: side by side on wide screens (the courts part only as wide as its courts need; full screen, Up next takes at most half and a few courts sit centred in their half), stacked on narrower ones. **Hide** folds both away, remembered per device.
- **Match times**: the host can tap "+ Time" above any match (draw, consolation or group stage) to schedule it; the time then shows above the match for everyone, live. Tap a time to change or remove it. The Players tab shows each player's next scheduled match time.
- **Keep score** (optional): tap "+ Add score" under a match and enter any number of sets (1–5) in any format; the winner is filled in automatically. In groups, kept scores also break ties: set difference, then game difference (after head-to-head).
- **Match alerts** (viewers): when a ★ player's match finishes, a banner says who won or lost, the score, and what's next. Tap it to jump to the match. Results that finished while the page was closed show when you come back. Switch them off on the Players tab.
- **Champion celebration**: when a final is decided (Main Draw, Consolation, or a one-group round robin), confetti and the champion's name appear on the host's and every viewer's screen at once, with the final score if scores are kept. Tap or wait a few seconds to close.
- **Cheers** (live rooms): viewers and the host tap the 👏 button to send 👏 🔥 😮 🎉 or the theme's emoji, which float up everyone's screen. Each person gets 5 quick cheers, then one every 2 seconds (the host enforces this too). The host can switch cheers off with the Cheers switch.
- **Download PDF** (right of the tabs): downloads a printable draw sheet of the bracket as it stands, with group tables and results. Hosts and viewers can both download it.
- **Export / import JSON** (hidden, for the site owner): press **Ctrl + Alt + Shift + D** (Mac: Ctrl + Option + Shift + D) on the host's pages. Export the setup, or the whole tournament (setup + draw + results), as a JSON file; import one back after checking it (bad files are refused; bad setup values get their defaults, with a warning). Room codes are never exported. Not on the viewer or TV pages.
- **Players** tab: every player's status and record. Tap ★ to highlight players across the bracket (saved on this device only).
- Pick a theme from the menu in the header: **Default** (the Clubhouse look: beige, dark green and clay, with green hard courts), **Dark** (the same look at night: deep green-black with cream text), **Forest** 🌲 (deep green page, parchment cards, gold buttons), **Timber** 🪵 (walnut brown page, parchment cards), **Ocean** 🌊 (navy page, ivory cards, gold), **Strawberry** (green and purple, grass courts), **Kangaroo** (blues, blue hard courts), **Liberty** (blue and yellow, blue courts in a green surround) or **Vino** (brick and green, clay courts). Each browser remembers its own choice. The logo and headings use Lora; everything else uses Inter. The logo's Q is a racquet in the theme's accent color, and the browser tab's icon (and a phone's home-screen icon) is that racquet in the theme's colors.
- **Go live** asks for a 6-character room code: keep the random one, shuffle 🔀 for another, or type your own (e.g. ACES26). The app checks nobody else is live with that code first and tells you if it's taken. Codes can't be reserved: once you stop sharing, anyone can use yours. Go live suggests the code you used last time. If another device goes live with it while you're away (say you closed the tab without stopping), that device keeps it: when you come back, the app checks the room, tells you, stops sharing the old code and asks for a new one. Two hosts never share a code: a live host checks about once a minute, and if two ever hold the same code, the one that went live with it last keeps it. Everything live sits in the **Live card** beside the tournament name (between the name and the tabs on narrow screens): Go live, then the QR code, the room pill (room code and how many are watching; tap it to copy a viewer link), Stop, TV and the Cheers switch. Clear and New stay in the row under the header, with the theme menu at its right end (on every page). Anyone who opens it sees results the moment you click them. On the home page, in the small "Watch a live bracket" line just above the setup card (at its right; on phones, across it with the label over the code box), a viewer can type the code (or paste a viewer link) and tap → to join, tap **Scan QR** to scan the room's QR code with their camera (on the host's screen or the TV; only shown on devices with a camera), or open the room's **TV view**. Viewers can't change anything. The QR code opens the same viewer link (tap it to enlarge); viewers see it in a QR card in the same spot. While live, the host's screen is kept awake where the browser supports it.

## How live rooms work (no database)

Your browser is the host and sends the bracket straight to viewers' browsers over WebRTC ([PeerJS](https://peerjs.com)). The free PeerJS cloud server only introduces the browsers to each other; it stores nothing. Viewers only get updates while the host's tab is open. If the host leaves, viewers keep the last bracket they saw and reconnect automatically when the host comes back. Your room code survives a refresh.

### Relay for strict networks (TURN)

Most viewers connect straight to the host. Some networks block that (office or school Wi-Fi, some phone carriers, Brave's strict privacy mode), so live rooms also use a relay: Metered's free Open Relay (20 GB/month, far more than bracket updates need).

- **Live site:** add a repository secret named `VITE_TURN_CREDENTIALS_URL` (Settings → Secrets and variables → Actions) containing the "credentials" address from the Metered dashboard. The deploy workflow passes it to the build.
- **Your own computer:** put the same line in a `.env.local` file in this folder (`VITE_TURN_CREDENTIALS_URL=https://…`). It's ignored by Git.
- **Without it,** live rooms still work for most people, just without the relay.
- **Test the relay:** add `?relay` to the page address (e.g. `…/tennis-bracket-app/?relay`) on both host and viewer to force the connection through it.
- **Change the login** (e.g. if it's being misused) in the Metered dashboard; no app update needed. Usage is shown there too.

If a viewer still can't connect after about 15 seconds, they see a "Can't connect" message with a Retry button.

## Run locally

```bash
npm install
npm run dev
```

## Host on GitHub Pages

1. Push this folder to a GitHub repo (branch `main`).
2. In the repo go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The included workflow builds and deploys on every push. Your site will be at `https://<user>.github.io/<repo>/`.

## Project structure

```
src/
  App.jsx                 picks Host or Viewer from the URL (#room=CODE)
  components/
    Host.jsx              owner of all state: start the tournament, pick winners, undo, go live
    Viewer.jsx            read-only live view of someone else's room
    Header.jsx            logo + the row of page buttons below it
    ThemePicker.jsx       Grand Slam theme menu
    LiveControls.jsx      useLiveRoom (runs the host's room) + Live card: Go live (pick/check a room code), QR, room pill (copies the link), Stop, TV, Cheers switch
    Setup.jsx             setup page: name list, order, format, scores, courts
    Preview.jsx           setup page's draw preview: arrange, schedule, undo/redo/reset, generate
    Arrange.jsx           drag-and-drop / tap-to-swap for the preview
    UndoRedo.jsx          host's Undo / Redo buttons
    JoinRoom.jsx          "Watch a live bracket" line above the setup card: room code box (→ joins), Scan, TV view
    ScanRoom.jsx          scan a room's QR code with the camera to watch (loads jsQR where needed)
    Tournament.jsx        Group Stage / Main Draw tabs, main draw + consolation
    GroupStage.jsx        group standings tables + round-robin matches
    Bracket.jsx           one bracket: rounds and champion
    Match.jsx             one match: two clickable players (+ score)
    Players.jsx           Players tab: status, records, ★ highlights
    ScoreEditor.jsx       set-by-set score entry
    TournamentTitle.jsx   editable name + date
    TournamentInfo.jsx    tournament info under the title (+ host's edit box)
    TimeEditor.jsx        host's box for setting a match's time and court
    QrShare.jsx           QR code card + enlarged view
    Modal.jsx             pop-ups: a title band, the body, then the buttons
    DataTools.jsx         hidden export / import panel (Ctrl + Alt + Shift + D)
    useExit.js            closing animations for pop-ups and menus
    Logo.jsx              the Bracquet.net logo, its Q a racquet (header, footer, TV)
    TvView.jsx            the TV view (big screen at the venue)
    TvSetup.jsx           how to open the TV view, and the TV icon
    UpNext.jsx            host's Up next panel: start, drag or schedule what's coming up
    Footer.jsx            site footer: logo, link columns (placeholders marked "Soon"), small print
    MatchAlerts.jsx       alerts when a ★ player's match finishes or goes on court
    Courts.jsx            Courts panel, a court's menu, the court editor, dragging matches onto courts
    Celebration.jsx       confetti + champion card when a final is decided
    Cheers.jsx            Cheer button, tray, and floating cheers
  lib/
    bracket.js            pure bracket logic (seeding, byes, rounds, consolation)
    draw.js               making the preview's draw (seeded shuffle) and applying setup options
    arrange.js            swapping players / matches in the preview
    history.js            undo / redo history and keyboard shortcuts
    groups.js             group stage: splitting groups, schedules, standings, qualifiers; flights (Gold/Silver/Bronze)
    live.js               PeerJS rooms: useHost / useViewer hooks
    names.js              parse + validate the name list
    storage.js            useSavedState: state saved to localStorage
    theme.js              theme list + useTheme (colors live in App.css), and the tab icon
    racquet.js            the racquet drawing: the logo's Q and the tab icon
    scores.js             score format + who won from a score
    players.js            per-player status and records
    follow.js             ★ highlights (per device)
    wakeLock.js           keep the screen awake while hosting
    ice.js                network settings for live rooms (STUN + Metered relay)
    info.js               tournament info: length limit, turning web addresses into links
    times.js              match times: checking, formatting
    entrants.js           players or teams: the words the app uses
    courts.js             courts: names, checking, setting a match's time and court
    brand.js              the app's name, wherever it's written out
    tv.js                 TV view: which pages to show, sections of big draws
    upNext.js             what's up next: scheduled matches, then suggestions in order of play
    onCourt.js            what's on each court now: putting matches on / off, renaming courts
    dates.js              date helpers
    alerts.js             what each match alert says
    cheers.js             cheer emoji, spam limit, and cheer events
    pdf.js                printable PDF draw sheet (jsPDF, loaded on demand)
    transfer.js           JSON export / import: the file format and its checks
```
