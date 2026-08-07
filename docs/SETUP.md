# SETUP.md — 投稿データ永続化（Supabase）のセットアップ手順

このプロジェクトは、作品投稿（`submit.html`）・作品閲覧（`works.html` / `work.html`）の
データ永続化に [Supabase](https://supabase.com) の無料プランを使います。

アカウント作成やプロジェクトの初期設定は、セキュリティ上の理由からユーザー自身の手で
行っていただく必要があります（Claudeが代行することはできません）。以下の手順に沿って
進めれば、コマンドライン操作なしでブラウザだけで完了します。所要時間は5〜10分程度です。

## 手順1：Supabaseプロジェクトを作成する

1. https://supabase.com にアクセスし、「Start your project」からアカウントを作成する
   （GitHubアカウントでのサインアップが簡単です）
2. 新規プロジェクトを作成する（Organization選択→ New project）
   - Project name: 任意（例: `genkou`）
   - Database Password: 強力なパスワードを生成・保存しておく（後で使うことは基本的にありません）
   - Region: `Northeast Asia (Tokyo)` を選ぶと日本からのアクセスが高速です
   - Plan: **Free** を選択
3. プロジェクトの作成完了まで1〜2分待つ

## 手順2：スキーマを適用する

1. 作成したプロジェクトの左メニューから **SQL Editor** を開く
2. 「New query」を押す
3. このリポジトリの `supabase/schema.sql` の中身を全文コピーして貼り付ける
4. 右下の「Run」を押して実行する
5. エラーが出ずに完了すれば、`works` テーブルとRLSポリシー、PVカウント用の関数が作成されています
   （左メニューの **Table Editor** で `works` テーブルが見えることを確認してください）

## 手順3：APIキーを設定する

1. 左メニューの **Settings → API** を開く
2. 以下の2つをコピーする
   - **Project URL**（例: `https://xxxxxxxxxxxx.supabase.co`）
   - **anon public** キー（`service_role` キーは絶対に使わないこと。これはサーバー専用の全権限キーで、
     静的サイトに埋め込むと第三者にDBを乗っ取られます）
3. リポジトリ内の `js/genko-config.js` を開き、以下のように書き換える

```js
window.GENKO_SUPABASE_URL = "https://xxxxxxxxxxxx.supabase.co"; // ← Project URL
window.GENKO_SUPABASE_ANON_KEY = "eyJhbGciOi..."; // ← anon public key
```

4. 保存してデプロイすれば、`submit.html` からの投稿と `works.html`/`work.html` での閲覧が
   実際にデータベースへ読み書きされるようになります

`js/genko-config.js` を書き換える前は、投稿フォームは「バックエンド未設定です」という
案内を表示し、投稿は行われません（壊れた挙動にはなりません）。

## 無料プランの制限と運用上の注意

- **DB容量 500MB / ファイルストレージ1GB / 帯域5GB/月** — 純文学中心の小規模投稿サイトであれば
  当面十分な余裕があります（テキストのみで画像を扱わないため、実際の消費は非常に少ないはずです）
- **7日間データベースへのアクセスがないと、プロジェクトが自動的に一時停止します**
  （手動でダッシュボードから再開できますが、無アクセス状態が続くと訪問者が来た瞬間に
  読み込みが失敗する可能性があります）。これを避けるため、`.github/workflows/keep-supabase-awake.yml`
  として無料のGitHub Actions定期実行ワークフローを用意しています。リポジトリの
  Settings → Secrets and variables → Actions に `SUPABASE_URL` と `SUPABASE_ANON_KEY` を
  登録すれば、3日おきに自動でpingが送られ、一時停止を防げます（GitHub Actionsの無料枠内で完結します）
- **モデレーション（投稿内容の審査）は現時点で未実装です**。投稿は即座に公開状態になります。
  不適切な投稿を見つけた場合は、Supabaseダッシュボードの Table Editor から該当行の
  `status` を `hidden` に書き換えることで非公開にできます（`hidden` の作品は
  `works.html`/`work.html` の一覧・詳細どちらにも表示されません）
- スパム対策（投稿フォームへのCAPTCHA等）は今回のスコープに含まれていません。
  荒らし投稿が問題になった場合は、Cloudflare Turnstile（無料）を投稿フォームに追加する形で
  後から拡張できます

## 動作確認チェックリスト

- [ ] `js/genko-config.js` に実際のURL・anonキーを設定した
- [ ] `submit.html` で仮の作品を1件投稿し、Supabaseダッシュボードの Table Editor に
      行が追加されることを確認した
- [ ] `works.html` を開き、投稿した作品が一覧に表示されることを確認した
- [ ] `work.html?id=（投稿したid）` を開き、本文が縦書きで表示され、`view_count` が
      Table Editor 上で加算されることを確認した
