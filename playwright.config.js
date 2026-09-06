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

  // 検査の前に必ず公開物を組み立て直す（tools/playwright-global-setup.mjs）。
  // webServer 側で組み立てないのは、自分でサーバを立てているとき
  // （reuseExistingServer）に組み立てが飛ばされてしまうため。
  globalSetup: "./tools/playwright-global-setup.mjs",

  // 素の静的ファイル配信。公開先（GitHub Pages）と同じ条件に近づける。
  webServer: {
    command: `node tools/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/index.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000
  }
});
