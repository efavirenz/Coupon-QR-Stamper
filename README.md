# Coupon QR Stamper

A Progressive Web App (PWA) for GitHub Pages. It turns a list of entries (up to 20) into QR codes, places each one in the white box of a template image, optionally prints the entry under the QR code, and exports one JPEG per entry (`01.jpg`, `02.jpg`, ...). Everything runs in the browser; entries, templates, and generated images live in memory only and nothing is uploaded.

## Use

1. The template defaults to `default-template.png` on every launch. Choose another image (up to 16 megapixels) to replace it for the session.
2. Check the white box position (X, Y, Width, Height). It is detected automatically and can be edited.
3. Enter one entry per line (up to 20 entries, max 100 characters each in UTF-16 code units). Use **Show text under QR code** to include or omit the entry below each QR code (checked by default). Tick **Numbers only** to require ASCII digits only (lists non-digit lines and disables Generate immediately).
4. Tap **Generate images**, then **Save to Photos** or **Download .zip**.

> **Note on Pinch-to-Zoom**: Pinch-to-zoom is intentionally disabled on iOS Safari to ensure stable stamping and avoid layout shifting during batch operations (intentional design exception to WCAG 2.1 SC 1.4.4).

## Browser support

- **Primary:** iOS Safari 15.4+ and the iOS standalone PWA (Add to Home Screen).
- **Secondary:** Current Chrome / Android Chromium.

## Deploy to GitHub Pages

This repository deploys via GitHub Actions (`.github/workflows/static.yml`, pinned to commit SHAs with least-privilege permissions).

1. Commit and push tracked app files to `main`. Local/private files (`AGENTS.md`, `_NoGit/`, `.serena/`) are listed in `.gitignore` and excluded from publishing.
2. In **Settings > Pages**, set **Source** to **GitHub Actions**. Push to `main` (or trigger the workflow manually from the Actions tab) to deploy.
3. Open the site URL in Safari on iPhone and use **Share > Add to Home Screen**.

## Updating the app

Tap the version badge (top right) to check for a newer version. The app validates `version.json` on the server, triggers the service worker update, waits for activation, and reloads when the new offline cache is ready.

## Update history

### Version 1.5, Date: 2026-12-30

Changes: Aborted stale `.zip` downloads after result invalidation (`resultsEpoch`), cleaned up partial `files`/object URLs/`#out` nodes on mid-batch generation errors, and zeroed temporary canvas dimensions after `toBlob()`. Scoped `sw.js` cache lookups to the active cache `C`, redirected offline deep-path navigations (`302`) to the scope root so relative assets load cleanly, and hardened the SW update flow to wait for `activated` state, detect `activating` workers, verify the target `qr-stamper-v*` cache, and distinguish install/timeout errors from connection errors. Guarded `preview()` against `>100`-character line 1, out-of-bounds white boxes, unpaired UTF-16 surrogates, and raw string throws from `qrcode.js`; bounded the synchronous `fitQR()` loop when entries exceed 20. Added `appliedSeq` protection so failed newer template loads do not cancel valid pending loads, and cleared stale custom templates and `#tplname` on failed `pageshow` resets. Added full-resolution 4-strip edge refinement using the winning pass threshold (`245` or `253`) so `default-template.png` detects exact `[279, 963, 473, 495]`. Added unpaired UTF-16 surrogate rejection with line-numbered errors, `role="status" aria-live="polite"` on `#detmsg`, `<link rel="icon" type="image/png" href="icons/icon-192.png">`, `Number()` coordinate parsing for scientific notation, scaled/reused `rAF`-coalesced `#pv` preview rendering (keeping full-resolution exports), and disabled `#detect` when no template is loaded.

### Version 1.4, Date: 2026-12-27

Changes: Fixed generation abort and concurrency locking (`invalidate()` + guarded `finally`, immediate `clearEntries()` reset, stale status clearing, `pageshow` restore invalidation). Added dual-pass white-box detection (245 then 253) on a downscaled canvas so `default-template.png` and gradient templates auto-detect accurately. Constrained QR fitting to both box width and height with floor rounding, shared `fitQR()` validation listing line numbers upfront, and clean preview repaints on fit errors. Hardened boot template failure handling, `res.ok` / concurrent-load checks, 16 MP template cap, 440 px grid thumbnails (exports remain full original size), `toBlob(null)` English errors, lone CR line breaks in WebKit, `#detect` re-validation, and `#zip`/`#save` busy guards with error handling and 60 s zip URL lifetime. Fixed PWA update flow (waits for SW install/activation, detects unbumped `sw.js`, no reload loop), added navigation offline query-string support with `./` fallback, validated `version.json` paths, added strict meta Content-Security-Policy with CSSOM swatches, and namespaced theme storage (`qr-stamper.theme` with legacy `theme` fallback). Improved mobile layout from 320 px (16 px inputs, `--ink` text color, 2-column grid < 360 px, 44 px checkbox/file targets, scrollable theme menu), raised `--line` and danger button contrast to meet WCAG 1.4.11 across all 10 themes, refined theme menu to a disclosure panel with active-item focus and `focusout` dismissal, fixed heading hierarchy and live-region announcements, updated manifest metadata (`id`, `lang`, `background_color`, dropped oversized `maskable` flag), pinned GitHub Actions to commit SHAs, and deduplicated `.gitignore`.

### Version 1.3, Date: 2026-11-14

Changes: Scoped Cache Storage deletion to `qr-stamper-*` to eliminate cross-app cache wiping on shared GitHub Pages origins. Hardened update flow to verify assets prior to reload and prevent offline stranding. Added generation state locking and automatic stale result invalidation on input or template edits. Added box coordinate boundary enforcement and caption overflow protection with a minimum font floor. Explicitly painted solid white under QR box for reliable contrast. Hardened template image decoding error handling and enabled same-file reselection. Synchronized precache and manifest metadata (`apple-touch-icon.png`, `theme_color`). Updated "Numbers only" to disable the Generate button immediately when non-digits are present. Added keyboard navigation to the theme menu (Arrow keys, Escape focus restoration) and ARIA live feedback for issues.

### Version 1.2, Date: 2026-11-14

Changes: Prevented page pinch-zoom on mobile, added the **Show text under QR code** option (enabled by default) for preview and generated images, and made the theme menu close after selecting a theme.

### Version 1.1, Date: 2026-11-13

Changes: "Remove duplicates" and "Generate images" share one row. Added red **Clear Entries** and **Clear All** buttons with confirmation. Added version badge with update check and toast. Template always starts as `default-template.png`. Added hamburger menu with 5 bright and 5 dark themes (default: Blue Ocean). Fixed the "Entry is too long" message staying after the Width value became valid. Added README.md and AGENTS.md.

### Version 1, Date: 2026-11-13

First release: QR stamping, automatic white-box detection, manual X/Y/Width/Height, duplicate and numbers-only checks, JPEG export, .zip download, offline PWA.

## Third-party licenses

This app bundles two self-hosted libraries under `lib/`:

- **`lib/qrcode.js` — QR Code Generator for JavaScript (with UTF-8 Support add-on)**, Copyright (c) 2009, 2011 Kazuhiko Arase. Licensed under the MIT License.
- **`lib/jszip.min.js` — JSZip v3.10.2**, Copyright (c) 2009-2016 Stuart Knightley. Dual-licensed under the MIT License or GPLv3. Uses **pako**, licensed under the MIT License.

### MIT License (applies to MIT-licensed components above)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
