# Phase 10 QA: installable app (PWA), offline entry and cross-device

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17), freshly reset from migrations; Next.js 16.5.3 production build; Google Chrome for Testing via Playwright. Device projects: desktop 1440×900, laptop 1280×720, tablet (Galaxy Tab S9), Android phone (Pixel 7), iPhone-sized viewport (390×844, iPhone user agent, rendered by Chromium).

## What was built

- **Installable app**: web app manifest (name, standalone display, start page /home, theme colour, 192/512 icons plus a maskable icon, Apple touch icon, shortcuts to "Add a transaction" and offline entry).
- **Service worker** (registered on every page): caches only the public offline page and the app's static files (content-hashed scripts, styles, icons). Pages and API responses that hold financial data are never cached. When a page cannot load, the offline page is shown.
- **Offline entry**: expenses, income and transfers between accounts (including different currencies, with the amount received) can be recorded with no connection. Each entry is encrypted with AES-GCM using a non-extractable key generated on the device and kept in IndexedDB.
- **Sync**: when the app is open, signed in and online, queued entries are sent one by one through the same validation and money rules as the normal form. Each entry's id becomes the transaction's `client_mutation_id` (unique in the database), so a retried or repeated send never creates a duplicate. Entries the server refuses stay on the device with the reason, for the person to remove. One tab syncs at a time (Web Locks). Sending is rate limited (500 an hour per person).
- **Sign-out wipes the device**: the encryption key, cached account list, queued entries and this device's push subscription are removed. If entries are still waiting, the person is warned first.
- **Offline banner** in the app when the connection drops, and a confirmation when offline entries are saved.

## Results

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings |
| Unit tests (Vitest) | Pass | 222 of 222 (11 new): encryption round trip, ciphertext does not contain the text, fresh IV per record, key cannot be exported, wrong key or tampered data rejected, mapping to the transaction builder, queue order, per-person filtering, replacing an entry, wipe on sign-out |
| Database tests (pgTAP) | Pass | 167 of 167 (no schema change in this phase) |
| Installable: manifest, icons, service worker | Pass | Manifest served with the right fields; every icon loads; service worker activates; offline page cached; the worker never stores personal pages or API responses (all 5 device projects) |
| Offline page signed out | Pass | Loads without exposing any data; explains that offline entry needs one online sign-in first |
| Offline entry, encrypted storage, sync once | Pass | Offline: an expense (₦4,500) and a cross-currency transfer (₦80,000 → $50) are recorded and validated; raw IndexedDB holds no readable text. Online: both saved with correct minor-unit amounts; queue emptied. Re-inserting an already-sent encrypted entry and syncing again does not create a duplicate (all 5 device projects) |
| Sign-out warning and device wipe | Pass | With one unsent entry, sign-out warns first; "Sign out anyway" removes the key, account list and queue; the warning fits a phone screen without sideways scrolling (all 5 device projects) |
| Cross-device sync | Pass | An entry made offline on a phone-sized device appears on a signed-in desktop without a reload once the phone reconnects (all 5 device projects) |
| Responsive layout | Pass | All public and app pages fit every device size with no sideways scrolling; touch targets at least 44 px (existing responsive suite) |
| Regression: Phases 2 to 9 | Pass | Full end-to-end suite 99 of 99 across all device projects |
| Performance, 20,000 transactions | Pass | Dashboard month 1.6 s, year 1.6 s, two years 1.4 s, transactions 0.4 s, search 0.6 s, CSV export 3.1 s (limit 3 s per page) |
| Real iPhone / Safari (WebKit) | Not tested | WebKit cannot run in this environment; the iPhone project is an iPhone-sized viewport in Chromium. Safari supports installation via "Add to Home Screen" and Web Push only for installed apps on iOS 16.4+; to verify on a device before launch |
| Install prompt on a real Android phone | Not tested | Manifest and service worker meet Chrome's installability rules; the prompt itself needs a real device over HTTPS |
| Real push delivery to a device | Not tested | Needs VAPID keys and a deployed HTTPS site (unchanged from Phase 7) |
| Offline entry when the browser blocks IndexedDB (some private modes) | Pass (handled) | The offline page says offline entry is not available in this browser; nothing is stored in plain text |

## Bugs found and fixed

1. The offline form allowed an expense with no category, which the server (correctly) refused. The form now requires a category, as the online form does, and shows full "Parent › Child" category names.
2. The unsent-entries warning on sign-out sat inside the header and pushed the page sideways on phones. It is now a small panel under the button with a "Stay signed in" option.
3. A check of the "unsent entries" count ran inside the block that always submitted the form, so sign-out went ahead without the warning. Fixed.
4. The Phase 2 password test navigated away before the new sign-out (which first clears device data) finished; the test now waits for the "signed out" message.

## Design notes and limits

- Only expenses, income and transfers can be entered offline. Kinds that need a live exchange rate from the daily table, a link to an existing record (refunds) or a repeat schedule stay online-only; the offline form says what it records.
- The device key protects against someone reading browser files or storage directly. It does not protect against malicious code running in the app's own origin; the strict script policy from Phase 9 guards against that.
- Pages already open keep showing their last figures while offline, with a banner saying they may be out of date. Financial pages are not available offline by design (no financial data is cached).
