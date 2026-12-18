# signage-os

Digital signage CMS for BlueStar DigiTech — TVs installed in shops, cafés and
clinics, driven from a web dashboard, billed by licence.

**New here? Read [HANDOFF.md](HANDOFF.md).** It explains the product, the
history, what is unfinished and the traps. This file is just the working
agreement.

## The surfaces

| Path | What it is |
|---|---|
| `src/` | React dashboard — admin *and* client portals (Vite, React 19, TS, Tailwind 4, HashRouter) |
| `server/` | Express API in front of PocketBase |
| `tv-signage-player/` | Native Kotlin Android TV player — **"the TV app"** |
| `android/` | Capacitor wrapper of `src/` — **the phone app** |
| `marketing-site/` | Public website, its own app and image |
| `tizen/` | Samsung player — **stale and broken**, don't assume it works |

## Workflow

- **Commit directly on `main`.** No branches, no PRs.
- **Pushing `main` deploys to production. Always confirm before `git push`.**
  There is no staging.
- This machine's git user (`Mr-0-CAT`) **cannot push**. Commit locally and tell
  the user; they push from their own terminal.
- Commit messages are **prose explaining why**, not bullet lists of what. Read
  the last twenty commits before writing one — they are the style guide.
- Comments explain reasoning, not mechanics. Many record a bug that would
  otherwise be reintroduced.

## Verify before you claim

This matters here more than anywhere. Work has twice been reported as done when
it had never been run, and both times the next real attempt failed immediately.

- **Typechecking proves nothing about a server path.** Neither does a browser
  test with `fetch` stubbed.
- Say plainly what was and wasn't exercised. "Typechecked, never run against a
  real backend" is a useful sentence.
- Measure layout with `getBoundingClientRect`, don't eyeball it.
- Dev servers come from `.claude/launch.json` — `signage-os-ui-offline` (5174)
  points at a dead port so nothing touches production.

## Traps that have each cost a session

- **`pb_schema.json` is stale.** Real schema and access rules are applied at
  boot in `server/db.ts`, and only take effect when the API redeploys.
- **Create paths use explicit field allowlists.** A new field is silently
  dropped unless added to every one of them — `server/controllers/media_items.ts`
  has three.
- **A PocketBase `select` rejects unknown values.** Extending one means editing
  its values list in `server/db.ts`; adding a column is not enough.
- **Anything that counts media must use `withoutDocumentPages()`**, or one
  12-page PDF counts as 12 files. Byte totals deliberately count every page.
- **Media is memory-only on the client** and `syncCollection` clears it on
  mount, which makes it awkward to seed.
- `generatePocketBaseId()` must yield 15 lowercase alphanumerics.
- The dashboard is **HashRouter**, so nginx needs no SPA fallback — and
  shouldn't have one. A catch-all hides missing assets behind a 200.

## Rules

- Audit entries must never record passwords, temporary passwords, reset links
  or tokens.
- If Sentry is ever enabled: no cookies, headers, bodies, query-string secrets,
  IP addresses or user emails. Account id only.
- The root `.env` is tracked in git and holds real secrets. Don't add to it,
  don't print it, and remember local `vite build` reads it — always grep a built
  app bundle for the API host before handing out an APK.
- Don't remove `ScreenSizeExperiment.kt` from the TV app. The user knows it's
  there and wants it kept for now.

## Decisions already settled

Don't re-propose these; see HANDOFF.md §8 for the reasoning.

- Documents are converted to images — **no PDF renderer on the TV.**
- PDF conversion happens **at upload**, not at playlist-add.
- TVs keep playing when a licence lapses; only the dashboard pauses.
- Razorpay stays in the phone app.
- Custom domains and PPT support are deferred.

## Laptop ↔ cloud: how sessions hand over

The owner works from two places, **never at the same time**: Claude Code on the MacBook, and Claude Code in the cloud
(claude.ai/code or the Claude app; a fresh machine each session, deleted afterwards). GitHub `main` is the source
of truth, and **`HANDOFF.md` is the shared memory**: its **Session log** (at the end) says what happened most recently, and where.

- **Start of a session:** `git pull --ff-only origin main` first. If it fails or the tree is dirty, stop and tell the
  owner; never stash, reset or force. Then read the newest Session log entries and say in 2–3 lines where things stand.
- **When the owner says "wrap up", "switching" or "done for today":** add an entry at the **top** of the Session log
  (date, Laptop or Cloud, what changed, decisions, what's next), and correct any part of `HANDOFF.md` that is no longer true.
  Then list the changed files and ask before committing and pushing. In a cloud session, say plainly that anything
  not pushed is lost when the machine is deleted.
- Cloud sessions can't reach the Mac, phones, TVs, kiosks, keystores or anything on the home network. Builds and
  signing that need them are laptop-only.
