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

---

## 5. Total Test Coverage Summary

| Test Tier | Description | Minimum Target | Actual Test Count |
|-----------|-------------|----------------|-------------------|
| **Tier 1** | Feature Coverage | ≥ 25 | 30 |
| **Tier 2** | Boundary & Corner Cases | ≥ 25 | 26 |
| **Tier 3** | Cross-Feature Pairwise | ≥ 10 | 12 |
| **Tier 4** | Real-World Scenarios | ≥ 5 | 7 |
| **Total** | | **≥ 65** | **75** |

---

## 6. Execution Command & Guidelines

To execute the entire E2E test suite:
```bash
node --test tests/e2e_runner.js
```

All test cases perform genuine assertions on real HTML files, DOM trees, CSS tokens, and JavaScript execution contexts. Hardcoded test stubs or artificial test passes are strictly prohibited.
