/**
 * genko-aozora.js — 青空文庫の作品を取得し、組版エンジンが解釈できる本文へ変換する。
 *
 * ■ 責務の境界
 *   このモジュールは「青空文庫のXHTML」→「genko-engine.js が読める記法の平文」への
 *   変換だけを行う。組版・禁則・レイアウトには一切関与しない。
 *   逆に genko-engine.js はこのモジュールの存在を知らない。
 *
 * ■ 生成AIは使わない
 *   変換はすべて規則ベース（正規表現による決定的な置換）である。
 *   同じ入力からは常に同じ出力が出る。これはプロジェクト全体の制約であり、
 *   将来 AI による読解サポートを足す場合も、本文の変換そのものには混ぜない。
 *
 * ■ なぜ jsDelivr 経由なのか
 *   青空文庫本体（www.aozora.gr.jp）は CORS ヘッダを返さないため、ブラウザから
 *   直接 fetch できない。GitHub の公式ミラー aozorabunko/aozorabunko を
 *   jsDelivr の CDN 経由で読むと Access-Control-Allow-Origin が付き、
 *   かつ CDN のキャッシュに乗るため青空文庫本体に負荷をかけずに済む。
 *
 * ■ 文字コード
 *   青空文庫のファイルは Shift_JIS。TextDecoder("shift_jis") で復号する。
 */

/** GitHub 公式ミラーの CDN。末尾にスラッシュを付けない。 */
export const AOZORA_CDN = "https://cdn.jsdelivr.net/gh/aozorabunko/aozorabunko@master";

/** 出典表示・外部リンク用の青空文庫本体。 */
export const AOZORA_SITE = "https://www.aozora.gr.jp";

/** 人物IDは6桁ゼロ埋めでディレクトリ名になる。 */
export function pad6(n){
  return String(n).padStart(6, "0");
}

/** 図書カードのURL（CDN側。本文ファイル名の解決に使う）。 */
export function cardUrl(personId, workId){
  return AOZORA_CDN + "/cards/" + pad6(personId) + "/card" + workId + ".html";
}

/** 図書カードのURL（青空文庫本体。出典として利用者に見せる）。 */
export function cardPageUrl(personId, workId){
  return AOZORA_SITE + "/cards/" + pad6(personId) + "/card" + workId + ".html";
}

/** 本文XHTMLのURL（CDN側）。 */
export function textUrl(personId, fileName){
  return AOZORA_CDN + "/cards/" + pad6(personId) + "/files/" + fileName;
}

/**
 * 図書カードのHTMLから本文XHTMLのファイル名を取り出す。
 *
 * カードには「いますぐXHTML版で読む」のリンクと、ダウンロード表の
 * XHTMLファイル欄の2箇所に files/〈作品ID〉_〈ファイルID〉.html が現れる。
 * ファイルIDは作品IDから計算できないため、ここで実際のリンクを読む必要がある。
 */
export function extractXhtmlFileName(cardHtml, workId){
  const re = new RegExp("files/(" + workId + "_[0-9]+\\.html)", "g");
  const m = re.exec(String(cardHtml));
  if (m) return m[1];
  // 作品IDが一致しない例外的な構成に備えた保険。
  const any = /files\/([0-9]+_[0-9]+\.html)/.exec(String(cardHtml));
  return any ? any[1] : null;
}

/** HTML実体参照を戻す。青空文庫のXHTMLに現れるのはこの5種に限られる。 */
export function decodeEntities(s){
  return String(s)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");   // & は必ず最後（二重復号を防ぐ）
}

/**
 * 本文だけを切り出す。
 *
 * main_text の中には jisage_* などの div が入れ子になっているため、
 * 非貪欲な </div> 検索では途中で切れてしまう。開始位置と、その後ろにある
 * 奥付ブロック（bibliographical_information）の開始位置で挟み込む。
 */
export function extractMainText(xhtml){
  const s = String(xhtml);
  const start = s.indexOf('<div class="main_text">');
  if (start < 0) return "";
  const from = start + '<div class="main_text">'.length;
  let end = s.indexOf('<div class="bibliographical_information">', from);
  if (end < 0) end = s.indexOf('<div class="notation_notes">', from);
  if (end < 0) end = s.indexOf('<div id="card">', from);
  if (end < 0) end = s.length;
  let body = s.slice(from, end);
  // 奥付直前の閉じタグを落とす。
  body = body.replace(/(?:\s*<\/div>)+\s*$/, "");
  return body;
}

/**
 * 青空文庫のXHTML断片を、組版エンジンの記法へ変換する。
 *
 * 変換表（左が青空文庫XHTML、右が genko-engine.js の parseSource が読む記法）
 *   <ruby><rb>漢字</rb><rt>よみ</rt></ruby>  →  ｜漢字《よみ》
 *   <em class="sesame_dot">語</em>            →  《《語》》      （傍点）
 *   <img class="gaiji" alt="※(…)">           →  〓             （注記は別途返す）
 *   <br />                                    →  改行
 *   <h3>〜<h5> の見出し                        →  前後に空行を入れた行
 *   その他のタグ                                →  除去
 */
export function aozoraToSource(mainHtml){
  let t = String(mainHtml);
  const gaiji = [];

  // 1. 目次用の空divなど、本文に関係しないものを先に落とす。
  t = t.replace(/<div id="contents"[\s\S]*?<\/div>/g, "");

  // 2. 外字画像。alt に「※(「にんべん＋泰」、第4水準2-1-79)」の形で説明が入っている。
  //    Unicodeに対応字が無いものが多いので、本文では〓に置き換え、説明は注記として返す。
  t = t.replace(/<img\b[^>]*\bclass="gaiji"[^>]*>/g, (tag) => {
    const alt = /\balt="([^"]*)"/.exec(tag);
    gaiji.push(alt ? decodeEntities(alt[1]) : "（不明な外字）");
    return "〓";
  });
  // class 属性が無い外字画像もまれにある。gaiji/ を含む src で拾う。
  t = t.replace(/<img\b[^>]*\bsrc="[^"]*\/gaiji\/[^"]*"[^>]*>/g, (tag) => {
    const alt = /\balt="([^"]*)"/.exec(tag);
    gaiji.push(alt ? decodeEntities(alt[1]) : "（不明な外字）");
    return "〓";
  });

  // 3. ルビ。rp（ルビ非対応ブラウザ向けの括弧）は有る場合と無い場合がある。
  //    ｜ を必ず付けて親文字の範囲を明示する。付けないと直前の漢字列全体が
  //    ルビの親と解釈され、範囲がずれることがあるため。
  t = t.replace(
    /<ruby>\s*<rb>([\s\S]*?)<\/rb>\s*(?:<rp>[\s\S]*?<\/rp>\s*)?<rt>([\s\S]*?)<\/rt>\s*(?:<rp>[\s\S]*?<\/rp>\s*)?<\/ruby>/g,
    (_, rb, rt) => "｜" + stripTags(rb) + "《" + stripTags(rt) + "》"
  );
  // <rb> を省いた書き方への対応。
  t = t.replace(
    /<ruby>([^<]*)<rt>([\s\S]*?)<\/rt>\s*<\/ruby>/g,
    (_, rb, rt) => "｜" + rb + "《" + stripTags(rt) + "》"
  );

  // 4. 傍点。em / span どちらの書き方もある。
  t = t.replace(/<(?:em|span)\b[^>]*\bclass="[^"]*sesame[^"]*"[^>]*>([\s\S]*?)<\/(?:em|span)>/g,
    (_, inner) => "《《" + stripTags(inner) + "》》");

  // 5. 見出しは前後を空行で挟んで段落として独立させる。
  t = t.replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/g,
    (_, inner) => "\n\n" + stripTags(inner).trim() + "\n\n");

  // 6. 改行とブロックの切れ目。
  t = t.replace(/<br\s*\/?>/g, "\n");
  t = t.replace(/<\/(?:div|p)>/g, "\n");

  // 7. 残りのタグを除去し、実体参照を戻す。
  t = stripTags(t);
  t = decodeEntities(t);

  // 8. 正規化。行末の空白を落とし、3行以上の空行は2行にまとめる。
  t = t.replace(/\r\n?/g, "\n")
       .split("\n").map(line => line.replace(/[ \t　]+$/, "")).join("\n")
       .replace(/\n{3,}/g, "\n\n")
       .replace(/^\n+/, "")
       .replace(/\n+$/, "");

  return { source: t, gaiji };
}

/** タグを取り除く。ルビや傍点の内側に入れ子のタグが来る場合があるため個別に用意する。 */
export function stripTags(s){
  return String(s).replace(/<[^>]*>/g, "");
}

/** XHTML全体を受け取って本文を変換する（extractMainText + aozoraToSource）。 */
export function convertXhtml(xhtml){
  return aozoraToSource(extractMainText(xhtml));
}

/* ------------------------------------------------------------------ *
 * 取得まわり。ブラウザ専用（fetch / TextDecoder / localStorage を使う）。
 * ------------------------------------------------------------------ */

/** Shift_JIS のファイルを取得して文字列にする。 */
export async function fetchShiftJis(url){
  const res = await fetch(url, { cache: "force-cache" });
  if (!res.ok) throw new Error("取得に失敗しました（" + res.status + "）: " + url);
  const buf = await res.arrayBuffer();
  return new TextDecoder("shift_jis").decode(buf);
}

/** 解決済みファイル名のキャッシュ。数十バイトなので localStorage で十分。 */
const FILE_CACHE_KEY = "genkou-aozora-files";

function readFileCache(){
  try { return JSON.parse(localStorage.getItem(FILE_CACHE_KEY) || "{}"); }
  catch { return {}; }
}
function writeFileCache(map){
  try { localStorage.setItem(FILE_CACHE_KEY, JSON.stringify(map)); } catch { /* 容量超過は無視 */ }
}

/** 本文のメモリキャッシュ。同一セッション内で読み直しても再取得しない。 */
const textCache = new Map();

/**
 * 作品を読み込む。
 *
 * 1回目は 図書カード → 本文ファイル名 → 本文 の2往復。
 * ファイル名は localStorage に残るので、2回目以降は1往復で済む。
 *
 * @param {{personId:number, workId:number, file?:string}} ref
 * @returns {Promise<{source:string, gaiji:string[], file:string}>}
 */
export async function loadWork(ref){
  const key = ref.personId + "/" + ref.workId;
  if (textCache.has(key)) return textCache.get(key);

  const cache = readFileCache();
  let file = ref.file || cache[key] || null;

  if (!file){
    const card = await fetchShiftJis(cardUrl(ref.personId, ref.workId));
    file = extractXhtmlFileName(card, ref.workId);
    if (!file) throw new Error("本文ファイルが見つかりませんでした: " + key);
    cache[key] = file;
    writeFileCache(cache);
  }

  let xhtml;
  try {
    xhtml = await fetchShiftJis(textUrl(ref.personId, file));
  } catch (e) {
    // キャッシュしていたファイル名が古い可能性があるので、一度だけ引き直す。
    if (cache[key]){
      delete cache[key];
      writeFileCache(cache);
      const card = await fetchShiftJis(cardUrl(ref.personId, ref.workId));
      file = extractXhtmlFileName(card, ref.workId);
      if (!file) throw e;
      cache[key] = file;
      writeFileCache(cache);
      xhtml = await fetchShiftJis(textUrl(ref.personId, file));
    } else {
      throw e;
    }
  }

  const out = Object.assign(convertXhtml(xhtml), { file });
  textCache.set(key, out);
  return out;
}
