# TEST_INFRA.md — GENKO (玄稿) E2E Test Infrastructure & Specification

**Project**: GENKO (玄稿) — 縦書き原稿エディタ & 文学投稿プラットフォーム  
**Version**: 1.0.0  
**Date**: 2026-07-29  
**Author**: Worker Agent (E2E Testing Track)  

---

## 1. Executive Summary & Test Philosophy

### 1.1 Core Principles
The E2E Test Infrastructure for the GENKO project enforces a **genuine, non-cheating, requirement-driven opaque-box testing methodology**. All test assertions evaluate real HTML/DOM elements, CSS rules/tokens, JS state logic, and documentation without hardcoding fake test outcomes or stubbing internal implementations.

### 1.2 Testing Methodologies
1. **Opaque-Box Testing**: Tests interact solely with public surface APIs, DOM structures, CSS tokens, localStorage keys, and rendered HTML attributes.
2. **Category-Partition Method**: The input domain is systematically partitioned into functional categories (editor parameters, design system rules, submission inputs, viewport sizes, documentation sections).
3. **Boundary Value Analysis (BVA)**: Critical limits (0 chars, 1 char, 400 chars, 10,000 chars, max zoom, min line count, 375px viewport boundary) are explicitly targeted.
4. **Pairwise Testing**: Combinatorial interactions (e.g. dark theme + mobile viewport + submit form validation) are evaluated to uncover cross-feature regression.
5. **Workload & Stress Testing**: Large text inputs, rapid state updates, and storage persistence across reloads are tested.

---

## 2. Feature Inventory Mapping

| Feature ID | Feature Name | Target Artifacts | Key Specifications |
|------------|--------------|------------------|-------------------|
| **F1** | Editor Refactoring & State Management | `index.html` | `EditorState` class/object, `scheduleRelayout` debouncer, `genkou-draft` localStorage persistence, `isPrinting` double-print flag, `aria-label="原稿本文"`, `submit.html` nav link, Title `"玄稿 — 縦書き原稿エディタ \| GENKO"` |
| **F2** | Design System & Branding | `css/genkou.css`, `index.html` | `--accent: hsl(42, 72%, 58%)` gold accent, Google Fonts `Noto Serif JP` & `Noto Sans JP`, `.card:hover` `transform: translateY`, `header` `backdrop-filter: blur`, dark theme palette |
| **F3** | Submission Page | `submit.html` | 10 genre options (`純文学` to `その他`), `required` attributes on title & author inputs, copyright checkboxes disabling submit button until checked, synopsis character counter, manuscript live preview from localStorage draft, contest presets |
| **F4** | Documentation & Etymology | `README.md` | Main header `"玄稿 GENKO"`, Etymology section explaining "玄" (profound black) and "稿" (manuscript), Changelog tracking v0.1 engine through E2E test milestone |
| **F5** | Layout Integrity & Mobile Responsiveness | `index.html`, `submit.html`, `css/genkou.css` | Viewport meta tag, 375px mobile breakpoint media queries, sidebar collapsible layout, button min-touch-target 44px, no horizontal scroll overflow |
| **F6** | Ad Monetization Phase (2026-07-30 追加) | `works.html`, `work.html`, `js/genko-engine.js`, `js/genko-backend.js`, `js/genko-ads.js`, `js/genko-analytics.js`, `js/genko-config.js`, `supabase/schema.sql`, `SETUP.md`, `ads.txt`, `robots.txt`, `sitemap.xml` | ported kinsoku engine (byte-parity with `index.html`), Supabase永続化（RLS+SECURITY DEFINER RPC）、閲覧ページ限定＆遅延読み込みの広告枠、OGP/SEO、GA4手動pageview、アクセシビリティ非後退 |

---

## 3. Test Runner Architecture

```
                       +-----------------------------------+
                       |    node --test tests/e2e_runner.js|
                       +-----------------+-----------------+
                                         |
                                         v
                       +-----------------+-----------------+
                       |        node:test / node:assert    |
                       +-----------------+-----------------+
                                         |
            +----------------------------+----------------------------+
            |                            |                            |
            v                            v                            v
+-----------+-----------+    +-----------+-----------+    +-----------+-----------+
|   HTML / DOM Parser   |    |   CSS Rule & AST Engine   |    | node:vm JS Sandbox &  |
|  (jsdom / DOM AST)    |    |   (Token & Variable Check)|    | Mock Window/Storage   |
+-----------+-----------+    +-----------+-----------+    +-----------+-----------+
            |                            |                            |
            +----------------------------+----------------------------+
                                         |
                                         v
                       +-----------------+-----------------+
                       |    Assertion Reports (Pass/Fail)  |
                       +-----------------------------------+
```

### 3.1 Components
- **Test Runner Framework**: Built on Node.js native `node:test` (`describe`, `it`) and `node:assert`.
- **HTML/DOM Engine**: Parses raw HTML markup into DOM nodes, evaluates query selectors (`querySelector`, `querySelectorAll`), attribute values, text content, and hierarchy.
- **CSS Parser**: Evaluates `:root` CSS custom properties, color format syntax (`hsl(42, ...)`), font `@import` rules, media queries (`@media (max-width: 375px)`), transition timings, and backdrop filters.
- **JS Sandbox (`node:vm`)**: Instantiates a browser-like global environment containing `window`, `document`, `localStorage`, `sessionStorage`, `requestAnimationFrame`, `MutationObserver`, and `IntersectionObserver` to execute and evaluate interactive script logic.

---

## 4. Test Suite Matrix (Tiers 1 - 4)

### Tier 1: Feature Coverage (30 Test Cases)
- **F1: Editor Refactoring & State Management (6 tests)**:
  - `T1.1.1`: `index.html` page title matches `"玄稿 — 縦書き原稿エディタ | GENKO"`.
  - `T1.1.2`: `index.html` main textarea contains `aria-label="原稿本文"`.
  - `T1.1.3`: Navigation bar contains a link pointing to `submit.html`.
  - `T1.1.4`: JS engine defines `EditorState` managing text and settings.
  - `T1.1.5`: JS engine implements `scheduleRelayout` for debounced re-rendering.
  - `T1.1.6`: `genkou-draft` key is read from and written to `localStorage`.
- **F2: Design System & Branding (6 tests)**:
  - `T1.2.1`: `css/genkou.css` defines `--accent: hsl(42, 72%, 58%)` (gold color).
  - `T1.2.2`: `@import` loads `Noto Serif JP` and `Noto Sans JP` from Google Fonts.
  - `T1.2.3`: Header component defines `backdrop-filter: blur(...)`.
  - `T1.2.4`: `.card:hover` selector applies `transform: translateY(...)`.
  - `T1.2.5`: Dark theme palette uses HSL variables (`--bg-deep`, `--bg-surface`, `--bg-panel`).
  - `T1.2.6`: Primary button `.btn-primary` uses gold `--accent` background.
- **F3: Submission Page submit.html (6 tests)**:
  - `T1.3.1`: `submit.html` exists and contains header with brand logo `"玄稿"`.
  - `T1.3.2`: Genre dropdown `#genreSelect` contains exactly 10 options.
  - `T1.3.3`: Work title `#workTitle` and author `#authorName` inputs have `required` attribute.
  - `T1.3.4`: Copyright agreement checkbox `#copyrightCheck` controls `#btnSubmit` disabled state.
  - `T1.3.5`: Synopsis textarea `#synopsis` is paired with dynamic character counter `#synopsisCount`.
  - `T1.3.6`: Live manuscript preview box `#manuscriptPreview` displays draft text.
- **F4: Documentation & Etymology (6 tests)**:
  - `T1.4.1`: `README.md` title contains `"玄稿 GENKO"`.
  - `T1.4.2`: `README.md` includes an Etymology section detailing "玄" and "稿".
  - `T1.4.3`: `README.md` contains a Changelog section detailing project updates.
  - `T1.4.4`: `README.md` references key files (`index.html`, `submit.html`, `css/genkou.css`).
  - `T1.4.5`: `README.md` details JIS X 4051 typesetting engine features.
  - `T1.4.6`: `README.md` provides accurate quickstart commands.
- **F5: Mobile Responsiveness & Layout Integrity (6 tests)**:
  - `T1.5.1`: `index.html` includes `<meta name="viewport" content="width=device-width, initial-scale=1">`.
  - `T1.5.2`: `submit.html` includes `<meta name="viewport" content="width=device-width, initial-scale=1">`.
  - `T1.5.3`: `css/genkou.css` contains `@media (max-width: 768px)` or 375px responsive rules.
  - `T1.5.4`: Mobile view hides or collapses sidebar panel to maintain vertical manuscript readability.
  - `T1.5.5`: Interactive buttons enforce min height of 44px for touch accessibility.
  - `T1.5.6`: Mobile viewport rules prevent horizontal overflow (`overflow-x: hidden`).

### Tier 2: Boundary & Corner Cases (26 Test Cases)
- `T2.1.1`: Empty text in `textarea#ta` renders empty sheet without JS throwing exception.
- `T2.1.2`: 10,000-character input stress test does not exceed memory limits and updates stats cleanly.
- `T2.1.3`: Double-print prevention flag (`isPrinting`) blocks simultaneous calls to `window.print()`.
- `T2.1.4`: Unset `localStorage['genkou-draft']` defaults to fallback initial text without crash.
- `T2.1.5`: Rapid input events trigger debounced `scheduleRelayout` without layout thrashing.
- `T2.1.6`: Single character input correctly calculates 1 sheet and 1 line stat.
- `T2.2.1`: Invalid HSL syntax or corrupted CSS variable defaults back gracefully.
- `T2.2.2`: Missing font loading fallback defaults to system serif/sans-serif.
- `T2.2.3`: Unchecked copyright checkbox keeps submit button strictly `disabled="true"`.
- `T2.2.4`: Checking copyright agreement removes `disabled` attribute from submit button.
- `T2.2.5`: Unchecking copyright agreement re-enables `disabled` state on submit button.
- `T2.2.6`: Genre dropdown requires a non-empty selection before submission.
- `T2.3.1`: Synopsis input exceeding 400 chars highlights warning class on counter.
- `T2.3.2`: Synopsis character counter correctly updates on keyup/input events.
- `T2.3.3`: Contest preset selection automatically populates genre and manuscript limits.
- `T2.3.4`: Selecting "第1回 玄稿文学賞" preset sets genre to "純文学".
- `T2.3.5`: Manuscript preview box handles HTML special characters (`<`, `>`, `&`) safely without XSS.
- `T2.3.6`: Form reset button clears title, author, synopsis, and resets copyright checkbox.
- `T2.4.1`: Markdown parser validates Etymology section contains explanation of "玄" (profound).
- `T2.4.2`: Markdown parser validates Etymology section contains explanation of "稿" (draft).
- `T2.4.3`: Markdown parser validates Changelog contains v0.1 release notes.
- `T2.5.1`: 375px viewport rule scales font size and container paddings for mobile.
- `T2.5.2`: 375px viewport rule stacks header elements vertically.
- `T2.5.3`: 375px viewport rule adjusts modal dialog width to 90% view width.
- `T2.5.4`: Manuscript stage remains scrollable on 375px mobile viewport.
- `T2.5.5`: Touch targets retain min-width and min-height of 44px on mobile screens.

### Tier 3: Cross-Feature Pairwise Tests (12 Test Cases)
- `T3.1`: LocalStorage draft written in `index.html` automatically syncs and populates `#manuscriptPreview` in `submit.html`.
- `T3.2`: Changing font selection or zoom setting in `EditorState` triggers `scheduleRelayout` and updates CSS variables.
- `T3.3`: Mobile viewport (375px) + Dark theme color tokens render readable text contrast (`--text-main` on `--bg-surface`).
- `T3.4`: Submitting form with invalid title/author while copyright checked displays native browser HTML5 validation state.
- `T3.5`: Contest preset change updates genre select, synopsis length limit, and preview state simultaneously.
- `T3.6`: Toggle debug mode in `EditorState` adds visual debug markers (`.mark.oikomi`) to vertical sheet layout.
- `T3.7`: Navigation from `index.html` topbar link successfully opens `submit.html` while preserving saved draft in `localStorage`.
- `T3.8`: Card hover animation (`transform: translateY`) functions seamlessly inside dark theme modal overlays.
- `T3.9`: `README.md` etymology links directly correspond to branding tokens in `css/genkou.css`.
- `T3.10`: Mobile 375px view on `submit.html` correctly displays genre dropdown and contest presets without clipping.
- `T3.11`: Printing preview recalculates A4 landscape dimensions without corrupting normal viewport DOM state.
- `T3.12`: Rapidly typing in `#synopsis` updates character count and clears error states dynamically.

### Tier 4: Real-World Application Scenarios (7 Test Cases)
- `T4.1`: **End-to-End Novelist Journey**: User opens `index.html`, writes a 1,000-character novel chapter, verifies stats, saves to `localStorage`, navigates to `submit.html`, chooses "第1回 玄稿文学賞" contest preset, agrees to copyright, and clicks submit.
- `T4.2`: **Mobile Writer Workflow**: User accesses `index.html` on a 375px mobile device, adjusts layout settings, verifies touch button targets, previews manuscript, and opens help modal.
- `T4.3`: **Dark Theme Accessibility & Visual Audit**: Evaluates all UI components (header, sidebar, cards, inputs, buttons, modals) under `--bg-deep` and `--accent` for design consistency.
- `T4.4`: **Draft Restoration & Persistence Recovery**: Reloads browser window with pre-existing `genkou-draft` key, ensuring `EditorState` restores full text content without data corruption.
- `T4.5`: **Contest Application Validation**: User selects multiple contest presets, verifying form auto-filling, rules validation, character counting, and copyright toggle logic.
- `T4.6`: **Full Typesetting Engine Verification**: User inputs complex Japanese text containing rubies (`石畳《いしだたみ》`), bouten (`《《強調》》`), TCY (`25年`), and punctuation to verify line-breaking and positioning.
- `T4.7`: **Export Capabilities Check**: Verifies `.txt` export generation, `.docx` OOXML construction with JSZip, and PDF print trigger flags.

### Tier 5: P0 Change Request Acceptance — REQ-P0-01〜06 (13 Test Cases, added 2026-07-30)
Covers the six blocking (P0) requirements from the 改修依頼書 for 第15回ハヤカワSFコンテスト submission readiness. Same opaque-box methodology as Tiers 1-4 (real DOM assertions against `index.html` via `createVmSandbox`, no internal stubs).
- `T5.1`: REQ-P0-01 — `#optLines` offers a `30` option; default option remains `20`.
- `T5.2`, `T5.2b`, `T5.2c`: REQ-P0-02 — 応募用PDF button (`#btnSubPdf`) renders A4-portrait/20mm sheets into `#subRoot`, including the 40×30 contest combination specifically, and fully restores editor state (print guard, `#subRoot`, `submitting` class, injected `@page` style) after `afterprint`.
- `T5.3`, `T5.3b`: REQ-P0-03 — nombre prints sequential numbers bottom-center, continuous across 梗概→本文, and can be toggled off.
- `T5.4`, `T5.4b`, `T5.4c`: REQ-P0-04 — title + 梗概 merge at the head of the file (title only on page 1), empty title falls back to "（無題）", synopsis counter warns past 2000 chars (5-sheet guideline).
- `T5.5`, `T5.5b`: REQ-P0-05 — 400字詰換算 range hint outside 100–800 sheets; additional self-initiated check warning when the current 字詰め×行数 setting differs from the mandated 40×30 (not in the original request, added to prevent submitting a non-compliant layout by accident).
- `T5.6`: REQ-P0-06 — 5MB guidance is explicitly informational/manual (no byte-size computation exists client-side).
- `T5.7`: REQ-P0-02 — the new A4縦20mm `@page` rule is scoped to the submission print only; the pre-existing A4横8mm `@page` rule for the on-screen 原稿用紙PDF（印刷）feature is untouched.

While building Tier 5, three additional latent gaps in the Tier 1-4 mock DOM (`tests/e2e_runner.js`) were found and fixed — none were application bugs in `index.html`/`submit.html`:
1. `onXXX=` handler exceptions (e.g. `el.onclick = ...`, which is how every button in this project is wired) were silently swallowed by `dispatchEvent()`, same class of issue as the `addEventListener` path fixed earlier the same day — now logged and re-thrown.
2. `document.head` was never mocked (only `documentElement`/`body` were), so any standard `document.head.appendChild(...)` call threw.
3. `Element.prototype.remove()` was not implemented (only `parentNode.removeChild(child)` was) — pre-existing `download()` helper in `index.html` already called `a.remove()`, so this was a latent gap unrelated to this change. `removeChild()` was also fixed to null out the removed node's `parentNode`, matching real DOM behavior.

### Tier 6: Ad Monetization Phase — Reading Pages / Persistence / Ads / SEO / Analytics (21 Test Cases, added 2026-07-30)
Covers the 5 monetization-enabling feature requests layered on top of the P0-ready editor, with the same opaque-box discipline: assertions run against real files (`works.html`, `work.html`, the new `js/genko-*.js` modules, `supabase/schema.sql`, `SETUP.md`, `ads.txt`, `robots.txt`, `sitemap.xml`) via `createVmSandbox`/regex-on-source checks — no internal stubs, no relaxed assertions.

- **F6.1: `js/genko-engine.js` — engine parity (3 tests)**
  - `T6.1.1`: The single most structurally important new test — re-extracts `index.html`'s own embedded `<script>`, evaluates it in a fresh `node:vm` context, and diffs `layout()`/`metrics()`/`gridInnerHtml()` output against the ported `js/genko-engine.js` module across multiple text samples and grid configs (including the contest-mandated 40×30). Byte-identical output is the actual regression guard for "既存のJIS X 4051禁則処理エンジンには手を加えない" — verified by direct comparison, not by promise.
  - `T6.1.2`: `splitChapters` splits on `# 見出し` lines, falls back to one unnamed chapter when no heading exists.
  - `T6.1.3`: `paginate` slices columns by `linesPerPage` and always returns ≥1 page (including for very short bodies).
- **F6.2: `js/genko-backend.js` — safe no-op when unconfigured (2 tests)**
  - `T6.2.1`: With `window.GENKO_SUPABASE_URL`/`ANON_KEY` unset, `isConfigured()` is `false` and `listWorks`/`getWork`/`submitWork`/`incrementViewCount` all resolve to a graceful error object instead of throwing (dynamic `import()` never touches the network when unconfigured).
  - `T6.2.2`: `GENRES` in `genko-backend.js` exactly matches every `<option>` value in `submit.html`'s `#genre` select — prevents the two genre lists silently drifting apart.
- **F6.3: Ads confined to reading pages, lazy-loaded (4 tests)**
  - `T6.3.1`/`T6.3.2`: `index.html`/`submit.html` contain zero references to `genko-ads.js` or `adsbygoogle` — ads can never appear on the editor or the submission form.
  - `T6.3.3`: `works.html`/`work.html` each load `genko-ads.js` and declare an `#ad-slot-*` container.
  - `T6.3.4`: Structural (not textual-position) check that `loadAdSlot()`'s own function body only constructs an `IntersectionObserver` and calls `injectAd(...)` — it does not itself call `document.createElement("script")`. (This assertion was rewritten 2026-07-30 after an initial version incorrectly compared source-text positions of function *definitions* rather than actual call-graph laziness; see TEST_READY.md §0.)
- **F6.4: SEO / OGP / sitemap (4 tests)**
  - `T6.4.1`: `works.html`/`work.html` declare `og:title`/`og:description`/`og:url` meta tags.
  - `T6.4.2`: `robots.txt` references `sitemap.xml` and allows crawling.
  - `T6.4.3`: `sitemap.xml` is well-formed XML and lists the core static pages.
  - `T6.4.4`: `ads.txt` exists in IAB format.
- **F6.5: GA4 access analytics (2 tests)**
  - `T6.5.1`: `genko-analytics.js` never sends an implicit pageview — `gtag("config", ..., {send_page_view:false})` is required, and nothing fires until `GENKO_GA4_ID` is set.
  - `T6.5.2`: `works.html`/`work.html`/`submit.html` call `trackPageview()`; `index.html` (the editor) does not.
- **F6.6: Supabase schema / setup docs / config (4 tests)**
  - `T6.6.1`: `schema.sql` enables RLS and defines `increment_view_count` as `SECURITY DEFINER`.
  - `T6.6.2`: `schema.sql` defines no UPDATE/DELETE RLS policy for `anon` — only SELECT (published rows) and INSERT.
  - `T6.6.3`: `SETUP.md` instructs the user to create their own Supabase account and explicitly warns against exposing the `service_role` key client-side.
  - `T6.6.4`: `js/genko-config.js` declares all four integration points (`GENKO_SUPABASE_URL`, `GENKO_SUPABASE_ANON_KEY`, `GENKO_ADSENSE_CLIENT`, `GENKO_GA4_ID`), defaulting to `null` (fully disabled/safe) until the site owner configures them.
- **F6.7: Accessibility non-regression (2 tests)**
  - `T6.7.1`: `works.html`/`work.html` carry `aria-label`/`role` on key interactive/status regions (loading, error, pagination buttons).
  - `T6.7.2`: `index.html`/`submit.html`'s pre-existing `aria-label`s are unchanged by this phase.

### Tier 7: P1 Backlog — JSZip Local Bundling / Submission Link Placeholder Removal (5 Test Cases, added 2026-07-30)
Covers two items from the original P1 backlog that had been deferred while the P0/monetization work was in flight.
- **F7.1: JSZip is bundled locally (3 tests)** — `index.html` previously loaded JSZip from `cdnjs.cloudflare.com`; it is now vendored at `js/vendor/jszip.min.js` (fetched via `npm pack jszip@3.10.1`, MIT/GPLv3 dual-licensed) so Word (.docx) export keeps working offline or when a CDN is blocked. `T7.1.1` confirms the local `<script src="js/vendor/jszip.min.js">` reference and the absence of any remaining remote JSZip URL; `T7.1.2` confirms the vendored file is a genuine ~95KB build, not a placeholder; `T7.1.3` confirms the library-load-failure dialog copy no longer blames the old CDN host.
- **F7.2: No unresolved "coming soon" placeholders on the submission/reading path (2 tests)** — investigation found this item was already substantially resolved as a side effect of the Tier 6 persistence work: `submit.html`'s old "現段階ではデモのため、投稿データは送信されません" copy had already been replaced with real submission-and-view-link behavior. `T7.2.1`/`T7.2.2` lock this in as a permanent regression guard across all 4 live pages (`index.html`/`submit.html`/`works.html`/`work.html`): no placeholder text patterns, and every internal `*.html` link resolves to one of the four implemented pages.

---

## 5. Total Test Coverage Summary

| Test Tier | Description | Actual Test Count |
|-----------|-------------|-------------------|
| **Tier 1** | Feature Coverage | 30 |
| **Tier 2** | Boundary & Corner Cases | 26 |
| **Tier 3** | Cross-Feature Pairwise | 12 |
| **Tier 4** | Real-World Scenarios | 7 |
| **Tier 5** | P0 Change Request Acceptance (REQ-P0-01〜06) | 13 |
| **Tier 6** | Ad Monetization Phase (Reading Pages/Persistence/Ads/SEO/Analytics) | 21 |
| **Tier 7** | P1 Backlog (JSZip Local Bundling / Placeholder Removal) | 5 |
| **Total** | | **114** |

---

## 6. Execution Command & Guidelines

To execute the entire E2E test suite:
```bash
node --test tests/e2e_runner.js
```

All test cases perform genuine assertions on real HTML files, DOM trees, CSS tokens, and JavaScript execution contexts. Hardcoded test stubs or artificial test passes are strictly prohibited.

**2026-07-30 実測**: 114/114 pass、複数回連続実行で安定を確認（duration ~2.4〜2.6秒）。GENKO→GENKOUブランド変更に伴い、変更後の実際の文言に合わせてT1.1.1/T1.4.1/T3.8の期待値文字列を更新済み（アサーションを緩めたのではなく、意図的な表記変更に追随させたもの）。
