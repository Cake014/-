#!/usr/bin/env node
/**
 * tools/build-reader-pages.mjs — 読書室の作品ごとに静的HTMLを生成する。
 *
 * ■ なぜ必要か（2026-09-06）
 *   read.html?id=… は本文もタイトルもOGPもJSが後から書き込む構成だった。
 *   Googlebot はJSを実行するが、X・note・Facebook のクローラは実行しない。
 *   その結果、どの作品をシェアしても同じ既定のOGPカードになり、
 *   集客の主軸（note/X からの拡散）が構造的に機能していなかった。
 *   検索側も、実際に組版された本文が絶対配置の1文字ずつの div なので、
 *   本文としては読み取れない。
 *
 *   ここで作品ごとの静的HTMLを吐き、head のメタ情報と本文を最初から
 *   HTMLに載せる。read.html を雛形として読むので、リーダーのUIは
 *   1箇所（read.html）だけを直せば全ページに反映される。
 *
 * ■ 出力
 *   〈出力先〉/read/〈作品ID〉.html
 *   ページは1階層下に置かれるので、雛形中の相対パス（css/… js/…）は
 *   ルート基準（/css/… /js/…）へ書き換える。
 *
 * ■ 本文の二重化について
 *   縦書きの組版はJSが行う。JSが動かない環境（クローラを含む）向けに、
 *   横書きの全文を <details> に入れて常にHTMLへ載せる。隠し文字ではなく、
 *   利用者にとっても「縦書きが使えないときの読み方」として機能する。
 *   長編で肥大化しないよう、埋め込みは PLAIN_MAX_CHARS 字で打ち切る
 *   （全文は常に同梱JSONから読まれるので、読める内容は変わらない）。
 *
 * 使い方:
 *   node tools/build-reader-pages.mjs [出力先ディレクトリ]   # 既定は _site
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKS, AUTHORS, LEVELS } from "../v3/js/genko-library.js";
import { cardPageUrl } from "../v3/js/genko-aozora.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "v3");
const DATA_DIR = path.join(SRC_DIR, "data", "works");

const SITE = "https://genkou.studio";

/**
 * HTMLに直接埋め込む本文の上限。
 * 収録72作品のうち57作品はこの範囲に全文が収まる。超える15作品は冒頭のみを載せ、
 * 続きはJSが同梱JSONから読む。380,811字の『吾輩は猫である』をそのまま埋めると
 * HTMLが1MBを超え、モバイルの表示が目に見えて遅くなるため。
 */
const PLAIN_MAX_CHARS = 60000;

const outRoot = path.resolve(ROOT, process.argv[2] || "_site");

function esc(s){
  return String(s).replace(/[&<>"]/g, m => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[m]));
}

/**
 * 組版エンジンの記法を、読める横書きHTMLへ直す。
 * 本文そのものは変えない。ルビと傍点を対応するHTMLに移し、
 * 組版指示の注記（［＃改ページ］等）は表示上の意味を持たないので落とす。
 */
function sourceToPlainHtml(source){
  const truncated = source.length > PLAIN_MAX_CHARS;
  let t = truncated ? source.slice(0, PLAIN_MAX_CHARS) : source;

  const blocks = t.split(/\n{2,}/);
  const html = blocks.map(block => {
    const lines = block.split("\n").map(line => {
      let s = esc(line);
      // ルビ： ｜親文字《よみ》 と 親文字《よみ》 の両方
      s = s.replace(/｜([^《]+)《([^》]+)》/g, (_, rb, rt) => `<ruby>${rb}<rt>${rt}</rt></ruby>`);
      s = s.replace(/([一-鿿々〆〇ヶヵァ-ヺぁ-ゖA-Za-z]+)《([^》]+)》/g,
        (_, rb, rt) => `<ruby>${rb}<rt>${rt}</rt></ruby>`);
      // 傍点
      s = s.replace(/《《([^》]+)》》/g, (_, inner) => `<em class="bouten">${inner}</em>`);
      // 組版指示の注記は表示に関係しない
      s = s.replace(/［＃[^］]*］/g, "");
      return s;
    }).filter(l => l.trim() !== "");
    return lines.length ? `<p>${lines.join("<br>")}</p>` : "";
  }).filter(Boolean).join("\n");

  return { html, truncated };
}

/**
 * 雛形の相対パスを、1階層下から見て正しいルート基準のパスへ直す。
 *
 * ページ名を列挙すると、ページを増やしたときに書き換え漏れが出る
 * （実際に terms/privacy/about を足した際、生成ページから 404 になった）。
 * 相対パスは種類で判定し、名前で列挙しない。
 */
function rebasePaths(html){
  return html
    // href="foo.html" / src="js/x.js" のような、スキーム無し・先頭スラッシュ無しの参照
    .replace(/\b(href|src)="(?!\/|#|https?:|mailto:|data:)([^"]+)"/g, '$1="/$2"')
    // ESモジュールの import
    .replace(/(\bfrom\s+")\.\//g, '$1/');
}

/** head のメタ情報を、その作品のものに差し替える。 */
function applyMeta(html, meta){
  const rules = [
    [/<title id="page-title">[\s\S]*?<\/title>/, `<title id="page-title">${esc(meta.title)}</title>`],
    [/(<meta name="description" id="meta-description" content=")[^"]*(")/, `$1${esc(meta.description)}$2`],
    [/(<link rel="canonical" id="canonical-link" href=")[^"]*(")/, `$1${esc(meta.url)}$2`],
    [/(<meta property="og:title" id="og-title" content=")[^"]*(")/, `$1${esc(meta.title)}$2`],
    [/(<meta property="og:description" id="og-description" content=")[^"]*(")/, `$1${esc(meta.description)}$2`],
    [/(<meta property="og:url" id="og-url" content=")[^"]*(")/, `$1${esc(meta.url)}$2`]
  ];
  for (const [re, rep] of rules){
    if (!re.test(html)) throw new Error(`雛形 read.html の構造が変わっています（${re}）`);
    html = html.replace(re, rep);
  }
  return html;
}

async function main(){
  const template = await fs.readFile(path.join(SRC_DIR, "read.html"), "utf8");
  const outDir = path.join(outRoot, "read");
  await fs.mkdir(outDir, { recursive: true });

  let built = 0;
  const missing = [];

  for (const work of WORKS){
    let data;
    try {
      data = JSON.parse(await fs.readFile(path.join(DATA_DIR, `${work.id}.json`), "utf8"));
    } catch {
      missing.push(work.id);
      continue;
    }

    const author = AUTHORS[work.personId]?.name ?? "";
    const url = `${SITE}/read/${work.id}.html`;
    const title = `${work.title}（${author}） — 玄稿 GENKOU`;
    const description =
      `${work.title}（${author}）を原稿用紙と同じ縦書きで読む。${work.learn}` +
      `全文${data.chars.toLocaleString()}字、読了目安は難易度${LEVELS[work.level].name}。出典は青空文庫。`;

    let html = rebasePaths(template);
    html = applyMeta(html, { title, description, url });

    const { html: plainHtml, truncated } = sourceToPlainHtml(data.source);

    // 本文そのものはHTMLに埋め込まない。
    // 横書きの全文（クローラ向け）と JSON（組版エンジン向け）を両方載せると
    // 本文を二重に持つことになり、『吾輩は猫である』でHTMLが1.3MBに達した。
    // JSONは同一オリジンの /data/works/ から読めば足りる。
    const injection = `<script>window.GENKO_WORK_ID = ${JSON.stringify(work.id)};</script>\n`;

    const plainSection =
      `<details id="plain-body-wrap" class="card plain-body">\n` +
      `<summary>本文を横書きでそのまま読む</summary>\n` +
      `<div class="plain-body-inner" lang="ja">\n` +
      `<h2>${esc(work.title)}</h2>\n<p class="plain-author">${esc(author)}</p>\n` +
      plainHtml + "\n" +
      (truncated
        ? `<p class="plain-more">ここまでが冒頭${PLAIN_MAX_CHARS.toLocaleString()}字です。` +
          `続きは上の縦書きの頁送りでお読みいただけます（全${data.chars.toLocaleString()}字）。</p>\n`
        : "") +
      `<p class="plain-source">出典：<a href="${esc(cardPageUrl(work.personId, work.workId))}" ` +
      `target="_blank" rel="noopener">青空文庫 図書カード</a>（${esc(work.notation)}）。` +
      `著作権の消滅した作品を、底本のまま掲載しています。</p>\n` +
      `</div>\n</details>\n`;

    // 本文は </main> の直前へ。組版が出るまでの間も本文が読める位置に置く。
    html = html.replace("</main>", plainSection + "</main>");
    html = html.replace("</head>", injection + "</head>");

    await fs.writeFile(path.join(outDir, `${work.id}.html`), html, "utf8");
    built++;
  }

  console.log(`読書室の静的ページを ${built} 件生成しました → ${path.relative(ROOT, outDir)}/`);

  if (missing.length){
    console.error(`\n本文データが無いため生成できませんでした（${missing.length}件）:`);
    for (const id of missing) console.error(`  - ${id}`);
    console.error("\nnode tools/fetch-aozora.mjs を実行して本文を取得してください。");
    process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
