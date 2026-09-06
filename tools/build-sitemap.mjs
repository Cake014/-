/**
 * build-sitemap.mjs — sitemap.xml に読書室の個別ページを追記する。
 *
 * 蔵書は js/genko-library.js が唯一の正である。sitemap にも同じ一覧を
 * 手で書くと必ず片方が古くなるので、ビルド時に生成する。
 *
 * 使い方:
 *   node tools/build-sitemap.mjs <入力sitemap> <蔵書モジュール> <出力先>
 * 例:
 *   node tools/build-sitemap.mjs seo/sitemap.xml v3/js/genko-library.js _site/sitemap.xml
 */

import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const [, , inPath, libPath, outPath] = process.argv;

if (!inPath || !libPath || !outPath){
  console.error("使い方: node tools/build-sitemap.mjs <入力sitemap> <蔵書モジュール> <出力先>");
  process.exit(1);
}

const base = "https://genkou.studio";

const xml = await readFile(inPath, "utf8");
const { WORKS } = await import(pathToFileURL(resolve(libPath)).href);

if (!Array.isArray(WORKS) || !WORKS.length){
  console.error("::error::蔵書データを読み込めませんでした: " + libPath);
  process.exit(1);
}

const entries = WORKS.map(w =>
  "  <url>\n" +
  // 事前生成された静的ページを正とする（tools/build-reader-pages.mjs が出力する）。
  // read.html?id= は旧URLの互換用で、canonical はこちらを指す。
  "    <loc>" + base + "/read/" + encodeURIComponent(w.id) + ".html</loc>\n" +
  "    <changefreq>monthly</changefreq>\n" +
  "    <priority>0.7</priority>\n" +
  "  </url>"
).join("\n");

if (!xml.includes("</urlset>")){
  console.error("::error::入力sitemapに </urlset> がありません: " + inPath);
  process.exit(1);
}

const out = xml.replace("</urlset>", entries + "\n</urlset>");
await writeFile(outPath, out, "utf8");

console.log("sitemap を生成しました: " + outPath + "（読書室 " + WORKS.length + "件を追加）");
