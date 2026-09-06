#!/usr/bin/env node
/**
 * tools/fetch-aozora.mjs — 読書室の本文をビルド時に取得して同梱する。
 *
 * ■ なぜこれが必要になったか（2026-09-06）
 *   読書室は当初、青空文庫の GitHub ミラーを jsDelivr 経由でブラウザから直接
 *   読んでいた（js/genko-aozora.js の旧 loadWork）。しかし参照先の
 *   github.com/aozorabunko/aozorabunko がリポジトリごと消滅し、収録全作品が
 *   404 になって機能が停止した。第三者の CDN とミラーに実行時依存していたことが
 *   原因で、公開サイトは何も変更していないのに壊れた。
 *
 *   この構成では、本文の取得を「ビルド時に一度だけ」行い、変換結果を
 *   v3/data/works/ にコミットする。実行時の外部依存はゼロになり、
 *   青空文庫側の都合でサイトが壊れることがなくなる。表示も速くなる。
 *
 * ■ なぜ本家から直接取るのか
 *   CORS ヘッダが無いためブラウザからは読めないが、Node には同一生成元ポリシーが
 *   無いので本家 www.aozora.gr.jp をそのまま読める。ミラーを挟む理由が無くなった。
 *
 * ■ 本文は加工しない
 *   変換は js/genko-aozora.js の規則ベースの関数（青空文庫XHTML → 組版エンジン記法）を
 *   そのまま使う。ブラウザ側と同じ関数を共有しているので、変換結果がずれることはない。
 *   docs/LIBRARY.md §4 のとおり、読みやすさのための書き換えは行わない。
 *
 * 使い方:
 *   node tools/fetch-aozora.mjs                # 未取得の作品だけ取得
 *   node tools/fetch-aozora.mjs --force        # 全作品を取り直す
 *   node tools/fetch-aozora.mjs --id akutagawa-rashomon   # 1作品だけ
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORKS, AUTHORS } from "../v3/js/genko-library.js";
import { cardPageUrl, textFileUrl, extractXhtmlFileName, convertXhtml } from "../v3/js/genko-aozora.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "v3", "data", "works");

/** 本家への配慮。連続取得の間隔（ミリ秒）。 */
const POLITE_DELAY_MS = 400;

const args = process.argv.slice(2);
const force = args.includes("--force");
const onlyIdx = args.indexOf("--id");
const onlyId = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/**
 * 青空文庫のファイルを取得して文字列にする。
 *
 * 文字コードは決め打ちにせず、meta の charset 宣言から判定する。
 * 2026-09 時点で図書カード（card〈作品ID〉.html）は UTF-8 へ移行済みだが、
 * 本文XHTML（files 以下）は Shift_JIS のまま、と混在している。
 * 以前のコードは両方を Shift_JIS 固定で読んでいて、図書カードから取り出す
 * ファイル名がたまたまASCIIだったため誤りが表面化していなかった。
 * 移行が本文側に及んだ時点で本文が丸ごと文字化けするため、ここで判定する。
 */
async function fetchAozora(url){
  const res = await fetch(url, { headers: { "user-agent": "genkou.studio build script (+https://genkou.studio)" } });
  if (!res.ok) throw new Error(`HTTP ${res.status} — ${url}`);
  const buf = new Uint8Array(await res.arrayBuffer());

  // charset 宣言はASCII範囲なので、どの文字コードでも latin1 として読めば取り出せる。
  const head = new TextDecoder("latin1").decode(buf.subarray(0, 4096));
  const m = /charset\s*=\s*["']?([A-Za-z0-9_-]+)/i.exec(head);
  const declared = (m ? m[1] : "shift_jis").toLowerCase();
  const encoding = /utf-?8/.test(declared) ? "utf-8" : "shift_jis";

  return new TextDecoder(encoding).decode(buf);
}

/**
 * 1作品を取得して変換する。
 * 図書カードから本文XHTMLのファイル名を引いてから本文を取る（ファイル名は作品IDから
 * 計算できないため）。
 */
async function fetchWork(work){
  const card = await fetchAozora(cardPageUrl(work.personId, work.workId));
  const file = extractXhtmlFileName(card, work.workId);
  if (!file) throw new Error(`図書カードに本文XHTMLのリンクが見つかりません（作品ID ${work.workId}）`);

  const xhtml = await fetchAozora(textFileUrl(work.personId, file));
  const { source, gaiji } = convertXhtml(xhtml);
  if (!source || !source.trim()) throw new Error("本文が空です。青空文庫側のXHTML構成が変わった可能性があります");

  return {
    id: work.id,
    title: work.title,
    author: AUTHORS[work.personId]?.name ?? "",
    personId: work.personId,
    workId: work.workId,
    notation: work.notation,
    file,
    chars: source.length,
    gaiji: [...new Set(gaiji)],
    source,
    fetchedAt: new Date().toISOString().slice(0, 10)
  };
}

async function main(){
  await fs.mkdir(OUT_DIR, { recursive: true });

  const targets = onlyId ? WORKS.filter(w => w.id === onlyId) : WORKS;
  if (onlyId && !targets.length){
    console.error(`作品が見つかりません: ${onlyId}`);
    process.exit(1);
  }

  let fetched = 0, skipped = 0;
  const failures = [];

  for (const work of targets){
    const out = path.join(OUT_DIR, `${work.id}.json`);

    if (!force){
      try {
        await fs.access(out);
        skipped++;
        continue;
      } catch { /* 未取得なので続行 */ }
    }

    try {
      const data = await fetchWork(work);
      await fs.writeFile(out, JSON.stringify(data, null, 1) + "\n", "utf8");
      console.log(`  取得 ${work.id.padEnd(28)} ${String(data.chars).padStart(7)}字  外字${data.gaiji.length}`);
      fetched++;
      await sleep(POLITE_DELAY_MS);
    } catch (e){
      console.error(`  失敗 ${work.id.padEnd(28)} ${e.message}`);
      failures.push({ id: work.id, message: e.message });
    }
  }

  console.log(`\n取得 ${fetched} 件 / 既存 ${skipped} 件 / 失敗 ${failures.length} 件`);

  if (failures.length){
    console.error("\n以下の作品を取得できませんでした。docs/LIBRARY.md §3 の手順で人物ID・作品IDを確認してください。");
    for (const f of failures) console.error(`  - ${f.id}: ${f.message}`);
    process.exit(1);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
