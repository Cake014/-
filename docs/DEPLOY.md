# DEPLOY.md — 公開サイト（genkou.studio）の復旧・デプロイ手順

最終更新: 2026-08-03

## 1. 何が起きていたか

公開サイト `https://genkou.studio/` でエディタが「画面は出るが何も動かない」状態になっていた。

**原因はリポジトリのファイル配置**。GitHub 側は全ファイルがルート直下に平置きされていた。

```
リポジトリの実際の状態          HTML が参照しているパス
─────────────────────         ──────────────────────
/genkou.css                    css/genkou.css
/genko-engine.js               js/genko-engine.js
/genko-config.js               js/genko-config.js
/genko-backend.js              js/genko-backend.js
/genko-ads.js                  js/genko-ads.js
/genko-analytics.js            js/genko-analytics.js
（jszip.min.js は存在せず）      js/vendor/jszip.min.js
```

`css/` と `js/` というディレクトリが存在しないため、CSS と JS のリクエストが**すべて 404** になっていた。実測:

| URL | 結果 |
|---|---|
| `https://genkou.studio/css/genkou.css` | 404（空） |
| `https://genkou.studio/genkou.css` | 200 |
| `https://genkou.studio/js/genko-engine.js` | 404（空） |
| `https://genkou.studio/genko-engine.js` | 200 |

決定的だったのは `js/genko-engine.js` の 404 で、`index.html` のスクリプトは

```html
<script type="module">
import * as GenkoEngine from "./js/genko-engine.js";
```

という ES モジュールになっている。モジュールの import が1つでも失敗すると**そのスクリプト全体が実行されない**ため、キャレット・再組版・範囲選択・各ボタンのすべてが無反応になる。HTML と静的なテキストだけが表示されるので「開くけれど動かない」という症状になっていた。

平置きになった経緯は、ローカルリポジトリに remote もコミットも無く、GitHub へは手動でファイルをアップロードしていたため。個別ファイルをまとめてアップロードすると、フォルダ階層が失われる。

## 2. 修正の方針

**`v3/` をそのままサイトルートへ写して公開する。** ルートへ手動コピーする運用はやめる。

ルートに平置きコピーを置く方式だと、`v3/` と ルートの2箇所を同期し続ける必要があり、4-A でわざわざ解消した「組版エンジンの二重管理」と同じ問題を、今度はデプロイ側で作り直すことになる。

そこで GitHub Actions によるデプロイに切り替えた（`.github/workflows/deploy-pages.yml`）。このワークフローは `main` への push のたびに、

1. E2Eテスト（v3・155ケース）を実行し、**落ちたらデプロイしない**
2. `v3/` の中身を階層ごと `_site/` へ写す
3. `seo/ads.txt` `seo/robots.txt` `seo/sitemap.xml` を `_site/` 直下へ置く（この3つはサイトルート直下でないと機能しない）
4. `CNAME`（独自ドメイン）と `.nojekyll` を置く
5. 配信不要な `supabase/` と `.DS_Store` を除く
6. 必要なファイルが全部揃っているか検証し、1つでも欠けたら**エラーで停止**
7. GitHub Pages へ公開

を自動で行う。

## 3. 復旧手順（macOS・ターミナル）

git を使ったことが無い前提で、最初から順に書く。所要時間は15〜20分程度。

**全体の流れ**

```
STEP 0  ターミナルを開く
STEP 1  git が使えるか確認する
STEP 2  git に名前とメールを登録する（初回のみ）
STEP 3  作業フォルダへ移動する
STEP 4  コミットする（変更内容を確定させる）
STEP 5  GitHub 側の現状をバックアップする（任意だが推奨）
STEP 6  アクセストークンを作る（パスワードの代わり）
STEP 7  リポジトリを接続して push する
STEP 8  Pages の公開元を「GitHub Actions」に変える
STEP 9  デプロイと動作を確認する
```

---

### STEP 0: ターミナルを開く

`⌘ + スペース` で Spotlight を開き、`ターミナル` と入力して Enter。

以降、`$` で始まる行の**`$` を除いた部分**をコピーして貼り付け、Enter を押す。1行ずつ実行すること。

---

### STEP 1: git が使えるか確認する

```
$ git --version
```

**`git version 2.x.x` のように表示されれば OK。** STEP 2 へ進む。

「開発者用ツールが必要です」というダイアログが出た場合は「インストール」を押す。5〜10分ほどかかる。完了したらもう一度 `git --version` を実行して確認する。

---

### STEP 2: git に名前とメールを登録する（初回のみ）

コミットの記録に残る情報。GitHub のアカウントと同じものを入れておくとよい。

```
$ git config --global user.name "Cake014"
```

```
$ git config --global user.email "keikihat@gmail.com"
```

何も表示されなければ成功（git は成功時に無言のことが多い）。

---

### STEP 3: 作業フォルダへ移動する

```
$ cd ~/claude_workspace2/原稿
```

移動できたか確認する。

```
$ pwd
```

`/Users/hattorikatsuraonore/claude_workspace2/原稿` と表示されれば OK。

---

### STEP 4: コミットする

**(1) 前回の操作で残ったロックファイルを消す。**

これが残っていると `Another git process seems to be running` というエラーになる。

```
$ rm -f .git/index.lock
```

何も表示されなくて正常（ファイルが無い場合も無言）。

**(2) 記録対象をいったん白紙に戻す。**

過去の作業で `.DS_Store` や `.agents/`（AIの作業メモ108ファイル）が記録対象に入ってしまっている。**`.gitignore` は「すでに記録対象に入っているファイル」には効かない**ため、一度リセットしないと除外されない。

```
$ git reset
```

作業中のファイルは一切消えないので安心してよい（記録対象の指定を外すだけ）。

**(3) あらためて記録対象を指定する。**

```
$ git add -A
```

**(4) 何が記録されるか確認する。**

```
$ git status --short
```

`v3/` `docs/` `tests/` `.github/workflows/` などが並び、**`.agents/` と `.DS_Store` が出てこなければ成功**。ファイル数を数えるなら:

```
$ git status --short | wc -l
```

`45` 前後になるはず。100を超えている場合は (2) のリセットが効いていないので、もう一度 (2)(3) を実行する。

**(5) コミットする。**

```
$ git commit -m "v1/v2/v3構成へ再編、編集操作を実装、Pagesをv3から自動デプロイするよう修正"
```

`45 files changed, ...` のような要約が出れば成功。

> **`Please tell me who you are` と出たら** → STEP 2 をやり直す。

---

### STEP 5: GitHub 側の現状をバックアップする（推奨）

STEP 7 で既存の内容を上書きするため、念のため今の状態を残しておく。GitHub のサイト上で操作できる。

1. <https://github.com/Cake014/-> を開く
2. 左上の `main` と書かれたボタンを押す
3. 入力欄に `backup-20260803` と打つ
4. 下に出る **`Create branch: backup-20260803 from main`** を押す

これで今の内容が `backup-20260803` ブランチに残る。何かあってもここから戻せる。

---

### STEP 6: アクセストークンを作る

GitHub は2021年からパスワードでの push を廃止した。代わりに**アクセストークン**という文字列を使う。

1. <https://github.com/settings/tokens> を開く（ログインが必要）
2. 右上 **`Generate new token`** → **`Generate new token (classic)`** を選ぶ
3. 入力する
   - **Note**: `genkou-deploy`（自分用のメモなので何でもよい）
   - **Expiration**: `90 days`
   - **Select scopes**: 次の2つに必ずチェックを入れる
     - ☑ **`repo`**（リポジトリの読み書き）
     - ☑ **`workflow`**（**必須**）
4. 一番下の **`Generate token`** を押す
5. `ghp_` で始まる文字列が表示される。**この画面を離れると二度と見られない**ので、必ずコピーしてメモ帳などに一時保存する

> **`workflow` のチェックを忘れないこと。** 今回は `.github/workflows/deploy-pages.yml` という自動化ファイルを送るため、このチェックが無いと
> `refusing to allow a Personal Access Token to create or update workflow` というエラーで push が失敗する。

---

### STEP 7: リポジトリを接続して push する

ターミナルに戻る。まず接続先を登録する。

```
$ git remote add origin https://github.com/Cake014/-.git
```

> **`remote origin already exists` と出たら** すでに登録済みなので、次のコマンドで上書きする。
> ```
> $ git remote set-url origin https://github.com/Cake014/-.git
> ```

**(1) 古い認証情報を消しておく。**

Mac は一度使った GitHub のパスワードやトークンをキーチェーンに保存する。古い情報が残っていると、**入力を聞かれることなく即座に失敗する**。先に消しておく。

```
$ printf "protocol=https\nhost=github.com\n" | git credential reject
```

何も表示されなくて正常。

**(2) 送信する。**

```
$ git push -u origin main --force
```

**(3) ここから先は「入力するコマンド」ではなく、git が画面に出してくる質問。**

まず次の行が表示される。

```
Username for 'https://github.com':
```

この行は**打ち込むものではない**。表示されたら、その右のカーソル位置に `Cake014` とだけ打って Enter。

次にこの行が表示される。

```
Password for 'https://Cake014@github.com':
```

**STEP 6 でコピーしたトークン**（`ghp_` で始まる文字列）を `⌘ + V` で貼り付けて Enter。

> **画面には何も表示されないが、正しく入力されている。** パスワード入力欄なので伏せ字すら出ない仕様。不安でも打ち直さず、そのまま Enter を押すこと。

`Writing objects: 100% ...` と流れ、最後に `branch 'main' set up to track 'origin/main'` が出れば成功。

> **`--force` を付ける理由**: GitHub 側の平置きファイルを今回の構成で丸ごと置き換えるため。STEP 5 でバックアップ済みなので安全。

---

### STEP 8: Pages の公開元を「GitHub Actions」に変える

1. <https://github.com/Cake014/-/settings/pages> を開く
2. **Build and deployment** の **Source** が `Deploy from a branch` になっている
3. これを **`GitHub Actions`** に変更する

ブランチやフォルダの指定は不要になる。保存ボタンは無く、選んだ時点で反映される。

---

### STEP 9: デプロイと動作を確認する

1. <https://github.com/Cake014/-/actions> を開く
2. `Deploy site to GitHub Pages` が動いている。2〜3分で完了する
3. **緑のチェック** が付けば成功。赤い × なら「4. うまくいかないとき」を見る
4. `https://genkou.studio/` を開く。**必ずスーパーリロード**（`⌘ + Shift + R`）すること。通常の再読み込みだと古いファイルがキャッシュから出る

**動作チェック**

- 本文を入力すると原稿用紙にリアルタイムで文字が組まれる
- 文字をドラッグすると青くハイライトされる
- 選択して `⌘ + C` → `⌘ + V` でコピー＆ペーストできる
- 左サイドバーの「選択中の文字数」が増減する

うまくいかない場合は開発者ツール（`⌘ + Option + I`）の **Console タブ**を見る。赤いエラー、特に `Failed to load module script` が出ていないか確認する。

---

## 4. うまくいかないとき

| 症状・エラー | 原因と対処 |
|---|---|
| `Another git process seems to be running` | ロックファイルが残っている。`rm -f .git/index.lock` を実行してからやり直す |
| `git status --short` が100行以上出る／`.agents/` が並ぶ | STEP 4 の `git reset` が抜けている。`.gitignore` は既に記録対象に入ったファイルには効かないため、一度 `git reset` してから `git add -A` し直す |
| `Please tell me who you are` | STEP 2 の名前・メール登録が済んでいない |
| `Invalid username or token. Password authentication is not supported` が**入力を聞かれずに即出る** | Mac のキーチェーンに古い認証情報が残っている。`printf "protocol=https\nhost=github.com\n" \| git credential reject` を実行してから push し直す。これで入力を聞かれるようになる |
| `zsh: command not found: Username` | `Username for 'https://github.com':` は**git が表示する質問文**であって、打ち込むコマンドではない。この行が出たら、その右に `Cake014` とだけ打つ |
| `Authentication failed` | トークンが違う。STEP 6 で作り直す。パスワードではなくトークンを貼ること。`workflow` のチェックも忘れずに |
| 入力を聞かれた**あとで** `Invalid username or token` が出る | 入力した内容が正しいトークンとして認識されていない。よくある順に ①GitHubのログインパスワードを入れてしまった ②トークンをまだ作っていない ③貼り付けが空だった ④トークンが期限切れ／削除済み。STEP 6 でトークンを作り直して再挑戦する。3回試して駄目なら下記「GitHub CLI を使う方法」に切り替えるのが早い |
| `refusing to allow a Personal Access Token to create or update workflow` | トークンに `workflow` スコープが無い。STEP 6 でチェックを入れて作り直す |
| `remote origin already exists` | `git remote set-url origin https://github.com/Cake014/-.git` で上書きする |
| `Updates were rejected` | `--force` を付け忘れている |
| Actions が赤い × になる | Actions のログを開く。「配置検証」で落ちていれば、どのファイルが足りないかがエラー文に出る。「E2Eテスト」で落ちていればコードに問題があるので、その旨を伝えてもらえれば調査する |
| サイトが古いまま | スーパーリロード（`⌘ + Shift + R`）。それでも直らなければ Actions が成功しているか確認する |
| `404 There isn't a GitHub Pages site here` | STEP 8 の Source 変更が済んでいない、または Actions がまだ完了していない |

---

## 4-2. どうしても認証が通らないとき: GitHub CLI を使う方法

トークンの貼り付けは、画面に何も出ないため「本当に貼れたのか」が分からず失敗しやすい。**GitHub CLI（`gh`）を使うとブラウザでログインするだけで済み、トークンのコピーが一切不要になる。** 何度か失敗したらこちらに切り替えるほうが早い。

**(1) インストールする**

<https://github.com/cli/cli/releases/latest> を開き、`gh_..._macOS_arm64.pkg`（Apple シリコン）または `gh_..._macOS_amd64.pkg`（Intel）をダウンロードして実行する。

> 自分の Mac がどちらかは、画面左上のリンゴマーク →「このMacについて」で分かる。「チップ: Apple M1/M2/M3...」なら arm64、「プロセッサ: Intel...」なら amd64。

**(2) ログインする**

ターミナルで:

```
$ gh auth login
```

質問が順に出るので、矢印キーで選んで Enter。

| 質問 | 選ぶもの |
|---|---|
| What account do you want to log into? | `GitHub.com` |
| What is your preferred protocol...? | `HTTPS` |
| Authenticate Git with your GitHub credentials? | `Yes` |
| How would you like to authenticate? | `Login with a web browser` |

8桁のコード（例 `ABCD-1234`）が表示され、Enter を押すとブラウザが開く。**そのコードを貼り付けて認証**する。

**(3) push する**

```
$ git push -u origin main --force
```

今度は何も聞かれずに通る。

> `gh auth login` は必要な権限（`workflow` を含む）を自動で要求するため、スコープの付け忘れも起きない。

一度 STEP 1〜8 を済ませれば、次からは3行だけでよい。トークンは macOS のキーチェーンに記憶されるので再入力も不要。

```
$ cd ~/claude_workspace2/原稿
$ git add -A
$ git commit -m "変更内容を短く書く"
$ git push
```

push すると自動でテストが走り、通ればサイトが更新される。

## 6. リポジトリに残っている古いファイルについて

STEP 7 の `--force` push で、リモートの平置きファイル（ルート直下の `index.html` `genkou.css` `genko-engine.js` `indexのコピー.html` `e2e_runner.js` `schema.sql` など）はすべて置き換わり消える。GitHub のサイト上で個別に削除する必要はない。

なお `indexのコピー.html` は初期の試作の残骸で、どのページからもリンクされていない。今回の構成には含めていない。

**push しないもの**（`.gitignore` で除外）

| 対象 | 理由 |
|---|---|
| `.DS_Store` | macOS が自動生成するフォルダ表示設定。プロジェクトと無関係 |
| `.agents/` | AIエージェントの作業メモ（106ファイル・604KB）。成果物ではなく作業の足跡 |
| `.claude/` | ローカルのツール設定 |

`.agents/` も履歴として残したい場合は、`.gitignore` から該当行を削除すれば追跡対象になる。

## 7. 今後、同じ事故を防ぐ仕組み

| 仕組み | 内容 |
|---|---|
| `Tier 9` テスト（10ケース） | HTML と JS が参照するローカルパスが `v3/` 内に実在するかを機械的に検証する。パスの綴り間違いやファイル移動忘れを、公開前に検出する |
| ワークフローの「配置検証」ステップ | 組み立てた `_site/` に必要なファイルが揃っているか確認し、欠けていればデプロイを中止する |
| ワークフローのテスト実行ステップ | E2Eテストが落ちた状態のコードは公開されない |

テストの実効性は、実際に配置を壊して確認済み（`v3/css/genkou.css` を移動する／ワークフローを平置きコピーに書き換える、のいずれもテストが検出する）。

## 8. 補足: まだ設定されていないもの

サイトは動くが、以下はまだ無効のまま（`v3/js/genko-config.js` が全項目 `null`）。

- **Supabase**（投稿の保存・作品閲覧）— `docs/SETUP.md` の手順に従う
- **Google AdSense**（広告）— 審査通過後に `seo/ads.txt` の publisher ID と `GENKO_ADSENSE_CLIENT` を設定
- **Google Analytics 4**（アクセス解析）— `GENKO_GA4_ID` を設定

いずれも未設定でもサイトは壊れない（投稿フォームは送信が無効、広告は非表示、解析は無効）。

また、OGP 画像 `https://genkou.studio/assets/ogp-default.png` はまだ用意していないため、note や X で共有したときの画像が表示されない。共有からの流入を狙うなら、1200×630px の画像を `v3/assets/ogp-default.png` として置くこと。
