<div align="center">

<img src="public/favicon.svg" width="72" alt="" />

# Graveyard

**Clean up years of saved bookmarks, one stone at a time.**

A private, local-first app plus a Chrome extension. Review a *copy* of your bookmarks, decide what stays,
and only then write the deletes back to Chrome — after a verified backup you can restore with one click.

![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-a855f7?logo=vite&logoColor=white)
![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-f0468f?logo=googlechrome&logoColor=white)
![Runs locally](https://img.shields.io/badge/runs-100%25%20local-ff7a2a)
![License: MIT](https://img.shields.io/badge/license-MIT-2dd4ee)

<img src="docs/screenshots/home.jpg" alt="Graveyard home screen" width="860" />

</div>

---

## Why

Most of us have hundreds of bookmarks we will never open again. Deleting them in Chrome's bookmark
manager is slow and scary: one wrong click and something useful is gone.

Graveyard turns it into a short, calm sitting:

1. **Add links.** Import straight from Chrome with the extension, drop an exported bookmarks file, or paste URLs.
2. **See the pile.** How many you have, how old they are, which sites dominate, how many are duplicates.
3. **Decide.** Keep, Later, Open or Delete — one at a time or in bulk.
4. **Apply (optional).** Write the deletes back to Chrome. A full backup is taken and *verified* first.

Nothing is uploaded. There is no account, no server and no analytics.

## Screenshots

| See the pile | Review |
| :---: | :---: |
| <img src="docs/screenshots/report.jpg" alt="Report: counts, ages and top sites" width="420" /> | <img src="docs/screenshots/review.jpg" alt="Review list with site icons" width="420" /> |
| **Duplicates** | **On a phone** |
| <img src="docs/screenshots/duplicates.jpg" alt="Duplicate groups with bulk actions" width="420" /> | <img src="docs/screenshots/mobile.jpg" alt="Mobile layout" width="200" /> |

## Features

- **Several ways in:** Chrome extension import, a bookmarks HTML export (Chrome, Firefox, Edge), a Pocket or Raindrop CSV, pasted URLs, or a bookmarklet.
- **The report:** totals, age buckets (1 / 3 / 5+ years), the sites you save most, the duplicate count.
- **Fast decisions:** a focused one-at-a-time mode with keyboard shortcuts, bulk actions on any search, and a "Later" pile.
- **Duplicate cleanup:** keep the oldest copy, the bookmark-bar copy, or one per folder. Only undecided copies are touched.
- **Bookmark health (optional):** find links you never opened (from your history) and links that are dead. Nothing is deleted automatically.
- **Safe write-back:** a verified live backup before every delete, a journal of each delete, retry for failures, and a restore that only puts back what was actually removed.
- **Progress that survives:** the session lives in your browser (IndexedDB), and you can save progress as JSON to continue on another device.
- **Export:** download a clean bookmarks file of everything you kept.

## Quick start

You need [Node.js](https://nodejs.org) 20.19 or newer and Google Chrome (or another Chromium browser such as Edge or Brave).

```bash
git clone https://github.com/KKodes47/graveyard.git
cd graveyard
npm install
npm run dev
```

Open **http://localhost:5173**. Click **Try a 40-item sample** to explore right away — no extension needed.

### Install the Chrome extension

The extension is what lets Graveyard read your real bookmarks and apply deletes. You load it from this
folder; nothing comes from a store.

1. Open `chrome://extensions`. (This repo ships extension version **0.6.0**.)
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the [`extension/`](extension) folder of this repo.
4. Pin Graveyard to the toolbar, keep the app open at `http://localhost:5173`, and refresh that tab.
5. Click the toolbar icon → **Import bookmarks and open Graveyard**.

What each permission is for is listed in [`extension/README.md`](extension/README.md).

## How Apply keeps your bookmarks safe

Deleting in the app is only a *plan*. Chrome does not change until you open **Apply** and confirm in
the extension popup — a web page cannot skip that click.

1. The extension captures your live Chrome bookmark tree, saves it, and **verifies the backup** before touching anything. If the backup can't be saved, Chrome is left unchanged.
2. Each delete is journaled as it happens. Failures are listed and can be retried. The same transaction never runs twice.
3. **Restore last Chrome backup** recreates only the bookmarks that were actually deleted, parent folders first. **Restore full snapshot** rebuilds from the verified tree for disaster recovery.
4. Bulk duplicate actions only change undecided copies. Anything you chose to Keep or Open is never overridden.

The first verified snapshot is kept for good; newer ones rotate through five slots.

## Privacy and security

- Everything runs on your computer. Bookmark data stays in your browser's storage.
- The extension only talks to the local app (`localhost:5173` / `127.0.0.1:5173`). Messages are schema-checked, origin-checked and protected against replay with a one-time nonce.
- History and "check every site" access are **optional** permissions, requested from the popup only when you turn on Bookmark health — never at install.
- Dead-link checks contact the bookmarked site itself and nothing else.

The full policy is in the app at `/privacy`.

## Development

```bash
npm run dev             # the app at http://localhost:5173
npm test                # unit tests (Vitest)
npm run lint            # oxlint
npm run build           # production build into dist/
npm run test:e2e        # browser tests, desktop + mobile (Playwright)
npm run test:extension  # loads the real extension in Chromium and drives it
```

Before the first Playwright run, install the browser: `npx playwright install chromium`.

### Project layout

```
src/
  pages/        one file per screen: Home, Report, Clean, Review, Duplicates, Digest (health), Apply, Done
  lib/          parsing, duplicates, reports, export, search: plain functions with unit tests
  components/   shared UI pieces
  db/, store/   IndexedDB session storage and app state
extension/
  background.js service worker: import, apply, restore, health checks
  popup.*       the toolbar popup where every write is confirmed
  lib/          origin checks, message schema, backup and restore logic, with unit tests
e2e/            Playwright tests for the app and the extension
```

### Built with

React 19 · React Router · Vite 8 · Dexie (IndexedDB) · Vitest · Playwright · oxlint · Chrome Manifest V3

## License

[MIT](LICENSE)
