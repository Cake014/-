# 玄稿 (GENKOU) — 縦書き原稿エディタ & 文学投稿プラットフォーム

小説（純文学・大衆小説）・戯曲・随筆・書評・日記・紀行・伝記・詩・ノンフィクションのみを対象にした、玄人向けインターネット文学投稿サイトの開発プロジェクト。

**このREADMEは、他のAIエージェント（Claude含む）がこのプロジェクトを引き継いで開発を継続できることを目的とした、開発内容の全体まとめです。** 個別の詳細は本ファイル末尾の「詳細ドキュメント一覧」から各ファイルを参照してください。

---

## 0. 現在の状態（2026-07-30 時点）

| 項目 | 状態 |
|---|---|
| 原稿執筆エディタ（`index.html`） | 完成。JIS X 4051準拠の禁則処理エンジン、ルビ・傍点・縦中横、原稿用紙PDF（画面印刷用・A4横）、応募用PDF（A4縦20mm、ハヤカワSFコンテスト対応）、Word(.docx)、txt出力 |
| 投稿ページ（`submit.html`） | 完成。10ジャンル選択、著作権規約同意、文字数カウンター、ライブプレビュー、コンテストプリセット、**Supabaseへの実データ永続化**（要ユーザー自身のセットアップ、§4参照） |
| 作品閲覧ページ（`works.html` 一覧 / `work.html` 詳細） | 完成。ジャンル絞り込み・新着/人気順、縦書きチャプター/ページ分割表示（原稿エディタと同一の禁則処理エンジンを流用） |
| 収益化基盤 | 完成（未設定時は安全に無効）。`ads.txt`、閲覧ページ限定の遅延読み込み広告枠、GA4アクセス解析、OGP/sitemap.xml/robots.txt |
| デザインシステム（`css/genkou.css`） | 完成。ダークテーマ、ゴールドアクセント (`--accent: hsl(42, 72%, 58%)`)、Noto Serif/Sans JP フォント |
| テストインフラ（`tests/e2e_runner.js`） | **114/114 全件PASS**（複数回連続実行で安定確認済み） |
| バックエンド（Supabase） | **コード側は完成。ただし実際のSupabaseプロジェクト作成・APIキー設定はユーザー自身が未実施**（`js/genko-config.js` は全項目 `null` のまま＝安全な無効状態） |
| 広告（AdSense）・アクセス解析（GA4） | **コード側は完成。ただし実際のクライアントID／測定IDの設定はユーザー自身が未実施** |

現時点で「未完了・要着手」のタスクはバックログには残っていない。次に着手すべきことがあるとすれば、(a) ユーザー自身によるSupabase/AdSense/GA4の実アカウント設定（Claudeは代行不可）、(b) §8「既知の制限・将来の拡張候補」に挙げた項目、のいずれか。

---

## 1. プロジェクトの背景・理念

### 1.1 課題意識

- 既存のネット小説サイトは「ラノベ」的な軽い文学が中心で、文学賞にそのまま提出できる水準の原稿を書ける場がない。
- 本格的な縦書き・原稿用紙執筆ソフトは egword Universal 2 がほぼ唯一の選択肢だが、高価で若い書き手には手が出しにくい。
- 無料で使え、かつ様々な文学賞の応募形式に対応した出力ができる原稿執筆機能が必要。

### 1.2 語源・ブランド理念（Etymology）

**玄稿（GENKOU）**という名称は、以下のふたつの文字と理念に由来する。

- **玄（GEN）**：奥深い、黒い、質素でありながら真理を秘めた文学の深遠さ・玄人性の象徴。
- **稿（KOU）**：推敲を重ね、魂を込めて紡ぎ出される原稿・文章。

既存のライトノベル中心サイトとは一線を画し、文学賞へそのまま応募できる水準の原稿執筆環境と本格的な投稿プラットフォームを提供する。

> **注意（ブランド表記について）**: 2026-07-30に表示ブランド名を `GENKO` → `GENKOU` へ統一した。ただし以下の**識別子（プログラム上のキー・パス名）は意図的に変更していない**。今後の作業でも変更しないこと。
> - `localStorage` キー: `genkou-draft`, `genkou-draft-title`, `genkou-draft-synopsis`
> - CSSファイルパス: `css/genkou.css`（ファイル名・変数名とも変更なし）
> - JSモジュール名: `js/genko-*.js`（`genko-engine.js` / `genko-backend.js` / `genko-ads.js` / `genko-analytics.js` / `genko-config.js`）
> - 設定変数名: `GENKO_SUPABASE_URL` / `GENKO_SUPABASE_ANON_KEY` / `GENKO_ADSENSE_CLIENT` / `GENKO_GA4_ID`
>
> ブランド表記を統一する際は「表示用の文言（title・見出し・OGP・コピーライト表記）」のみを変更し、上記の識別子には触れないこと。誤って `GENKOUU` のような二重表記を生成しないよう注意すること（実際に過去このミスが起きかけた経緯がある）。

### 1.3 対応ジャンル（固定・10種類）

`submit.html` の `#genre` セレクトと `js/genko-backend.js` の `GENRES` 定数、`supabase/schema.sql` の CHECK 制約の3箇所で完全に一致させている（`T6.2.2`で自動検証）。

```
小説（純文学）, 小説（大衆）, 戯曲, 随筆, 書評, 日記, 紀行, 伝記, 詩, ノンフィクション
```

この10ジャンルリストを変更する場合は、**必ず上記3箇所を同時に変更**すること（どれか1箇所だけ変更すると投稿が失敗するか、テストが落ちる）。

---

## 2. ディレクトリ構成（全ファイル）

```
.
├── README.md                       このファイル（プロジェクト全体の開発サマリー・引き継ぎ資料）
├── DEVELOPMENT.md                  組版エンジンの設計・検証の詳細まとめ（初期開発時）
├── SITE_SPEC_DRAFT.md              投稿サイト仕様のたたき台（初期構想メモ）
├── MONETIZATION_PLAN.md            収益化・集客プランの検討記録（歴史的記録。作成時点の古いブランド表記のまま残置）
├── SETUP.md                        Supabase永続化のセットアップ手順（ユーザー自身が行う作業）
├── TEST_INFRA.md                   E2Eテストインフラの仕様書（Tier1〜7、全114ケースの内容説明）
├── TEST_READY.md                   E2Eテスト実行結果サマリー（実測ログ・監査証跡）
│
├── index.html                      縦書き原稿執筆エディタ本体（禁則処理エンジン埋め込み、単一HTMLファイル）
├── submit.html                     作品投稿ページ（Supabaseへの永続化を実装済み）
├── works.html                      作品一覧ページ（ジャンル絞り込み・新着/人気順）
├── work.html                       作品詳細・閲覧ページ（縦書きチャプター/ページ表示）
├── indexのコピー.html               ※未使用の古い試作ファイル。どのページからもリンクされていない残骸。削除しても支障なし
│
├── css/
│   ├── genkou.css                  デザインシステム本体（CSS変数・コンポーネント・レスポンシブ）
│   └── genko-reader.css            閲覧ページ専用（原稿用紙の見た目を再現する縦書きグリッドCSS）
│
├── js/
│   ├── genko-engine.js             禁則処理エンジンの移植版（index.html本体と“バイト完全一致”を維持する必要がある。§5参照）
│   ├── genko-backend.js            Supabaseクライアントのラッパー（listWorks/getWork/submitWork/incrementViewCount）
│   ├── genko-ads.js                広告の遅延読み込み（IntersectionObserverゲート）
│   ├── genko-analytics.js          GA4ラッパー（手動pageview方式）
│   ├── genko-config.js             サイト運営者が値を書き込む設定ファイル（初期状態は全項目null＝無効）
│   └── vendor/
│       └── jszip.min.js            JSZip 3.10.1（Word書き出し用、外部CDNではなくローカル同梱）
│
├── supabase/
│   └── schema.sql                  works テーブル定義・RLSポリシー・PVカウント用RPC関数
│
├── .github/workflows/
│   └── keep-supabase-awake.yml     Supabase無料枠の7日間無アクセス自動停止を防ぐ定期ping（GitHub Actions、無料枠内）
│
├── ads.txt                         IAB標準のads.txt（プレースホルダーのpublisher ID。AdSense審査通過後に本物へ差し替え要）
├── robots.txt                      クローラー許可 + sitemap.xml参照
├── sitemap.xml                     静的ページのみ列挙（動的な作品詳細ページは列挙していない。§8参照）
│
└── tests/
    └── e2e_runner.js                E2Eテストランナー（Node.js標準の node:test、114ケース）
```

---

## 3. アーキテクチャ概要

### 3.1 原稿執筆エディタ（`index.html`）— 最重要・最も壊してはいけない部分

単一HTMLファイルに、**JIS X 4051準拠の決定論的な禁則処理エンジン**が埋め込まれている。ビルドツールなし、外部依存はJSZip（ローカル同梱）のみ。

エンジンの中核関数（すべて `index.html` の `<script>` 内に実装）:

- `parseSource(src, opt)` — 入力テキストを解析し、ルビ（`羅生門《らしょうもん》`, `｜彼女《あのひと》`）、傍点（`《《強調》》`）、縦中横（`25`のような半角数字2桁）を抽出する
- `packLine` / `buildLine` — 1行分の文字を禁則規則に従って詰める（行頭禁則・行末禁則・分離禁止・追い込み・ぶら下げ・追い出し・ルビ/欧文の分断回避）
- `layout(paras, opt)` — 段落配列を原稿用紙のマス目（列×行）にレイアウトする
- `metrics(opt)` / `hanshinOn(opt)` — 版面（マスのピクセルサイズ・版心の有無）を計算する
- `gridInnerHtml(cols, rubyRuns, opt, G)` — レイアウト結果をHTMLに描画する

**なぜLLMを使わないのか**（`DEVELOPMENT.md` §2に詳細）: 文学賞入稿という用途では「同じ原稿から常に同じ組版結果が出る」ことが必須要件であり、LLM推論のような非決定的な処理とは根本的に相性が悪い。禁則処理・追い込み・追い出し・ぶら下げはJIS X 4051が定める規則がそのまま決定的アルゴリズムとして実装できるため、LLMを挟む必然性がないと判断した経緯がある。**この方針は今後も維持すること。組版エンジンにLLM/生成AIを組み込む変更は行わないこと。**

出力機能:
- **原稿用紙PDF（画面印刷用）**: A4横・余白8mm。ブラウザの`window.print()`を利用
- **応募用PDF**: A4縦・余白20mm（第15回ハヤカワSFコンテスト対応、2026-07-30のP0改修で追加）。タイトル・梗概・本文を1ファイルに結合し、ノンブル（下端中央、通し番号）を印字する。画面印刷用とは別の`@page`ルールを動的に注入することで共存させている
- **Word（.docx）**: 外部依存なしでOOXMLを直接組み立ててZIP化（JSZip使用）。縦書き・ルビ・傍点・縦中横に対応
- **テキスト（.txt）**: 段落頭の一字下げを反映したプレーンテキスト

### 3.2 閲覧ページ（`works.html` / `work.html`）とエンジンの再利用

`js/genko-engine.js` は `index.html` の禁則処理エンジンを**そのまま関数として切り出したポート版**（純粋関数、`index.html`をimportしているわけではない）。閲覧ページはこのポート版を使い、原稿用紙の見た目のまま作品を縦書き表示する。

**重要な設計上の保証**: `tests/e2e_runner.js` の `T6.1.1` テストが、`index.html` に埋め込まれた実際のエンジンをNode.jsの`vm`で直接評価し、`js/genko-engine.js`の出力とバイト単位で比較して一致することを検証している。**この一致こそが「既存エンジンを回帰させていない」ことの直接的な証拠**であり、将来 `index.html` のエンジン部分を変更する場合は、必ず `js/genko-engine.js` 側にも同じ変更を反映し、`T6.1.1` が通ることを確認すること（逆に `genko-engine.js` だけ変更するのも同様にNG）。

`work.html` はチャプター（`# 見出し`で分割、`splitChapters()`）とページ（`paginate()`、`linesPerPage`件のカラムごとに分割）の単位で表示し、ページ送りのたびにGA4のpageviewイベントを発火する。

### 3.3 投稿・永続化（`submit.html` → Supabase）

`submit.html` はフォーム送信時に `window.GenkoBackend.submitWork(...)` を呼び、Supabaseの `works` テーブルにINSERTする。投稿成功後、「投稿した作品を見る」リンクが `work.html?id=...` を指すよう動的に設定される。

`js/genko-backend.js` はSupabase JS SDKを **`import("https://esm.sh/@supabase/supabase-js@2")` で動的インポート**しており、`js/genko-config.js` が未設定（`null`）の間はネットワークに一切アクセスせず、常に安全なエラーオブジェクトを返す（例外を投げない）。この「未設定時は完全に無害」という設計は今後の変更でも維持すること（`T6.2.1`で検証）。

DBスキーマ（`supabase/schema.sql`）:
- `works` テーブル：`title`/`author_name`/`genre`（CHECK制約で10ジャンルに限定）/`synopsis`/`tags`/`body`/`chars_per_line`/`lines_per_page`/`status`（`published`|`hidden`）/`view_count`/`created_at`
- Row Level Security有効。匿名ユーザー(`anon`)には **SELECT（`status='published'`の行のみ）とINSERTのみ許可**、UPDATE/DELETEポリシーは意図的に未定義（改ざん防止。モデレーションはSupabaseダッシュボードから手動で行う設計）
- 閲覧数カウントのみ、`SECURITY DEFINER`のRPC関数 `increment_view_count(work_id)` で限定的にUPDATEを許可

### 3.4 広告・アクセス解析

- `js/genko-ads.js`: `window.GENKO_ADSENSE_CLIENT` が未設定なら何もしない。設定時のみ、`IntersectionObserver`で広告枠がビューポートに近づいたタイミングで初めてAdSenseの`<script>`を注入する（ページ表示・縦書きレイアウト計算をブロックしない）。**`index.html`（エディタ）と`submit.html`（投稿フォーム）には広告を一切出さない**という制約があり、テスト（`T6.3.1`/`T6.3.2`）で固定化されている
- `js/genko-analytics.js`: `window.GENKO_GA4_ID` が未設定なら何もしない。設定時は`send_page_view:false`で自動pageviewを無効化し、`trackPageview()`を明示的に呼ぶ方式（SPA的なチャプター/ページ遷移に対応するため）

### 3.5 SEO

`ads.txt`（IAB標準）、`robots.txt`、`sitemap.xml`（静的ページのみ列挙。動的な`work.html?id=...`はビルドツールがないため未列挙。`works.html`自体がクローラブルで全作品へのリンクを持つことで補っている）、各ページのOGP（`og:title`/`og:description`/`og:image`等）とmeta descriptionを実装済み。

---

## 4. デプロイ前にユーザー自身が行う必要がある作業

**Claudeを含むAIエージェントが代行できない作業**（アカウント作成・秘密情報の取り扱いのため）:

1. **Supabaseプロジェクトの作成とAPIキー設定** — 詳細手順は `SETUP.md` を参照。要点:
   - https://supabase.com で無料プランのプロジェクトを作成し、`supabase/schema.sql` をSQL Editorで実行
   - `js/genko-config.js` の `GENKO_SUPABASE_URL` / `GENKO_SUPABASE_ANON_KEY` に実際の値を書き込む（**`service_role`キーは絶対に使わないこと**。クライアント埋め込み厳禁）
   - 無料プランは7日間無アクセスで自動一時停止する。`.github/workflows/keep-supabase-awake.yml` にリポジトリSecrets（`SUPABASE_URL`/`SUPABASE_ANON_KEY`）を設定すれば3日おきに自動pingが送られ防止できる
2. **Google AdSenseの審査・クライアントID取得** — 承認後、`ads.txt`のプレースホルダーpublisher IDを実IDに差し替え、`js/genko-config.js`の`GENKO_ADSENSE_CLIENT`を設定する
3. **Google Analytics 4の測定ID取得** — `js/genko-config.js`の`GENKO_GA4_ID`を設定する
4. **本番ドメインへのデプロイ** — 現状 `index.html`等の`og:url`/`canonical`は `https://genkou.studio/` を仮のドメインとして記載している。実際のデプロイ先が確定したら全ページのOGP/canonical/sitemap.xmlのURLを実ドメインに置き換える必要がある

これらが未設定の間、サイトは壊れずに動作する（投稿フォームは「バックエンド未設定」表示、広告は非表示、GA4は無効）。

---

## 5. 開発上絶対に守るべき制約（今後の全ての変更に適用）

1. **既存のJIS X 4051禁則処理エンジン・ルビ/傍点/縦中横のロジック・応募用PDF出力（ハヤカワSFコンテスト対応分）に手を加える場合は、必ず回帰していないことを検証すること。** 検証方法は `tests/e2e_runner.js` の `T6.1.1`（`index.html`埋め込みエンジンと`js/genko-engine.js`のバイト完全一致比較）と、Tier 1〜5の既存テスト群
2. **組版エンジンにLLM/生成AIを組み込まないこと**（§3.1参照）。決定論的な同一入力→同一出力を維持する
3. **E2Eテスト（現在114ケース）を全件PASSした状態を維持すること。** 実装を変更してテストが落ちた場合、まず実装側の不具合を疑うこと（テストを緩めて通すことを安易に行わない）。ただし、ブランド表記変更のように**意図的に仕様・期待値そのものを変更した場合**は、その変更に追随してテストの期待値を更新することは正当な行為である（実際に2026-07-30のGENKO→GENKOUリブランディングで実施済み。詳細は`TEST_READY.md`参照）
4. **アクセシビリティ（`aria-label`等）を後退させないこと**（`T6.7.1`/`T6.7.2`で検証）
5. **コストを最小化する構成を維持すること**（サーバー・DB費用は可能な限り無料枠に収める）
6. **アカウント作成・秘密情報の取り扱いをAIエージェントが代行しないこと。** Supabase/AdSense/GA4等の外部サービスアカウント作成は必ずユーザー自身に依頼し、`service_role`キーのような強権限の秘密情報をクライアントサイドコードに埋め込まないこと
7. **§1.2に挙げた識別子（`genkou-draft`系のlocalStorageキー、`css/genkou.css`のパス、`js/genko-*.js`のモジュール名、`GENKO_*`設定変数名）は、ブランド表記変更の対象外とすること**
8. **§1.3の10ジャンルリストは3箇所（`submit.html`のセレクト・`js/genko-backend.js`の`GENRES`・`supabase/schema.sql`のCHECK制約）を必ず同期させること**

---

## 6. テストの実行方法

```bash
node --test tests/e2e_runner.js
```

Node.js標準の`node:test`/`node:assert`を使用（jsdom/Playwrightは使用しない。サンドボックス環境で共有ライブラリ不足のため動かなかった経緯がある）。DOM模擬環境は`tests/e2e_runner.js`内に手製の`MockNode`クラス・`createVmSandbox`関数として実装されている。

現在 **Tier 1〜7、合計114ケース、全件PASS**（複数回連続実行で安定性を確認済み）。各Tierの内容:

| Tier | 内容 | 件数 |
|---|---|---|
| Tier 1 | 機能網羅（F1〜F5：エディタ・デザインシステム・投稿ページ・README・モバイル対応） | 30 |
| Tier 2 | 境界値・エッジケース | 26 |
| Tier 3 | 機能横断のペアワイズテスト | 12 |
| Tier 4 | 実利用シナリオ（E2Eジャーニー） | 7 |
| Tier 5 | P0改修受け入れテスト（ハヤカワSFコンテスト対応、REQ-P0-01〜06） | 13 |
| Tier 6 | 収益化フェーズ（閲覧ページ・永続化・広告・SEO・アクセス解析） | 21 |
| Tier 7 | P1バックログ（JSZipローカル同梱・投稿導線のプレースホルダー撤去） | 5 |

詳細な各テストケースの内容は `TEST_INFRA.md`、実行結果の監査証跡は `TEST_READY.md` を参照。

---

## 7. 変更履歴（Changelog）

- **v0.1.0**: JIS X 4051 準拠の決定論的縦書き組版エンジン実装
- **v0.2.0**: デザインシステム `css/genkou.css` 統合
- **v0.3.0**: 投稿ページ `submit.html` 実装（デモ版、永続化なし）
- **v1.0.0**: エディタのリファクタリング（`EditorState`、`scheduleRelayout`、`genkou-draft` localStorage）およびE2Eテストインフラ統合（75ケース）
- **v1.1.0**（2026-07-30）: 第15回ハヤカワSFコンテスト対応のP0改修（REQ-P0-01〜06） — 40字×30行の選択肢追加、応募用PDF（A4縦20mm、タイトル・梗概・本文結合、ノンブル）、400字詰換算の枚数レンジ警告、5MBサイズ目安。Tier 5（13ケース）追加、88/88 PASS
- **v2.0.0**（2026-07-30）: 広告収益化フェーズ — 作品閲覧ページ（`works.html`/`work.html`）、Supabaseによる投稿データ永続化、閲覧ページ限定の遅延読み込み広告枠、OGP/SEO、GA4アクセス解析。Tier 6（21ケース）追加、109/109 PASS
- **v2.1.0**（2026-07-30）: P1バックログ対応 — JSZipのローカル同梱（CDN依存解消）、投稿導線のプレースホルダー撤去確認、GENKO→GENKOUブランド表記統一。Tier 7（5ケース）追加、**114/114 PASS**

---

## 8. 既知の制限・将来の拡張候補

- **投稿のモデレーション未実装**: 投稿は即座に公開される。不適切な投稿はSupabaseダッシュボードのTable Editorから`status`を`hidden`に手動変更する運用（詳細は`SETUP.md`）
- **スパム対策（CAPTCHA等）未実装**: 荒らし投稿が問題になった場合、Cloudflare Turnstile（無料）を投稿フォームに追加する形で拡張可能
- **sitemap.xmlが動的ページを含まない**: ビルドツールがないため`work.html?id=...`個別ページを列挙できていない。厳密なsitemapが必要になった場合、Supabase Edge Function等で動的生成する方式への切り替えを推奨（`sitemap.xml`内のコメントに記載済み）
- **`.docx`出力の実際のMicrosoft Wordでの表示は未検証**（LibreOffice経由での検証のみ完了。`DEVELOPMENT.md`参照）
- **ルビの手動微調整UI**（マス内ドラッグでの位置調整）は構想のみで未着手
- **`indexのコピー.html`は未使用の残骸ファイル**。削除して問題ない
- **本番ドメインが未確定**: 現状`https://genkou.studio/`を仮のURLとしてOGP/canonical/sitemap.xmlに記載している。実デプロイ先確定後に一括置換が必要

---

## 9. クイックスタート

- **原稿執筆エディタを開く**: `index.html` をブラウザで開く
- **作品投稿ページを開く**: `submit.html` をブラウザで開く（Supabase未設定でも「デモ的に」フォーム自体は操作できるが、送信は無効化された状態になる）
- **作品一覧・閲覧ページを開く**: `works.html` / `work.html`
- **E2Eテストを実行する**: `node --test tests/e2e_runner.js`
- **永続化・広告・解析を有効にする**: `SETUP.md` の手順に従う

---

## 10. 詳細ドキュメント一覧

| ファイル | 内容 |
|---|---|
| `DEVELOPMENT.md` | 組版エンジンの設計思想・検証プロセスの詳細（初期開発時の記録） |
| `SITE_SPEC_DRAFT.md` | 投稿サイト仕様の初期構想メモ |
| `MONETIZATION_PLAN.md` | 収益化・集客プランの検討記録（歴史的記録、古いブランド表記のまま） |
| `SETUP.md` | Supabase永続化のセットアップ手順（ユーザー自身が行う作業） |
| `TEST_INFRA.md` | E2Eテストインフラの仕様書（全テストケースの内容） |
| `TEST_READY.md` | E2Eテスト実行結果の監査証跡（実測ログ、不具合修正の経緯） |
