/**
 * genko-shakyo.js — 写経（書き写し）の判定。
 *
 * 名作を原稿用紙に書き写すのは、文体・句読点の打ち方・一文の長さを
 * 体で覚えるための古典的な訓練である。ここではその補助として、
 * 手本と入力を突き合わせて「どこまで正しく写せているか」を返す。
 *
 * 判定はすべて規則ベースで、生成AIは使わない。
 *
 * ■ なぜ「先頭からの一致長」を主指標にするのか
 *   写経では、途中で一字抜けるとそれ以降がすべてずれる。位置ごとに
 *   突き合わせると、たった一字の脱字で以降が全滅の判定になってしまう。
 *   逆に最長共通部分列を求めると計算量が字数の二乗になり、長編では重い。
 *   「先頭からどこまで一致しているか」だけを見れば、計算は字数に比例し、
 *   かつ「ここで間違えた」という写経に必要な情報がそのまま得られる。
 */

/**
 * 比較用に正規化する。
 *
 * 改行・空白の入れ方は原稿用紙の使い方の問題であって、文体の写し取りとは
 * 別の技能なので、一致判定からは外す。ただし字下げの全角スペースも
 * 落とすため、表示上の本文は加工せず、比較のときだけこの関数を通す。
 */
export function normalizeForCompare(s){
  return String(s).replace(/[\s　]+/g, "");
}

/** 2つの文字列が先頭から何文字一致しているか。 */
export function commonPrefixLength(a, b){
  const n = Math.min(a.length, b.length);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

/**
 * 手本と入力を突き合わせる。
 *
 * @param {string} model 手本の本文
 * @param {string} typed 書き写した本文
 * @returns {{
 *   modelLen:number, typedLen:number, matched:number,
 *   progress:number, accuracy:number, done:boolean,
 *   mismatch:null | {index:number, expected:string, got:string, context:string}
 * }}
 *   progress … 手本に対してどこまで進んだか（0〜1）
 *   accuracy … 入力のうち先頭から正しく続いている割合（0〜1）
 *   mismatch … 最初に食い違った位置。まだそこまで書いていない場合は null
 */
export function compare(model, typed){
  const m = normalizeForCompare(model);
  const t = normalizeForCompare(typed);
  const matched = commonPrefixLength(m, t);

  let mismatch = null;
  if (matched < t.length){
    // 入力側にはまだ字があるのに一致が止まった＝そこが誤り。
    mismatch = {
      index: matched,
      expected: matched < m.length ? m[matched] : "（手本はここで終わり）",
      got: t[matched],
      context: m.slice(Math.max(0, matched - 12), matched + 8)
    };
  }

  return {
    modelLen: m.length,
    typedLen: t.length,
    matched,
    progress: m.length ? Math.min(1, matched / m.length) : 0,
    accuracy: t.length ? matched / t.length : 1,
    done: m.length > 0 && matched === m.length && t.length === m.length,
    mismatch
  };
}

/** 100分率の整数にして表示に使う。 */
export function pct(x){
  return Math.round(Math.max(0, Math.min(1, Number(x) || 0)) * 100);
}
