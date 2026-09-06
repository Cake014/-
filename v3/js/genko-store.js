/* js/genko-store.js — 原稿の保存層。
 *
 * ■ なぜ作ったか（2026-09-06）
 *   それまで下書きは localStorage の3つのキー（genkou-draft / -title / -synopsis）に
 *   直接書かれていた。つまり **原稿は常に1本しか持てず**、2作目を書くには1作目を
 *   自分でどこかへ書き出してから消すしかなかった。加えて localStorage は
 *   ブラウザのデータ削除で消え、容量も小さい（多くのブラウザで5MB前後）。
 *   文学賞へ出す原稿を預ける先としては心もとない。
 *
 * ■ 方針
 *   - 保存先は IndexedDB。容量が大きく、構造化データをそのまま置ける
 *   - IndexedDB が使えない環境では localStorage へ自動で退避する（機能を落とさない）
 *   - 旧キーからの移行は**取り出すだけで、消さない**。移行に不具合があっても
 *     原稿が失われないようにする
 *   - 書き出し／読み込み（JSON）を用意する。ブラウザの中だけにある以上、
 *     利用者が手元に退避できる手段が要る
 *
 * ■ すべて非同期
 *   IndexedDB が非同期なので、保存・読み出しは Promise を返す。
 *   保存の失敗で書いている内容が消えることがないよう、呼び出し側は
 *   失敗しても画面上のテキストには手を触れないこと。
 */

const DB_NAME = "genkou";
const DB_VERSION = 1;
const STORE = "works";

/** 現在開いている作品のID。小さいので localStorage で十分。 */
const CURRENT_KEY = "genkou-current-work";

/** 移行済みの印。旧キーは消さないので、二重移行を防ぐためにこれが要る。 */
const MIGRATED_KEY = "genkou-migrated-v1";

/** 旧構成のキー。**消さないこと。** 移行に不具合があったときの最後の砦。 */
export const LEGACY_KEYS = {
  body: "genkou-draft",
  title: "genkou-draft-title",
  synopsis: "genkou-draft-synopsis"
};

/* ------------------------------------------------------------------ *
 * 保存先の抽象化
 * ------------------------------------------------------------------ */

let backendPromise = null;

/** IndexedDB を開く。使えなければ null を返す（例外は投げない）。 */
function openDb(){
  return new Promise((resolve) => {
    let idb;
    try { idb = globalThis.indexedDB; } catch { idb = null; }
    if (!idb) return resolve(null);

    let req;
    try { req = idb.open(DB_NAME, DB_VERSION); }
    catch { return resolve(null); }

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)){
        const os = db.createObjectStore(STORE, { keyPath: "id" });
        os.createIndex("updatedAt", "updatedAt");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);

    /* 「一定時間で諦めて localStorage に切り替える」という保険は置かない。
       開くのが遅いだけの環境（負荷が高い、端末が遅い）で誤って切り替わると、
       同じ利用者の作品が IndexedDB と localStorage に分かれて保存され、
       開くたびに見える作品が変わるという最悪の壊れ方をする。
       開けないままなら storeReady が false のまま据え置かれ、
       エディタは旧構成（localStorage の3キー）で動き続ける。
       書いている原稿が失われることはない。 */
    req.onblocked = () => resolve(null);
  });
}

function idbBackend(db){
  const tx = (mode, fn) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const os = t.objectStore(STORE);
    const req = fn(os);
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });

  return {
    kind: "indexeddb",
    all: () => tx("readonly", os => os.getAll()),
    get: (id) => tx("readonly", os => os.get(id)),
    put: (work) => tx("readwrite", os => os.put(work)),
    del: (id) => tx("readwrite", os => os.delete(id))
  };
}

/**
 * localStorage への退避。
 * IndexedDB が使えない環境（一部のプライベートモード、古い端末）でも
 * 複数作品を保存できるようにする。容量は小さいので、入りきらない場合は
 * 保存が失敗する — 呼び出し側にはその旨が例外で伝わる。
 */
function localBackend(){
  const INDEX = "genkou-work-index";
  const key = (id) => "genkou-work-" + id;

  const ids = () => {
    try { return JSON.parse(localStorage.getItem(INDEX) || "[]"); }
    catch { return []; }
  };
  const setIds = (list) => localStorage.setItem(INDEX, JSON.stringify(list));

  return {
    kind: "localstorage",
    all: async () => ids().map(id => {
      try { return JSON.parse(localStorage.getItem(key(id))); } catch { return null; }
    }).filter(Boolean),
    get: async (id) => {
      try { return JSON.parse(localStorage.getItem(key(id))) || undefined; }
      catch { return undefined; }
    },
    put: async (work) => {
      localStorage.setItem(key(work.id), JSON.stringify(work));
      const list = ids();
      if (!list.includes(work.id)){ list.push(work.id); setIds(list); }
    },
    del: async (id) => {
      localStorage.removeItem(key(id));
      setIds(ids().filter(x => x !== id));
    }
  };
}

async function backend(){
  if (!backendPromise){
    backendPromise = (async () => {
      const db = await openDb();
      return db ? idbBackend(db) : localBackend();
    })();
  }
  return backendPromise;
}

/** いまどちらに保存しているか。案内の文言を出し分けるために使う。 */
export async function backendKind(){
  return (await backend()).kind;
}

/* ------------------------------------------------------------------ *
 * 作品の読み書き
 * ------------------------------------------------------------------ */

function newId(){
  return "w-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

/** 欠けた項目を既定値で埋める。古い形式のデータを読んでも壊れないようにする。 */
export function normalize(work){
  const now = new Date().toISOString();
  return {
    id: work.id || newId(),
    title: typeof work.title === "string" ? work.title : "",
    synopsis: typeof work.synopsis === "string" ? work.synopsis : "",
    body: typeof work.body === "string" ? work.body : "",
    charsPerLine: Number(work.charsPerLine) || 20,
    linesPerPage: Number(work.linesPerPage) || 20,
    createdAt: work.createdAt || now,
    updatedAt: work.updatedAt || now
  };
}

/** 更新の新しい順に全作品を返す。 */
export async function list(){
  const be = await backend();
  const all = (await be.all()) || [];
  return all.map(normalize).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
}

export async function get(id){
  const be = await backend();
  const w = await be.get(id);
  return w ? normalize(w) : null;
}

/** 保存する。updatedAt はここで更新する。 */
export async function save(work){
  const be = await backend();
  const w = normalize(work);
  w.updatedAt = new Date().toISOString();
  await be.put(w);
  return w;
}

export async function create(fields = {}){
  return save(normalize(Object.assign({ id: newId() }, fields)));
}

export async function remove(id){
  const be = await backend();
  await be.del(id);
  if (currentId() === id) setCurrentId(null);
}

export function currentId(){
  try { return localStorage.getItem(CURRENT_KEY); } catch { return null; }
}

export function setCurrentId(id){
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id);
    else localStorage.removeItem(CURRENT_KEY);
  } catch { /* 保存できなくても、その回の編集は続けられる */ }
}

/* ------------------------------------------------------------------ *
 * 旧構成からの移行
 * ------------------------------------------------------------------ */

/**
 * localStorage の旧キーにある下書きを1作品として取り込む。
 *
 * **旧キーは消さない。** 移行に不具合があっても原稿が失われないようにするため。
 * 二重に取り込まないよう、移行済みの印を別に持つ。
 *
 * @returns {Promise<{migrated:boolean, work:object|null}>}
 */
export async function migrateLegacy(){
  let done = false, body = "", title = "", synopsis = "";
  try {
    done = localStorage.getItem(MIGRATED_KEY) === "1";
    body = localStorage.getItem(LEGACY_KEYS.body) || "";
    title = localStorage.getItem(LEGACY_KEYS.title) || "";
    synopsis = localStorage.getItem(LEGACY_KEYS.synopsis) || "";
  } catch {
    return { migrated: false, work: null };
  }

  if (done || !body.trim()) return { migrated: false, work: null };

  const work = await create({ title, synopsis, body });
  try { localStorage.setItem(MIGRATED_KEY, "1"); } catch { /* 次回もう一度試みる */ }
  return { migrated: true, work };
}

/* ------------------------------------------------------------------ *
 * 書き出し・読み込み
 *
 * 原稿はこの端末のブラウザの中にしかない。利用者が手元へ退避できる手段が要る。
 * ------------------------------------------------------------------ */

export const EXPORT_FORMAT = "genkou-works-v1";

export async function exportAll(){
  return JSON.stringify({
    format: EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    works: await list()
  }, null, 1);
}

/**
 * 書き出したJSONを読み込む。既存の作品は消さず、同じIDがあれば別の作品として足す。
 * 読み込みで手元の原稿が消えることがないようにする。
 *
 * @returns {Promise<{imported:number}>}
 */
export async function importAll(json){
  let data;
  try { data = JSON.parse(json); }
  catch { throw new Error("ファイルの形式が違います（JSONとして読めません）"); }

  if (!data || data.format !== EXPORT_FORMAT || !Array.isArray(data.works)){
    throw new Error("玄稿の書き出しファイルではないようです");
  }

  const existing = new Set((await list()).map(w => w.id));
  let imported = 0;
  for (const raw of data.works){
    const w = normalize(raw);
    // IDがぶつかる場合は新しいIDを振る。上書きして消してしまわないため。
    if (existing.has(w.id)) w.id = newId();
    await save(w);
    imported++;
  }
  return { imported };
}
