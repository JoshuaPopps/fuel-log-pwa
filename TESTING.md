# Test notes — fuel-log-pwa v1

Tested 2026-11-26. The app is plain JavaScript — `index.html` +
`app.js` (logic + UI) + `styles.css` + service worker + the vendored
shared modules (`sw-update.js`, `bike-profile.js`). No dependencies,
no runtime download, no network.

## Logic tests — `node test.js` (79 passed, 0 failed)

Run from the app directory; no dependencies, Node 18+:

- **Dates + rounding** — `isDateISO` rejects Feb 30 and garbage;
  `round2`/`round1` behave; money formats to two decimals, MPG to
  one, cost per mile to three.
- **Validation** — no bike, bad date, zero/negative gallons, zero
  price, negative or fractional odometer all refuse with plain
  messages. Total is computed (4.3 × 3.95 = $16.99), never typed.
- **MPG** — first fill-up has no MPG; second full fill-up is miles /
  gallons (180 / 4.2 = 42.9); a partial fill has no MPG and neither
  does the fill-up after one; the chain resumes after two full tanks
  (180 / 4.0 = 45.0). Totals still count partials; the running
  average uses full-to-full segments only (360 mi / 8.2 gal = 43.9);
  cost per mile is total cost / total miles.
- **Backfill** — a fill-up entered with a lower odometer than an
  existing one slots into odometer order and its MPG still comes out
  right (no order check — backfilling old receipts is legitimate).
- **Per-bike isolation** — fill-ups on b2 never leak into b1's rows
  or stats; all-bikes totals add up from raw segments, never from
  averaged per-bike averages.
- **Ids** — highest suffix in use + 1, same rule as the bike log
  (delete the highest, the next mint reuses it).
- **Import** — a good export validates; garbage, a non-array, a zero
  -gallon fill-up, and a bad date all refuse. A fill-up pointing at
  a bike the bike roster doesn't have yet still imports — the
  roster lives outside this store, so rejecting it would break
  export/import across devices.
- **Sample store** — 6 fill-ups on b1: 24.9 gal, $97.23, 905 mi,
  avg 43.7 MPG, $0.107/mi; MPGs 43.0 / 45.1 with the partial chain
  break in the middle, exactly as the UI shows.
- **Export** — per-bike JSON carries stats + fill-ups oldest first
  with their MPG; text export names the bike, shows the summary line,
  and states the MPG rule; filenames slug the bike name.
- **Shared roster** — `PG_BikeProfile` seeds ONE demo bike (1995 Harley-Davidson Fat Boy, labelled demo, removable), unknown keys return null (never a wrong bike), adding a bike
  mints b4, and the sample fill-ups resolve through the profile.
  No second bike model anywhere in the app.

## UI tests — `python3 test_ui.py` (passed)

Playwright + headless Chromium (`/tmp/pw3` venv). Serves the app dir
on localhost and drives the real page:

- Bike-profile-first: one demo Fat Boy in the picker; tapping it scopes the app; the empty log says so.
- Sample data renders 6 rows with MPG 43.0/45.1 and the partial
  badge; tapping sample a second time never doubles the log.
- Summary shows 43.7 MPG / $97.23 / 905 mi / $0.107 per mile.
- The form logs a new fill-up (185 mi, 43.0 MPG, $16.73); zero
  gallons refuses plainly and adds no row.
- Bikes tab lists the roster; adding a bike puts it in the list and
  in the picker (bike roster).
- Backup tab counts 7 fill-ups.
- No page errors, no failed requests (Google Fonts failures
  tolerated — progressive enhancement, every font stack falls back
  to system fonts).

## Service worker

`sw.js` precaches 8 assets (`./`, `index.html`, `styles.css`,
`app.js`, `sw-update.js`, `bike-profile.js`, `manifest.webmanifest`,
`icons/icon-192.png`, `icons/icon-512.png`) — verified against disk:
every asset exists, and every local file `index.html` loads is in the
precache list. Cache name `fuel-log-v1`. The offline install itself
is proven by the no-signal harness at publish time (same as the other
apps).
