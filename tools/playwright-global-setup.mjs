/* tools/playwright-global-setup.mjs — ブラウザ検査の前に、必ず公開物を組み立て直す。
 *
 * ソースだけ直して _site を作り直し忘れると、古い成果物に対して検査することになり、
 * 「直したはずのものが直っていない」という形で時間を溶かす（実際に踏んだ）。
 *
 * webServer 側で組み立てないのは、開発中に自分でサーバを立てているとき
 * （reuseExistingServer）に組み立てが飛ばされてしまうため。ここなら必ず通る。 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export default function globalSetup(){
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  execFileSync(process.execPath, [path.join(root, "tools/build-site.mjs")],
    { cwd: root, stdio: "inherit" });
}
