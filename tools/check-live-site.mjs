#!/usr/bin/env node
/**
 * tools/check-live-site.mjs — 公開中のサイトが実際に生きているかを外から確かめる。
 *
 * ■ なぜ必要か（2026-09-06）
 *   読書室の収録全72作品が本文を取得できず、機能が丸ごと停止していた。
 *   参照していた第三者のミラーが消滅したためで、こちらは何も変更していない。
 *   つまり **デプロイ時のテストがいくら通っていても、公開後に外部要因で壊れる**。
 *   その壊れ方は、人が公開サイトを開くまで誰にも見えなかった。
 *
 *   この点検を定期的に回し、壊れていれば Actions が失敗して通知が届くようにする。
 *
 * ■ 見るもの
 *   - 主要ページが 200 を返すか
 *   - OGP画像・ファビコンが実在するか（全ページが参照しているのに404だった）
 *   - sitemap に載っているURLが実際に開けるか（読書室から無作為に抽出）
 *   - 読書室のページに本文が入っているか（200を返すだけの空ページを見逃さない）
 *   - 開発者向けの文言が利用者に見えていないか
 *
 * 使い方:
 *   node tools/check-live-site.mjs [https://genkou.studio]
 */

const BASE = (process.argv[2] || "https://genkou.studio").replace(/\/$/, "");

/** 読書室から実際に本文を確かめるページ数。全件叩くとサイトに負荷をかけるため。 */
const READER_SAMPLE = 5;

let failures = 0;
const fail = (msg) => { console.log(`::error::${msg}`); failures++; };
const ok = (msg) => console.log(`  OK  ${msg}`);

async function get(pathname){
  const url = pathname.startsWith("http") ? pathname : BASE + pathname;
  try {
    const res = await fetch(url, { redirect: "follow" });
    const body = res.headers.get("content-type")?.includes("image")
      ? await res.arrayBuffer()
      : await res.text();
    return { status: res.status, body, size: body.byteLength ?? body.length, url };
  } catch (e){
    return { status: 0, body: "", size: 0, url, error: e.message };
  }
}

async function checkPages(){
  console.log("\n■ 主要ページ");
  // 最小サイズはページごとに違う。robots.txt は数十バイトが正常な状態。
  const pages = [
    ["/index.html", 5000], ["/library.html", 3000],
    ["/terms.html", 3000], ["/privacy.html", 3000], ["/about.html", 3000],
    ["/robots.txt", 30], ["/sitemap.xml", 500]
  ];
  for (const [p, min] of pages){
    const r = await get(p);
    if (r.status !== 200) fail(`${p} が ${r.status || r.error} を返しました`);
    else if (r.size < min) fail(`${p} の中身が薄すぎます（${r.size} バイト、想定 ${min} 以上）`);
    else ok(`${p} (${r.status}, ${r.size.toLocaleString()}B)`);
  }
}

async function checkAssets(){
  console.log("\n■ 共有アセット");
  // 全ページが og:image で参照しているのに存在せず、
  // X・note でのシェアカードが割れ続けていた。
  for (const p of ["/assets/ogp-default.png", "/assets/favicon.svg",
                   "/assets/apple-touch-icon.png", "/favicon.ico"]){
    const r = await get(p);
    if (r.status !== 200) fail(`${p} が ${r.status || r.error} を返しました`);
    else if (r.size < 500) fail(`${p} が空に近い（${r.size} バイト）`);
    else ok(`${p} (${r.size.toLocaleString()}B)`);
  }
}

async function checkReader(){
  console.log("\n■ 読書室");
  const sm = await get("/sitemap.xml");
  if (sm.status !== 200) return fail("sitemap.xml が取得できないため読書室を確認できません");

  // sitemap には本番の絶対URLが入っている。手元の _site を点検する場合に
  // 本番を叩いてしまわないよう、点検対象のオリジンへ寄せる。
  const locs = [...String(sm.body).matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(m => m[1].replace(/^https?:\/\/[^/]+/, ""));
  const readerUrls = locs.filter(u => u.includes("/read/"));

  if (!readerUrls.length) return fail("sitemap に読書室のページが1件もありません");
  console.log(`  sitemap の読書室ページ: ${readerUrls.length}件`);

  // 毎回同じページばかり見ても意味が薄いので無作為に抜く
  const sample = [...readerUrls].sort(() => Math.random() - 0.5).slice(0, READER_SAMPLE);

  for (const name of sample){
    const r = await get(name);
    if (r.status !== 200){ fail(`${name} が ${r.status || r.error} を返しました`); continue; }

    // 200 を返すだけで中身が無いページを見逃さない。
    // 2026-09 の事故では、ページ自体は開くのに本文だけが取れていなかった。
    const html = String(r.body);
    const m = /<details id="plain-body-wrap"[\s\S]*?<\/details>/.exec(html);
    const text = m ? m[0].replace(/<[^>]+>/g, "").replace(/\s+/g, "") : "";
    if (text.length < 500){
      fail(`${name} に本文が入っていません（${text.length}字）`);
      continue;
    }

    // OGPが既定値のまま（＝作品ごとの静的化が効いていない）状態を検出する
    if (/og:title"[^>]*content="読む — /.test(html)){
      fail(`${name} のOGPが既定値のままです`);
      continue;
    }
    ok(`${name} (本文 ${text.length.toLocaleString()}字)`);
  }

  // 本文データの実体も1件だけ確かめる
  const anyId = readerUrls[0].match(/\/read\/([^/]+)\.html/)?.[1];
  if (anyId){
    const r = await get(`/data/works/${anyId}.json`);
    if (r.status !== 200) fail(`/data/works/${anyId}.json が ${r.status} を返しました`);
    else ok(`/data/works/${anyId}.json (${r.size.toLocaleString()}B)`);
  }
}

async function checkNoDevText(){
  console.log("\n■ 利用者に見せてはいけない文言");
  const before = failures;
  // 「バックエンド未設定です（サイト運営者向け：SETUP.md を参照してください）」が
  // 本番で一般来訪者に表示されていた。
  for (const p of ["/index.html", "/library.html", "/submit.html", "/works.html"]){
    const r = await get(p);
    if (r.status !== 200) continue;
    const visible = String(r.body).replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const bad of ["SETUP.md", "サイト運営者向け"]){
      if (visible.includes(bad)) fail(`${p} に「${bad}」が残っています`);
    }
  }
  if (failures === before) ok("開発者向けの文言は見つかりませんでした");
}

console.log(`公開サイトの点検: ${BASE}`);
await checkPages();
await checkAssets();
await checkReader();
await checkNoDevText();

if (failures){
  console.error(`\n${failures} 件の問題が見つかりました。`);
  process.exit(1);
}
console.log("\nすべて正常です。");
