# Handoff — signage-os

Written 2026-12-12, at the end of a long run of sessions, because the Claude
account this work happened on is being closed and the next assistant starts
with no memory of any of it. Everything an assistant was carrying in its head
is written down here.

Read `CLAUDE.md` first — it is short and it is the working agreement. This file
is the background: what the product is, what state it is in, what was decided
and why, and what is still open.

Nothing here is a secret. Where a credential matters, the file that holds it is
named, never its contents.

---

## 1. What this is

**BlueStar DigiTech** sells digital signage: TVs in malls, cafés, clinics and
shops around Hyderabad, with the screens supplied and installed as a physical
product. **signage-os** is the software behind that business — the CMS the
screens are driven from and the licences are billed through.

The shape of the business matters more than the code, because it explains most
of the design decisions:

- **The customer buys a screen, not a SaaS seat.** The licence is tied to
  physical signage the company installs. This is why Razorpay stays in the
  phone app rather than being pushed to a web-only flow, and why billing is
  built around a sale date rather than a trial funnel.
- **There are two kinds of screen**: the company's own estate, and screens that
  belong to a client. `src/lib/adminOwnership.ts` is what tells them apart, and
  several pages count them differently on purpose.
- **A screen that stops playing is a visible failure in a customer's shop.** The
  whole system leans toward "keep playing whatever you have" over "be correct and
  blank". TVs keep playing when a licence lapses; only the dashboard gets locked.
- **Clients are not technical.** A café owner uploads a poster from their phone.
  Features are judged by whether that person can use them without being taught.

### Who uses it

| Role | What they do |
|---|---|
| `super_admin` / `admin` | BlueStar staff. Onboard clients, issue and price licences, manage every screen, see everything. |
| `client` | A business that owns screens. Uploads media, builds playlists, schedules, pays renewals. |
| TV player | The device itself. Pairs with a code, pulls a playlist, plays it in a loop, reports a heartbeat. |

---

## 2. The surfaces

Five things can show this product. Knowing which is which saves a lot of
confusion, because three of them are "the Android app" in casual speech.

| Directory | What it is | Notes |
|---|---|---|
| `src/` | The React dashboard — admin **and** client portals in one app | The main thing. Vite + React 19 + TS + Tailwind 4, HashRouter. |
| `server/` | Express API in front of PocketBase | Separate deploy, separate origin. |
| `tv-signage-player/` | Native **Kotlin** Android TV player | The user calls this "the TV app". This is what runs on the screens. |
| `android/` | **Capacitor** wrapper of `src/` — the phone app | "BlueStar DigiTech" on the Play Store. Phones/tablets only, no TV launcher entry. |
| `marketing-site/` | The public website, its own Vite app and its own image | bluestardigitech.com |
| `tizen/` | Samsung TV web player | **Stale and broken** since 2026-07-31. Calls a removed endpoint and reads collections now locked to admin. Do not assume it works. |
| `src/pages/display/` | Browser-based display client | A screen you can run in a tab. |

An Expo app once lived in `app/`; it was deleted on 2026-10-02 at the user's
request. Don't resurrect references to it.

---

## 3. Architecture

```
React dashboard (src/)            Kotlin TV player        Phone app (android/)
  cms.bluestardigitech.com        on each screen          Capacitor over src/
            │                           │                        │
            └───────────────┬───────────┴────────────────────────┘
                            ▼
              Express API — api.bluestardigitech.com
              auth (JWT), billing (Razorpay), pairing,
              scheduling, uploads, audit, email
                            │
                            ▼
                 PocketBase (SQLite + files)
                 + Redis (cache, locks, live heartbeat)
                 + Cloudflare R2 (media objects)
```

### Deployment

Three Docker services in `docker-compose.yml`, built by **Coolify from the
`main` branch**:

- **`api`** → `api.bluestardigitech.com` (`server/Dockerfile`)
- **`cms`** → `cms.bluestardigitech.com` (root `Dockerfile`, static nginx)
- **`website`** → `bluestardigitech.com` (`marketing-site/`)

**Pushing `main` deploys.** There is no staging environment. This is the single
most important operational fact in the repo.

Note how the dashboard reaches the API: `VITE_NODE_SERVER_URL` is a **build
arg**, inlined by Vite at build time. Changing which API the dashboard talks to
requires a rebuild, not a restart.

### Data

PocketBase collections: `users`, `organizations`, `screens`, `playlists`,
`media_items`, `licenses`, `payments`, `invoices`, `screen_logs`,
`screen_groups`, `support_tickets`, `audit_logs`, and others added since.

**`pb_schema.json` is a stale dump — do not trust it as the source of truth.**
The real schema and access rules are applied at boot by
`setupDatabaseAndSMTP()` in `server/db.ts`. If a field or rule needs to exist,
it gets added there, and it only takes effect **when the API redeploys**.

---

## 4. How the work has been done

These are conventions the user has settled on over many sessions. They are in
`CLAUDE.md` too, in short form.

- **Commit directly on `main`.** No feature branches, no PRs.
- **Pushing deploys — always confirm before `git push`.**
- **This machine's git user (`Mr-0-CAT`) cannot push** to the remote. The user
  pushes from their own terminal. Commit locally and tell them.
- **Commit messages are prose, not changelogs.** The house style explains *why*
  a change exists and what was wrong before, in full sentences. Read the last
  twenty commits before writing one; they are the spec for the style.
- **Code comments explain the reasoning, not the mechanics.** The codebase is
  full of comments that say why something is the way it is — several of them
  record a bug that was fixed and would otherwise be reintroduced. Match that.
- **Verify, don't claim.** See §7. This was learned the hard way.

---

## 5. Where we left off

Everything below is committed and pushed. Working tree clean as of 2026-12-12.

### 5a. The PDF feature — the big recent piece, and NOT fully verified

**What the user asked for:** media currently takes images and video; could it
take PDFs and PowerPoint, convert them to images, and play them as playlist
slides? And would the TV app need rebuilding?

**What was decided, with the user:** PDF now, PPT later. Keep the document in
the library with a "PDF" badge rather than silently exploding it into images.

**The answer on the TV app — no rebuild needed, and this is structural.**
`SignageViewModel.kt:242` filters playlist assets to image/video and silently
drops anything else. So if the conversion happens before the playlist reaches
the TV, the player only ever sees images. An unconverted file cannot break a
screen. This constraint drove the whole design.

**How it works:**
- PDF pages are rasterised **in the browser at upload time** using `pdfjs-dist`
  (`src/lib/pdfPages.ts`), lazily imported so ~1.7MB of pdf.js stays out of the
  main bundle.
- One PDF becomes **one `'document'` media record** holding the original file,
  plus **one `'image'` record per page**. The document carries `pageIds` in page
  order; each page carries `documentId` and `pageNumber`.
- The library lists documents and **hides** their pages
  (`withoutDocumentPages()` in `src/lib/mediaStore.ts`).
- Adding a document to a playlist expands it to one slide per page
  (`playableIds()`), defaulting to **Fit to Screen**, because cropping a
  portrait page to a landscape TV cuts off the heading and the total.
- Rendering bounds the **longest side** to 1920px. Scaling by width gave A4
  portrait 1920×2717 — five megapixels, and six seconds to JPEG-encode one page.
- Capped at **50 pages** and **60MB**.

**Three real bugs were found and fixed during the work** — worth knowing because
they show where this feature is fragile:

1. `media_items.type` is a PocketBase **select**, not free text. `'document'`
   was not in its allowed values, so every PDF upload would have uploaded all
   its pages and then had the final document write refused — orphaned pages,
   no deck. Fixed in `server/db.ts`; a select needs its values extended, adding
   columns is not enough.
2. `finishDirectUpload` capped PDFs at the 20MB **image** limit while the
   uploader offered 60MB. That is the path a browser takes whenever object
   storage is configured.
3. `pageIds` is client-supplied and becomes playlist slides, so unverified it
   would let a client play **another client's media**. The server now keeps
   only ids the uploader owns (`ownedPageIds()` in
   `server/controllers/media_items.ts`).

**⚠️ What is still unverified — the most important open item in this file.**
The front half was tested in a browser with `fetch` stubbed. The server half
has only ever been typechecked. Specifically, these have never run:

- the four new `media_items` columns actually being created at boot
- the `pageIds` ownership filter executing against PocketBase
- `pageIds` surviving a round trip through a PocketBase `json` field
- a real PDF reaching a real TV as slides

A single real PDF upload against the deployed API exercises all four. Do that
before telling anyone the feature works.

Also unmeasured: conversion speed on real hardware. Local timings are
meaningless — a blank canvas of the same size took ~4s to encode in the preview
pane, so the floor there is a software JPEG encoder, not the code. A cheap phone
converting a 50-page deck is the realistic risk, and nobody has tried it.

### 5b. The `.mjs` incident — read this before debugging any asset

The first real PDF upload failed with *"Setting up fake worker failed: Failed to
fetch dynamically imported module"*. Two separate causes, stacked:

1. **nginx has no MIME entry for `.mjs`.** It served the pdf.js worker as
   `application/octet-stream` with a perfectly good 200, and browsers reject a
   module script on its Content-Type alone. The dashboard image had no nginx
   config at all, so there was nowhere to say otherwise. `nginx.conf` now exists
   essentially for that one line.
2. **Fixing the server did not fix the browser.** The file was unchanged, so its
   content hash was unchanged, so the URL was unchanged — and on reload the
   browser revalidates with the same ETag, nginx answers **304 with no
   Content-Type**, and the stored `application/octet-stream` survives. An
   infinite loop inside every browser that had loaded the broken version,
   including clients'. Fixed by appending `?v=2` to the worker URL: a different
   cache key misses the poisoned entry.

`/assets/` is now served `immutable`, which is what should have been true all
along, so this cannot recur for future builds.

### 5c. Business Overview

A new admin page, `src/components/overview/BusinessOverview.tsx` with
`src/lib/overviewMetrics.ts` — the whole network on one screen, explicitly built
to be shown to a client. Stat tiles, an India map of screen locations, a daily
activity chart, a media-mix donut, a client roster.

It was built and then refined over several rounds of the user pointing at
spacing and proportion problems. The last one: its root had no padding at all
while every sibling view brings `p-4 sm:p-6`, so it sat flush against the
sidebar. Padding belongs on the **view**, not on `<main>` — `<main>` is shared
and each view pads itself.

Charts in this repo follow the `dataviz` skill: 2px surface gap between fills,
no borders around marks, no dual axes, categorical colours assigned in fixed
order.

### 5d. TV player — the signing problem

**The latest TV app is 1.12** (`versionCode 13`),
`release/Bluestar-TV-Player-1.12.apk`, built 2026-11-12.

**It is a debug build.** Byte-identical to `app-debug.apk` — renamed, not built
as a release. 1.10 and 1.11 are the same. `apksigner` reports all three as
`CN=Android Debug`.

The cause is visible in `tv-signage-player/app/build.gradle.kts`: the release
signing config points at `my-upload-key.jks`, **which does not exist**. So
`assembleRelease` cannot run and debug builds got shipped instead. (The phone
app does this properly, signed `CN=BlueStar DigiTech` from
`android/bluestar-upload.jks`.)

Two consequences:

- Debug builds are `debuggable=true`. Anyone who can reach a TV over ADB — and
  ADB gets enabled on these TVs precisely to sideload the app — can attach a
  debugger and read whatever the player stores, including its pairing token.
- **The whole fleet's upgrade path depends on `~/.android/debug.keystore`**, a
  machine-local file that is not in the repo. Lose it and no future build can
  upgrade any installed TV; every screen needs a physical uninstall, reinstall
  and re-pair. It is valid until 2054 and all shipped versions share it, so
  nothing is on fire — but it is one file in one home directory.

**The trap in fixing it:** switching to a proper release key means installed TVs
cannot upgrade to it. Signature mismatch, uninstall and reinstall on every
screen already in the field. The cost grows with every screen installed, so the
cheapest moment to do it is always now.

Immediate zero-risk action nobody has taken yet: back up that debug keystore.

---

## 6. Open items

Roughly in order of how much they would hurt.

### Security

1. **Rotate the secrets in `.env`.** The file is **tracked in git and pushed**,
   and contains `JWT_SECRET`, `PB_ADMIN_PASSWORD` and the SMTP password. The
   user has said more than once to leave it; it is recorded here because an
   assistant should know, not to reopen the argument. Rotating `JWT_SECRET`
   signs everyone out, which is the reason it keeps being deferred.
2. **TV player release signing** — §5d.
3. **Sentry DSNs were never created.** Error reporting is wired up
   (`server/errorReporting.ts`, `src/lib/errorReporting.ts`) and stays off until
   a DSN is set. When it is turned on: no cookies, no headers, no HTTP bodies,
   no query-string secrets, no IP addresses, no user emails — account id only.

### Correctness

4. **Verify the PDF feature end to end** — §5a. Highest-value next action.
5. **PPT support.** Deferred by the user's choice. It is a different order of
   problem: LibreOffice headless on the API host (hundreds of MB, real CPU per
   file, an untrusted Office parser) or a paid API that sends client decks
   off-premises. Picking a `.pptx` currently says to export it as PDF.
6. **A "replace pages" flow for PDFs.** Revising a deck today means uploading a
   new one, deleting the old, and fixing every playlist by hand. This is the gap
   users will hit first.
7. **Move PDF conversion server-side, eventually.** It is where the established
   products (ScreenCloud, Yodeck, OptiSigns) do it, and it removes both the
   cheap-phone memory limit and the 50-page cap.
8. **`tizen/` is broken.** Either fix or remove it; right now it is a trap.
9. **Reconnect storm.** From the 2026-10-04 load test: 2,000 TVs reconnecting in
   the same second leaves the slowest 5% waiting ~14s. TV-side reconnect jitter
   would fix it.
10. **Single-instance state.** Cron and rate-limit state are per-process, so the
    API cannot be scaled horizontally as-is.

### Product

11. **TV player 1.12 is unproven on the user's Philips TVs.**
12. **India map boundaries** on Business Overview still want the user's eye.
13. **R8/minify** is off for the TV player (`isMinifyEnabled = false`).
14. **Custom domains** — deferred 2026-10-22; white-label branding is enough for
    now. The agreed design, if picked up, is in §8.
15. Phone app 1.0.13 artifacts predate the session-expiry fix. Play Store
    Production is blocked until a closed test (12 testers × 14 days).

---

## 7. How to verify things here

The user's trust was lost and rebuilt on this point. Twice in recent sessions an
assistant reported work as done when it had never been run, and both times the
very next real attempt failed immediately. The lesson is not "be more careful" —
it is that **typechecking proves nothing about a server path, and a browser test
with `fetch` stubbed proves nothing about the server.**

What works here:

- **Dev server:** `.claude/launch.json` has five configs. `signage-os-ui-offline`
  (port 5174) points the app at a dead port so nothing hits production — the
  right choice for UI work. `signage-os-ui-local-backend` (5175) points at a
  local API on 5099.
- **Seeing a dashboard page without a backend:** set `signageos_token`,
  `signageos_user_email` and `signageos_user_role=admin` in `localStorage`, plus
  `signageos_screens` / `signageos_playlists` / `signageos_organizations`, then
  navigate to the hash route. Screens need `assignedToUserEmail` to count as
  deployed (`isDeployed()` in `src/lib/overviewMetrics.ts`). Media is held in
  memory, not localStorage, so it cannot be seeded that way.
- **Measure layout, don't eyeball it.** `getBoundingClientRect` through the
  browser tools gives real numbers; several "it looks fine" claims turned out to
  be 4.7px when the spec said 2px.
- **Static serving:** `docker run --rm -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" nginx:alpine nginx -t`
  validates the config, and mounting `dist/` into the same image serves the real
  build so content types can be checked with `curl`.
- **A full local e2e harness** has been built before and worked well: throwaway
  PocketBase + Redis + the server under `env -i`, a Python SMTP sink on 2525,
  and the `signage-os-ui-local-backend` launch config. Past runs covered 112
  checks across users, licences, payments, pairing, heartbeats, grace/pause and
  deletion.
- **TV app:** a `TV_1080p` AVD works. Disable the emulator's mobile data or
  `10.0.2.2` becomes unreachable; the TV needs the `SYSTEM_ALERT_WINDOW` appop.
- **Phone app:** `JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`
  (system Java is too old). To hit a local HTTP API, set
  `VITE_NODE_SERVER_URL=http://10.0.2.2:5099`, `NODE_ENV=development npx cap sync android`,
  and set `androidScheme` to `http` in the synced `capacitor.config.json` —
  otherwise the service worker blocks mixed content. Drive the WebView over CDP;
  `adb screencap` goes stale.
- **Always grep a built app bundle for the API host before handing out an APK.**
  The tracked `.env` has silently poisoned builds before.

---

## 8. Decisions already made — don't reopen these

Each of these was settled with the user. Re-proposing them wastes their time.

- **Work on `main`, commit directly, confirm before pushing.**
- **Keep `ScreenSizeExperiment.kt`** in the TV app (it deliberately blurs and
  stretches on screens over 55"). The user knows; they will revisit. Don't
  remove it unasked.
- **Convert documents to images; do not ship a PDF renderer to the TV.**
  Android's built-in `PdfRenderer` would make a player easy (`minSdk 24` covers
  it), but it would mean an APK rollout to every screen, per-page durations
  would have to be reinvented, pdf.js would still be needed in the dashboard for
  preview, and failures would move from the uploader's browser to a customer's
  wall. The original PDF is kept alongside the pages, so adding a player later
  is an addition, not a rewrite.
- **PDF conversion happens at upload, not at playlist-add.** The user suggested
  the latter; at upload the file is already in the browser that has it, and a
  playlist edit can't fail on a file that uploaded fine weeks ago.
- **Screen orientation in the dashboard is a reference only** while adding a
  screen — the TV does not obey it.
- **Razorpay stays in the phone app** (the licence is tied to physical signage).
- **Custom domains deferred** (2026-10-22). Agreed design when picked up:
  Settings → Custom domains → enter domain → show and check the DNS record →
  server calls the Coolify API (admin pastes a token in Integrations) to add it
  to the cms service and redeploy → API CORS reads allowed origins from that
  list instead of the env var. Google OAuth origins still by hand.
  `organizations.customDomain` and `/public/tenant-branding` already exist.
- **TVs always keep playing**, even when a licence lapses. The dashboard gets a
  7-day grace period, then pauses (402 `license_paused`, billing/support/profile
  only).
- **No licence at all = paused** (reason `no_license`).
- **Tizen group playlists deferred.**
- **Audit entries must never record** passwords, temporary passwords, reset
  links or tokens.

---

## 9. Traps

Things that have each cost a session to discover.

- **`pb_schema.json` is stale.** Real schema and rules live in `server/db.ts`.
- **Server create paths use explicit field allowlists.** Add a field to a
  collection and it will be silently dropped on write unless you also add it to
  the allowlist — in `server/controllers/media_items.ts` there are **three**
  create paths (PocketBase-local, R2, and `finishDirectUpload`), and all three
  need it. Bug #2 in §5a was exactly this, half-done.
- **A PocketBase `select` field rejects unknown values.** Extending one means
  editing the values list in `server/db.ts`, not just adding a column.
- **PDF pages are vector at 72 points per inch.** A4 is 595pt wide, so rendering
  must scale *up*. A `Math.min(1, …)` clamp looks sensible and produces a blurry
  595px page on a 4K TV.
- **Recharts `paddingAngle` plus a `stroke` double-count the gap.** The dataviz
  spec wants exactly 2px; use one or the other.
- **Media is memory-only on the client** (`memoryMedia` in
  `src/lib/mediaStore.ts`), and `syncCollection` clears it on mount. This makes
  media very awkward to seed for tests.
- **`generatePocketBaseId()`** must produce 15 lowercase alphanumerics; the
  server validates preset ids against `/^[a-z0-9]{15}$/`.
- **The dashboard is HashRouter.** Every route lives after a `#`, which is why
  nginx needs no SPA fallback — and the root `netlify.toml` *does* have a
  catch-all, so a missing asset there returns the homepage instead of a 404.
- **Don't add a `try_files … /index.html` catch-all to `nginx.conf`.** It would
  have turned the `.mjs` incident into an import failing on a page of HTML,
  which says nothing about the cause.
- **Counting media**: anything that counts files must use
  `withoutDocumentPages()` or a 12-page PDF shows up as 12 files. Stored bytes
  deliberately count every page, because that is what is actually in the bucket.

---

## 10. Reference

- **Repo:** `ManveTech/signage-os`, branch `main`.
- **Hosts:** `cms.bluestardigitech.com` (dashboard), `api.bluestardigitech.com`
  (API), `bluestardigitech.com` (website).
- **Deploy:** Coolify, builds from `main`. No staging.
- **Keystores:** `android/bluestar-upload.jks` (phone, git-ignored, real);
  `~/.android/debug.keystore` (what the whole TV fleet is actually signed with —
  back it up); `tv-signage-player/my-upload-key.jks` (referenced by the build,
  does not exist).
- **Artifacts:** `release/` — `Bluestar-TV-Player-*.apk` (TV),
  `BlueStar-DigiTech-*.apk|aab` (phone). Git-ignored.
- **Older docs:** `documentation/` and the root `*_SUMMARY.md` / `*_GUIDE.md`
  files predate most of this work and are partly stale. Treat the code as truth.

---

## Session log

Newest first. One entry per session, written at wrap-up (see `CLAUDE.md`, "Laptop ↔ cloud"). No secrets.

### 2026-12-19 · Cloud
- Set up laptop ↔ cloud handover: this Session log, and the routine in `CLAUDE.md`. Nothing else changed.
- On `main` since this file was written (12 Dec): `presenter/`, a 360° demo tablet app (Android wrapper +
  `tablet-ui/`), and its APK in `360 demo app/`.
- Cloud sessions install with every dependency except `tizen` (a GitHub tarball the cloud can't fetch); only
  Samsung packaging needs it. `npm run lint` (tsc) and `npm run build` pass there.
- Cloud sessions can't push to this repo until the Claude GitHub App is installed on the **ManveTech** org.
- The owner says the secrets in the tracked root `.env` were rotated on 18 Dec. Untracking `.env`/`.env.bak` is
  still worth doing: the repo is public.
