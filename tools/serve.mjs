#!/usr/bin/env node
/**
 * tools/serve.mjs — _site を静的配信する。
 *
 * 手元での確認と、Playwright のテスト用。依存を増やさないために Node 標準だけで書く。
 * GitHub Pages と同じく、ディレクトリを指すURLは index.html を返す。
 *
 * 使い方:
 *   node tools/serve.mjs [ポート] [ディレクトリ]   # 既定は 4173 と _site
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2]) || 4173;
const dir = path.resolve(ROOT, process.argv[3] || "_site");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

if (!fs.existsSync(dir)){
  console.error(`${path.relative(ROOT, dir)} がありません。先に node tools/build-site.mjs を実行してください。`);
  process.exit(1);
}

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
  let file = path.join(dir, url);

  // ディレクトリ外への脱出を防ぐ
  if (!file.startsWith(dir)){
    res.writeHead(403).end("Forbidden");
    return;
  }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()){
    file = path.join(file, "index.html");
  }
  if (!fs.existsSync(file)){
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not Found: " + url);
    return;
  }

  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${port}/ で ${path.relative(ROOT, dir)} を配信しています`);
});
