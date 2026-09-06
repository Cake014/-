/* js/genko-config.js
   Supabaseプロジェクトの接続情報。SETUP.md の手順3に従って書き換えてください。
   このファイルには「anon public」キーだけを置いてください。
   （anonキーはRow Level Securityで権限が絞られているため、公開しても安全な設計です。
     service_role キーは絶対にここへ書かないこと）
   未設定（null のまま）の間は、投稿・閲覧機能は「バックエンド未設定」の案内を表示し、
   安全に無効化された状態で動作します。 */
window.GENKO_SUPABASE_URL = null;      // 例: "https://xxxxxxxxxxxx.supabase.co"
window.GENKO_SUPABASE_ANON_KEY = null; // 例: "eyJhbGciOi..."

/* Google AdSense（作品閲覧ページのみに表示。index.htmlには表示されません）
   審査未通過の間や設定前は null のままにしておくこと。広告は一切読み込まれません。 */
window.GENKO_ADSENSE_CLIENT = null; // 例: "ca-pub-1234567890123456"

/* Google Analytics 4（作品閲覧ページ・投稿ページで使用。index.htmlでは使用しません）
   プライバシーポリシーページを用意してから設定することを推奨します。 */
window.GENKO_GA4_ID = null; // 例: "G-XXXXXXXXXX"

/* 作品投稿・作品閲覧の凍結スイッチ（2026-09-06 に true へ）

   true の間、submit.html / works.html / work.html は理由を説明した告知だけを表示し、
   フォームも一覧も動かない。Supabase への接続も試みない。

   再開する前に、次の4点を解消すること（詳細は各ページのHTMLコメント）:
     1. 文学賞の「未発表」要件との両立（非公開保管・落選後公開などの状態設計）
     2. アカウント（投稿者本人による修正・取り下げ）
     3. 利用規約とプライバシーポリシーの掲載
     4. 認証・レート制限・事前審査

   false に戻すときは、上の3ページの <meta name="robots" content="noindex,follow">
   と seo/sitemap.xml の記載もあわせて戻すこと。 */
window.GENKO_SUBMISSIONS_FROZEN = true;
