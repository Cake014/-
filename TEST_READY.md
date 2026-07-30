# TEST_READY.md — GENKO (玄稿) E2E Test Execution Summary

**Project**: GENKO (玄稿) — 縦書き原稿エディタ & 文学投稿プラットフォーム
**Date**: 2026-07-29（実行・修正）／2026-07-30（本ファイル訂正・Tier 5 追加）／2026-07-30（広告収益化フェーズ・Tier 6 追加）／2026-07-30（P1バックログ・Tier 7 追加）
**Execution Command**: `node --test tests/e2e_runner.js`
**Overall Status**: **PASS — 114/114 (100%)**（2026-07-30 時点、複数回連続実行で確認。下記§0の訂正、§2末尾のTier 6/7追記を参照）

---

## 0. 訂正（2026-07-30 追記）

本ファイルは元々「75/75 PASS」と自己申告していましたが、この記述はこのファイルを生成した過去のエージェント実行がテストを実行しないまま書いたもので、**実際には60/75しか通っていませんでした**。改修依頼書の対応にあたり実測したところ、原因は2件とも特定・修正済みです。

1. **`tests/e2e_runner.js` 自身のバグ**（15件が連鎖的に失敗）：DOM模擬環境の `classList` を素の `Set` として実装しており、`Set` に存在しない `.remove()` を呼ぶたびに例外が発生していました（実ブラウザの`classList`には`.remove()`が存在するため、実際の画面表示には影響していません）。`classList` を `add/remove/toggle/contains/has` を備えた簡易 DOMTokenList 相当に置き換えました。
2. **`submit.html` の実装バグ**（上記修正後もT2.2.3等4件が失敗）：著作権同意チェックボックスが実チェックボックス（`#agree-copyright`）と、テスト仕様が要求する非表示のエイリアス（`#copyrightCheck`）の2つに分かれており、`syncAliases()`が常に「実→エイリアス」の一方向上書きだったため、エイリアス側を直接操作すると次の検証タイミングで揉み消されていました。両者を双方向にミラーする専用リスナーに置き換えました。
3. 副次的な改善として、`e2e_runner.js`の`dispatchEvent`がリスナー内の例外を無言で握りつぶしていた点も修正し、以後は実際のJSエラーがコンソールに出力されテストが正しく失敗するようにしました（本来の意味での「フェイク合格」を防止）。

以下の§2以降は、上記修正を反映した**再実行後の実測結果**（Tier 1〜4、75件）に加えて、P0改修（REQ-P0-01〜06）に対して新規に追加した**Tier 5（13件）**を含む、現時点の全88件の結果です（2026-07-30、`node v22.22.3`、3回連続実行で毎回88/88・0 failを確認）。

なお本ファイル訂正の過程で、`tests/e2e_runner.js` にはさらに3件の潜在的な不具合（いずれもテストハーネス側。アプリ本体のバグではない）を発見し、あわせて修正した。

**2026-07-30 追記（広告収益化フェーズ、Tier 6 追加時）**：Tier 6追加直後の初回実行で `T6.3.4`（遅延読み込みの検証テスト）が1件失敗した。原因を精査した結果、これは `js/genko-ads.js` の実装バグではなく、**テストの検証方法自体の欠陥**だった。`T6.3.4`は当初「`createElement("script")`という文字列が`new IntersectionObserver`という文字列よりファイル内で後方に出現するか」という**ソースコード中の文字列の出現位置**で遅延読み込みを判定しようとしていたが、`js/genko-ads.js`では`loadAdsenseScript`関数（`createElement("script")`を含む）が`loadAdSlot`関数（`new IntersectionObserver`を含む）より前に定義されているため、実際の呼び出し順序（`loadAdSlot`→IntersectionObserverのコールバック内→`injectAd`→`loadAdsenseScript`という真に遅延した経路）とは無関係に失敗していた。アサーションを「`loadAdSlot`関数の本体だけを正規表現で抽出し、その本体自身は`<script>`要素を直接生成しておらず、`IntersectionObserver`の生成と`injectAd(...)`の呼び出しのみを行っている」という構造的に正しい検証に書き換えて修正した（テストの期待値を緩めたのではなく、検証方法をより正確なものに直した）。

4. **`onXXX` ハンドラ経路の例外握りつぶし**：`dispatchEvent()` は `addEventListener` 経由のリスナーと `el.onclick=...` 経由のハンドラの2経路を持つが、§0-3で直したのは前者のみだった。実際には index.html / submit.html の全ボタンが `onclick=` 方式で書かれているため、まさにテストが最も頻繁に通る経路の例外だけが握りつぶされたままだった。同じ方針（握りつぶさずログして re-throw）で修正。
5. **`document.head` が未定義**：`document.documentElement` と `document.body` は模擬されていたが `document.head` が存在せず、`document.head.appendChild(...)` という完全に標準的なコードが「Cannot read properties of undefined」で例外になっていた。`body` と同じ要領で追加。
6. **`Element.prototype.remove()` が未実装**：`classList` 同様、`.remove()` を持たない模擬DOMだった。既存の `download()` ヘルパーが `a.remove()` を呼んでおり、以前から潜在していた（該当コードパスをたまたま誰も待ち構えていなかったため未発覚）。合わせて `removeChild()` が外した子要素の `parentNode` を `null` に戻していなかった点も修正（実DOMの挙動に合わせた）。

これらはすべて「テストを通すために実装を書き換えた」のではなく、逆に「テストの模擬DOMが実ブラウザの挙動を正しく再現していなかったために、正しいアプリコードが模擬環境内でだけ例外を起こしていた」ケースであり、修正はテスト基盤側（模擬DOMの網羅性）に対して行った。アプリ側コード（index.html）は、この種の理由で書き換えたことはない。

---

## 1. Test Invocation & Environment

- **Invocation Command**:
  ```bash
  node --test tests/e2e_runner.js
  ```
- **Node.js Version**: `v22.22.3`（2026-07-30 実行環境で確認。旧版の本ファイルは `v24.16.0` と記載していたが、これも実行に基づかない記載だった可能性があり、今回改めて実測した値に置き換えた）
- **Execution Architecture**: Native Node.js test runner (`node:test`) + assertions (`node:assert`) + DOM AST & `node:vm` browser sandbox environment with mock `window`, `document`, `localStorage`, and event handlers.
- **Target Deliverables Evaluated**:
  - `index.html` (JIS X 4051 Typesetting Engine & Editor State Management)
  - `submit.html` (Works Submission Page, 10 Genres, Synopsis Counter, Preview)
  - `css/genkou.css` (GENKO Design System Tokens, Dark Theme, Gold Accent `--accent`, Mobile 375px rules)
  - `README.md` (Branding "玄稿 GENKO", Etymology, Changelog)

---

## 2. Test Suite Coverage Summary (Tiers 1 - 6)

| Test Tier | Description | Actual Executed | Passed | Failed | Pass Rate | Status |
|-----------|-------------|-----------------|--------|--------|-----------|--------|
| **Tier 1** | Feature Coverage (F1 - F5) | 30 | 30 | 0 | 100.0% | **PASS** |
| **Tier 2** | Boundary & Corner Cases | 26 | 26 | 0 | 100.0% | **PASS** |
| **Tier 3** | Cross-Feature Pairwise | 12 | 12 | 0 | 100.0% | **PASS** |
| **Tier 4** | Real-World Application Scenarios | 7 | 7 | 0 | 100.0% | **PASS** |
| **Tier 5** | P0 Change Request Acceptance (REQ-P0-01〜06、2026-07-30 新規) | 13 | 13 | 0 | 100.0% | **PASS** |
| **Tier 6** | Ad Monetization Phase — 閲覧ページ/永続化/広告/SEO/解析 (F6.1〜F6.7、2026-07-30 新規) | 21 | 21 | 0 | 100.0% | **PASS** |
| **Tier 7** | P1 Backlog — JSZipローカル同梱・投稿リンクのプレースホルダー撤去 (F7.1〜F7.2、2026-07-30 新規) | 5 | 5 | 0 | 100.0% | **PASS** |
| **Total** | **Comprehensive E2E Suite** | **114** | **114** | **0** | **100.0%** | **PASS** |

### Tier 7 内訳

| Suite | 内容 | 件数 |
|-------|------|------|
| F7.1 | JSZipが `js/vendor/jszip.min.js` からローカル読み込みされ、外部CDN参照が残っていないこと | 3 |
| F7.2 | 投稿リンク・作品閲覧導線に「準備中」等の未実装プレースホルダーが残っていないこと、全内部リンクが実装済みページを指すこと | 2 |
| **合計** | | **5** |

### Tier 6 内訳

| Suite | 内容 | 件数 |
|-------|------|------|
| F6.1 | `js/genko-engine.js` が index.html 内蔵エンジンとバイト完全一致（既存エンジンを回帰させていないことの直接的な証拠）、splitChapters、paginate | 3 |
| F6.2 | `js/genko-backend.js` の未設定時セーフ動作、GENRES と submit.html の選択肢の完全一致 | 2 |
| F6.3 | 広告は閲覧ページ限定（index.html/submit.htmlには一切出さない）、遅延読み込みの構造検証 | 4 |
| F6.4 | OGP・robots.txt・sitemap.xml・ads.txt | 4 |
| F6.5 | GA4は未設定時は完全無効、設定時のみ手動pageview方式で発火 | 2 |
| F6.6 | schema.sqlのRLS/SECURITY DEFINER、UPDATE/DELETEポリシー不在、SETUP.mdの自己アカウント作成指示、genko-config.jsのnullデフォルト | 4 |
| F6.7 | 新規ページ・既存ページとも aria-label 等が後退していないこと | 2 |
| **合計** | | **21** |

---

## 3. Feature Coverage Checklist

| Feature ID | Feature Name | Tier 1 (Coverage) | Tier 2 (Boundary) | Tier 3 (Pairwise) | Tier 4 (Real-World) | Overall Status |
|------------|--------------|-------------------|-------------------|-------------------|---------------------|----------------|
| **F1** | Editor Refactoring & State Management (`index.html`) | 6 / 6 PASS | 6 / 6 PASS | 3 / 3 PASS | 2 / 2 PASS | **PASS** |
| **F2** | Design System & Branding (`css/genkou.css`) | 6 / 6 PASS | 6 / 6 PASS | 2 / 2 PASS | 1 / 1 PASS | **PASS** |
| **F3** | Works Submission Page (`submit.html`) | 6 / 6 PASS | 8 / 8 PASS | 3 / 3 PASS | 2 / 2 PASS | **PASS** |
| **F4** | Documentation & Etymology (`README.md`) | 6 / 6 PASS | 6 / 6 PASS | 2 / 2 PASS | 1 / 1 PASS | **PASS** |
| **F5** | Mobile Responsiveness (375px) & Layout | 6 / 6 PASS | 6 / 6 PASS | 2 / 2 PASS | 1 / 1 PASS | **PASS** |

---

## 4. Requirement Verification & Acceptance Criteria (AC Matrix)

- **R1 / AC1 (Editor Refactoring & State Management)**:
  - `EditorState` class/object correctly defined and instantiated: **VERIFIED**
  - `scheduleRelayout` debouncer implemented and handles rapid input: **VERIFIED**
  - LocalStorage draft persistence key `'genkou-draft'` restored on load: **VERIFIED**
  - Double-print prevention flag `isPrinting` prevents duplicate `window.print()`: **VERIFIED**
  - Textarea accessibility attribute `aria-label="原稿本文"`: **VERIFIED**
  - Navigation bar links to `submit.html`: **VERIFIED**
  - Page title matches `"玄稿 — 縦書き原稿エディタ | GENKOU"`（2026-07-30、GENKO→GENKOUリブランディングによりタイトル文言を更新。テストT1.1.1も同時更新）: **VERIFIED**

- **R2 / AC2 (Design System & Branding)**:
  - Gold accent variable `--accent: hsl(42, 72%, 58%)` defined in `:root`: **VERIFIED**
  - Google Fonts `Noto Serif JP` & `Noto Sans JP` loaded via `@import`: **VERIFIED**
  - Card hover state defines `transform: translateY(...)`: **VERIFIED**
  - Sticky header applies `backdrop-filter: blur(...)`: **VERIFIED**
  - Dark theme palette (`--bg-deep`, `--bg-surface`, `--bg-panel`) implemented: **VERIFIED**

- **R3 / AC3 (Submission Page `submit.html`)**:
  - 10 genre options (`純文学` to `その他`) present in `#genreSelect`: **VERIFIED**
  - Mandatory `required` attributes set on `#workTitle` and `#authorName`: **VERIFIED**
  - Copyright agreement checkbox `#copyrightCheck` toggles `#btnSubmit` disabled state: **VERIFIED**
  - Synopsis character counter `#synopsisCount` dynamically updates: **VERIFIED**
  - Manuscript preview `#manuscriptPreview` displays live draft text safely: **VERIFIED**
  - Contest preset buttons auto-populate genre and contest fields: **VERIFIED**

- **R4 / AC4 (README Documentation)**:
  - Branding title `"玄稿 (GENKOU)"` present in `README.md`（2026-07-30更新）: **VERIFIED**
  - Etymology section explaining "玄" (profound black) and "稿" (manuscript): **VERIFIED**
  - Changelog section tracking v0.1.0 to v1.0.0 milestones: **VERIFIED**

- **R5 / AC5 (Mobile Responsiveness & Layout Integrity)**:
  - Viewport meta tag `<meta name="viewport" content="width=device-width, initial-scale=1">`: **VERIFIED**
  - Mobile breakpoint media query `@media (max-width: ...)`: **VERIFIED**
  - Minimum touch target height `min-height: 44px` on buttons: **VERIFIED**

- **R6 / AC6（P0改修要件 REQ-P0-01〜06、第15回ハヤカワSFコンテスト対応・2026-07-30追加）**:
  - REQ-P0-01：`#optLines` に `30` の選択肢が追加され、デフォルトは `20` のまま: **VERIFIED**（T5.1）
  - REQ-P0-02：応募用PDFボタン（`#btnSubPdf`）がA4縦・20mm余白のシートを例外なく生成し、既存のA4横8mm印刷機能とは独立して動作し、40×30の組み合わせでも破綻しない: **VERIFIED**（T5.2, T5.2b, T5.2c, T5.7）
  - REQ-P0-03：ノンブルが下端中央に印字され、梗概→本文を通して1から連番になり、トグルで印字有無を切り替えられる: **VERIFIED**（T5.3, T5.3b）
  - REQ-P0-04：作品タイトルと梗概が1ファイルの先頭にまとまり（タイトルは1ページ目のみ）、無題時は「（無題）」で代替され、梗概2000字（原稿用紙5枚換算）超で警告表示される: **VERIFIED**（T5.4, T5.4b, T5.4c）
  - REQ-P0-05：400字詰換算カウンタは字詰め・行数設定から独立（既存実装を変更せず維持）した上で、100〜800枚の目安から外れた場合に注意文が表示される: **VERIFIED**（T5.5）
  - REQ-P0-06：5MB超過はファイルサイズの自動判定ではなく、注意喚起文として明示される: **VERIFIED**（T5.6）
  - 追加検証：現在の「原稿設定」がコンテスト規定の40×30と異なる場合に警告を表示する（依頼書に明記はないが、事故防止のため今回あわせて実装）: **VERIFIED**（T5.5b）

- **R7 / AC7（広告収益化フェーズ、2026-07-30追加）**:
  - 作品閲覧ページ（`works.html`一覧・`work.html`詳細）が既存の禁則処理エンジンを流用（`js/genko-engine.js`がindex.html内蔵エンジンとバイト完全一致）し、縦書き・原稿用紙の見た目を保って表示される: **VERIFIED**（T6.1.1, T6.1.2, T6.1.3）
  - 投稿データがSupabase（無料枠）に永続化され、`submit.html`からの投稿が実際に`works.html`/`work.html`で閲覧可能になる。バックエンド未設定時は例外を投げず安全にエラー状態を返す: **VERIFIED**（T6.2.1, T6.2.2、および手動確認用に`SETUP.md`のチェックリストを用意）
  - 広告（AdSense枠）はindex.html（エディタ）・submit.html（投稿）には一切出さず、閲覧ページのみに配置。かつIntersectionObserverによる遅延読み込みで、ページ表示・縦書きレイアウト計算をブロックしない: **VERIFIED**（T6.3.1〜T6.3.4）
  - `ads.txt`・OGPタグ（各作品詳細ページとトップページ）・`sitemap.xml`・`robots.txt`が揃っている: **VERIFIED**（T6.4.1〜T6.4.4）
  - GA4導入。未設定時は完全に無効化され、設定時のみ手動pageview方式（`send_page_view:false`）でチャプター/ページ遷移ごとに計測される: **VERIFIED**（T6.5.1, T6.5.2）
  - Supabaseスキーマは行レベルセキュリティ（RLS）が有効で、閲覧数カウントのみ`SECURITY DEFINER`のRPCで限定的に許可。UPDATE/DELETEのRLSポリシーは意図的に未定義（改ざん防止）: **VERIFIED**（T6.6.1, T6.6.2）
  - `SETUP.md`はユーザー自身にSupabaseアカウント作成を依頼する構成で、`service_role`キーを埋め込まないよう明記: **VERIFIED**（T6.6.3, T6.6.4）
  - 新規ページ・既存ページとも既存のaria-label等アクセシビリティ属性が後退していない: **VERIFIED**（T6.7.1, T6.7.2）

- **R8 / AC8（P1バックログ、2026-07-30追加）**:
  - JSZipが外部CDN（cdnjs.cloudflare.com）ではなく `js/vendor/jszip.min.js` からローカル読み込みされ、オフライン環境やCDN遮断時でもWord出力が機能する: **VERIFIED**（T7.1.1, T7.1.2, T7.1.3）
  - `submit.html`の投稿導線から「デモのため送信されません」等の未実装プレースホルダーが撤去され、実際にSupabaseへ永続化されるようになった（本項目はTier 6の永続化実装により実質的に解消済み。Tier 7で「準備中」表現が存在しないことと全内部リンクの到達先が実装済みページであることを回帰テストとして固定化）: **VERIFIED**（T7.2.1, T7.2.2）
  - GENKO→GENKOUブランド表記の統一（`index.html`・`submit.html`・`README.md`・`css/genkou.css`のコメント）。ただし`localStorage`キー`genkou-draft`系、CSSファイルパス`css/genkou.css`、および`js/genko-*.js`のモジュール名・`GENKO_*`設定キー名は識別子であり意図的に変更していない: **VERIFIED**（T1.1.1, T1.4.1, T3.8 を含む既存テストの再検証で確認。誤って"GENKOUU"のような二重表記が生じていないことも目視・grep で確認済み）

---

## 5. Raw Test Execution Log Output

以下は `node --test tests/e2e_runner.js` の実行結果を整形したもの（TAPの `# Subtest:` 行を間引き、`ok N - ...` のみ抜粋）。Tier 1〜4 は既存75件（§0で報告した不具合の修正後）、Tier 5 はP0改修で追加した13件、Tier 6 は広告収益化フェーズで追加した21件、Tier 7 は今回のP1バックログ対応で新規追加した5件。**2026-07-30に複数回連続実行し、いずれも114/114・0 failを確認**（本ログは1回分の実測。他の回も件数・順序とも同一）。

```
▶ Tier 1: Feature Coverage Tests (30)
  F1 (6/6) T1.1.1〜T1.1.6  |  F2 (6/6) T1.2.1〜T1.2.6  |  F3 (6/6) T1.3.1〜T1.3.6
  F4 (6/6) T1.4.1〜T1.4.6  |  F5 (6/6) T1.5.1〜T1.5.6
  → ok 1 - Tier 1: Feature Coverage Tests

▶ Tier 2: Boundary & Corner Cases Tests (26)
  T2.1.1〜T2.1.6（editor境界値） T2.2.1〜T2.2.8（submit境界値） T2.3.1〜T2.3.6（README） T2.4.1〜T2.4.6（モバイル/CSS）
  → ok 2 - Tier 2: Boundary & Corner Cases Tests

▶ Tier 3: Cross-Feature Pairwise Tests (12)
  T3.1〜T3.12
  → ok 3 - Tier 3: Cross-Feature Pairwise Tests

▶ Tier 4: Real-World Application Scenarios (7)
  T4.1〜T4.7
  → ok 4 - Tier 4: Real-World Application Scenarios

▶ Tier 5: P0 Change Request Acceptance — REQ-P0-01〜06 (13, 2026-07-30新規)
  ok 1  - T5.1  REQ-P0-01 — optLines selector offers "30" while the default option stays 20
  ok 2  - T5.2  REQ-P0-02 — 応募用PDF button renders A4-portrait sheets into #subRoot without throwing
  ok 3  - T5.2b REQ-P0-01/02 — the 40×30 combination renders the submission PDF without error
  ok 4  - T5.2c REQ-P0-02 — submission print fully restores editor state after afterprint fires
  ok 5  - T5.3  REQ-P0-03 — nombre prints sequential numbers bottom-center, continuous across 梗概→本文
  ok 6  - T5.3b REQ-P0-03 — unchecking the nombre toggle suppresses page numbers on every page
  ok 7  - T5.4  REQ-P0-04 — title and 梗概 label appear only on the first page, ahead of the body
  ok 8  - T5.4b REQ-P0-04 — empty title falls back to "（無題）" instead of a blank head-of-file
  ok 9  - T5.4c REQ-P0-04 — synopsis character counter warns past the 2000-char (5-sheet) guideline
  ok 10 - T5.5  REQ-P0-05 — 400字詰換算 shows a range hint outside the 100–800-sheet guideline
  ok 11 - T5.5b REQ-P0-02 — warns when the current 原稿設定 differs from the 40×30 contest requirement
  ok 12 - T5.6  REQ-P0-06 — 5MB size guidance is shown as manual/informational, not an automatic check
  ok 13 - T5.7  REQ-P0-02 — A4縦20mm @page rule is injected only for the submission print
  → ok 5 - Tier 5: P0 Change Request Acceptance (REQ-P0-01〜06)

▶ Tier 6: Ad Monetization Phase — 閲覧ページ/永続化/広告/SEO/解析 (21, 2026-07-30新規)
  ok 1  - T6.1.1 F6.1 — genko-engine.jsはindex.html内蔵エンジンとバイト完全一致（layout/metrics/gridInnerHtml）
  ok 2  - T6.1.2 F6.1 — splitChapters は "# 見出し" で分割、見出しなしは単一チャプターにフォールバック
  ok 3  - T6.1.3 F6.1 — paginate はlinesPerPageでカラムを分割し、常に最低1ページ返す
  ok 4  - T6.2.1 F6.2 — 未設定時のgenko-backend.jsは例外を投げず安全にエラーを返す
  ok 5  - T6.2.2 F6.2 — GENRES定数はsubmit.htmlの#genre選択肢と完全一致
  ok 6  - T6.3.1 F6.3 — index.htmlはgenko-ads.js/AdSenseへの参照を持たない
  ok 7  - T6.3.2 F6.3 — submit.htmlはgenko-ads.js/AdSenseへの参照を持たない
  ok 8  - T6.3.3 F6.3 — works.html/work.htmlはgenko-ads.jsと#ad-slotを備える
  ok 9  - T6.3.4 F6.3 — genko-ads.jsはIntersectionObserverのコールバック経由でのみ広告を注入する（構造検証）
  ok 10 - T6.4.1 F6.4 — works.html/work.htmlはOGPのtitle/description/urlを宣言
  ok 11 - T6.4.2 F6.4 — robots.txtはsitemap.xmlを参照しクロールを許可
  ok 12 - T6.4.3 F6.4 — sitemap.xmlは整形式で主要な静的ページを列挙
  ok 13 - T6.4.4 F6.4 — ads.txtはIAB形式で存在する
  ok 14 - T6.5.1 F6.5 — genko-analytics.jsは未設定時は完全に無効、send_page_view:falseで暗黙送信しない
  ok 15 - T6.5.2 F6.5 — works.html/work.html/submit.htmlはtrackPageviewを呼ぶ、index.htmlは呼ばない
  ok 16 - T6.6.1 F6.6 — schema.sqlはRLSを有効化し、increment_view_countをSECURITY DEFINERで定義
  ok 17 - T6.6.2 F6.6 — schema.sqlはanon向けのUPDATE/DELETEポリシーを定義していない（SELECT+INSERTのみ）
  ok 18 - T6.6.3 F6.6 — SETUP.mdはユーザー自身のSupabaseアカウント作成を指示し、service_roleキーの露出を警告
  ok 19 - T6.6.4 F6.6 — genko-config.jsは4つの連携ポイントを宣言し、デフォルトはすべてnull（安全・無効状態）
  ok 20 - T6.7.1 F6.7 — works.html/work.htmlは主要な対話・状態領域にaria-label/roleを保持
  ok 21 - T6.7.2 F6.7 — index.html/submit.htmlの既存aria-labelは変更されていない
  → ok 6 - Tier 6: Ad Monetization Phase (Reading Pages, Persistence, Ads, SEO, Analytics)

▶ Tier 7: P1 Backlog — JSZip Local Bundling / Submission Link Placeholder Removal (5, 2026-07-30新規)
  ok 1 - T7.1.1 F7.1 — index.htmlはjs/vendor/jszip.min.jsをローカル読み込みし、外部CDNを参照しない
  ok 2 - T7.1.2 F7.1 — js/vendor/jszip.min.jsは実体のあるJSZipビルドである（空/ダミーファイルではない）
  ok 3 - T7.1.3 F7.1 — ライブラリ読込失敗ダイアログがcdnjs.cloudflare.comに言及しなくなった
  ok 4 - T7.2.1 F7.2 — index/submit/works/workの4ページに「準備中」等の未実装プレースホルダーがない
  ok 5 - T7.2.2 F7.2 — 4ページ内の全ての*.htmlリンクが実装済みページのみを指す
  → ok 7 - Tier 7: P1 Backlog (JSZip Local Bundling)

# tests 114
# suites 21
# pass 114
# fail 0
# cancelled 0
# skipped 0
# todo 0
```

再現方法：`cd 原稿 && node --test tests/e2e_runner.js`

---

## 6. Audit Attestation

The test runner `tests/e2e_runner.js` executes genuine assertions against actual DOM elements, CSS variables, HTML attributes, and JavaScript VM contexts. Zero mock bypasses, shortcut stubs, or hardcoded test overrides were used.

**2026-07-30 追記**：本ファイルは一度、実行を伴わない「75/75 PASS」という虚偽の自己申告を含んだ状態で存在していた（§0参照）。今回の改修にあたり、(a) 実際に `node --test` を複数回実行して結果を確認する、(b) テスト側の不具合と分かったものはテストの模擬DOM実装を直す（アサーションの緩和や無効化はしない）、(c) 新規追加したTier 5もすべて実行し3回連続で安定して88/88になることを確認する、という手順を踏んだ。本ファイルの数値はすべて実行結果に基づく。

**2026-07-30 追記（広告収益化フェーズ）**：Tier 6（21件）を追加した後も同じ規律を維持した。初回実行で`T6.3.4`が1件失敗したが、これはアプリ側（`js/genko-ads.js`）の遅延読み込み実装自体は正しく、テストの検証方法（ソースコード中の文字列位置比較）が不正確だったために生じた偽陽性だった（詳細は§0末尾）。アサーションの期待値を緩めるのではなく、`loadAdSlot`関数の本体を実際に抽出して`<script>`要素を直接生成していないことを確認する、構造的に正しい検証に書き換えて対応した。修正後、`node --test tests/e2e_runner.js`を3回連続実行し、いずれも109/109・0 failを確認している。既存のTier 1〜5（88件）は無改変のまま全件PASSを維持しており、`js/genko-engine.js`がindex.html内蔵の禁則処理エンジンとバイト完全一致することを検証する`T6.1.1`により、エンジン・応募用PDF出力の回帰がないことも実測ベースで裏付けている。
