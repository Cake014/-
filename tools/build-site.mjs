#!/usr/bin/env node
/**
 * tools/build-site.mjs — 公開用ディレクトリ（_site）を組み立て、検証する。
 *
 * ■ なぜスクリプトに出したか（2026-09-06）
 *   組み立ての手順はデプロイのワークフロー（YAML）に直接書かれていた。
 *   そのため手元で同じものを作れず、公開して初めて壊れに気づく状態だった。
 *   実際、リンク切れもOGP画像の欠落も本番で見つかっている。
 *   ここに集約し、ワークフローはこれを呼ぶだけにする。
 *
 * ■ やること
 *   1. v3/ の中身を _site/ へ（階層をそのまま維持することが要点）
 *   2. クローラー関連をサイトルート直下へ
 *   3. 読書室の静的ページと sitemap を生成
 *   4. 検証（必須ファイル・蔵書の件数・HTMLの参照先の実在）
 *
 * 使い方:
 *   node tools/build-site.mjs            # _site を作って検証する
 *   node tools/build-site.mjs --out dist # 出力先を変える
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { WORKS } from "../v3/js/genko-library.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const outIdx = process.argv.indexOf("--out");
const OUT = path.resolve(ROOT, outIdx >= 0 ? process.argv[outIdx + 1] : "_site");

/** サイトの正規オリジン。自サイトの絶対URLはローカルの実体と照合する。 */
const SITE = "https://genkou.studio";

/** これが1つでも欠けるとサイトは成立しない。 */
const REQUIRED = [
  "index.html", "library.html", "read.html",
  "submit.html", "works.html", "work.html",
  "terms.html", "privacy.html", "about.html",
  "css/genkou.css", "css/genko-reader.css",
  "js/genko-engine.js", "js/genko-config.js", "js/genko-backend.js",
  "js/genko-ads.js", "js/genko-analytics.js", "js/vendor/jszip.min.js",
  "js/genko-library.js", "js/genko-aozora.js",
  "js/genko-reading-support.js", "js/genko-shakyo.js",
  "favicon.ico", "assets/favicon.svg", "assets/apple-touch-icon.png",
  "assets/ogp-default.png",
  "robots.txt", "sitemap.xml", ".nojekyll"
];

let problems = 0;
const error = (msg) => { console.log(`::error::${msg}`); problems++; };
const warn = (msg) => console.log(`::warning::${msg}`);

/* ------------------------------------------------------------------ *
 * 1. 組み立て
 * ------------------------------------------------------------------ */

function copyTree(src, dest){
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })){
    // macOS が作る不要ファイルを公開物に混ぜない
    if (e.name === ".DS_Store") continue;
    const s = path.join(src, e.name), d = path.join(dest, e.name);
    if (e.isDirectory()) copyTree(s, d);
    else fs.copyFileSync(s, d);
  }
}

function assemble(){
  fs.rmSync(OUT, { recursive: true, force: true });

  // v3 の中身をサイトルートへ。css/ js/ の階層をそのまま維持する。
  copyTree(path.join(ROOT, "v3"), OUT);

  // DBスキーマは配信不要
  fs.rmSync(path.join(OUT, "supabase"), { recursive: true, force: true });

  // クローラー関連はサイトルート直下に無いと機能しない
  for (const f of ["robots.txt", "sitemap.xml"]){
    fs.copyFileSync(path.join(ROOT, "seo", f), path.join(OUT, f));
  }

  // ads.txt は実パブリッシャーIDが入るまで公開しない。
  // プレースホルダのまま配信すると「不正な ads.txt」として扱われる。
  // 広告を出していない段階では、ファイルが無いのが正常な状態。
  const adsTxt = fs.readFileSync(path.join(ROOT, "seo", "ads.txt"), "utf8");
  if (adsTxt.includes("pub-0000000000000000")){
    console.log("ads.txt はプレースホルダのため公開しません（seo/ads.txt の手順を参照）");
  } else {
    fs.copyFileSync(path.join(ROOT, "seo", "ads.txt"), path.join(OUT, "ads.txt"));
  }

  // 独自ドメインの維持
  const cname = path.join(ROOT, "CNAME");
  if (fs.existsSync(cname)) fs.copyFileSync(cname, path.join(OUT, "CNAME"));

  // GitHub Pages 既定の Jekyll 処理を無効化する
  fs.writeFileSync(path.join(OUT, ".nojekyll"), "");
}

function generate(){
  const node = process.execPath;
  execFileSync(node, [path.join(ROOT, "tools/build-reader-pages.mjs"), OUT],
    { cwd: ROOT, stdio: "inherit" });
  execFileSync(node, [path.join(ROOT, "tools/build-sitemap.mjs"),
    path.join(ROOT, "seo/sitemap.xml"),
    path.join(ROOT, "v3/js/genko-library.js"),
    path.join(OUT, "sitemap.xml")], { cwd: ROOT, stdio: "inherit" });
}

/**
 * CSSとJSのURLに内容のハッシュを付ける（js/x.js → js/x.js?v=abc123）。
 *
 * 付けないと、公開直後のブラウザが「新しいHTML＋キャッシュに残った古いJS」を
 * 組み合わせて動かす。実際に読書室の復旧後、古いJSが消滅した外部CDNを読みに行き、
 * 本文があるのにエラーが表示された。
 */
function versionAssets(){
  const hash = createHash("sha256");
  for (const dir of ["css", "js"]){
    const base = path.join(OUT, dir);
    for (const f of fs.readdirSync(base, { recursive: true }).sort()){
      const p = path.join(base, f);
      if (fs.statSync(p).isFile()) hash.update(fs.readFileSync(p));
    }
  }
  const v = hash.digest("hex").slice(0, 10);
  const ref = /((?:\b(?:href|src)=|\bfrom\s+)"(?:\.?\/)?(?:css|js)\/[^"?]+\.(?:css|js))"/g;
  for (const page of listHtml(OUT)){
    const html = fs.readFileSync(page, "utf8");
    fs.writeFileSync(page, html.replace(ref, `$1?v=${v}"`));
  }
}

/* ------------------------------------------------------------------ *
 * 2. 検証
 * ------------------------------------------------------------------ */

function verifyRequired(){
  for (const f of REQUIRED){
    if (!fs.existsSync(path.join(OUT, f))) error(`${f} が存在しません`);
  }
}

/**
 * 読書室は「蔵書データの件数ぶんだけ本文と静的ページが揃っている」ことが
 * 動作条件そのもの。2026-09 に外部CDNの消滅で全作品が404になった事故は、
 * ここを検査していなかったために公開後まで気づけなかった。
 */
function verifyLibrary(){
  const count = (dir, ext) => {
    const p = path.join(OUT, dir);
    return fs.existsSync(p) ? fs.readdirSync(p).filter(f => f.endsWith(ext)).length : 0;
  };
  const want = WORKS.length;
  const data = count("data/works", ".json");
  const pages = count("read", ".html");
  console.log(`蔵書 ${want}件 / 本文データ ${data}件 / 静的ページ ${pages}件`);
  if (data !== want) error(`本文データが ${data}件しかありません（蔵書は ${want}件）`);
  if (pages !== want) error(`静的ページが ${pages}件しかありません（蔵書は ${want}件）`);
}

function listHtml(dir){
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })){
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listHtml(p));
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}

/**
 * HTMLが参照するローカルの画像・CSS・JSが実在するかを総当たりで確かめる。
 *
 * 2026-09: 全6ページが assets/ogp-default.png を参照しているのにファイルが
 * 存在せず、X・note でのシェアカードが割れ続けていた。href/src だけを見ると
 * OGP画像（content= の絶対URL）を見逃すので、そちらも対象にする。
 */
function verifyReferences(){
  const patterns = [
    /(?:href|src)="([^"]+)"/g,
    /<meta[^>]+(?:property|name)="(?:og:image|twitter:image)"[^>]+content="([^"]+)"/g
  ];
  let checked = 0;
  for (const page of listHtml(OUT)){
    const html = fs.readFileSync(page, "utf8").replace(/<script\b[\s\S]*?<\/script>/gi, "");
    for (const re of patterns){
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(html))){
        let ref = m[1];
        // 自サイトの絶対URLは、公開後に自分で404を踏むだけなので中身を確かめる
        if (ref.startsWith(SITE)) ref = ref.slice(SITE.length) || "/";
        else if (/^(https?:|mailto:|data:|#|\/\/)/.test(ref)) continue;
        const clean = ref.split("#")[0].split("?")[0];
        if (!clean) continue;
        const target = clean.startsWith("/")
          ? path.join(OUT, clean)
          : path.join(path.dirname(page), clean);
        checked++;
        if (!fs.existsSync(target)){
          error(`${path.relative(OUT, page)} が参照する ${m[1]} が存在しません`);
        }
      }
    }
  }
  console.log(`参照検査OK（${listHtml(OUT).length}ページ / ${checked}参照）`);
}

/**
 * 運営者情報が未記入のまま公開されていないか。
 * AdSense の審査では連絡が取れる窓口の掲載が必要で、プライバシーポリシーだけ
 * あっても連絡先が空では意味がない。ただし公開自体は止めない
 * （記入できるのは運営者だけなので、止めると他の修正まで出せなくなる）。
 */
function verifyOperatorInfo(){
  const about = fs.readFileSync(path.join(OUT, "about.html"), "utf8");
  if (about.includes("記入してください")){
    warn("about.html の運営者名・連絡先が未記入です。AdSense審査の前に埋めてください");
  }
}

/* ------------------------------------------------------------------ */

assemble();
generate();
versionAssets();
verifyRequired();
verifyLibrary();
verifyReferences();
verifyOperatorInfo();

if (problems){
  console.error(`\n検証で ${problems} 件の問題が見つかりました。公開しません。`);
  process.exit(1);
}
console.log(`\n配置検証OK → ${path.relative(ROOT, OUT)}/`);
