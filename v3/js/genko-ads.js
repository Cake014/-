/* js/genko-ads.js
   作品閲覧ページ（works.html / work.html）専用の広告枠ローダー。
   index.html（執筆エディタ）からは一切呼び出さない — 執筆体験を妨げないため。

   - AdSenseの読み込みスクリプト自体は、広告枠がビューポートに近づくまで注入しない
     （IntersectionObserverによる遅延読み込み）。ページの初期表示・縦書き組版の計算処理を
     広告読み込みが妨げないようにするため。
   - window.GENKO_ADSENSE_CLIENT が未設定（null）の間は、AdSenseの外部スクリプトを一切
     読み込まない。空の広告枠を残すだけで、壊れた見た目にはならない。
*/

let adsenseScriptPromise = null;

function loadAdsenseScript(clientId){
  if (adsenseScriptPromise) return adsenseScriptPromise;
  adsenseScriptPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(clientId);
    s.crossOrigin = "anonymous";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("adsbygoogle.js の読み込みに失敗しました"));
    document.head.appendChild(s);
  });
  return adsenseScriptPromise;
}

/**
 * 指定コンテナに広告枠を遅延読み込みで設置する。
 * @param {HTMLElement} container
 * @param {{slot?: string}} opts AdSenseの広告ユニットID（data-ad-slot）。未指定ならクライアントID共通の自動広告枠として扱う。
 */
export function loadAdSlot(container, opts = {}){
  if (!container) return;
  const clientId = window.GENKO_ADSENSE_CLIENT;
  if (!clientId){
    // サイト運営者向けの案内のみ表示し、外部スクリプトは一切読み込まない
    container.setAttribute("data-ads-status", "not-configured");
    return;
  }

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries){
      if (!entry.isIntersecting) continue;
      io.disconnect();
      injectAd(container, clientId, opts.slot);
    }
  }, { root: null, rootMargin: "200px 0px", threshold: 0.01 });

  io.observe(container);
}

function injectAd(container, clientId, slot){
  const ins = document.createElement("ins");
  ins.className = "adsbygoogle";
  ins.style.display = "block";
  ins.setAttribute("data-ad-client", clientId);
  if (slot) ins.setAttribute("data-ad-slot", slot);
  ins.setAttribute("data-ad-format", "auto");
  ins.setAttribute("data-full-width-responsive", "true");
  container.innerHTML = "";
  container.appendChild(ins);

  loadAdsenseScript(clientId)
    .then(() => {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    })
    .catch(() => {
      container.setAttribute("data-ads-status", "load-failed");
    });
}
