# Codebase Audit Report — Interest Calculator

**Branch:** `apk`  
**Audit baseline:** `de0797d` (background artwork + offline service-worker work)  
**Scope:** bugs, UI/UX, security, feature health across the web app, Capacitor shell and service worker  
**Method:** static review of every application module + browser QA at 320×568, 390×844 and 1280×800 + generated-file inspection

---

## 1. Executive summary

The codebase is in good shape: all 87 automated tests pass, the encrypted vault fails closed, CSV export is RFC-4180 compliant and guarded against formula injection, and every renderer that interpolates user text consistently escapes it. No XSS, authentication bypass or data-loss bug was confirmed.

Five confirmed defects were found and fixed:

| # | Severity | Area | Status |
|---|----------|------|--------|
| 1 | High | Offline startup — core scripts missing from the SW precache, query-string assets not matched | Fixed in `de0797d` |
| 2 | High | PDF exports rendered the rupee sign as a corrupted glyph | Fixed |
| 3 | Medium | Calculator history entries could not be reopened (no restore branch + no raw expression stored) | Fixed |
| 4 | Medium | Two icon-only buttons had no accessible name | Fixed |
| 5 | Medium | Old-WebView CSS compatibility (`inset`, `dvh` fallback/order) | Fixed |

Everything else listed in section 5 was reviewed and passed. Device-only checks (real share sheet, QR scan, exact-alarm reminders, biometric lock) remain pending because no Android device/SDK runtime is available in this environment.

---

## 2. Fixed findings

### 2.1 High — Offline mode failed to boot the calculator

**Files:** `web/sw.js` (cache version, precache list, `caches.match` calls)

**Root cause:** the service worker served cached matches with `caches.match(event.request)` and no `ignoreSearch`. Assets requested with a query string (Google Fonts `?family=…`, Bootstrap icon fonts with version params) never matched the precached URL, so the first offline launch lost its fonts/icons. `calc-core.js` and `backup-crypto.js` were also absent from the precache list, so a cold offline start could reach `scripts.js` without `ICCalcCore`, breaking Split/Interest/EMI with `Cannot read properties of undefined`.

**Fix (commit `de0797d`):**
- Cache bumped to `interest-calc-apk-v13`.
- Precache — added `calc-core.js`, `backup-crypto.js` and `app-bg.webp` to `ASSETS_TO_CACHE`.
- All three fetch strategies now use `caches.match(event.request, { ignoreSearch: true })`.
- Same-origin GETs are cached on first use so lazily loaded vendor files and fonts survive later offline launches.

**Verification:** with the local server stopped, a fresh page load rendered the artwork background, Bootstrap icons and local Google Fonts, and the Split calculation still produced per-person shares. No console errors.

---

### 2.2 High — `₹` rendered as a corrupted glyph in generated PDFs

**File:** `web/static/js/scripts.js`

**Root cause:** jsPDF 2.5.1 ships WinAnsi Type-1 fonts (Helvetica) that do not contain U+20B9 (₹). Passing the rupee sign to `doc.text()` produced a garbled character in the exported settlement, interest and EMI PDFs. The GST invoice PDF already used `Rs.` for this reason.

**Fix:**
- Settlement PDF (`generateSettlementPDF`, rows at lines ~3932–3947): `₹ ` → `Rs. `.
- Interest/EMI PDF (`generatePDF`, `infoCard`/`dataRow`/`resultCard` calls around lines ~4496–4565): `₹ ${fmt(...)}` → `Rs. ${fmt(...)}`.
- The invoice PDF helper keeps `Rs.` (line ~7809).
- On-screen UI, result cards and the invoice canvas/image keep `₹`, as required.

**Verification:** PDFs were generated in the browser, captured as bytes and scanned as text streams:

```
(Settlement Receipt)
(Collection Amount)      (Rs. 1,00,000.00)
(Total Charges)          (Rs. 1,500.00)
(Available for Settlement) (Rs. 98,500.00)
```

```
(Interest Calculator · Premium Statement)
(PRINCIPAL)              (Rs. 1,00,000)
(Interest Earned)        (Rs. 24,000)
(Total Amount ...)       (Rs. 1,24,000)
```

`has rupee = false` in both files — no U+20B9 reaches jsPDF.

---

### 2.3 Medium — Calculator history rows could not be restored

**File:** `web/static/js/scripts.js`

**Root cause:** `restoreHistoryItem()` had branches for Interest, EMI, Settlement, Split, Discount and Comparison but not `Calculator`. History rows rendered and were clickable, yet choosing a calculator entry closed the drawer and did nothing. New entries also stored only the formatted summary, so even a restore branch had no raw expression to re-evaluate.

**Fix:**
- Added a `case 'Calculator'` branch that switches to the Calc tab, restores `calcState.expression`, marks the display as a result state and calls `updateCalculatorDisplay(true)`.
- Fallback for older entries: recover the raw expression from the saved `summary` (`a + b = result`), stripping Indian digit grouping.
- New calculator history entries now persist `expression` alongside `summary`.

**Verification:** entered `12 + 3 = 15`, opened History, clicked the new Calculator row — the calculator tab displayed `12 + 3` and `15` again, and the drawer closed. No console errors.

---

### 2.4 Medium — Missing accessible names on icon-only buttons

**Files:** `web/index.html`, `web/static/js/scripts.js`

**Root cause:** screen readers announced the calculator backspace key and the invoice item-remove button as unlabeled buttons.

**Fix:**
- `#normal` backspace: `aria-label="Backspace"`, icon marked `aria-hidden="true"`.
- Dynamic `.item-remove-btn`: `aria-label` from `L('Remove item', 'आइटम हटाएं')`.
- Added `Backspace` and `Remove item` to the `UI_HI_ARIA` Hindi translation map.

**Verification:** both buttons expose the label in the DOM; switching the UI to Hindi re-renders the label in Hindi.

---

### 2.5 Medium — Old-WebView CSS compatibility

**File:** `web/static/css/styles.css`

**Root cause:** the project explicitly supports Android 8 / Chrome 58 WebViews (the JS has a Babel legacy build for exactly this reason), but the stylesheet used modern-only units with no fallback:

- `inset: 0` (Chrome 87+) on full-screen overlays — splash, date picker, saved pages, sheet scrims, app lock, tour. On an older WebView the shorthand is ignored, which can leave a fixed overlay unpositioned.
- `max-height: calc(100dvh - 76px)` on the settings panel with no `vh` fallback (dvh is Chrome 108+).
- `max-height: 92dvh; max-height: 92vh;` (and the help sheet equivalent) in the wrong order, so modern browsers always got the static `vh` value and the `dvh` declaration never won.

**Fix:**
- Replaced every `inset` shorthand with explicit `top/right/bottom/left` offsets (12 occurrences, including the `-6px`/`-8px` ring variants).
- Added a `calc(100vh - 76px)` fallback before the `dvh` declaration on the settings panel.
- Corrected the order to `vh` first, `dvh` second on `.saved-sheet` and `.help-sheet`.

**Verification:** at 320×568 the date-picker overlay and help sheet still fill `0,0,320,568`; screen-off/app-lock layer, saved pages and history drawer all position correctly; no horizontal overflow on any tab at 320/390/1280.

---

## 3. Verification log

| Check | Result |
|-------|--------|
| `npm test` | 87 / 87 pass |
| `npm run build:legacy` | Babel build generated |
| `npx cap sync android` | 6 plugins synced, web assets copied |
| All 8 tabs at 320×568 / 390×844 / 1280×800 | No horizontal overflow, no console/page errors |
| Settings panel, saved page, history drawer, date picker, help sheet at 320px | Fit viewport, overlays full-bleed |
| Interest: 1,00,000 @ 12% for 2y simple | ₹24,000 interest / ₹1,24,000 total; PDF uses `Rs.` |
| EMI: live result | `₹23,188` monthly EMI |
| Compare: 1,00,000 simple vs compound | `₹24,000` vs `₹25,440`, difference `₹1,440` |
| Settlement forward + reverse | Auto-calc, share/PDF actions; PDF uses `Rs.` |
| Split: ₹1,200 equal | ₹600 / ₹600 |
| Discount: ₹1,000 / 20% | Final ₹800, save ₹200 |
| Invoice: 1 × ₹3,000 + 18% GST | Subtotal ₹3,000, GST ₹540, total ₹3,540; paper fits 8–382px at 390px |
| Calculator history round-trip | `12 + 3 = 15` saved and restored |
| Offline launch (server stopped) | Background, fonts, icons and Split calculation work |
| PDF byte inspection | `(Rs. …)` present, `₹` absent in both generated PDFs |

---

## 4. Files changed by this audit round

| File | Change |
|------|--------|
| `web/static/js/scripts.js` | PDF currency `Rs.`, Calculator history restore + expression persistence, item-remove aria-label, Hindi aria map |
| `web/index.html` | Backspace aria-label |
| `web/static/css/styles.css` | Explicit offsets instead of `inset`, `vh` fallback and `dvh` ordering fixes |
| `web/static/js/scripts.legacy.js` | Regenerated Babel build |

The service-worker/offline fixes and the artwork background were already committed in `de0797d`.

---

## 5. Reviewed — no confirmed defect

- **Security:** all saved/history/khata/invoice/backup renderers escape user text (`escapeHtml`, `savedHighlight`); no `innerHTML` sink with unescaped user input; clipboard auto-clear only wipes when the copied value still matches; `FLAG_SECURE` privacy screen; WebView debugging off, mixed content off; encrypted vault fails closed and never silently writes plaintext.
- **Backup/restore:** AES-GCM authenticated envelope, tamper/wrong-password rejection, size/count caps, merge/replace with rollback, ID-collision handling, `.bak`/legacy migration.
- **CSV export:** RFC-4180 quoting, UTF-8 BOM, CRLF rows, formula-injection guard, numeric columns emitted raw.
- **Persistence:** quota failures keep pending retries, saved results debounce + `pagehide` flush, normalization caps IDs and field lengths.
- **Reminders:** save/edit/delete/undo/restore/resync all sync or cancel notifications; cleared bills suppress reminders; exact-alarm opt-in is asked once.
- **Feature math:** interest/EMI/compare/split/discount/settlement/invoice/GST/UPI all verified live in the browser and covered by unit tests.
- **Navigation:** adaptive dock + menu, empty-dock fallback, active state sync, scroll-to-top on tab switch.
- **Date range:** invalid or reversed range shows an error and does not submit.
- **Service worker:** cache-first static with background refresh, network-first HTML, old-cache cleanup, HTML never cached stale on navigation.

---

## 6. Remaining risks / not verifiable here

1. **Real-device flows** — Android share sheet, QR scan, exact-alarm notification delivery and biometric app-lock still need a physical device or emulator with Play Services. The web-side logic and cancel/sync paths are reviewed but the OS hand-off cannot be exercised here.
2. **Stuck Chrome 58 WebView** — JS is fully transpiled and the sharpest CSS incompatibilities are fixed, but the stylesheet still uses flexbox `gap` (Chrome 84+) and CSS `min()/max()` (Chrome 79+) in places. Layout degrades rather than crashes on a 2017 WebView, but pixel-perfect rendering there is not guaranteed; recommend a real Android 8 device pass or shipping a modern WebView requirement.
3. **`Rs.` vs `₹` in PDFs** — intentional. jsPDF’s built-in fonts cannot encode U+20B9, so exported PDFs use `Rs.` while every on-screen/canvas surface uses `₹`. Do not “fix” this back without embedding a Unicode TTF.
4. **Background asset size** — `app-bg.webp` is ~594 KB; it is cached by the service worker after first load, so offline use is fine, but first-paint on a slow connection depends on it.
