# 玄稿 (GENKO) — 縦書き原稿エディタ & 文学投稿プラットフォーム

小説（純文学・大衆小説）・戯曲・随筆・書評・日記・紀行・伝記・詩・ノンフィクションのみを対象にした、玄人向けインターネット文学投稿サイトの開発プロジェクト。

---

## 語源・ブランド理念（Etymology）

**玄稿（GENKO）**という名称は、以下のふたつの文字と理念に由来しています。

- **玄（GEN）**：奥深い、黒い、質素でありながら真理を秘めた文学の深遠さ・玄人性の象徴。
- **稿（KO）**：推敲を重ね、魂を込めて紡ぎ出される原稿・文章。

既存のライトノベル中心サイトとは一線を画し、文学賞へそのまま応募できる水準の原稿執筆環境と本格的な投稿プラットフォームを提供します。

---

## 現在の状態

| 部分 | 状態 |
|---|---|
| 原稿執筆エディタ（`index.html`） | JIS X 4051準拠の禁則処理、ルビ・傍点・縦中横、EditorState状態管理、原稿用紙PDF／docx／txt出力 |
| 投稿ページ（`submit.html`） | 10ジャンル選択、著作権規約同意チェック、文字数カウンター、原稿ライブプレビュー、コンテストプリセット |
| デザインシステム（`css/genkou.css`） | ダークテーマ、ゴールドアクセント (`--accent: hsl(42, 72%, 58%)`)、Noto Serif/Sans JP フォント |
| テストインフラ（`TEST_INFRA.md`, `tests/`） | Node.js native runner による E2E テストスイート（75ケース） |

---

## クイックスタート

- **原稿執筆エディタを開く**: `index.html` をブラウザで開く（縦書き原稿用紙プレビュー・執筆機能）
- **作品投稿ページを開く**: `submit.html` をブラウザで開く（作品情報入力・規約同意・投稿プレビュー）
- **E2Eテストを実行する**: `node --test tests/e2e_runner.js`
- **開発ドキュメントを読む**: `DEVELOPMENT.md`
- **テストインフラ仕様を読む**: `TEST_INFRA.md`

---

## ディレクトリ構成

```
.
├── README.md                  このファイル（玄稿 GENKO 案内、語源、変更履歴）
├── TEST_INFRA.md              E2Eテストインフラ仕様書（Dual Track）
├── TEST_READY.md              E2Eテスト実行結果サマリー
├── index.html                 縦書き原稿執筆エディタ本体
├── submit.html                作品投稿ページ
├── css/
│   └── genkou.css             GENKO Design System（CSS変数、コンポーネント、レスポンシブ）
├── tests/
│   └── e2e_runner.js          E2Eテストランナー
├── DEVELOPMENT.md             開発詳細まとめ
└── SITE_SPEC_DRAFT.md         投稿サイト仕様のたたき台
```

---

## 変更履歴（Changelog）

- **v0.1.0**: JIS X 4051 準拠の決定論的縦書き組版エンジン実装。
- **v0.2.0**: デザインシステム `css/genkou.css` 統合（ダークテーマ palette, gold accent `--accent`, Google Fonts `Noto Serif/Sans JP`）。
- **v0.3.0**: 投稿ページ `submit.html` 実装（10ジャンル選択、規約同意チェック、文字数カウンター、ライブプレビュー、コンテストプリセット）。
- **v1.0.0**: エディタのリファクタリング（`EditorState`, `scheduleRelayout`, `genkou-draft` localStorage, アクセシビリティ `aria-label="原稿本文"`）および E2E テストインフラ統合。
