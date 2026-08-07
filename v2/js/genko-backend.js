/* js/genko-backend.js
   Supabase バックエンドへの薄いラッパー。ビルドツールを使わず <script type="module"> から
   直接読み込めるよう、Supabase公式JS SDKをESM CDN (esm.sh) 経由でimportする。

   js/genko-config.js が先に読み込まれ、window.GENKO_SUPABASE_URL /
   window.GENKO_SUPABASE_ANON_KEY を設定している前提。未設定の場合はすべての関数が
   { error: {message: "..."} } を返し、呼び出し側でユーザーに分かりやすい案内を出せるようにする
   （例外を投げて画面を壊さない）。

   許可されている操作はスキーマ側のRLSに合わせて3つだけ：
     - listWorks / getWork : 公開済み(published)作品の読み取り
     - submitWork          : 新規作品の投稿（常に published として作成される）
     - incrementViewCount  : 専用RPC経由でのPV加算のみ（直接のUPDATEは不可）
*/

const GENRES = [
  "小説（純文学）", "小説（大衆）", "戯曲", "随筆", "書評",
  "日記", "紀行", "伝記", "詩", "ノンフィクション"
];

let client = null;
let initError = null;

function isConfigured() {
  return Boolean(window.GENKO_SUPABASE_URL && window.GENKO_SUPABASE_ANON_KEY);
}

async function getClient() {
  if (client) return client;
  if (!isConfigured()) {
    initError = "バックエンド未設定です。SETUP.md の手順に従って js/genko-config.js にSupabaseの接続情報を設定してください。";
    return null;
  }
  try {
    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    client = createClient(window.GENKO_SUPABASE_URL, window.GENKO_SUPABASE_ANON_KEY);
    return client;
  } catch (e) {
    initError = "Supabaseクライアントの読み込みに失敗しました（ネットワーク接続をご確認ください）。";
    return null;
  }
}

/**
 * 公開済み作品の一覧を取得する。
 * @param {{genre?: string, sort?: "new"|"popular", limit?: number, offset?: number}} opts
 */
async function listWorks(opts = {}) {
  const sb = await getClient();
  if (!sb) return { data: null, error: { message: initError } };

  const { genre, sort = "new", limit = 20, offset = 0 } = opts;
  let query = sb
    .from("works")
    .select("id, title, author_name, genre, synopsis, tags, view_count, created_at")
    .eq("status", "published");

  if (genre) query = query.eq("genre", genre);

  if (sort === "popular") query = query.order("view_count", { ascending: false });
  else query = query.order("created_at", { ascending: false });

  query = query.range(offset, offset + limit - 1);

  const { data, error } = await query;
  return { data, error };
}

/** 単一作品を取得する（公開済みのみ）。 */
async function getWork(id) {
  const sb = await getClient();
  if (!sb) return { data: null, error: { message: initError } };

  const { data, error } = await sb
    .from("works")
    .select("*")
    .eq("status", "published")
    .eq("id", id)
    .maybeSingle();
  return { data, error };
}

/** 新規作品を投稿する。status は常に "published" 固定（RLS側でも強制される）。 */
async function submitWork(work) {
  const sb = await getClient();
  if (!sb) return { data: null, error: { message: initError } };

  const payload = {
    title: (work.title || "").trim(),
    author_name: (work.author_name || "").trim(),
    genre: work.genre,
    synopsis: (work.synopsis || "").trim(),
    tags: Array.isArray(work.tags) ? work.tags.slice(0, 5) : [],
    body: work.body || "",
    chars_per_line: work.chars_per_line || 20,
    lines_per_page: work.lines_per_page || 20,
    status: "published"
  };

  const { data, error } = await sb.from("works").insert(payload).select("id").single();
  return { data, error };
}

/** PVを1加算する（失敗しても閲覧自体は妨げないよう、呼び出し側は結果を無視してよい）。 */
async function incrementViewCount(id) {
  const sb = await getClient();
  if (!sb) return { error: { message: initError } };
  const { error } = await sb.rpc("increment_view_count", { work_id: id });
  return { error };
}

window.GenkoBackend = { isConfigured, listWorks, getWork, submitWork, incrementViewCount, GENRES };
export { isConfigured, listWorks, getWork, submitWork, incrementViewCount, GENRES };
