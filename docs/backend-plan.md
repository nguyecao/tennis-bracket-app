# TENNiiS.net — Accounts, Paid Tournaments & Backend Plan

*Draft, December 2026. Covers tiers, architecture, hosting options, database, API, Stripe, and a phased build order. §13 lists the points to settle in the engineering review.*

---

## 0. The short answers

**Does everything need to be defined now?** No. The backend can (and should) be built in phases. But a few decisions are expensive to change later, so settle these up front:

1. **The server becomes the source of truth for paid tournaments.** Today the host's browser *is* the room (PeerJS). "Live for 30 days while I'm not hosting" means a server must hold the tournament and serve viewers. This is the single biggest change; design for it from day one even if you build it in Phase 2.
2. **Entitlements, not tiers, gate features.** Code should ask "does this tournament have `hosted_room`?" — never "is this user on Club?". Tiers then become just bundles of entitlements, so pricing changes don't require code changes.
3. **Only the server, after confirming with Stripe, grants paid features** (in practice: the Stripe webhook). The browser landing on the success page after checkout is a UX nicety, never proof of payment. See §6.2.
4. **One namespace for room codes.** Custom codes (paid) and random codes (free, P2P) must never collide. The server owns all codes for hosted rooms; free P2P codes keep their current 6-character format and hosted codes are checked first.
5. **Tournament data stays one JSON document** (the same shape `isTournament()` validates today), stored in a `jsonb` column with a version number. Don't normalize matches/players into tables yet — you don't query them individually, and the client logic already works on the document.

Everything else (themes marketplace, club members, stats, notifications) can be added later without reworking these.

---

## 1. Tiers

| | No account | Free account | Paid tournament (per event) | Club (subscription) |
|---|---|---|---|---|
| Create & run a tournament | ✓ (browser storage only) | ✓ | ✓ | ✓ |
| Save tournaments to account | — | ✓ (limit, e.g. 3–5) | the paid one is always saved | high limit (e.g. 100, or "unlimited" with fair use) |
| Live room | P2P from host's computer (TURN relay) | P2P from host's computer | **Hosted**: stays live without the host's computer, 30 days, extendable | Hosted on every tournament |
| Room code | random 6 chars | random 6 chars | **custom** (e.g. `CLUBOPEN`) | custom |
| Custom theme / emojis | — | — | ✓ | ✓ |
| TV view | ✓ (while hosting) | ✓ (while hosting) | ✓ (always on) | ✓ |

### Suggested extra perks

**For a paid tournament** (things that only make sense once the server holds the room):

- **Co-hosts / scorers**: invite helpers by link so several phones can enter results (today only one browser can host). Very valuable at real events.
- **Sponsor logos** on the TV view and PDF (rotating slot on the TV, footer on the PDF). Lets organizers recoup the cost.
- **Archive page**: after the 30 days, the finished bracket stays viewable read-only forever (cheap to serve, nice for players to share).
- **Player notifications**: "You're on Court 3" by email/SMS/push for players who opt in (builds on the existing match alerts).
- **No "Made with TENNiiS" footer** on the viewer/TV (keep the badge on free tiers as marketing).
- **Results export** (CSV) and an **embed widget** for a club website.

**For Club tier:**

- **Club branding**: logo, colors, saved as a reusable custom theme across all tournaments.
- **Player roster**: saved players (with ratings/seeds) reused across tournaments; CSV import.
- **Members / staff**: several staff accounts share the club's tournaments (an "organization").
- **History & stats**: past champions, head-to-heads, a club "hall of fame" page.
- **Vanity URL**: `tenniis.net/c/riverside` listing the club's current and past tournaments.
- **Priority support** and early access to new features.

---

## 2. Architecture

### 2.1 Today

```
Host browser (source of truth, localStorage)
   │  PeerJS signaling (0.peerjs.com)  +  Metered TURN relay
   ▼
Viewers / TV (WebRTC data channel; same-browser via BroadcastChannel)
```

### 2.2 Target

```
                ┌───────────────────────────── API (HTTPS, JSON) ─────────────────────────────┐
Host / co-hosts │  auth · tournaments CRUD · rooms · billing · uploads                        │
   (browser) ───┤                                                                             │
                │  Live room service (WebSocket per room)  ◄── viewers / TV subscribe here   │
                └───────────────┬───────────────────────────────┬─────────────────────────────┘
                                │                               │
                           Postgres (or D1)               Object storage (logos, theme images)
                                │
                           Stripe (Checkout, Billing, webhooks)
```

- **Free / no-account rooms keep using P2P.** Nothing changes for them; no server cost per viewer.
- **Hosted rooms** (paid/club): the host's edits go to the server; the server stores them and broadcasts to every viewer over a WebSocket. The host can close the laptop and the room stays up.
- The client already hides the transport behind `useHost()` / `useViewer()` in `src/lib/live.js` (with WebRTC and the same-browser channel as two transports today). Add a third: **`hosted`** (WebSocket to the room service). The UI doesn't change.

### 2.3 Recommended stack

Two good options. Pick by what you'd rather maintain.

**Option A — Cloudflare (recommended for this app)**

| Piece | Service | Why |
|---|---|---|
| API | Cloudflare Workers | Cheap, fast, no servers; easy to call from GitHub Pages |
| Live rooms | **Durable Objects** (one object per hosted room) | Exactly the "one stateful room that holds WebSockets and survives for 30 days" shape; WebSocket hibernation keeps idle rooms nearly free; alarms handle expiry |
| Database | D1 (SQLite) or Neon/Supabase Postgres via Hyperdrive | D1 is simplest; Postgres if you want `jsonb` queries and more tooling |
| Files | R2 | Logos, theme backgrounds |
| Auth | Your own magic-link + sessions, or Clerk/Auth.js | Magic link fits tennis organizers (no passwords) |

**Option B — Supabase (fastest to get running)**

Postgres + Auth (magic link, Google) + Storage + Realtime channels out of the box; Edge Functions for Stripe webhooks. Realtime broadcast can act as the hosted room. Trade-off: less control over per-room logic (cheer rate limits, expiry) than a Durable Object, and a cap on simultaneous connections per plan (see §2.5).

**Option C — Hybrid:** Supabase for accounts, database and files; Cloudflare Durable Objects for the live rooms only. Gets Supabase's ready-made sign-in and admin tools without its Realtime connection limits.

The schema and endpoints below work for any of these; SQL is written for Postgres.

### 2.4 Hosted room lifecycle

1. A paid tournament **activates** a room: `POST /tournaments/:id/room` with the chosen code. Server checks the entitlement, reserves the code, creates the room object, copies the latest tournament document into it.
2. **Host edits** (results, courts, times) are sent to the room as messages with a version number. The room validates (`isTournament`), stores, bumps the version, broadcasts. Every N seconds (or on idle) it writes a snapshot to the database.
3. **Viewers/TV** connect to `wss://live.tenniis.net/rooms/:code`; they get the full snapshot, then each update. Cheers go through the room, rate-limited server-side (move the existing `viewerAllowance` logic there).
4. **Expiry**: an alarm fires at `expires_at`. The room becomes read-only (an archive), viewers see "This tournament has ended", the code is held for a grace period (e.g. 14 days) so the owner can extend without losing it, then released.
5. **Extending** adds 30 days to `max(now, expires_at)`.

### 2.5 Services for hosted rooms (compared)

A hosted room has to: keep the tournament's latest state, accept edits from the host and co-hosts, push each update to every viewer and TV in real time, and stay up for 30 days whether or not anyone is connected. Four kinds of service can do that. *(Pricing checked December 2026; see Sources at the end. Re-check before committing.)*

| | Cloudflare Durable Objects | Supabase Realtime | Ably / Pusher / PubNub | Firebase (Firestore) / Convex | Self-hosted Node (`ws` / Socket.IO on Fly.io, Railway, Render) |
|---|---|---|---|---|---|
| What it is | A small stateful server per room (WebSockets + storage + alarms) | Broadcast channels, part of an all-in-one backend | Managed message delivery only | Database whose records push changes to subscribers | Your own always-on WebSocket server |
| Room state | Built-in storage in the object | Postgres row | Elsewhere (you need a DB + API) | The document itself | In memory + your DB |
| 30-day expiry | Alarms | Scheduled job / DB function | Elsewhere | Scheduled function | Your own scheduler |
| Per-room logic (validation, cheer limits) | Natural: code runs in the room | Edge Functions / DB rules | Elsewhere | Security rules + functions | Natural |
| Billing shape | Per *incoming* message (20 incoming WebSocket messages bill as 1 request) + active time; **outgoing messages free**; idle rooms can hibernate at no duration cost | Peak simultaneous connections (free 200, Pro 500 included, then $10 per 1,000) + messages ($2.50/million over quota) | Ably: per delivered message + connection minutes; Pusher: daily messages + connection caps (free: 200k/day, 100 connections) | Reads/updates per listener (a big audience multiplies the cost of each edit) | A server running 24/7 regardless of use |
| What to watch | Writing the room code yourself (a few hundred lines, close to today's `useHost`) | The connection cap on busy weekends | More moving parts | Cost per edit with many viewers; awkward for short-lived messages like cheers | Monitoring, restarts, scaling |

**Rough usage of a busy tournament day:** 300 viewers × 400 updates ≈ 120,000 deliveries. That costs pennies on any option, so the deciding factors are **simultaneous-viewer caps, idle cost over the 30 days, and how naturally per-room rules fit**, not message prices.

**Recommendation:** Durable Objects for the live rooms (Option A or C). They match the shape exactly: one-to-many fan-out with free outgoing messages, rooms that sit idle for days at near-zero cost, and alarms for expiry. PartyKit (now part of Cloudflare) offers ready-made room helpers on top of them if you want less boilerplate.

**Unchanged:** free rooms stay peer-to-peer (PeerJS + Metered TURN), so they never cost anything per viewer.

---

## 3. Entitlements

Store purchases and subscriptions; **compute** what a user/tournament may do from them.

| Entitlement | Meaning | Granted by |
|---|---|---|
| `save_tournaments: n` | how many tournaments can be saved | free account (small n), club (large n) |
| `hosted_room` | room served by the server | active tournament pass, or owner on active Club plan |
| `custom_code` | choose the room code | same |
| `custom_theme` | custom colors / logo / emoji tray | same |
| `co_hosts: n` | invited scorers | same (n differs by tier if you like) |
| `no_branding` | hide the footer badge | same |

One function on the server, used by every endpoint that needs it:

```ts
entitlementsFor(user, tournament?) -> {
  saveLimit: number,
  hostedRoom: boolean, customCode: boolean, customTheme: boolean,
  coHosts: number, noBranding: boolean,
  roomExpiresAt: Date | null
}
```

Rules:

- A tournament has paid features if it has an **active pass** (`now < expires_at`) **or** its owner (or owning club) has an **active Club subscription** (`status in ('active','trialing','past_due')` — keep `past_due` working during Stripe's retry window).
- For Club tournaments, the hosted room's `expires_at` can roll forward automatically while the subscription is active (e.g. "live until 30 days after the last edit"), so clubs never think about extending.
- When a Club subscription ends, tournaments stay saved and readable but go back to free behavior; anything over the free save limit becomes read-only (never delete user data).

Return the computed entitlements from `GET /me` and `GET /tournaments/:id` so the UI can show/hide features without duplicating rules.

---
## 4. Database

Postgres DDL. Every table has `created_at timestamptz not null default now()`; omitted below for brevity. IDs are UUIDs (or ULIDs if you prefer sortable IDs).

### 4.1 Accounts

```sql
create table users (
  id            uuid primary key default gen_random_uuid(),
  email         citext not null unique,
  display_name  text,
  plan          text not null default 'free',   -- 'free' | 'club' (denormalized from subscriptions, for quick checks)
  stripe_customer_id text unique,               -- created lazily at first checkout
  deleted_at    timestamptz                     -- soft delete; purge job later
);

-- Only if you run auth yourself (skip with Supabase/Clerk)
create table sessions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id) on delete cascade,
  token_hash  bytea not null unique,            -- store a hash, never the token
  expires_at  timestamptz not null,
  user_agent  text
);

create table login_tokens (                     -- magic links
  token_hash  bytea primary key,
  email       citext not null,
  expires_at  timestamptz not null,             -- ~15 minutes
  used_at     timestamptz
);
```

### 4.2 Clubs (add in the Club phase; design for it now)

A Club subscription belongs to a **club** (organization), so several staff can share it. Until you build staff accounts, create one club per Club subscriber with them as `owner`.

```sql
create table clubs (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  slug          citext unique,                  -- vanity URL /c/:slug
  logo_asset_id uuid,                           -- references assets(id)
  theme         jsonb                           -- club default custom theme
);

create table club_members (
  club_id  uuid references clubs(id) on delete cascade,
  user_id  uuid references users(id) on delete cascade,
  role     text not null check (role in ('owner','admin','staff')),
  primary key (club_id, user_id)
);
```

### 4.3 Tournaments

```sql
create table tournaments (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references users(id),
  club_id      uuid references clubs(id),       -- null = personal
  name         text not null default '',        -- copied out of data for lists/search
  event_date   date,                            -- copied out of data
  data         jsonb not null,                  -- the whole tournament, exactly what isTournament() accepts
  setup        jsonb,                           -- the setup form (names list, format, options) so "save the setup" works before a bracket exists
  version      integer not null default 1,      -- bumped on every write; used for conflict detection
  updated_at   timestamptz not null default now(),
  archived_at  timestamptz,                     -- hidden from the main list
  deleted_at   timestamptz
);
create index on tournaments (owner_id, updated_at desc) where deleted_at is null;
create index on tournaments (club_id, updated_at desc) where deleted_at is null;

-- Optional but cheap insurance: keep previous versions (last ~50 per tournament)
create table tournament_versions (
  tournament_id uuid references tournaments(id) on delete cascade,
  version       integer not null,
  data          jsonb not null,
  author_id     uuid references users(id),
  primary key (tournament_id, version)
);

-- Co-hosts / scorers (paid feature)
create table tournament_members (
  tournament_id uuid references tournaments(id) on delete cascade,
  user_id       uuid references users(id) on delete cascade,
  role          text not null check (role in ('cohost','scorer')),
  primary key (tournament_id, user_id)
);
create table tournament_invites (
  token_hash    bytea primary key,
  tournament_id uuid not null references tournaments(id) on delete cascade,
  role          text not null,
  expires_at    timestamptz not null,
  used_by       uuid references users(id)
);
```

Why `data jsonb` and not tables for players/matches: the app computes brackets, groups and standings from this one document on the client (`getBrackets`, `getGroups`). Splitting it up would mean rewriting that logic on the server for no gain. If you later want stats ("all of Ana's results"), add a derived `results` table filled by a background job from `data`.

### 4.4 Rooms (live)

```sql
create table rooms (
  code          citext primary key,             -- 'CLUBOPEN' or a random 6-char code
  tournament_id uuid not null references tournaments(id) on delete cascade,
  kind          text not null check (kind in ('hosted')),  -- P2P rooms are never stored
  custom        boolean not null default false,
  status        text not null check (status in ('live','ended','released')),
  expires_at    timestamptz not null,           -- room stops accepting viewers/edits after this
  hold_until    timestamptz,                    -- code kept for the owner until here, then released
  settings      jsonb not null default '{}'     -- cheers on/off, TV defaults, sponsor rotation…
);
create unique index on rooms (tournament_id) where status = 'live';

create table reserved_codes (                   -- words nobody can claim: ADMIN, TENNIS, profanity…
  code citext primary key
);
```

### 4.5 Billing

```sql
create table products (                         -- your catalog, mirrors Stripe prices
  id              text primary key,             -- 'tournament_pass_30d', 'pass_extension_30d', 'club_monthly', 'club_yearly'
  stripe_price_id text not null unique,
  kind            text not null check (kind in ('pass','extension','subscription')),
  days            integer,                      -- 30 for passes/extensions
  active          boolean not null default true
);

create table tournament_passes (
  id                uuid primary key default gen_random_uuid(),
  tournament_id     uuid not null references tournaments(id),
  user_id           uuid not null references users(id),   -- who paid
  product_id        text not null references products(id),
  starts_at         timestamptz not null,
  expires_at        timestamptz not null,
  status            text not null check (status in ('active','refunded','expired')),
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id   text unique
);
create index on tournament_passes (tournament_id, expires_at desc);

create table subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  club_id                uuid references clubs(id),
  user_id                uuid not null references users(id),   -- billing owner
  stripe_subscription_id text not null unique,
  stripe_price_id        text not null,
  status                 text not null,          -- mirror Stripe: trialing|active|past_due|canceled|unpaid|incomplete…
  current_period_end     timestamptz not null,
  cancel_at_period_end   boolean not null default false
);

create table stripe_events (                    -- webhook idempotency + audit
  id           text primary key,                -- Stripe event id (evt_…)
  type         text not null,
  payload      jsonb not null,
  processed_at timestamptz
);
```

### 4.6 Custom themes & files

```sql
create table assets (                           -- uploaded images (logos, sponsor logos, theme backgrounds)
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references users(id),
  club_id    uuid references clubs(id),
  kind       text not null check (kind in ('logo','sponsor','background')),
  storage_key text not null,                    -- R2/S3 object key
  mime       text not null,
  bytes      integer not null
);

create table custom_themes (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null references users(id),
  club_id    uuid references clubs(id),
  name       text not null,
  vars       jsonb not null,                    -- the CSS variables: --court, --surround, --accent, --cheer… (validated against the list in App.css)
  emoji      text,                              -- the theme's own cheer emoji (5th in the tray)
  cheers     text[],                            -- optional: replace the 4 standard cheers
  logo_asset_id uuid references assets(id)
);
```

A tournament points at its theme by putting `{ "theme": { "custom": "<custom_theme id>" } }` in `data`, or you copy the theme's vars into the room's `settings` when the room goes live, so viewers get it in the first message without another lookup. The client keeps a whitelist of allowed variables and emoji (as `cheers.js` does today) so a custom theme can't inject CSS.

### 4.7 Small extras worth having early

```sql
create table audit_log (                        -- who did what (billing, room changes, member changes)
  id bigserial primary key, user_id uuid, action text not null, subject text, details jsonb
);
create table rate_limits (                      -- only if your platform doesn't provide one
  key text primary key, count integer not null, window_start timestamptz not null
);
```

### 4.8 What each tier touches

| Tier | Tables used |
|---|---|
| No account | none (browser only); `GET /rooms/:code` lookup only |
| Free account | users, sessions, tournaments (+versions) |
| Paid tournament | + products, tournament_passes, stripe_events, rooms, custom_themes, assets, tournament_members |
| Club | + clubs, club_members, subscriptions |

---
## 5. API

Base: `https://api.tenniis.net/v1`. JSON in and out. Auth by an HTTP-only session cookie (`SameSite=None; Secure`, since the site is on another origin) or a bearer token. CORS allows only your site's origins. Errors look like `{ "error": { "code": "room_code_taken", "message": "…" } }` with a matching HTTP status.

### 5.1 Auth

| Method & path | Purpose | Notes |
|---|---|---|
| `POST /auth/email` | Send a magic link `{ email }` | Always `204` (don't reveal whether the account exists); rate-limit per email and IP |
| `POST /auth/verify` | `{ token }` → sets session cookie, returns `{ user }` | Creates the user on first login |
| `POST /auth/logout` | End this session | |
| `GET /auth/oauth/google` → callback | Optional "Sign in with Google" | |

### 5.2 Me / account

| Method & path | Purpose |
|---|---|
| `GET /me` | `{ user, plan, entitlements, clubs: [...], usage: { saved, saveLimit } }` |
| `PATCH /me` | Display name, email change (sends a confirm link) |
| `DELETE /me` | Delete account (soft delete; cancels subscription at period end) |
| `GET /me/export` | Download all their data as JSON (good practice, GDPR-friendly) |

### 5.3 Tournaments

| Method & path | Purpose | Notes |
|---|---|---|
| `GET /tournaments?club=&archived=&cursor=` | List (id, name, date, updated, has pass, room code/status) | Paginated |
| `POST /tournaments` | Save a new one `{ data?, setup? }` | `402 save_limit_reached` if over the limit; validates with the shared `isTournament` |
| `GET /tournaments/:id` | `{ tournament, entitlements, room, pass }` | Owner, club member or co-host |
| `PUT /tournaments/:id` | Replace `{ data, setup, baseVersion }` | `409 version_conflict` with the current doc if `baseVersion` is stale; the client merges or asks |
| `PATCH /tournaments/:id` | Rename, archive, move to a club | |
| `DELETE /tournaments/:id` | Soft delete | Blocked while a hosted room is live (end it first) |
| `POST /tournaments/:id/duplicate` | "Run it again" with the same players/settings | |
| `GET /tournaments/:id/versions` · `POST …/versions/:v/restore` | History / restore | Later phase |

**Importing from the browser:** when someone signs in, the client offers to upload the tournament currently in localStorage with `POST /tournaments`. After that, the saved copy is the one in the account; localStorage becomes a cache so the app still works offline.

### 5.4 Co-hosts (paid)

| Method & path | Purpose |
|---|---|
| `POST /tournaments/:id/invites` `{ role }` | Returns an invite link (token) |
| `POST /invites/:token/accept` | Signed-in user joins as co-host/scorer |
| `GET /tournaments/:id/members` · `DELETE …/members/:userId` | Manage |

### 5.5 Rooms

| Method & path | Purpose | Notes |
|---|---|---|
| `GET /rooms/:code` | **Public.** `{ kind: 'hosted', status, name, theme }` or `404` | The join screen calls this first: hosted → WebSocket, 404 → fall back to P2P (today's behavior) |
| `GET /rooms/check?code=` | Is this custom code free? `{ available, reason? }` | Reasons: taken, reserved, invalid, too short |
| `POST /tournaments/:id/room` `{ code? }` | Go live as a hosted room | Requires `hosted_room`; `custom_code` for a chosen code, else random; `409 room_code_taken` |
| `PATCH /tournaments/:id/room` | Change settings (cheers on/off, sponsor rotation) or rename the code | Renaming keeps the old code redirecting until it expires |
| `DELETE /tournaments/:id/room` | End the room now (becomes an archive) | |
| `GET /rooms/:code/snapshot` | **Public.** Latest tournament document | For the archive page, link previews, and viewers that can't use WebSockets |

**Live connection** (the room service, not REST):

```
wss://live.tenniis.net/rooms/:code              viewers & TV (no auth)
wss://live.tenniis.net/rooms/:code?role=host     host & co-hosts (session cookie or short-lived token from POST /rooms/:code/token)
```

Messages reuse today's shapes from `live.js`, so `useViewer` barely changes:

- server → client: `{ tournament, theme, cheers, scoring, clock }`, `{ cheer }`, `{ ended: true }`
- host → server: `{ op: 'replace', data, baseVersion }` (start simple: send the whole document; add small patches later if bandwidth matters), `{ op: 'scoring', match }`, `{ op: 'settings', … }`
- viewer → server: `{ cheer }` (rate-limited per connection and per IP)

### 5.6 Billing

| Method & path | Purpose | Notes |
|---|---|---|
| `GET /billing/products` | Prices to show (from your `products` table, with amounts fetched from Stripe and cached) | |
| `POST /billing/checkout/pass` `{ tournamentId }` | Creates a Stripe Checkout Session (one-time payment) → `{ url }` | The tournament must be saved first. Metadata: `user_id`, `tournament_id`, `product_id` |
| `POST /billing/checkout/extend` `{ tournamentId }` | Same, for a 30-day extension | Allowed while the pass is active or within the code-hold grace period |
| `POST /billing/checkout/club` `{ interval: 'month'\|'year', clubName }` | Checkout Session in subscription mode → `{ url }` | |
| `POST /billing/confirm` `{ sessionId }` | Optional faster activation from the success page | Server retrieves the session from Stripe and runs the same fulfillment as the webhook (§6.2) |
| `POST /billing/portal` | Stripe Customer Portal session → `{ url }` | Cards, invoices, cancel, switch monthly/yearly |
| `GET /billing/history` | Their passes and subscription | |
| `POST /webhooks/stripe` | **Stripe only.** Verifies signature, records event, grants/revokes | See §6 |

### 5.7 Themes & uploads (paid)

| Method & path | Purpose |
|---|---|
| `POST /uploads` `{ kind, mime, bytes }` | Returns a pre-signed upload URL + asset id (limit size, e.g. 2 MB; PNG/JPEG/SVG sanitized or rasterized) |
| `GET/POST/PATCH/DELETE /themes` | Custom themes (vars validated against the allowed list) |

### 5.8 Utility

| Method & path | Purpose |
|---|---|
| `GET /turn-credentials` | Short-lived TURN credentials for P2P rooms (see §8) |
| `GET /health` | Uptime checks |

### 5.9 Club (later phase)

| Method & path | Purpose |
|---|---|
| `GET/PATCH /clubs/:id` | Name, slug, logo, default theme |
| `GET/POST/DELETE /clubs/:id/members` | Staff accounts |
| `GET /c/:slug` | **Public** club page: current and past tournaments |
| `GET/POST /clubs/:id/players` | Saved roster (needs a `club_players` table then) |

---
## 6. Stripe

### 6.1 Setup

- **Products & prices** in Stripe: `Tournament pass (30 days)` (one-time), `Extension (30 days)` (one-time), `Club` (recurring, monthly + yearly). Put the price IDs in your `products` table; the app never hard-codes amounts.
- **Stripe Checkout** (hosted payment page) for all purchases: no card forms to build, Apple/Google Pay included, handles 3-D Secure.
- **Customer Portal** for subscription management (cancel, change card, invoices, monthly ↔ yearly).
- **Stripe Tax** if you'll sell outside your own state/country; turn on before launch rather than after.
- Use **test mode** throughout development; the Stripe CLI (`stripe listen --forward-to …/webhooks/stripe`) sends real webhook events to your local server.

### 6.2 Why only the webhook grants paid features

After checkout, Stripe sends the customer's **browser** to your success page (e.g. `tenniis.net/billing/success?session_id=cs_123`). That page must not unlock anything, because:

1. **Anyone can visit it.** If loading that URL activated a pass, someone could type it in or share it without paying.
2. **The browser may never get there.** People close the tab, lose signal at the venue, or their phone dies right after paying. The card is charged; if the success page were what activated the pass, it never happens and you get a support ticket (or a chargeback).
3. **"Paid" isn't always immediate.** With some payment methods (bank debits), checkout completes before the money is confirmed, yet the browser is redirected either way.

A **webhook** is different: Stripe's servers call your server directly (`POST /webhooks/stripe`, e.g. `checkout.session.completed`). Each call is **signed** with a secret only you and Stripe share, so your server can prove it came from Stripe. It doesn't depend on the customer's browser, and if your server is down or returns an error, **Stripe retries for days**.

So the roles are:

| | Grants the pass? | Job |
|---|---|---|
| Webhook (server ← Stripe) | **Yes** | Verify, record, activate |
| Success page (browser) | No | Show "Confirming your payment…", poll the API until the pass appears (usually 1–2 s), then "Your room is live until Jan 6" |

**What the handler must deal with:**

- **Duplicates:** the same event can arrive more than once. Record each event id in `stripe_events` first and skip ids already seen; otherwise a retry could add a second 30 days.
- **Order:** events can arrive out of order (a subscription "updated" before "created"). For subscriptions, fetch the current object from Stripe rather than trusting event order.
- **Speed:** return `2xx` quickly; a slow handler looks like a failure and gets retried.

**Allowed shortcut (server-side confirmation):** the real rule is *only the server, after checking with Stripe, grants anything*. Stripe's own guidance allows also fulfilling when the customer lands on the success page, as long as the server does it: the page sends the `session_id` to `POST /billing/confirm`, the API **retrieves the session from Stripe**, checks `payment_status === 'paid'`, and runs the **same** activation function the webhook uses. Whichever arrives first activates the pass; the duplicate check makes the second a no-op. The webhook is still required, because it covers everyone whose browser never comes back.

```js
// One activation function, safe to call any number of times
async function fulfillCheckout(sessionId) {
  const s = await stripe.checkout.sessions.retrieve(sessionId)   // ask Stripe, never trust the client
  if (s.payment_status !== 'paid') return
  await db.tx(async (q) => {
    const done = await q.oneOrNone(
      'select 1 from tournament_passes where stripe_checkout_session_id = $1', [s.id])
    if (done) return                                              // already activated
    await q.none('insert into tournament_passes (...) values (...)', [/* from s.metadata */])
  })
}
// Called from: POST /webhooks/stripe (checkout.session.completed)
//         and: POST /billing/confirm?session_id=…  (optional, faster)
```

The `unique` constraint on `tournament_passes.stripe_checkout_session_id` (§4.5) is the database-level backstop: even two simultaneous calls can't create two passes.

### 6.3 Buying a tournament pass

```
Client                         API                                    Stripe
  │ POST /billing/checkout/pass │                                       │
  │ ───────────────────────────►│ ensure stripe customer for user        │
  │                             │ create Checkout Session (mode=payment, │
  │                             │  client_reference_id=user_id,          │
  │                             │  metadata{tournament_id, product_id})  │
  │◄─────────── { url } ────────│ ─────────────────────────────────────► │
  │  redirect to Stripe ────────────────────────────────────────────────►│
  │                             │◄── webhook checkout.session.completed ─│
  │                             │ verify signature; skip if event seen   │
  │                             │ insert tournament_passes(active,       │
  │                             │   starts=now, expires=now+30d)         │
  │◄── redirect success_url ────────────────────────────────────────────│
  │ GET /tournaments/:id (poll until pass shows, a second or two)        │
```

- The **success page polls** (or calls `POST /billing/confirm`, §6.2); the browser never grants anything itself.
- **Extension:** same flow; `expires_at = max(now, current expires_at) + 30 days`, and the live room's expiry alarm moves with it.
- Use an **idempotency key** when creating sessions (e.g. `pass:<tournament>:<user>:<minute>`) so double-clicks don't create two.

### 6.4 Club subscription

- Checkout with `mode=subscription`. On `checkout.session.completed`: create the club (if new) and the `subscriptions` row, set `users.plan = 'club'`.
- Keep the row in sync from `customer.subscription.created / updated / deleted` (status, `current_period_end`, `cancel_at_period_end`). Treat `active`, `trialing`, and `past_due` as entitled; `canceled`/`unpaid` as not.
- `invoice.payment_failed`: email the owner (Stripe can do this for you through its dunning settings).
- Consider a **14-day trial** on Club, and/or a coupon that credits a previous tournament pass toward the first month.

### 6.5 Webhooks to handle

| Event | Action |
|---|---|
| `checkout.session.completed` | Pass/extension: create or extend the pass. Subscription: create the subscription + club |
| `checkout.session.async_payment_succeeded` / `…failed` | Only if you enable delayed payment methods (bank debits); otherwise skip |
| `customer.subscription.created/updated/deleted` | Mirror status and period end; recompute `users.plan` |
| `invoice.paid` / `invoice.payment_failed` | Logging; notify on failure |
| `charge.refunded` | Mark the pass `refunded`; end the hosted room (or let it run out, your policy) |
| `charge.dispute.created` | Flag the account for review |

Webhook handler rules: verify the signature with the raw request body; insert into `stripe_events` first and skip if the id already exists (Stripe retries); do the work in a transaction; return `2xx` quickly. Pass and extension fulfillment go through `fulfillCheckout` (§6.2).

---

## 7. Custom room codes

- **Format:** 4–12 characters, letters and digits only, case-insensitive, stored uppercase. Keep today's no-confusion rule for random codes (no `0/O`, `1/I`); allow them in custom codes but compare in a normalized form (`O→0`, `I→1`) so `CLUB0PEN` and `CLUBOPEN` can't both exist.
- **Blocked:** a `reserved_codes` list (ADMIN, SUPPORT, TENNIS, TENNIIS, TEST, offensive words).
- **Collisions with free P2P rooms:** free rooms keep random 6-character codes in the PeerJS namespace. Viewers' join flow checks `GET /rooms/:code` first; a hosted room wins. To avoid a free host ever picking a code that's already a hosted room, the client can call the same endpoint before going live (cheap) and pick another random code if taken.
- **Release:** an ended room keeps its code for `hold_until` (e.g. 14 days after expiry) so the owner can extend; then `status = 'released'` and the code is free again. Club tournaments could keep their codes as long as the subscription is active.

---

## 8. Security & abuse

- **Validate everything server-side with the same functions as the client.** Move `isTournament` and its helpers (`src/lib/bracket.js`, `groups.js`, `courts.js`) into a shared package used by the API and the room service. Add a size limit (e.g. 256 KB per document).
- **Authorization on every tournament route:** owner, club member with the right role, or co-host. Viewers only ever get the public snapshot.
- **TURN credentials:** the Metered credentials URL is currently baked into the built site, so anyone can read it and use your relay quota. Once you have an API, serve **short-lived** TURN credentials from `GET /turn-credentials` (Metered supports creating expiring credentials via its API), rate-limited per IP; optionally require a free account for relay use if abuse shows up.
- **Rate limits:** magic links, checkout creation, room code checks, cheers (server-side in hosted rooms), WebSocket connections per IP.
- **Uploads:** size and type limits; serve from a separate domain/bucket; sanitize SVG or convert to PNG.
- **Custom themes:** only whitelisted CSS variables with color values; emoji from an allowed set or validated as a single emoji grapheme.
- **Privacy:** player names are personal data. Offer account deletion and export; set a retention period for archived public rooms (or let owners unpublish).
- **Backups:** daily database backups with point-in-time recovery (most hosted Postgres/D1 offer it).

---

## 9. Client changes (this repo)

| Area | Change |
|---|---|
| `src/lib/live.js` | Add a `hosted` transport (WebSocket) next to WebRTC and the same-browser channel; `useViewer` asks `GET /rooms/:code` first |
| `src/lib/storage.js` | Becomes a cache; add a sync layer (`baseVersion`, retry when back online, conflict prompt) for signed-in users |
| New `src/lib/api.js` | Small fetch wrapper (cookies, error codes, retry) |
| New `src/lib/entitlements.js` | Reads entitlements from `/me` and `/tournaments/:id`; components ask `can('customCode')` |
| UI | Sign in, account menu, "My tournaments" list, upgrade prompts at the point of need ("Keep this room live for 30 days"), billing page, custom code field in Go live, theme editor |
| Config | `VITE_API_URL`; the TURN URL moves server-side |
| Shared code | Extract validators into a package the backend imports (npm workspace or a `shared/` folder) |

Keep the no-account path exactly as it is today; accounts should feel like an add-on, not a gate.

---

## 10. Build plan (iterative)

Each phase ships on its own and leaves the app working.

### Phase 0 — Groundwork (no backend yet)
- Extract validation into `shared/`.
- Put a transport interface in `live.js` (it's nearly there).
- Decide on the stack (§2.3, compared in §2.5) and set up environments: `dev` (local + Stripe test mode), `staging`, `prod`.

### Phase 1 — Accounts & saved tournaments (free tier)
- Tables: `users`, `sessions`, `login_tokens`, `tournaments`, `tournament_versions`.
- Endpoints: auth, `/me`, tournaments CRUD.
- Client: sign in, My tournaments, import from localStorage, sync with version checks.
- Also: `GET /turn-credentials` (fixes the exposed relay key).
- **Done when:** a user can sign in on two devices and see the same tournaments; the no-account flow is unchanged.

### Phase 2 — Hosted rooms + tournament pass (the paid core)
- Tables: `products`, `tournament_passes`, `stripe_events`, `rooms`, `reserved_codes`.
- Room service (Durable Object / Realtime channel) with snapshots, expiry alarm, server-side cheer limits.
- Stripe Checkout for pass + extension; webhook handler.
- Custom room codes.
- Client: `hosted` transport, Go live with a custom code, "Live until Jan 6 · Extend", room keeps running when the host closes the laptop.
- **Done when:** a paid room stays live with the host offline, a TV and phones follow it, and it ends and archives on schedule.

### Phase 3 — Customization & helpers
- Tables: `assets`, `custom_themes`, `tournament_members`, `tournament_invites`.
- Theme editor (colors, logo, emoji tray), sponsor logos on TV/PDF, co-hosts/scorers.
- **Done when:** a second phone can enter results in a hosted room; a custom theme shows on viewers and the TV.

### Phase 4 — Club tier
- Tables: `clubs`, `club_members`, `subscriptions`.
- Subscription checkout, Customer Portal, plan-based limits, club default theme, staff accounts, club page.
- **Done when:** a club can run several hosted tournaments without buying passes, and cancelling falls back gracefully.

### Phase 5 — Nice-to-haves
Player roster, stats/history, notifications, embed widget, results export, archive pages with SEO, admin dashboard (refunds, abuse).

---

## 11. Decide now vs. later

**Decide now** (expensive to change):

- Server is the source of truth for hosted rooms; P2P stays for free rooms.
- Entitlements computed from passes and subscriptions; tiers are just bundles.
- Webhook-only granting; `stripe_events` idempotency.
- Tournament stored as one versioned `jsonb` document validated by shared code.
- Room code format and normalization rules.
- Clubs as organizations (even if each has one member at first).

**Decide later** (cheap to change):

- Prices, trial length, save limits, the exact 30-day/extension rules (all live in data/config).
- Which extra perks go in which tier.
- Patch-based sync vs. whole-document sync (start whole-document).
- Stats tables, notifications, rosters.
- Email provider, analytics, admin tools.

---

## 12. Open product questions

1. **What happens at expiry?** Read-only archive forever, or removed after some time? (Affects storage cost and privacy.)
2. **Refunds:** full refund if the tournament hasn't gone live yet? None after?
3. **Club limits:** unlimited saved tournaments, but how many *hosted rooms live at once*? (Live rooms cost more than saved ones; a cap like 10 concurrent keeps costs predictable.)
4. **Can a free account host a paid tournament someone else bought?** (e.g. a club buys, a volunteer runs it.) Co-hosts cover most of this.
5. **Do viewers ever need accounts?** (Only for player notifications or following across tournaments; otherwise keep viewing anonymous.)
6. **Pricing anchors:** a pass should feel cheap next to court fees; Club monthly ≈ 2–3 passes is a common shape.

---

## 13. Engineering review: points to settle

1. **Stack:** Option A (all Cloudflare), B (all Supabase) or C (Supabase + Durable Objects for rooms)? See §2.3 and §2.5.
2. **Auth:** build magic-link sessions ourselves, or use a provider (Supabase Auth, Clerk)?
3. **Database:** D1 (SQLite) or Postgres? The schema in §4 uses Postgres types (`jsonb`, `citext`); D1 would need small adjustments (JSON as `text`, case-insensitive collation for codes and emails).
4. **Sync model:** start with whole-document replace + `baseVersion` conflict check (§5.3); agree on how the client resolves a `409` (reload, or merge results by match id).
5. **Room service contract:** confirm the WebSocket message shapes in §5.5 match what `src/lib/live.js` sends today, so the `hosted` transport is a drop-in.
6. **Shared validation:** where the shared `isTournament` package lives (monorepo `shared/` vs. published package) and how the API and room service import it.
7. **Stripe:** webhook-only granting plus optional `POST /billing/confirm` (§6.2); one `fulfillCheckout` function; test plan with the Stripe CLI; which events we handle at launch (§6.5).
8. **TURN credentials:** move the Metered URL server-side with short-lived credentials (§8) — can ship before everything else.
9. **Environments & ops:** dev / staging / prod, secrets management, backups, logging and alerting for webhooks and rooms.
10. **Load assumptions:** expected tournaments per weekend and viewers per room, to size connection limits and cost (§2.5).

---

## Sources

Pricing and limits referenced in §2.5, checked December 2026:

- [Cloudflare Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
- [Cloudflare Durable Objects FAQ (hibernation and duration charges)](https://developers.cloudflare.com/durable-objects/reference/faq)
- [Supabase Realtime pricing](https://supabase.com/docs/guides/realtime/pricing)
- [Supabase Realtime quotas](https://supabase.com/docs/guides/realtime/quotas)
- [Ably vs Pusher pricing comparison](https://ably.com/compare/ably-vs-pusher/pricing)
- [Pusher vs Ably free tiers](https://solodevstack.com/blog/pusher-vs-ably-solo-developers)
- [Cloud Firestore billing](https://firebase.google.com/docs/firestore/pricing)

Stripe behavior referenced in §6 (webhook signatures, retries, fulfillment): Stripe's documentation on webhooks and on fulfilling Checkout orders.

---

*This plan is technical guidance, not legal or tax advice. Check sales-tax/VAT obligations for digital goods where you'll sell, and have a privacy policy and terms of service in place before taking payments.*
