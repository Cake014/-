/* js/genko-analytics.js
   Google Analytics 4 の薄いラッパー。works.html / work.html / submit.html から読み込む。
   index.html（執筆エディタ）では使用しない（執筆体験に手を加えないため）。

   window.GENKO_GA4_ID（例: "G-XXXXXXXXXX"）が js/genko-config.js で設定されていない間は
   何もしない（gtag.js を読み込まない）。プライバシーポリシー未整備の段階で計測が始まって
   しまわないよう、設定を明示するまでは常に無効。
*/

let initialized = false;

function ensureInitialized(){
  if (initialized) return;
  const id = window.GENKO_GA4_ID;
  if (!id) return;
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  function gtag(){ window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());
  // 初回の自動 page_view は送らず、呼び出し側の trackPageview() に任せる
  // （SPA的なページ遷移やチャプター切り替えでも正しくカウントできるようにするため）
  gtag("config", id, { send_page_view: false });

  const s = document.createElement("script");
  s.async = true;
  s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(id);
  document.head.appendChild(s);
}

/** ページビュー（またはチャプター内ページ送り等の擬似ページビュー）を送信する。 */
export function trackPageview(eventName, params){
  ensureInitialized();
  if (!window.gtag) return;
  window.gtag("event", eventName || "page_view", Object.assign({
    page_location: window.location.href,
    page_title: document.title
  }, params || {}));
}
