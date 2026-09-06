// playwright.config.js
//
// 実ブラウザでのスモークテスト。
//
// ■ なぜ必要になったか（2026-09-06）
//   既存の tests/e2e_runner_v3.js は HTML を文字列として読み、自前の擬似DOMで
//   検査する方式で、実ブラウザを一切起動しない。そのため次を原理的に検出できない。
//     - レイアウト崩れ（エディタがモバイルで完全に崩れていた）
//     - 描画の失敗（読書室の収録全72作品が本文を取得できず停止していた）
//     - 参照先の欠落（OGP画像が全ページで404だった）
//   いずれも「テスト192件すべてPASS」の状態で本番に存在していた。
//
// ■ 検証対象は _site
//   開発中のソースではなく、実際に公開されるもの（tools/build-site.mjs の出力）を
//   静的配信して検査する。ビルド工程で壊れたものを見逃さないため。

import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "./tests/browser",
  // 落ちたテストを1件でも見逃さない。数が少ないので全件走らせる。
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : [["list"]],

  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure"
  },

  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // note/X からの流入は大半がスマートフォン。ここが崩れると入口が塞がる。
    { name: "mobile", use: { ...devices["Pixel 7"] } }
  ],

  // 配信の前に必ず組み立て直す。
  // ソースだけ直して _site を作り直し忘れると、古い成果物に対して検査することになり、
  // 「直したはずのものが直っていない」という形で時間を溶かす（実際に踏んだ）。
  // 素の静的ファイル配信にしているのは、公開先（GitHub Pages）と条件を近づけるため。
  webServer: {
    command: `node tools/build-site.mjs && node tools/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: false,
    timeout: 90_000
  }
});
