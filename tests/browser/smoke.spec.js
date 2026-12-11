/**
 * tests/browser/smoke.spec.js — 実ブラウザでのスモークテスト。
 *
 * ここで検査するのは「人が開いたときに実際に動くか」だけ。
 * 文字列としてのHTMLの中身は tests/e2e_runner_v3.js が見ているので重複させない。
 *
 * 2026-09-06 時点で本番に存在し、既存のテスト192件が1件も検出できなかった不具合：
 *   - 読書室の収録全72作品が本文を取得できず停止（外部ミラーの消滅）
 *   - エディタがモバイル幅で完全に崩れる（メディアクエリが1つも無い）
 *   - OGP画像が全ページで404
 *   - 開発者向けの文言が一般来訪者に表示される
 * それぞれに対応する検査をここに置く。
 */

import { test, expect } from "@playwright/test";

/** 収録作品のうち、性質の違うものを選んで検査する。全72件は build-site 側で件数を照合済み。 */
const SAMPLE_WORKS = [
  { id: "nakajima-sangetsuki", title: "山月記", author: "中島敦" },
  { id: "akutagawa-rashomon", title: "羅生門", author: "芥川竜之介" },
  { id: "soseki-wagahai", title: "吾輩は猫である", author: "夏目漱石" }  // 380,811字の長編
];

/**
 * 初回案内を「見た」状態にしてからページを開く。
 *
 * エディタは初回訪問時に案内を出す。案内そのものの検査（下の「初回案内」）以外では、
 * 毎回それを閉じる操作が挟まると何を検査しているのか分からなくなるので、
 * 訪問前に既読の印を入れておく。
 */
async function gotoEditor(page, url = "/index.html"){
  await page.addInitScript(() => {
    try {
      localStorage.setItem("genkou-intro-seen", "1");
      localStorage.setItem("genkou-print-guide-ack", "1");
    } catch (e) { /* 保存できない環境でも続行 */ }
  });
  await page.goto(url);
}

/**
 * 作品パネルを操作できる状態にしてから開く。
 * 狭い画面では原稿設定パネルが畳まれた状態から始まるので、開かないと触れない。
 * 併せて、保存層の読み込み（非同期）が終わって一覧が埋まるまで待つ。
 */
async function openWorksPanel(page, testInfo){
  await gotoEditor(page);
  if (testInfo.project.name === "mobile"){
    await page.locator("#btnSide").click();
    await expect(page.locator("#side")).toBeVisible();
  }
  // setupWorks() は非同期。一覧が埋まる前に数えると 0 件になる。
  await expect(page.locator("#workSelect option")).toHaveCount(1, { timeout: 10_000 });
}

/** そのページで起きたコンソールエラーとページエラーを集める。 */
function collectErrors(page){
  const errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  return errors;
}

test.describe("エディタ", () => {
  test("原稿用紙が実際に描画され、初期テキストが組まれる", async ({ page }) => {
    const errors = collectErrors(page);
    await gotoEditor(page);

    // 組版結果は絶対配置の1文字ずつの要素として出る。
    // 「スクリプトが動いた」ではなく「文字が置かれた」ところまで見る。
    const cells = page.locator("#stage .pad div, #stage .pad span");
    await expect(cells.first()).toBeVisible({ timeout: 10_000 });
    expect(await cells.count()).toBeGreaterThan(100);

    // 統計が0のままなら、組版は走っていても中身が空
    await expect(page.locator("#stChars")).not.toHaveText("0");

    expect(errors, "エディタでスクリプトエラーが出ている").toEqual([]);
  });

  test("横スクロールが発生しない", async ({ page }) => {
    // 2026-09: エディタには印刷用以外のメディアクエリが1つも無く、
    // 375px幅ではロゴもサイドバーも画面外へはみ出していた。
    // note/X からの流入は大半がスマートフォン。
    await gotoEditor(page);
    await page.waitForTimeout(500);

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth
    }));
    expect(scrollWidth, `幅${clientWidth}pxで横スクロールが出ている`)
      .toBeLessThanOrEqual(clientWidth + 1);
  });

  test("狭い画面では設定パネルが畳まれ、開閉できる", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "狭い画面でのみ意味がある");
    await gotoEditor(page);

    const side = page.locator("#side");
    const btn = page.locator("#btnSide");

    // 最初に見えるべきは設定ではなく原稿
    await expect(side).toBeHidden();
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-expanded", "false");

    await btn.click();
    await expect(side).toBeVisible();
    await expect(btn).toHaveAttribute("aria-expanded", "true");

    // 開いても横スクロールを生まないこと
    const overflow = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    await btn.click();
    await expect(side).toBeHidden();
  });

  test("広い画面では設定パネルが常に開いている", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "広い画面でのみ意味がある");
    await gotoEditor(page);
    await expect(page.locator("#side")).toBeVisible();
    await expect(page.locator("#btnSide")).toBeHidden();
  });

  test("タップして文字を入力できる", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "タッチ入力の確認");
    // 不可視の textarea を入力受け皿にする構造のため、タップでフォーカスが
    // 入らなくなると、画面は正常に見えたまま一文字も打てなくなる。
    await gotoEditor(page);
    await page.waitForTimeout(500);

    const before = Number((await page.locator("#stChars").innerText()).replace(/,/g, ""));
    await page.locator("#stage").tap({ position: { x: 60, y: 120 } });
    await expect(page.locator("#ta")).toBeFocused();

    await page.keyboard.type("あいう");
    await expect
      .poll(async () => Number((await page.locator("#stChars").innerText()).replace(/,/g, "")))
      .toBe(before + 3);
  });

  test("初回だけ案内が出て、閉じたら二度と出ない", async ({ page }) => {
    // 素の状態（既読の印を入れずに）開く
    await page.goto("/index.html");

    const intro = page.locator("#intro");
    await expect(intro).toBeVisible();

    // 著作物を扱う道具として、最初に伝えるべきは保存先
    await expect(intro).toContainText("ブラウザの中だけ");
    await expect(intro).toContainText("送信されません");

    await page.locator("#introGo").click();
    await expect(intro).toBeHidden();

    // 開き直しても出ない。「開いたらすぐ書ける」という強みを損なわないため。
    await page.reload();
    await expect(page.locator("#intro")).toBeHidden();
  });

  test("初回の印刷では確認が出る", async ({ page }) => {
    // PDFはブラウザの印刷機能で作るため、「ヘッダーとフッター」を切らないと
    // URLと日付が全ページに印字される。応募原稿では致命的になる。
    await page.addInitScript(() => {
      try { localStorage.setItem("genkou-intro-seen", "1"); } catch (e) {}
    });
    await page.goto("/index.html");

    await page.locator("#btnSubPdf").click();
    const guide = page.locator("#printGuide");
    await expect(guide).toBeVisible();
    await expect(guide).toContainText("ヘッダーとフッター");
    await expect(guide).toContainText("URLと日付");
    await expect(page.locator("#pgPaper")).toHaveText("A4（縦）");

    await page.locator("#pgCancel").click();
    await expect(guide).toBeHidden();
  });

  test("法務ページへ到達できる", async ({ page }) => {
    await gotoEditor(page);
    for (const href of ["/privacy.html", "/terms.html", "/about.html"]) {
      await expect(page.locator(`a[href="${href.slice(1)}"], a[href="${href}"]`).first())
        .toHaveCount(1);
    }
  });
});

test.describe("作品の保存", () => {
  /* 2026-09-06 まで、下書きは localStorage の1本だけだった。
     2作目を書くには1作目を自分で書き出してから消すしかなく、
     ブラウザのデータ削除で消え、容量も小さい。
     文学賞へ出す原稿を預ける先としては心もとなかった。
     保存層（js/genko-store.js）は IndexedDB を使うため擬似DOMでは検査できない。
     ここが唯一の砦になる。 */

  /**
   * 新規作品を作り、切り替えが終わるまで待つ。
   * 作成は保存層への非同期処理を伴うので、完了前に打ち込むと loadWork() に
   * 上書きされて消える。UI側も操作中は入力を止めるが、テストも待つ。
   */
  async function newWork(page, expectedCount){
    await page.locator("#btnWorkNew").click();
    await expect(page.locator("#workSelect option")).toHaveCount(expectedCount);
    await expect(page.locator("#ta")).toHaveValue("");
    await expect(page.locator("#ta")).not.toHaveJSProperty("readOnly", true);
  }

  /** 指定した題の作品が保存層に現れるまで待つ（自動保存は1秒のデバウンス＋非同期）。 */
  const waitSaved = (page, title) =>
    expect.poll(async () => page.evaluate(async (t) => {
      const works = await (await import("/js/genko-store.js")).list();
      return works.some(w => w.title === t);
    }, title), { timeout: 20_000 }).toBe(true);

  test("IndexedDB に保存され、開き直しても残る", async ({ page }, testInfo) => {
    await openWorksPanel(page, testInfo);

    const kind = await page.evaluate(async () =>
      (await import("/js/genko-store.js")).backendKind());
    expect(kind, "IndexedDB が使われていない").toBe("indexeddb");

    await newWork(page, 2);

    await page.locator("#inTitle").fill("二作目");
    await page.locator("#ta").fill("二作目の書き出しである。");
    await page.locator("#ta").dispatchEvent("input");
    await waitSaved(page, "二作目");

    await page.reload();
    await expect(page.locator("#inTitle")).toHaveValue("二作目", { timeout: 10_000 });
    await expect(page.locator("#ta")).toHaveValue("二作目の書き出しである。");
  });

  test("作品を切り替えても互いの本文が混ざらない", async ({ page }, testInfo) => {
    await openWorksPanel(page, testInfo);

    await page.locator("#inTitle").fill("甲");
    await page.locator("#ta").fill("甲の本文。");
    await page.locator("#ta").dispatchEvent("input");
    await waitSaved(page, "甲");

    await newWork(page, 2);
    await page.locator("#inTitle").fill("乙");
    await page.locator("#ta").fill("乙の本文。");
    await page.locator("#ta").dispatchEvent("input");
    await waitSaved(page, "乙");

    const idOf = (title) => page.evaluate(async (t) => {
      const ws = await (await import("/js/genko-store.js")).list();
      return ws.find(w => w.title === t).id;
    }, title);

    await page.locator("#workSelect").selectOption(await idOf("甲"));
    await expect(page.locator("#ta")).toHaveValue("甲の本文。", { timeout: 10_000 });

    await page.locator("#workSelect").selectOption(await idOf("乙"));
    await expect(page.locator("#ta")).toHaveValue("乙の本文。", { timeout: 10_000 });
  });

  test("旧構成の下書きが失われずに取り込まれる", async ({ page }) => {
    // 旧キーは移行後も残す。移行に不具合があっても原稿が失われないようにするため。
    await page.addInitScript(() => {
      try {
        localStorage.setItem("genkou-intro-seen", "1");
        localStorage.setItem("genkou-print-guide-ack", "1");
        localStorage.setItem("genkou-draft", "旧構成に入っていた書きかけの原稿。");
        localStorage.setItem("genkou-draft-title", "旧作");
        localStorage.setItem("genkou-draft-synopsis", "梗概です");
      } catch (e) { /* 続行 */ }
    });
    await page.goto("/index.html");

    await expect.poll(async () => page.evaluate(async () => {
      const works = await (await import("/js/genko-store.js")).list();
      return works.map(w => w.title);
    }), { timeout: 10_000 }).toContain("旧作");

    const kept = await page.evaluate(() => localStorage.getItem("genkou-draft"));
    expect(kept, "旧キーが消されている").toBe("旧構成に入っていた書きかけの原稿。");

    // 二重に取り込まないこと
    const again = await page.evaluate(async () =>
      (await import("/js/genko-store.js")).migrateLegacy());
    expect(again.migrated).toBe(false);
  });

  test("書き出しと読み込みで原稿を手元へ退避できる", async ({ page }, testInfo) => {
    await openWorksPanel(page, testInfo);
    await page.locator("#inTitle").fill("退避する作品");
    await page.locator("#ta").fill("退避の本文。");
    await page.locator("#ta").dispatchEvent("input");
    await waitSaved(page, "退避する作品");

    const json = await page.evaluate(async () =>
      (await import("/js/genko-store.js")).exportAll());
    const data = JSON.parse(json);
    expect(data.format).toBe("genkou-works-v1");
    expect(data.works.some(w => w.title === "退避する作品")).toBe(true);

    // 読み込みは追加であって置換ではない。手元の原稿が消えることはない。
    const result = await page.evaluate(async (j) => {
      const S = await import("/js/genko-store.js");
      const before = (await S.list()).length;
      const { imported } = await S.importAll(j);
      return { before, imported, after: (await S.list()).length };
    }, json);
    expect(result.after).toBe(result.before + result.imported);
  });

  test("最後の1作品は削除できない", async ({ page }, testInfo) => {
    await openWorksPanel(page, testInfo);
    page.on("dialog", d => d.accept());
    await page.locator("#btnWorkDel").click();
    await expect(page.locator("#saveNote")).toContainText("最後の1作品は削除できません");
    await expect(page.locator("#workSelect option")).toHaveCount(1);
  });
});

test.describe("読書室", () => {
  test("書架に全作品が並び、リンクが生きている", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/library.html");

    const cards = page.locator("a.book-card");
    await expect(cards.first()).toBeVisible({ timeout: 10_000 });
    expect(await cards.count()).toBeGreaterThanOrEqual(72);

    // リンク先が事前生成ページを指していること
    const href = await cards.first().getAttribute("href");
    expect(href).toMatch(/^\/read\/[a-z0-9-]+\.html$/);

    expect(errors, "書架でスクリプトエラーが出ている").toEqual([]);
  });

  for (const work of SAMPLE_WORKS) {
    test(`${work.title}：本文が縦書きで実際に描画される`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(`/read/${work.id}.html`);

      // 「本文を表示できません」の失敗状態に落ちていないこと。
      // 2026-09 の事故はまさにこれで、全72作品がこの状態だった。
      await expect(page.locator("#state-error")).toBeHidden();
      await expect(page.locator("#state-book")).toBeVisible({ timeout: 20_000 });

      await expect(page.locator("#b-title")).toHaveText(work.title);
      await expect(page.locator("#b-author")).toHaveText(work.author);

      // 組版された文字が実際に置かれていること
      const cells = page.locator("#reader-stage .pad div, #reader-stage .pad span");
      expect(await cells.count()).toBeGreaterThan(100);

      // 頁数が算出されていること（1/1 のまま止まっていないこと）
      await expect(page.locator("#page-info")).toContainText("ページ");

      expect(errors, `${work.title} でスクリプトエラーが出ている`).toEqual([]);
    });
  }

  test("開いてすぐ本文が見え、画面幅からはみ出さない", async ({ page }) => {
    await page.goto("/read/akutagawa-rashomon.html");
    const sheet = page.locator("#reader-stage .sheet");
    await expect(sheet).toBeVisible({ timeout: 20_000 });
    const box = await sheet.boundingBox();
    const { width, height } = page.viewportSize();
    expect(box.y, "本文が最初の画面に入っていない").toBeLessThan(height * 0.6);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
  });

  test("本文データが取れなくても、エラーを出さず横書きで読める", async ({ page }) => {
    await page.route("**/data/works/*.json", r => r.fulfill({ status: 404, body: "" }));
    await page.goto("/read/akutagawa-rashomon.html");
    await expect(page.locator(".plain-body-inner")).toBeVisible();
    await expect(page.locator("#state-error")).toBeHidden();
  });

  test("CSSとJSにバージョンが付き、古いキャッシュが使われない", async ({ page }) => {
    const html = await (await page.request.get("/read/akutagawa-rashomon.html")).text();
    expect(html).toMatch(/genko-aozora\.js\?v=[0-9a-f]{10}"/);
    expect(html).toMatch(/genkou\.css\?v=[0-9a-f]{10}"/);
  });

  test("JSを実行しないクローラにも本文とOGPが見える", async ({ page }) => {
    // X・note のクローラはJSを実行しない。集客の主軸がそこである以上、
    // HTMLそのものにタイトル・OGP・本文が入っていなければ意味がない。
    const res = await page.request.get("/read/nakajima-sangetsuki.html");
    const html = await res.text();

    expect(html).toContain("<title id=\"page-title\">山月記");
    expect(html).toMatch(/og:title"[^>]*content="山月記/);
    expect(html).toMatch(/og:url"[^>]*content="[^"]*\/read\/nakajima-sangetsuki\.html"/);
    // 既定のOGPが残っていない
    expect(html).not.toMatch(/og:title"[^>]*content="読む — /);

    // 本文がHTMLに入っている
    const body = html.match(/<details id="plain-body-wrap"[\s\S]*?<\/details>/);
    expect(body, "横書き本文がHTMLに無い").not.toBeNull();
    expect(body[0].replace(/<[^>]+>/g, "").length).toBeGreaterThan(3000);
  });

  test("栞が次に開いたときの頁を覚えている", async ({ page }) => {
    await page.goto("/read/akutagawa-rashomon.html");
    await expect(page.locator("#state-book")).toBeVisible({ timeout: 20_000 });

    await page.locator("#btn-next").click();
    await expect(page.locator("#page-info")).toContainText("2 / ");

    await page.reload();
    await expect(page.locator("#state-book")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("#page-info")).toContainText("2 / ");
  });
});

test.describe("凍結中のページ", () => {
  for (const p of ["submit.html", "works.html", "work.html"]) {
    test(`${p}：理由を説明し、開発者向けの文言を出さない`, async ({ page }) => {
      await page.goto(`/${p}`);

      await expect(page.locator("#freeze-notice")).toBeVisible();
      await expect(page.locator("#freeze-notice")).toContainText("未発表");

      // 2026-09: 「バックエンド未設定です（サイト運営者向け：SETUP.md を
      // 参照してください）」が一般来訪者に表示されていた
      const text = await page.locator("body").innerText();
      expect(text).not.toContain("SETUP.md");
      expect(text).not.toContain("サイト運営者向け");

      // フォームや一覧が動いていないこと
      await expect(page.locator("[data-frozen-hide]").first()).toBeHidden();
    });
  }
});

test.describe("法務ページ", () => {
  for (const p of ["terms.html", "privacy.html", "about.html"]) {
    test(`${p}：表示され、相互に行き来できる`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(`/${p}`);
      await expect(page.locator("h1")).toBeVisible();
      expect((await page.locator("main").innerText()).length).toBeGreaterThan(800);
      expect(errors).toEqual([]);
    });
  }
});

test.describe("共有アセット", () => {
  test("OGP画像とファビコンが実際に配信されている", async ({ page }) => {
    // 2026-09: 全6ページが参照していたOGP画像が404で、
    // X・note でのシェアカードが割れ続けていた。
    for (const url of ["/assets/ogp-default.png", "/assets/favicon.svg",
                       "/assets/apple-touch-icon.png", "/favicon.ico"]) {
      const res = await page.request.get(url);
      expect(res.status(), `${url} が配信されていない`).toBe(200);
      expect((await res.body()).length, `${url} が空`).toBeGreaterThan(500);
    }
  });

  test("sitemap のURLが実際に開ける", async ({ page }) => {
    const xml = await (await page.request.get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    expect(locs.length).toBeGreaterThanOrEqual(75);

    // 全件叩くと遅いので、静的ページ全部と読書室から数件を抜く
    const paths = locs.map(u => u.replace("https://genkou.studio", ""));
    const sample = [...paths.filter(p => !p.startsWith("/read/")),
                    ...paths.filter(p => p.startsWith("/read/")).slice(0, 5)];
    for (const p of sample) {
      const res = await page.request.get(p);
      expect(res.status(), `sitemap の ${p} が開けない`).toBe(200);
    }
  });
});
