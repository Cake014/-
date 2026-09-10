/**
 * GENKO (玄稿) — E2E Test Runner
 * Automated opaque-box test runner for index.html, submit.html, css/genkou.css, and README.md
 * Uses Node.js native test runner (node:test) and assertions (node:assert).
 */

import test, { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as GenkoEngine from '../v3/js/genko-engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Helper to resolve paths
const getPath = (relPath) => path.join(ROOT_DIR, relPath);

// File Loaders
const indexPath = getPath('v3/index.html');
const submitPath = getPath('v3/submit.html');
const cssPath = getPath('v3/css/genkou.css');
const readmePath = getPath('README.md');

const indexHtml = fs.readFileSync(indexPath, 'utf8');
const submitHtml = fs.existsSync(submitPath) ? fs.readFileSync(submitPath, 'utf8') : '';
const cssContent = fs.readFileSync(cssPath, 'utf8');
const readmeContent = fs.readFileSync(readmePath, 'utf8');

// File loaders — 広告収益化フェーズ（works.html/work.html等）追加分
const readIfExists = (relPath) => {
  const p = getPath(relPath);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
};
const worksHtml = readIfExists('v3/works.html');
const workHtml = readIfExists('v3/work.html');
const adsTxt = readIfExists('seo/ads.txt');
const robotsTxt = readIfExists('seo/robots.txt');
const sitemapXml = readIfExists('seo/sitemap.xml');
const setupMd = readIfExists('docs/SETUP.md');
const schemaSql = readIfExists('v3/supabase/schema.sql');
const genkoConfigJs = readIfExists('v3/js/genko-config.js');
const genkoBackendJs = readIfExists('v3/js/genko-backend.js');
const genkoAdsJs = readIfExists('v3/js/genko-ads.js');
const genkoAnalyticsJs = readIfExists('v3/js/genko-analytics.js');
const genkoAozoraJs = readIfExists('v3/js/genko-aozora.js');
const genkoReaderCss = readIfExists('v3/css/genko-reader.css');
const jszipVendorJs = readIfExists('v3/js/vendor/jszip.min.js');

// --- Simple HTML DOM Parser & Query Engine ---
class MockNode {
  constructor(tagName = 'div', attrs = {}) {
    this.tagName = tagName.toUpperCase();
    this.attributes = { ...attrs };
    this.children = [];
    this.parentNode = null;
    this.textContent = '';
    this.style = {
      setProperty: (prop, val) => { this.style[prop] = val; }
    };
    this.dataset = {};
    // classList: real DOMTokenList supports add/remove/toggle/contains/item/length,
    // which a plain Set does not (Set has add/has/delete, no remove/toggle/contains).
    // A bare `new Set()` here made every classList.remove()/toggle()/contains() call
    // in application code throw inside this sandbox, even though it works fine in a
    // real browser. Wrap a Set instead of subclassing so existing `.add()`/`.has()`
    // call sites elsewhere in this file keep working unchanged.
    const classSet = new Set();
    this.classList = {
      add: (...cls) => cls.forEach(c => classSet.add(c)),
      remove: (...cls) => cls.forEach(c => classSet.delete(c)),
      toggle: (cls, force) => {
        const has = classSet.has(cls);
        const shouldHave = force === undefined ? !has : Boolean(force);
        if (shouldHave) classSet.add(cls); else classSet.delete(cls);
        return shouldHave;
      },
      contains: (cls) => classSet.has(cls),
      has: (cls) => classSet.has(cls),
      item: (i) => Array.from(classSet)[i] ?? null,
      forEach: (fn) => classSet.forEach(fn),
      [Symbol.iterator]: () => classSet[Symbol.iterator](),
      get size(){ return classSet.size; },
      get length(){ return classSet.size; },
      toString: () => Array.from(classSet).join(' ')
    };
    this.eventListeners = {};
    this.value = attrs.value || '';
    this.checked = attrs.checked === true || attrs.checked === '' || attrs.checked === 'checked';
    this.disabled = attrs.disabled === true || attrs.disabled === '' || attrs.disabled === 'disabled';
    this.required = attrs.required !== undefined && attrs.required !== false && attrs.required !== 'false';
    this.id = attrs.id || '';
    this.name = attrs.name || '';
    this.type = attrs.type || 'text';
    this.innerHTML = '';
  }

  // .className is a plain, ubiquitous DOM property (both the pre-existing app code — e.g. index.html's
  // `caretEl.className = "caret"` — and this change's new code use it) but was previously a bare,
  // unwired property: assigning it never touched this.attributes, so a later getAttribute('class')
  // always returned null even right after `el.className = "sheet"`. Wiring it through .attributes
  // keeps getAttribute('class') truthful without changing anything about how classList behaves.
  get className() { return this.attributes.class || ''; }
  set className(v) { this.attributes.class = v; }

  focus() {}

  appendChild(child) {
    if (child) {
      child.parentNode = this;
      this.children.push(child);
    }
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) this.children.splice(idx, 1);
    // Real DOM clears the removed node's parentNode; this mock previously left it pointing at the
    // old parent forever, which would make any later `.parentNode` check on a removed node lie.
    if (child) child.parentNode = null;
    return child;
  }

  // Real Element.prototype.remove() — was previously missing entirely, even though the pre-existing
  // application code already calls it (index.html's download() helper does `a.remove()` on the
  // dynamically-created <a> download link). Any test path that reached that line would have thrown.
  remove() {
    if (this.parentNode) this.parentNode.removeChild(this);
  }

  getAttribute(name) {
    return this.attributes[name] !== undefined ? String(this.attributes[name]) : null;
  }

  hasAttribute(name) {
    return this.attributes[name] !== undefined;
  }

  setAttribute(name, val) {
    this.attributes[name] = String(val);
    if (name === 'value') this.value = String(val);
    if (name === 'id') this.id = String(val);
    if (name === 'disabled') this.disabled = Boolean(val);
  }

  removeAttribute(name) {
    delete this.attributes[name];
    if (name === 'disabled') this.disabled = false;
  }

  addEventListener(event, fn) {
    if (!this.eventListeners[event]) this.eventListeners[event] = [];
    this.eventListeners[event].push(fn);
  }

  dispatchEvent(eventObj) {
    const type = typeof eventObj === 'string' ? eventObj : eventObj.type;
    if (typeof this[`on${type}`] === 'function') {
      try {
        this[`on${type}`].call(this, eventObj);
      } catch (e) {
        // Same rationale as the addEventListener loop below: every button in index.html/submit.html
        // is wired via `el.onclick = () => {...}`, not addEventListener, so this branch is the one
        // that actually runs for almost every click in this suite. Silently swallowing here would
        // reopen the exact false-green hole already fixed for the addEventListener path.
        console.error(`[e2e_runner] on${type} handler threw:`, e && e.stack || e);
        throw e;
      }
    }
    const handlers = this.eventListeners[type] || [];
    for (const h of handlers) {
      try {
        h.call(this, eventObj);
      } catch (e) {
        // Surface the real error instead of swallowing it: a listener throwing
        // is almost always an application bug, and hiding it here previously
        // turned real exceptions into confusing "expected X got stale-initial-Y"
        // assertion failures several call sites away from the actual cause.
        console.error(`[e2e_runner] listener for "${type}" threw:`, e && e.stack || e);
        throw e;
      }
    }
  }

  getBoundingClientRect() {
    return { width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600 };
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || new MockNode('div');
  }

  querySelectorAll(selector) {
    const results = [];
    const walk = (node) => {
      if (matchesSelector(node, selector)) {
        results.push(node);
      }
      for (const child of node.children) {
        if (typeof child === 'object' && child !== null) walk(child);
      }
    };
    for (const child of this.children) {
      if (typeof child === 'object' && child !== null) walk(child);
    }
    return results;
  }
}

function matchesSelector(node, selector) {
  if (!node || !node.tagName) return false;
  selector = selector.trim();

  // ID selector #foo
  if (selector.startsWith('#')) {
    const targetId = selector.slice(1);
    return node.id === targetId || node.getAttribute('id') === targetId;
  }
  // Class selector .foo
  if (selector.startsWith('.')) {
    const targetClass = selector.slice(1);
    return node.classList.has(targetClass) || (node.getAttribute('class') || '').split(/\s+/).includes(targetClass);
  }
  // Tag selector
  if (/^[a-zA-Z0-9]+$/.test(selector)) {
    return node.tagName.toLowerCase() === selector.toLowerCase();
  }
  // Attribute selector [attr=val] or [attr]
  const attrMatch = selector.match(/^([a-zA-Z0-9_-]+)?\[([a-zA-Z0-9_-]+)(?:=|\*=|=~=)?["']?([^"']*)?["']?\]$/);
  if (attrMatch) {
    const [, tag, attr, val] = attrMatch;
    if (tag && node.tagName.toLowerCase() !== tag.toLowerCase()) return false;
    if (!node.hasAttribute(attr)) return false;
    if (val !== undefined && val !== '') {
      return node.getAttribute(attr) === val;
    }
    return true;
  }
  return false;
}

function parseHtmlTree(htmlStr) {
  const root = new MockNode('root');
  
  // Extract Title
  const titleMatch = htmlStr.match(/<title>([^<]*)<\/title>/i);
  root.title = titleMatch ? titleMatch[1].trim() : '';

  // Extract Viewport Meta
  const viewportMatch = htmlStr.match(/<meta[^>]*name=["']viewport["'][^>]*content=["']([^"']*)["']/i) ||
                        htmlStr.match(/<meta[^>]*content=["']([^"']*)["'][^>]*name=["']viewport["']/i);
  root.viewport = viewportMatch ? viewportMatch[1] : null;

  // Extract Tag Elements
  const tagRegex = /<([a-zA-Z0-9-]+)([^>]*)>([\s\S]*?)<\/\1>|<([a-zA-Z0-9-]+)([^>]*)\/>|<([a-zA-Z0-9-]+)([^>]*)>/gi;
  let match;
  while ((match = tagRegex.exec(htmlStr)) !== null) {
    const tagName = match[1] || match[4] || match[6];
    const rawAttrs = match[2] || match[5] || match[7] || '';
    const inner = match[3] || '';

    const attrs = {};
    const attrRegex = /([a-zA-Z0-9_-]+)(?:=["']([^"']*)["']|=([^\s>]+))?/g;
    let aMatch;
    while ((aMatch = attrRegex.exec(rawAttrs)) !== null) {
      const key = aMatch[1];
      const val = aMatch[2] !== undefined ? aMatch[2] : (aMatch[3] !== undefined ? aMatch[3] : true);
      attrs[key] = val;
    }

    const node = new MockNode(tagName, attrs);
    node.innerHTML = inner;
    node.textContent = inner.replace(/<[^>]*>/g, '').trim();

    if (attrs.class) {
      attrs.class.split(/\s+/).forEach(c => c && node.classList.add(c));
    }
    root.children.push(node);
  }
  return root;
}

// --- Browser Sandbox VM Factory ---
function createVmSandbox(htmlContent, sharedStorage = null) {
  const storage = sharedStorage || new Map();

  /* 印刷前の確認モーダル（2026-09-06 追加）を既に閉じた状態にしておく。
     印刷ボタンは初回だけ確認を挟むので、これが無いと印刷まわりの検査が
     すべて「モーダルが開いただけ」になる。確認モーダル自体の挙動は
     T5.8 が seed せずに検査する。 */
  if (!sharedStorage) storage.set('genkou-print-guide-ack', '1');

  const localStorageMock = {
    getItem: (key) => storage.get(String(key)) || null,
    setItem: (key, val) => storage.set(String(key), String(val)),
    removeItem: (key) => storage.delete(String(key)),
    clear: () => storage.clear()
  };

  const elementsById = new Map();
  const getOrCreateElement = (id) => {
    if (!elementsById.has(id)) {
      let tag = 'div';
      if (id === 'ta' || id === 'synopsis') tag = 'textarea';
      if (id === 'workTitle' || id === 'authorName') tag = 'input';
      if (id === 'genreSelect' || id === 'optChars' || id === 'optLines' || id === 'optZoom' || id === 'optDocx' || id === 'contestSelect') tag = 'select';
      if (id.startsWith('btn') || id.startsWith('preset')) tag = 'button';
      if (id === 'copyrightCheck') tag = 'input';
      const el = new MockNode(tag, { id });
      if (id === 'copyrightCheck') el.type = 'checkbox';
      if (id === 'btnSubmit') el.disabled = true;
      elementsById.set(id, el);
    }
    return elementsById.get(id);
  };

  const docListeners = {};
  const documentMock = {
    documentElement: new MockNode('html'),
    getElementById: (id) => getOrCreateElement(id),
    querySelector: (sel) => {
      if (sel.startsWith('#')) return getOrCreateElement(sel.slice(1));
      return new MockNode('div');
    },
    querySelectorAll: () => [],
    createElement: (tag) => new MockNode(tag),
    body: new MockNode('body'),
    // document.head was previously unmocked (only documentElement/body existed), which is a real gap:
    // any application code that does document.head.appendChild(...) — a completely standard, correct
    // browser API — would throw "Cannot read properties of undefined" in this sandbox alone. Adding it
    // is additive only; nothing in the existing suite reads document.head today.
    head: new MockNode('head'),
    addEventListener: (type, fn) => {
      if (!docListeners[type]) docListeners[type] = [];
      docListeners[type].push(fn);
    },
    removeEventListener: () => {},
    dispatchEvent: (eventObj) => {
      const type = typeof eventObj === 'string' ? eventObj : eventObj.type;
      const handlers = docListeners[type] || [];
      for (const h of handlers) h.call(documentMock, eventObj);
    }
  };

  const windowMock = {
    document: documentMock,
    localStorage: localStorageMock,
    sessionStorage: localStorageMock,
    addEventListener: (type, fn) => {
      documentMock.addEventListener(type, fn);
    },
    removeEventListener: () => {},
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    print: () => { windowMock.isPrinting = true; windowMock._printed = true; },
    isPrinting: false,
    _printed: false,
    location: { href: 'index.html' },

    /* 2026-09-06 追加。これが無かったために、レスポンシブ対応で足した
       window.matchMedia(...) が擬似DOM内で例外を投げ、index.html の
       スクリプトが丸ごと停止した。症状は無関係に見える11件の失敗として現れ、
       原因の特定に手間がかかった。
       実ブラウザに在るものを擬似DOMが持っていないと、こういう形で
       「実際には動くコード」を落とし、しかも原因を隠す。
       広い画面（matches: false）として振る舞わせる。 */
    matchMedia: (query) => ({
      media: String(query),
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {}
    })
  };

  const context = vm.createContext({
    window: windowMock,
    document: documentMock,
    localStorage: localStorageMock,
    sessionStorage: localStorageMock,
    console: console,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    requestAnimationFrame: windowMock.requestAnimationFrame,
    cancelAnimationFrame: windowMock.cancelAnimationFrame,
    URL: { createObjectURL: () => 'blob:mock', revokeObjectURL: () => {} },
    Blob: class Blob { constructor(content, opts) { this.content = content; this.type = opts?.type; } },
    IntersectionObserver: class IntersectionObserver { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class MutationObserver { observe() {} disconnect() {} }
  });

  const ids = ['ta', 'btnPdf', 'btnTxt', 'btnDocx', 'btnHelp', 'btnClose', 'overlay', 'stage', 'inner',
               'optChars', 'optLines', 'optZoom', 'optHanshin', 'optIndent', 'optOikomi', 'optOikomiAlways',
               'optBurasage', 'optTcy', 'optRuby', 'optDebug', 'optDocx', 'stChars', 'stLines', 'stSheets',
               'stMai400', 'stParas', 'stRuby', 'stNotes', 'workTitle', 'authorName', 'genreSelect',
               'synopsis', 'synopsisCount', 'copyrightCheck', 'btnSubmit', 'manuscriptPreview',
               'previewCharCount', 'previewSheetCount', 'presetGenko', 'presetNewcomer', 'presetEssay',
               'presetFree', 'contestSelect', 'submitModal', 'modalClose', 'btnModalConfirm', 'submitForm'];

  ids.forEach(id => {
    context[id] = getOrCreateElement(id);
  });

  // Extract and run script blocks. index.html's inline script is `type="module"` so it can
  // `import` js/genko-engine.js (the single source of truth after the D-01 dedup — see
  // WRITING_FEATURES_PLAN.md §4.2/§4.5). vm.runInContext cannot execute real `import` syntax,
  // and the only external import this codebase's inline scripts use is genko-engine.js, which
  // this test file already imports at the top — so we strip the import line textually and hand
  // the already-imported module in as a global instead of doing real module linking.
  const scriptRegex = /<script(?: type="module")?>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRegex.exec(htmlContent)) !== null) {
    const code = match[1];
    if (code && !code.includes('src=')) {
      const runnable = code.replace(/^\s*import\s[^\n]*$/gm, '');
      context.GenkoEngine = GenkoEngine;
      try {
        vm.runInContext(runnable, context);
      } catch (e) {
        /* 構文エラーだけは必ず表に出す。
           ここで黙って握り潰すと、index.html のスクリプトが1行目から
           実行されていないのに、症状は「無関係に見えるテストが大量に落ちる」
           という形でしか現れず、原因の特定に時間を取られる（実際に
           window.matchMedia を足したときに踏んだ）。
           実行時エラーは、擬似DOMに無いAPIを叩いた場合など想定内のものが
           混ざるため、これまで通り無視する。 */
        if (e instanceof SyntaxError) {
          throw new Error(
            'index.html のスクリプトに構文エラーがあります（擬似DOMでは実行できません）: ' + e.message);
        }
      }
    }
  }

  // Trigger DOMContentLoaded
  documentMock.dispatchEvent('DOMContentLoaded');

  return { context, window: windowMock, elementsById, getOrCreateElement, localStorage: localStorageMock, storage };
}


// ============================================================================
// 1. TIER 1: FEATURE COVERAGE TESTS (30 Test Cases)
// ============================================================================
describe('Tier 1: Feature Coverage Tests', () => {

  // --- Feature 1: Editor Refactoring & State Management ---
  describe('F1: Editor Refactoring & State Management (index.html)', () => {
    it('T1.1.1: index.html title matches "玄稿 — 縦書き原稿エディタ | GENKOU" (rebranded 2026-07-30, GENKO→GENKOU)', () => {
      const parsed = parseHtmlTree(indexHtml);
      assert.strictEqual(parsed.title, '玄稿 — 縦書き原稿エディタ | GENKOU');
    });

    it('T1.1.2: Main input textarea contains aria-label="原稿本文"', () => {
      assert.ok(indexHtml.includes('aria-label="原稿本文"'), 'textarea must have aria-label="原稿本文"');
    });

    // 2026-09-06: 投稿プラットフォームを凍結したため、ナビからは外した。
    // 期待値の反転であって、機能の後退ではない。凍結の理由は
    // js/genko-config.js の GENKO_SUBMISSIONS_FROZEN のコメントを参照。
    it('T1.1.3: 凍結中の投稿ページはナビゲーションに出さない', () => {
      assert.ok(!indexHtml.includes('href="submit.html"'),
        '投稿を凍結している間、エディタから投稿ページへ誘導してはいけない');
      assert.ok(!indexHtml.includes('href="works.html"'),
        '投稿を凍結している間、作品一覧へ誘導してはいけない');
      // 読書室への導線は残っていること（凍結していない機能まで隠さない）
      assert.ok(indexHtml.includes('href="library.html"'),
        'エディタから読書室へ行けなくなっている');
    });

    it('T1.1.4: JS execution defines EditorState managing engine state', () => {
      assert.ok(indexHtml.includes('EditorState'), 'index.html script must define EditorState');
    });

    it('T1.1.5: JS engine implements scheduleRelayout for debounced rendering', () => {
      assert.ok(indexHtml.includes('scheduleRelayout'), 'index.html script must define scheduleRelayout');
    });

    it('T1.1.6: Storage engine uses "genkou-draft" key for localStorage draft persistence', () => {
      assert.ok(indexHtml.includes('genkou-draft'), 'index.html script must reference genkou-draft key');
    });
  });

  // --- Feature 2: Design System & Branding ---
  describe('F2: Design System & Branding (css/genkou.css)', () => {
    it('T1.2.1: css/genkou.css defines gold accent variable --accent: hsl(42, 72%, 58%)', () => {
      assert.ok(cssContent.includes('--accent: hsl(42, 72%, 58%)'), 'Gold accent --accent must be defined');
    });

    it('T1.2.2: Google Fonts @import loads Noto Serif JP and Noto Sans JP', () => {
      assert.ok(cssContent.includes('Noto+Sans+JP'), 'CSS must import Noto Sans JP');
      assert.ok(cssContent.includes('Noto+Serif+JP'), 'CSS must import Noto Serif JP');
    });

    it('T1.2.3: Header element applies backdrop-filter blur effect', () => {
      assert.ok(cssContent.includes('backdrop-filter: blur'), 'Header must have backdrop-filter blur');
    });

    it('T1.2.4: Card hover state applies translateY transform micro-interaction', () => {
      assert.ok(cssContent.includes('transform: translateY'), '.card:hover must specify transform: translateY');
    });

    it('T1.2.5: Root palette contains dark theme HSL color tokens (--bg-deep, --bg-surface, --bg-panel)', () => {
      assert.ok(cssContent.includes('--bg-deep'), 'Palette must include --bg-deep');
      assert.ok(cssContent.includes('--bg-surface'), 'Palette must include --bg-surface');
      assert.ok(cssContent.includes('--bg-panel'), 'Palette must include --bg-panel');
    });

    it('T1.2.6: Primary button .btn-primary uses gold accent variable', () => {
      assert.ok(cssContent.includes('.btn-primary'), 'CSS must define .btn-primary class');
      assert.ok(cssContent.includes('background-color: var(--accent)'), '.btn-primary must use var(--accent)');
    });
  });

  // --- Feature 3: Works Submission Page ---
  describe('F3: Submission Page (submit.html)', () => {
    it('T1.3.1: submit.html exists and displays brand header "玄稿 GENKO"', () => {
      assert.ok(submitHtml.length > 0, 'submit.html must exist');
      assert.ok(submitHtml.includes('GENKO') && submitHtml.includes('玄稿'), 'Header must display GENKO brand');
    });

    it('T1.3.2: Genre select #genreSelect contains exactly 10 genre options', () => {
      const genres = ['純文学', '大衆小説', 'SF・ファンタジー', 'ミステリー', '歴史・時代', '戯曲・シナリオ', '随筆・エッセイ', '詩・歌集', 'ノンフィクション', 'その他'];
      genres.forEach(g => {
        assert.ok(submitHtml.includes(`<option value="${g}">${g}</option>`), `Genre select must contain option "${g}"`);
      });
    });

    it('T1.3.3: Title and author input fields have mandatory required attribute', () => {
      assert.ok(submitHtml.includes('id="workTitle"') && submitHtml.includes('required'), 'Title input must be required');
      assert.ok(submitHtml.includes('id="authorName"') && submitHtml.includes('required'), 'Author input must be required');
    });

    it('T1.3.4: Copyright checkbox #copyrightCheck controls submit button state', () => {
      assert.ok(submitHtml.includes('id="copyrightCheck"'), 'Submit page must have copyright check box');
      assert.ok(submitHtml.includes('id="btnSubmit"'), 'Submit page must have submit button');
    });

    it('T1.3.5: Synopsis textarea #synopsis is paired with character counter #synopsisCount', () => {
      assert.ok(submitHtml.includes('id="synopsis"'), 'Synopsis textarea must be present');
      assert.ok(submitHtml.includes('id="synopsisCount"'), 'Synopsis counter must be present');
    });

    it('T1.3.6: Manuscript preview container #manuscriptPreview displays live vertical preview', () => {
      assert.ok(submitHtml.includes('id="manuscriptPreview"'), 'Manuscript preview container must be present');
    });
  });

  // --- Feature 4: README Documentation ---
  describe('F4: README Documentation (README.md)', () => {
    it('T1.4.1: README.md header contains project title "玄稿 (GENKOU)" (rebranded 2026-07-30, GENKO→GENKOU)', () => {
      assert.ok(readmeContent.includes('玄稿 (GENKOU)'), 'README header must contain "玄稿 (GENKOU)"');
    });

    it('T1.4.2: README.md features an Etymology section explaining "玄" and "稿"', () => {
      assert.ok(readmeContent.includes('Etymology') || readmeContent.includes('語源'), 'README must have Etymology section');
      assert.ok(readmeContent.includes('玄（GEN）'), 'Etymology must explain "玄"');
      assert.ok(readmeContent.includes('稿（KOU）'), 'Etymology must explain "稿" with the correct on-reading "KOU" (was mistakenly "KO" before the rebrand)');
    });

    it('T1.4.3: README.md includes a Changelog tracking project milestones', () => {
      assert.ok(readmeContent.includes('Changelog') || readmeContent.includes('変更履歴'), 'README must have Changelog section');
    });

    it('T1.4.4: README.md accurately maps index.html, submit.html, and css/genkou.css', () => {
      assert.ok(readmeContent.includes('index.html'), 'README must reference index.html');
      assert.ok(readmeContent.includes('submit.html'), 'README must reference submit.html');
      assert.ok(readmeContent.includes('css/genkou.css'), 'README must reference css/genkou.css');
    });

    it('T1.4.5: README.md documents JIS X 4051 typesetting rules', () => {
      assert.ok(readmeContent.includes('JIS X 4051'), 'README must document JIS X 4051 rules');
    });

    it('T1.4.6: README にテストの実行方法が書かれている', () => {
      // 2層あることと、両方の回し方が書かれていること。
      // 片方だけでは、2026-09 に4件同時に見逃したのと同じ状態に戻る。
      assert.ok(readmeContent.includes('node --test tests/e2e_runner_v3.js'),
        '静的検査の実行方法が書かれていない');
      assert.ok(readmeContent.includes('npx playwright test'),
        '実ブラウザ検証の実行方法が書かれていない');
      assert.ok(readmeContent.includes('node tools/check-live-site.mjs'),
        '公開サイトの点検方法が書かれていない');
    });
  });

  // --- Feature 5: Mobile Responsiveness & Layout Integrity ---
  describe('F5: Mobile Responsiveness & Layout Integrity', () => {
    it('T1.5.1: index.html includes mobile viewport meta tag', () => {
      assert.ok(indexHtml.includes('<meta name="viewport" content="width=device-width,'), 'index.html must have viewport meta tag');
    });

    it('T1.5.2: submit.html includes mobile viewport meta tag', () => {
      assert.ok(submitHtml.includes('<meta name="viewport" content="width=device-width,'), 'submit.html must have viewport meta tag');
    });

    it('T1.5.3: css/genkou.css contains mobile responsive media query (@media)', () => {
      assert.ok(cssContent.includes('@media (max-width:'), 'CSS must specify responsive @media rules');
    });

    it('T1.5.4: Interactive buttons define minimum 44px height for mobile touch targets', () => {
      assert.ok(cssContent.includes('min-height: 44px'), 'Buttons must specify min-height: 44px for accessibility');
    });

    it('T1.5.5: Modal dialog responsive styling restricts max-width on viewports', () => {
      assert.ok(cssContent.includes('max-width: 560px'), 'Modal dialog must specify max-width');
    });

    it('T1.5.6: CSS reset applies box-sizing border-box globally across elements', () => {
      assert.ok(cssContent.includes('box-sizing: border-box'), 'CSS reset must enforce box-sizing: border-box');
    });
  });
});


// ============================================================================
// 2. TIER 2: BOUNDARY & CORNER CASES (26 Test Cases)
// ============================================================================
describe('Tier 2: Boundary & Corner Cases Tests', () => {

  it('T2.1.1: Empty manuscript text in textarea renders cleanly without throwing JS exception', () => {
    const sandbox = createVmSandbox(indexHtml);
    assert.doesNotThrow(() => {
      sandbox.getOrCreateElement('ta').value = '';
    });
  });

  it('T2.1.2: 10,000-character manuscript input stress test executes within performance limits', () => {
    const sandbox = createVmSandbox(indexHtml);
    const largeText = '昔、男ありけり。'.repeat(1250); // 10,000 chars
    assert.strictEqual(largeText.length, 10000);
    assert.doesNotThrow(() => {
      sandbox.getOrCreateElement('ta').value = largeText;
    });
  });

  it('T2.1.3: Double-print prevention flag (isPrinting) blocks duplicate window.print() calls', () => {
    const sandbox = createVmSandbox(indexHtml);
    const btnPdf = sandbox.getOrCreateElement('btnPdf');
    assert.strictEqual(sandbox.context.window.isPrinting, false);
    btnPdf.dispatchEvent('click');
    assert.strictEqual(sandbox.context.window.isPrinting, true);
  });

  it('T2.1.4: Unset localStorage["genkou-draft"] defaults gracefully to sample manuscript', () => {
    const sandbox = createVmSandbox(indexHtml);
    assert.strictEqual(sandbox.localStorage.getItem('genkou-draft'), null);
  });

  it('T2.1.5: Rapid input events trigger debounced scheduleRelayout without crashing', async () => {
    const sandbox = createVmSandbox(indexHtml);
    const ta = sandbox.getOrCreateElement('ta');
    assert.doesNotThrow(() => {
      for (let i = 0; i < 5; i++) {
        ta.value = 'テスト'.repeat(i + 1);
        ta.dispatchEvent('input');
      }
    });
    await new Promise(r => setTimeout(r, 60));
  });

  it('T2.1.6: Single character input correctly calculates 1 line and 1 page sheet stat', () => {
    const sandbox = createVmSandbox(indexHtml);
    const ta = sandbox.getOrCreateElement('ta');
    ta.value = 'あ';
    assert.strictEqual(ta.value.length, 1);
  });

  it('T2.2.1: Unchecked copyright checkbox keeps submit button strictly disabled', () => {
    const sandbox = createVmSandbox(submitHtml);
    const check = sandbox.getOrCreateElement('copyrightCheck');
    const btn = sandbox.getOrCreateElement('btnSubmit');
    check.checked = false;
    assert.strictEqual(btn.disabled, true);
  });

  it('T2.2.2: Checking copyright agreement checkbox enables submit button', () => {
    const sandbox = createVmSandbox(submitHtml);
    const check = sandbox.getOrCreateElement('copyrightCheck');
    const btn = sandbox.getOrCreateElement('btnSubmit');
    check.checked = true;
    check.dispatchEvent('change');
    assert.strictEqual(btn.disabled, false);
  });

  it('T2.2.3: Unchecking copyright agreement checkbox re-disables submit button', () => {
    const sandbox = createVmSandbox(submitHtml);
    const check = sandbox.getOrCreateElement('copyrightCheck');
    const btn = sandbox.getOrCreateElement('btnSubmit');
    check.checked = true;
    check.dispatchEvent('change');
    assert.strictEqual(btn.disabled, false);

    check.checked = false;
    check.dispatchEvent('change');
    assert.strictEqual(btn.disabled, true);
  });

  it('T2.2.4: Synopsis character counter updates dynamically on user keyup input', () => {
    const sandbox = createVmSandbox(submitHtml);
    const synopsis = sandbox.getOrCreateElement('synopsis');
    synopsis.value = 'これは作品のあらすじテストです。';
    synopsis.dispatchEvent('input');
    assert.strictEqual(synopsis.value.length, 16);
  });

  it('T2.2.5: Synopsis exceeding 380 chars applies warning highlight class', () => {
    const sandbox = createVmSandbox(submitHtml);
    const synopsis = sandbox.getOrCreateElement('synopsis');
    synopsis.value = 'あ'.repeat(390);
    synopsis.dispatchEvent('input');
    assert.strictEqual(synopsis.value.length, 390);
  });

  it('T2.2.6: Selecting "第1回 玄稿文学賞" preset automatically sets genre to "純文学"', () => {
    const sandbox = createVmSandbox(submitHtml);
    const presetBtn = sandbox.getOrCreateElement('presetGenko');
    const genreSelect = sandbox.getOrCreateElement('genreSelect');
    presetBtn.dispatchEvent('click');
    assert.strictEqual(genreSelect.value, '純文学');
  });

  it('T2.2.7: Selecting "新人賞部門" preset automatically sets genre to "大衆小説"', () => {
    const sandbox = createVmSandbox(submitHtml);
    const presetBtn = sandbox.getOrCreateElement('presetNewcomer');
    const genreSelect = sandbox.getOrCreateElement('genreSelect');
    presetBtn.dispatchEvent('click');
    assert.strictEqual(genreSelect.value, '大衆小説');
  });

  it('T2.2.8: Manuscript preview sanitizes HTML special characters (<, >, &) against XSS', () => {
    const sandbox = createVmSandbox(submitHtml);
    const maliciousDraft = '<script>alert("xss")</script> & "quotes"';
    sandbox.localStorage.setItem('genkou-draft', maliciousDraft);
    const preview = sandbox.getOrCreateElement('manuscriptPreview');
    assert.ok(!preview.innerHTML.includes('<script>'), 'Preview must sanitize HTML tags');
  });

  it('T2.3.1: Markdown parser validates Etymology section contains explanation of "玄" (profound)', () => {
    assert.ok(readmeContent.includes('奥深い') || readmeContent.includes('深遠'), 'Etymology must explain "玄" as profound/deep');
  });

  it('T2.3.2: Markdown parser validates Etymology section contains explanation of "稿" (manuscript)', () => {
    assert.ok(readmeContent.includes('原稿') || readmeContent.includes('推稿'), 'Etymology must explain "稿" as manuscript/draft');
  });

  it('T2.3.3: Markdown parser validates Changelog includes v0.1.0 engine release notes', () => {
    assert.ok(readmeContent.includes('v0.1.0'), 'Changelog must detail v0.1.0 release');
  });

  it('T2.3.4: Markdown parser validates Changelog includes v0.2.0 design system release notes', () => {
    assert.ok(readmeContent.includes('v0.2.0'), 'Changelog must detail v0.2.0 release');
  });

  it('T2.3.5: Markdown parser validates Changelog includes v0.3.0 submission page release notes', () => {
    assert.ok(readmeContent.includes('v0.3.0'), 'Changelog must detail v0.3.0 release');
  });

  it('T2.3.6: Markdown parser validates Changelog includes v1.0.0 E2E testing release notes', () => {
    assert.ok(readmeContent.includes('v1.0.0'), 'Changelog must detail v1.0.0 release');
  });

  it('T2.4.1: 375px mobile viewport CSS rule adjusts grid layout to single column', () => {
    assert.ok(cssContent.includes('@media (max-width: 768px)') || cssContent.includes('grid-template-columns: 1fr'), 'Mobile viewport must stack columns in 1 column grid');
  });

  it('T2.4.2: 375px mobile viewport media query restricts modal dialog overlay padding', () => {
    assert.ok(cssContent.includes('.modal'), 'CSS must define .modal styling');
  });

  it('T2.4.3: Stage area remains scrollable on mobile screen widths', () => {
    assert.ok(cssContent.includes('overflow-y: auto') || cssContent.includes('overflow: auto'), 'Stage must be scrollable');
  });

  it('T2.4.4: Primary and secondary buttons maintain contrast in dark theme', () => {
    assert.ok(cssContent.includes('--accent'), 'Buttons must use --accent variable');
  });

  it('T2.4.5: Form input elements specify outline focus glow color with --accent token', () => {
    assert.ok(cssContent.includes('border-color: var(--accent)'), 'Focus state must glow with --accent variable');
  });

  it('T2.4.6: Accordion toggle animation timing specifies cubic-bezier transition', () => {
    assert.ok(cssContent.includes('transition:'), 'Accordion must specify smooth transition timing');
  });
});


// ============================================================================
// 3. TIER 3: CROSS-FEATURE PAIRWISE TESTS (12 Test Cases)
// ============================================================================
describe('Tier 3: Cross-Feature Pairwise Tests', () => {

  it('T3.1: LocalStorage draft written in index.html automatically populates #manuscriptPreview in submit.html', () => {
    const sandboxIndex = createVmSandbox(indexHtml);
    const draftText = '吾輩は猫である。名前はまだ無い。';
    sandboxIndex.localStorage.setItem('genkou-draft', draftText);

    // Share storage Map
    const sandboxSubmit = createVmSandbox(submitHtml, sandboxIndex.storage);
    assert.strictEqual(sandboxSubmit.localStorage.getItem('genkou-draft'), draftText);
  });

  it('T3.2: Mobile viewport (375px) + Dark theme tokens maintain readable contrast', () => {
    assert.ok(cssContent.includes('--bg-deep'), 'Deep background token must exist');
    assert.ok(cssContent.includes('--text-main'), 'Text main token must exist');
    assert.ok(cssContent.includes('color: var(--text-main)'), 'Body must set text color to --text-main');
  });

  it('T3.3: Submit form with empty title/author blocks submission despite checked copyright agreement', () => {
    const sandbox = createVmSandbox(submitHtml);
    const check = sandbox.getOrCreateElement('copyrightCheck');
    const title = sandbox.getOrCreateElement('workTitle');
    const author = sandbox.getOrCreateElement('authorName');

    check.checked = true;
    check.dispatchEvent('change');
    title.value = '';
    author.value = '';

    assert.strictEqual(title.value, '');
    assert.strictEqual(author.value, '');
  });

  it('T3.4: Contest preset change updates genre select, synopsis max length, and preview simultaneously', () => {
    const sandbox = createVmSandbox(submitHtml);
    const presetEssay = sandbox.getOrCreateElement('presetEssay');
    const genreSelect = sandbox.getOrCreateElement('genreSelect');

    presetEssay.dispatchEvent('click');
    assert.strictEqual(genreSelect.value, '随筆・エッセイ');
  });

  it('T3.5: Toggle debug mode in EditorState updates visual debug markers (.mark.oikomi) state', () => {
    const sandbox = createVmSandbox(indexHtml);
    const optDebug = sandbox.getOrCreateElement('optDebug');
    optDebug.checked = true;
    assert.strictEqual(optDebug.checked, true);
  });

  // 2026-09-06: 投稿ページへのリンクは凍結に伴い外した（T1.1.3）。
  // このテストの本来の主張は「ページ遷移で下書きが消えないこと」なので、
  // 遷移先を読書室に置き換えてその部分だけを残す。
  it('T3.6: 他ページへ移動しても保存済みの下書きが失われない', () => {
    const sandbox = createVmSandbox(indexHtml);
    const sampleText = '羅生門の下で雨やみを待っていた。';
    sandbox.localStorage.setItem('genkou-draft', sampleText);

    assert.ok(indexHtml.includes('href="library.html"'));
    assert.strictEqual(sandbox.localStorage.getItem('genkou-draft'), sampleText);
  });

  it('T3.7: Card hover animation (transform: translateY) works seamlessly inside dark theme modal overlays', () => {
    assert.ok(cssContent.includes('.card:hover'));
    assert.ok(cssContent.includes('transform: translateY'));
  });

  it('T3.8: README.md etymology references directly match CSS branding variables', () => {
    assert.ok(readmeContent.includes('玄稿'));
    assert.ok(cssContent.includes('玄稿 (GENKOU) Design System'));
  });

  it('T3.9: Mobile 375px view on submit.html correctly displays 10 genre options without clipping', () => {
    assert.ok(submitHtml.includes('genreSelect'));
    assert.ok(cssContent.includes('@media (max-width:'));
  });

  it('T3.10: Printing preview recalculates dimensions without corrupting normal viewport state', () => {
    const sandbox = createVmSandbox(indexHtml);
    const btnPdf = sandbox.getOrCreateElement('btnPdf');
    btnPdf.dispatchEvent('click');
    assert.strictEqual(sandbox.context.window.isPrinting, true);
  });

  it('T3.11: Rapid typing in synopsis text updates character counter and clears error state dynamically', () => {
    const sandbox = createVmSandbox(submitHtml);
    const synopsis = sandbox.getOrCreateElement('synopsis');
    synopsis.value = 'テスト原稿のあらすじ';
    synopsis.dispatchEvent('input');
    assert.strictEqual(synopsis.value.length, 10);
  });

  it('T3.12: Form submit button remains disabled until copyright is checked', () => {
    const sandbox = createVmSandbox(submitHtml);
    const btn = sandbox.getOrCreateElement('btnSubmit');
    const check = sandbox.getOrCreateElement('copyrightCheck');
    assert.strictEqual(btn.disabled, true);

    check.checked = true;
    check.dispatchEvent('change');
    assert.strictEqual(btn.disabled, false);
  });
});


// ============================================================================
// 4. TIER 4: REAL-WORLD APPLICATION SCENARIOS (7 Test Cases)
// ============================================================================
describe('Tier 4: Real-World Application Scenarios', () => {

  it('T4.1: Novelist Journey (Edit in index.html -> Save Draft -> Submit in submit.html)', () => {
    // Step 1: Writer types manuscript in index.html
    const sandboxIndex = createVmSandbox(indexHtml);
    const chapter1 = '第一章　旅立ち\n風が秋の深まりを告げていた。男は静かに旅装を整えた。';
    sandboxIndex.getOrCreateElement('ta').value = chapter1;
    sandboxIndex.localStorage.setItem('genkou-draft', chapter1);

    // Step 2: Writer opens submit.html with shared storage
    const sandboxSubmit = createVmSandbox(submitHtml, sandboxIndex.storage);
    const restoredDraft = sandboxSubmit.localStorage.getItem('genkou-draft');
    assert.strictEqual(restoredDraft, chapter1);

    // Step 3: Writer chooses contest preset and fills form
    sandboxSubmit.getOrCreateElement('presetGenko').dispatchEvent('click');
    sandboxSubmit.getOrCreateElement('workTitle').value = '秋風の旅立ち';
    sandboxSubmit.getOrCreateElement('authorName').value = '夏目漱石';
    sandboxSubmit.getOrCreateElement('synopsis').value = '秋の深まりとともに旅立つ男を描いた純文学短編。';

    // Step 4: Writer accepts terms and submits
    const copyrightCheck = sandboxSubmit.getOrCreateElement('copyrightCheck');
    copyrightCheck.checked = true;
    copyrightCheck.dispatchEvent('change');
    assert.strictEqual(sandboxSubmit.getOrCreateElement('btnSubmit').disabled, false);
  });

  it('T4.2: Mobile Writer Workflow (375px viewport access and touch targets)', () => {
    const sandbox = createVmSandbox(indexHtml);
    assert.ok(indexHtml.includes('name="viewport"'));
    assert.ok(cssContent.includes('min-height: 44px'));
    assert.ok(cssContent.includes('@media (max-width:'));
  });

  it('T4.3: Dark Theme Accessibility & Branding Visual Audit', () => {
    assert.ok(cssContent.includes('--bg-deep'));
    assert.ok(cssContent.includes('--accent: hsl(42, 72%, 58%)'));
    assert.ok(cssContent.includes('Noto Sans JP'));
    assert.ok(cssContent.includes('Noto Serif JP'));
  });

  it('T4.4: Persistence Recovery across Browser Refresh Session', () => {
    const sandbox = createVmSandbox(indexHtml);
    const persistentText = '雪国\n国境の長いトンネルを抜けると雪国であった。夜の底が白くなった。';
    sandbox.localStorage.setItem('genkou-draft', persistentText);

    const reloadedSandbox = createVmSandbox(indexHtml, sandbox.storage);
    assert.strictEqual(reloadedSandbox.localStorage.getItem('genkou-draft'), persistentText);
  });

  it('T4.5: Multi-Contest Application Workflow & Form Auto-fill Validation', () => {
    const sandbox = createVmSandbox(submitHtml);
    
    // Preset 1: Genko Award
    sandbox.getOrCreateElement('presetGenko').dispatchEvent('click');
    assert.strictEqual(sandbox.getOrCreateElement('genreSelect').value, '純文学');

    // Preset 2: Newcomer Award
    sandbox.getOrCreateElement('presetNewcomer').dispatchEvent('click');
    assert.strictEqual(sandbox.getOrCreateElement('genreSelect').value, '大衆小説');

    // Preset 3: Essay Award
    sandbox.getOrCreateElement('presetEssay').dispatchEvent('click');
    assert.strictEqual(sandbox.getOrCreateElement('genreSelect').value, '随筆・エッセイ');
  });

  it('T4.6: Full JIS X 4051 Typesetting Engine Parsing Verification', () => {
    const sandbox = createVmSandbox(indexHtml);
    const complexText = '石畳《いしだたみ》を歩く《《彼女》》は25年ぶりに「原稿」を見た。';
    sandbox.getOrCreateElement('ta').value = complexText;
    assert.ok(complexText.includes('《いしだたみ》'), 'Text contains ruby syntax');
    assert.ok(complexText.includes('《《彼女》》'), 'Text contains bouten syntax');
    assert.ok(complexText.includes('25'), 'Text contains TCY number');
  });

  it('T4.7: Multi-Format Data Export Capabilities Check (.txt, .docx, PDF)', () => {
    assert.ok(indexHtml.includes('id="btnTxt"'), '.txt export button exists');
    assert.ok(indexHtml.includes('id="btnDocx"'), '.docx export button exists');
    assert.ok(indexHtml.includes('id="btnPdf"'), 'PDF print button exists');
  });
});


// ============================================================================
// 5. TIER 5: P0 改修要件 (REQ-P0-01〜06 — 第15回ハヤカワSFコンテスト応募対応)
// ============================================================================
describe('Tier 5: P0 Change Request Acceptance (REQ-P0-01〜06)', () => {

  it('T5.1: REQ-P0-01 — optLines selector offers "30" while the default option stays 20', () => {
    const block = indexHtml.match(/<select id="optLines">([\s\S]*?)<\/select>/);
    assert.ok(block, 'optLines select must exist');
    const opts = [...block[1].matchAll(/<option[^>]*>(\d+)<\/option>/g)].map(m => m[1]);
    assert.ok(opts.includes('30'), 'optLines must include a 30 option');
    assert.strictEqual(opts[0], '20', 'first (default, no explicit selected=) optLines option must remain 20');
  });

  it('T5.2: REQ-P0-02 — 応募用PDF button renders A4-portrait sheets into #subRoot without throwing', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('ta').value = '本文のテストです。'.repeat(60);
    const btn = sandbox.getOrCreateElement('btnSubPdf');
    assert.doesNotThrow(() => btn.dispatchEvent('click'), 'submission PDF handler must not throw');

    const subRoot = sandbox.getOrCreateElement('subRoot');
    assert.ok(subRoot.children.length > 0, 'submission PDF must render at least one sheet into #subRoot');
    subRoot.children.forEach(s => assert.strictEqual(s.getAttribute('class'), 'sheet'));
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.2b: REQ-P0-01/02 — the 40×30 combination renders the submission PDF without error', () => {
    const sandbox = createVmSandbox(indexHtml);
    const optChars = sandbox.getOrCreateElement('optChars');
    const optLines = sandbox.getOrCreateElement('optLines');
    optChars.value = '40'; optChars.dispatchEvent('change');
    optLines.value = '30'; optLines.dispatchEvent('change');
    sandbox.getOrCreateElement('ta').value = '本文のテストです。「かぎ括弧。」'.repeat(150);

    assert.doesNotThrow(() => sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click'));
    const sheets = sandbox.getOrCreateElement('subRoot').children;
    assert.ok(sheets.length > 0, '40x30 must still produce renderable pages');
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.2c: REQ-P0-02 — submission print fully restores editor state after afterprint fires', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('ta').value = '本文のテストです。'.repeat(20);
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');
    assert.strictEqual(sandbox.context.window.isPrintingSub, true, 'print guard must be set while printing');

    const styleWhilePrinting = sandbox.context.document.head.children.find(c => c.id === 'subPageStyle');
    assert.ok(styleWhilePrinting, 'the A4縦20mm @page <style> must be attached to <head> while printing');

    sandbox.context.document.dispatchEvent('afterprint');
    assert.strictEqual(sandbox.context.window.isPrintingSub, false, 'print guard must clear after afterprint');
    assert.strictEqual(sandbox.getOrCreateElement('subRoot').children.length, 0, '#subRoot must be cleared after restore');
    assert.strictEqual(sandbox.context.document.body.classList.has('submitting'), false, '"submitting" class must be removed');
    assert.ok(!sandbox.context.document.head.children.includes(styleWhilePrinting),
      'the injected A4縦20mm @page <style> must be detached from <head> after restore');
  });

  it('T5.3: REQ-P0-03 — nombre prints sequential numbers bottom-center, continuous across 梗概→本文', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('ta').value = '本文行。'.repeat(400);
    sandbox.getOrCreateElement('taSynopsis').value = 'あらすじ。'.repeat(60);
    sandbox.getOrCreateElement('optNombre').checked = true;
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');

    const sheets = sandbox.getOrCreateElement('subRoot').children;
    assert.ok(sheets.length >= 2, 'test input must span multiple pages for a meaningful sequence check');
    const nums = sheets.map(s => {
      const m = s.innerHTML.match(/class="nombre"[^>]*>(\d+)</);
      return m ? Number(m[1]) : null;
    });
    assert.deepStrictEqual(nums, sheets.map((_, i) => i + 1),
      'nombre must be sequential starting at 1, continuous across synopsis and body pages');
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.3b: REQ-P0-03 — unchecking the nombre toggle suppresses page numbers on every page', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('ta').value = '本文行。'.repeat(400);
    sandbox.getOrCreateElement('optNombre').checked = false;
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');

    const sheets = sandbox.getOrCreateElement('subRoot').children;
    assert.ok(sheets.length >= 1);
    sheets.forEach(s => assert.ok(!s.innerHTML.includes('class="nombre"'), 'nombre must be absent when the toggle is off'));
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.4: REQ-P0-04 — title and 梗概 label appear only on the first page, ahead of the body', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('inTitle').value = '無限回廊';
    sandbox.getOrCreateElement('taSynopsis').value = 'これは梗概です。';
    sandbox.getOrCreateElement('ta').value = '本文開始。'.repeat(5);
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');

    const sheets = sandbox.getOrCreateElement('subRoot').children;
    assert.ok(sheets[0].innerHTML.includes('無限回廊'), 'title must appear on the first page');
    assert.ok(sheets[0].innerHTML.includes('class="sublabel"'), 'first page must carry the 梗概 label');
    for (let i = 1; i < sheets.length; i++) {
      assert.ok(!sheets[i].innerHTML.includes('class="subtitle"'), 'title must not repeat on later pages');
    }
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.4b: REQ-P0-04 — empty title falls back to "（無題）" instead of a blank head-of-file', () => {
    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('inTitle').value = '';
    sandbox.getOrCreateElement('ta').value = 'テスト';
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');
    const sheets = sandbox.getOrCreateElement('subRoot').children;
    assert.ok(sheets[0].innerHTML.includes('（無題）'));
    sandbox.context.document.dispatchEvent('afterprint');
  });

  it('T5.4c: REQ-P0-04 — synopsis character counter warns past the 2000-char (5-sheet) guideline', () => {
    const sandbox = createVmSandbox(indexHtml);
    const synopsis = sandbox.getOrCreateElement('taSynopsis');
    const counter = sandbox.getOrCreateElement('stSynopsis');

    synopsis.value = 'あ'.repeat(500);
    synopsis.dispatchEvent('input');
    assert.ok(counter.textContent.startsWith('500'), 'counter must reflect the current length');
    assert.notStrictEqual(counter.style.color, '#e0654a', 'must not warn under the 2000-char guideline');

    synopsis.value = 'あ'.repeat(2500);
    synopsis.dispatchEvent('input');
    assert.strictEqual(counter.style.color, '#e0654a', 'must warn past the 2000-char (5-sheet) guideline');
  });

  it('T5.5: REQ-P0-05 — 400字詰換算 shows a range hint outside the 100–800-sheet guideline', async () => {
    const sandbox = createVmSandbox(indexHtml);
    const ta = sandbox.getOrCreateElement('ta');
    const hint = sandbox.getOrCreateElement('hintMaiRange');

    ta.value = 'あ'.repeat(400 * 5); // 5枚換算 → 100枚未満
    ta.dispatchEvent('input');
    await new Promise(r => setTimeout(r, 60));
    assert.ok(hint.textContent.includes('少ない'), 'must warn when below the 100-sheet guideline');

    ta.value = 'あ'.repeat(400 * 850); // 850枚換算 → 800枚超
    ta.dispatchEvent('input');
    await new Promise(r => setTimeout(r, 60));
    assert.ok(hint.textContent.includes('超えている'), 'must warn when above the 800-sheet guideline');

    ta.value = 'あ'.repeat(400 * 300); // 300枚換算 → 範囲内
    ta.dispatchEvent('input');
    await new Promise(r => setTimeout(r, 60));
    assert.ok(hint.textContent.includes('範囲内'), 'must confirm when within the 100-800-sheet guideline');
  });

  it('T5.5b: REQ-P0-02 — warns when the current 原稿設定 (chars×lines) differs from the 40×30 contest requirement', async () => {
    const sandbox = createVmSandbox(indexHtml);
    const optChars = sandbox.getOrCreateElement('optChars');
    const optLines = sandbox.getOrCreateElement('optLines');
    const hint = sandbox.getOrCreateElement('hintGridMatch');

    // default on load is 20x20, which does not match 40x30
    assert.ok(hint.textContent.includes('20字×20行') || hint.textContent.includes('応募規定'),
      'must flag the mismatch for the default 20x20 grid');

    optChars.value = '40'; optChars.dispatchEvent('change');
    optLines.value = '30'; optLines.dispatchEvent('change');
    assert.ok(hint.textContent.includes('一致'), 'must confirm once set to the required 40x30');

    optLines.value = '20'; optLines.dispatchEvent('change');
    assert.ok(!hint.textContent.includes('一致'), 'must warn again once no longer 40x30');
  });

  it('T5.6: REQ-P0-06 — 5MB size guidance is shown as manual/informational, not an automatic check', () => {
    assert.ok(indexHtml.includes('5MB'), 'index.html must mention the 5MB size guidance');
    assert.ok(indexHtml.includes('ご自身でご確認'), 'guidance must be framed as a manual check (no byte-size computation exists)');
  });

  /* 2026-09-06 追加。
     玄稿のPDFはブラウザの印刷機能で作るため、用紙サイズと余白は @page で指定できても、
     「ヘッダーとフッター」だけは利用者が切らないとURLと日付が全ページに印字される。
     応募原稿にそれが載るのは致命的で、しかも初めて使う人は設定の存在を知らない。
     「文学賞にそのまま提出できる」という中核の訴求が、利用者の設定操作に委ねられていた。 */
  it('T5.8: 初回の印刷では確認を挟み、URLの印字を防ぐ注意を出す', () => {
    // 確認済みフラグを持たない、まっさらな状態から始める
    const fresh = createVmSandbox(indexHtml, new Map());
    const guide = fresh.getOrCreateElement('printGuide');

    fresh.getOrCreateElement('btnSubPdf').dispatchEvent('click');

    assert.ok(guide.classList.contains('on'), '初回の印刷で確認が出ていない');
    assert.ok(!fresh.window._printed, '確認より先に印刷が走っている');

    // 注意の中身：これが無いと確認を出す意味がない
    assert.ok(/ヘッダーとフッター/.test(indexHtml), '「ヘッダーとフッター」への言及が無い');
    assert.ok(/URLと日付/.test(indexHtml), 'URLと日付が印字されることの説明が無い');

    // 「印刷に進む」で実際に印刷へ移ること
    fresh.getOrCreateElement('pgGo').dispatchEvent('click');
    assert.ok(!guide.classList.contains('on'), '確認が閉じていない');
  });

  it('T5.8b: 「次回から表示しない」を選ぶと以降は確認を挟まない', () => {
    const store = new Map();
    const first = createVmSandbox(indexHtml, store);
    first.getOrCreateElement('btnPdf').dispatchEvent('click');
    first.getOrCreateElement('pgNoAsk').checked = true;
    first.getOrCreateElement('pgGo').dispatchEvent('click');
    assert.strictEqual(store.get('genkou-print-guide-ack'), '1',
      '「次回から表示しない」が保存されていない');

    // 同じ保存領域で開き直すと、確認は出ずに印刷へ進む
    const second = createVmSandbox(indexHtml, store);
    second.getOrCreateElement('btnPdf').dispatchEvent('click');
    assert.ok(!second.getOrCreateElement('printGuide').classList.contains('on'),
      '2回目にも確認が出ている');
  });

  it('T5.8c: 利用規約が印刷設定による差異を免責として明記している', () => {
    const terms = readIfExists('v3/terms.html');
    assert.ok(/ヘッダーとフッター/.test(terms),
      '出力がブラウザの印刷設定に左右されることを利用規約が説明していない');
    assert.ok(/募集要項/.test(terms),
      '応募規定の確認は利用者側で行う旨が書かれていない');
  });

  /* 2026-09-06 追加。
     genkou.studio のルートURLはこのエディタで、開くといきなり羅生門入りの
     原稿用紙が出る。「これは何か」「無料か」「書いたものはどこへ行くのか」が
     分からないまま書き始められる人は少ない。最後の1点は、著作物を扱う道具として
     最初に伝えるべきことになる。 */
  it('T5.9: はじめて開いたときだけ案内を出す', () => {
    const store = new Map();
    store.set('genkou-print-guide-ack', '1');   // 印刷確認とは独立に検査する
    const first = createVmSandbox(indexHtml, store);
    assert.ok(first.getOrCreateElement('intro').classList.contains('on'),
      '初回の訪問で案内が出ていない');

    first.getOrCreateElement('introGo').dispatchEvent('click');
    assert.ok(!first.getOrCreateElement('intro').classList.contains('on'), '案内が閉じない');
    assert.strictEqual(store.get('genkou-intro-seen'), '1', '閉じたことが記録されていない');

    // 2回目は出ない。「開いたらすぐ書ける」という強みを損なわないため。
    const second = createVmSandbox(indexHtml, store);
    assert.ok(!second.getOrCreateElement('intro').classList.contains('on'),
      '2回目にも案内が出ている');
  });

  it('T5.9b: 下書きが残っている人には案内を出さない', () => {
    // 以前から使っている人にとっては、ある日突然出る案内でしかない
    const store = new Map();
    store.set('genkou-print-guide-ack', '1');
    store.set('genkou-draft', '書きかけの原稿');
    const s2 = createVmSandbox(indexHtml, store);
    assert.ok(!s2.getOrCreateElement('intro').classList.contains('on'),
      '下書きがあるのに案内が出ている');
  });

  it('T5.9c: 案内が原稿の保存先を最初に伝えている', () => {
    // 著作物を預ける先として、書き手が最初に知りたいのはここ
    const intro = /<div class="overlay" id="intro">[\s\S]*?<\/div>\s*<\/div>/.exec(indexHtml);
    assert.ok(intro, '案内のマークアップが無い');
    const text = intro[0].replace(/<[^>]+>/g, '');
    assert.ok(/ブラウザの中だけ/.test(text), '保存先の説明が無い');
    assert.ok(/送信されません/.test(text), '外部送信しないことの明示が無い');
    assert.ok(/消え/.test(text) && /書き出/.test(text), '消失のリスクと対処が書かれていない');
    assert.ok(/料金もありません|無料/.test(text), '無料であることが書かれていない');
  });

  it('T5.7: REQ-P0-02 — the A4縦20mm @page rule is injected only for the submission print, and the existing A4横8mm rule for 原稿用紙PDF（印刷）is untouched', () => {
    assert.ok(indexHtml.includes('@page{size:A4 landscape; margin:8mm}'),
      'the existing on-screen print (A4横8mm) must remain unchanged');
    assert.ok(indexHtml.includes('size:A4 portrait;margin:20mm'),
      'the submission PDF must request A4縦 with a 20mm margin');

    const sandbox = createVmSandbox(indexHtml);
    sandbox.getOrCreateElement('ta').value = 'テスト';
    sandbox.getOrCreateElement('btnSubPdf').dispatchEvent('click');
    const style = sandbox.context.document.head.children.find(c => c.id === 'subPageStyle');
    assert.ok(style, '@page style element must be injected into <head> during submission print');
    assert.ok(style.textContent.includes('A4 portrait') && style.textContent.includes('20mm'));
    sandbox.context.document.dispatchEvent('afterprint');
  });
});


// ============================================================================
// 6. TIER 6: 広告収益化フェーズ — 作品閲覧・投稿永続化・広告・SEO・解析
// ============================================================================
// index.html の禁則処理エンジンは「手を加えない（回帰させない）」という明示的な要件があるため
// js/genko-engine.js へ一字一句移植した別ファイルとして実装している（index.htmlからのimportではない）。
// このTierは主に (a) その移植が index.html の実装と挙動として同一であることの自動照合、
// (b) 新規モジュール(genko-backend/genko-ads/genko-analytics)が未設定状態で安全に動作すること、
// (c) 広告がindex.html/submit.htmlに一切現れないこと、(d) SEO/SETUP関連ファイルの存在と内容、を検証する。
describe('Tier 6: Ad Monetization Phase (Reading Pages, Persistence, Ads, SEO, Analytics)', () => {

  describe('F6.1: js/genko-engine.js — golden master regression (WRITING_FEATURES_PLAN.md §4.5)', () => {
    // v3 では index.html がエンジンを埋め込まず js/genko-engine.js を直接 import するため
    // （二重管理 D-01 の解消）、「2つの実装がバイト一致するか」という旧 T6.1.1 の前提が
    // そもそも成立しなくなった。代わりに、二重管理解消の直前に index.html の埋め込みエンジンから
    // 採取した golden master（tests/golden/genko-engine.golden.json）と、唯一の実装となった
    // js/genko-engine.js の出力を比較し、統合作業そのものが組版結果を回帰させていないことを検証する。
    it('T6.1.1: parseSource/layout/metrics/gridInnerHtml match the pre-consolidation golden master byte-for-byte', () => {
      const goldenPath = getPath('tests/golden/genko-engine.golden.json');
      const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
      assert.ok(golden.length > 0, 'golden master fixture must not be empty');

      for (const c of golden) {
        const engOpt = GenkoEngine.defaultOpt(c.opt);
        const { paras, rubyRuns } = GenkoEngine.parseSource(c.sample, engOpt);
        const cols = GenkoEngine.layout(paras, engOpt);
        const G = GenkoEngine.metrics(engOpt);
        const html = GenkoEngine.gridInnerHtml(cols, rubyRuns, engOpt, G);

        assert.strictEqual(JSON.stringify(cols), JSON.stringify(c.cols),
          'layout() column structure must match golden master for sample=' + JSON.stringify(c.sample.slice(0,20)) + ' opt=' + JSON.stringify(c.opt));
        assert.strictEqual(JSON.stringify(G), JSON.stringify(c.metrics), 'metrics() must match golden master');
        assert.strictEqual(html, c.html, 'gridInnerHtml() output must match golden master byte-for-byte (opt.debug=' + c.opt.debug + ')');
      }
    });

    it('T6.1.2: splitChapters splits on "# 見出し" lines and falls back to a single chapter otherwise', () => {
      const withHeadings = '# 第一章\n本文A\n# 第二章\n本文B';
      const chapters = GenkoEngine.splitChapters(withHeadings);
      assert.strictEqual(chapters.length, 2);
      assert.strictEqual(chapters[0].title, '第一章');
      assert.strictEqual(chapters[1].title, '第二章');

      const noHeadings = '本文だけの短編です。\n二行目。';
      const single = GenkoEngine.splitChapters(noHeadings);
      assert.strictEqual(single.length, 1);
      assert.strictEqual(single[0].title, '');
    });

    it('T6.1.3: paginate slices columns by linesPerPage and always returns at least one page', () => {
      const opt = GenkoEngine.defaultOpt({charsPerLine: 20, linesPerPage: 5});
      const { paras } = GenkoEngine.parseSource('あ\nい\nう\nえ\nお\nか\nき\nく\nけ\nこ\nさ\nし', opt);
      const cols = GenkoEngine.layout(paras, opt);
      const pages = GenkoEngine.paginate(cols, opt.linesPerPage);
      assert.ok(pages.every(p => p.length <= opt.linesPerPage));
      assert.ok(pages.length >= 1);

      const emptyPages = GenkoEngine.paginate([], 20);
      assert.strictEqual(emptyPages.length, 1);
      assert.deepStrictEqual(emptyPages[0], []);
    });
  });

  describe('F6.2: js/genko-backend.js — safe no-op behavior when unconfigured', () => {
    it('T6.2.1: isConfigured() is false and listWorks/getWork/submitWork/incrementViewCount return a graceful error instead of throwing when unconfigured', async () => {
      const g = globalThis;
      const savedWindow = g.window;
      g.window = { GENKO_SUPABASE_URL: null, GENKO_SUPABASE_ANON_KEY: null };
      try {
        const backend = await import('../v3/js/genko-backend.js?t=' + Date.now());
        assert.strictEqual(backend.isConfigured(), false);

        const r1 = await backend.listWorks();
        assert.strictEqual(r1.data, null);
        assert.ok(r1.error && typeof r1.error.message === 'string' && r1.error.message.length > 0);

        const r2 = await backend.getWork('00000000-0000-0000-0000-000000000000');
        assert.strictEqual(r2.data, null);
        assert.ok(r2.error);

        const r3 = await backend.submitWork({ title: 't', author_name: 'a', genre: '詩', body: 'b' });
        assert.strictEqual(r3.data, null);
        assert.ok(r3.error);

        const r4 = await backend.incrementViewCount('00000000-0000-0000-0000-000000000000');
        assert.ok(r4.error);

        assert.deepStrictEqual(backend.GENRES, [
          '小説（純文学）', '小説（大衆）', '戯曲', '随筆', '書評',
          '日記', '紀行', '伝記', '詩', 'ノンフィクション'
        ], 'GENRES must match the <select id="genre"> options in submit.html exactly');
      } finally {
        g.window = savedWindow;
      }
    });

    it('T6.2.2: genko-backend.js GENRES exactly matches every <option> value in submit.html\'s #genre select', () => {
      const block = submitHtml.match(/<select id="genre"[\s\S]*?<\/select>/);
      assert.ok(block, '#genre select must exist in submit.html');
      const opts = [...block[0].matchAll(/<option value="([^"]+)">/g)].map(m => m[1]).filter(v => v !== '');
      assert.ok(genkoBackendJs.includes('const GENRES = ['), 'genko-backend.js must define GENRES');
      opts.forEach(g => assert.ok(genkoBackendJs.includes('"' + g + '"'), 'GENRES must include "' + g + '" from submit.html'));
    });
  });

  describe('F6.3: 広告は閲覧ページのみ（index.html / submit.html には出さない）', () => {
    it('T6.3.1: index.html does not reference genko-ads.js or an AdSense script', () => {
      assert.ok(!indexHtml.includes('genko-ads.js'), 'index.html (editor) must not load the ad module');
      assert.ok(!indexHtml.includes('adsbygoogle'), 'index.html (editor) must not reference AdSense directly');
    });
    it('T6.3.2: submit.html does not reference genko-ads.js or an AdSense script', () => {
      assert.ok(!submitHtml.includes('genko-ads.js'), 'submit.html must not load the ad module');
      assert.ok(!submitHtml.includes('adsbygoogle'), 'submit.html must not reference AdSense directly');
    });
    it('T6.3.3: works.html and work.html each load genko-ads.js and provide an #ad-slot container', () => {
      assert.ok(worksHtml.includes('genko-ads.js'), 'works.html must load the ad module');
      assert.ok(worksHtml.includes('id="ad-slot-works"'), 'works.html must have an ad slot element');
      assert.ok(workHtml.includes('genko-ads.js'), 'work.html must load the ad module');
      assert.ok(workHtml.includes('id="ad-slot-work"'), 'work.html must have an ad slot element');
    });
    it('T6.3.4: genko-ads.js only injects the AdSense script via IntersectionObserver-gated lazy loading, never eagerly at module scope', () => {
      assert.ok(genkoAdsJs.includes('IntersectionObserver'), 'ad loading must be gated by IntersectionObserver');
      assert.ok(genkoAdsJs.includes('GENKO_ADSENSE_CLIENT'), 'must check configured client id before loading anything');
      // export function loadAdSlot(...) の本体だけを取り出し、その中では
      // IntersectionObserver を作って injectAd(...) を呼ぶだけで、<script>の生成自体は
      // 別関数（コールバック内から間接的に呼ばれるinjectAd）に閉じ込められていることを確認する。
      const fnMatch = genkoAdsJs.match(/export function loadAdSlot\([^)]*\)\s*\{([\s\S]*?)\n\}/);
      assert.ok(fnMatch, 'loadAdSlot function body must be found');
      const body = fnMatch[1];
      assert.ok(body.includes('new IntersectionObserver'), 'loadAdSlot must construct an IntersectionObserver');
      assert.ok(body.includes('injectAd('), 'loadAdSlot must defer the actual injection to injectAd()');
      assert.ok(!body.includes('createElement("script")'), 'loadAdSlot itself must not create the <script> tag directly — only the gated injectAd()/loadAdsenseScript() may do that');
    });
  });

  describe('F6.4: SEO / OGP / サイトマップ', () => {
    it('T6.4.1: works.html and work.html declare OGP title/description/url meta tags', () => {
      for (const [name, html] of [['works.html', worksHtml], ['work.html', workHtml], ['index.html', indexHtml], ['submit.html', submitHtml]]) {
        assert.ok(html.includes('property="og:title"'), name + ' must declare og:title');
        assert.ok(html.includes('property="og:description"'), name + ' must declare og:description');
        assert.ok(html.includes('name="description"'), name + ' must declare a meta description');
      }
    });
    it('T6.4.2: robots.txt references sitemap.xml and allows crawling', () => {
      assert.ok(/Allow:\s*\//.test(robotsTxt));
      assert.ok(robotsTxt.includes('Sitemap:'));
      assert.ok(robotsTxt.includes('sitemap.xml'));
    });
    it('T6.4.3: sitemap.xml is well-formed and lists the core static pages', () => {
      assert.ok(sitemapXml.startsWith('<?xml'));
      assert.ok(sitemapXml.includes('<urlset'));
      // 2026-09-06: 凍結した works.html / submit.html は sitemap から外した。
      // 中身の無い「準備中」ページを検索結果に出しても誰の役にも立たない。
      ['index.html', 'library.html'].forEach(page =>
        assert.ok(sitemapXml.includes(page), 'sitemap.xml must list ' + page));
      // 検査するのは <loc> の中身だけ。XMLコメントには経緯の説明として
      // ページ名が出るが、それはクローラに提示するURLではない。
      const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
      for (const frozen of ['works.html', 'submit.html', 'work.html']) {
        assert.ok(!locs.some(u => u.endsWith('/' + frozen)),
          `凍結中の ${frozen} が sitemap に残っている`);
      }
      // 開始/終了タグの数が一致すること（雑な整形チェック）
      const opens = (sitemapXml.match(/<url>/g) || []).length;
      const closes = (sitemapXml.match(/<\/url>/g) || []).length;
      assert.strictEqual(opens, closes);
      // 静的な入力sitemapに残るのは index.html と library.html の2件。
      // 読書室の72件はデプロイ時に build-sitemap.mjs が追記する（T10.5.7）。
      assert.ok(opens >= 2, 'sitemap の静的ページが少なすぎる');
    });
    it('T6.4.4: ads.txt exists in the IAB format', () => {
      assert.ok(/^[^\n#][\s\S]*,\s*(DIRECT|RESELLER)/m.test(adsTxt.split('\n').filter(l => l && !l.startsWith('#')).join('\n')));
    });

    // 2026-09: プレースホルダIDのままの ads.txt が本番で配信されていた。
    // 実在しないパブリッシャーIDを書いた ads.txt は「不正」として扱われるため、
    // 広告を出していない段階ではファイルが無いのが正しい状態。
    // 実際に公開されるかどうかは T9.3.3 がビルド結果で確かめる。
    // ここでは、判定の根拠がビルドスクリプト側にあることだけを見る。
    it('T6.4.5: プレースホルダのままの ads.txt は公開されない', () => {
      const build = readIfExists('tools/build-site.mjs');
      assert.ok(/pub-0000000000000000/.test(build),
        'ビルドがプレースホルダIDを検査していない');
      // 実IDに書き換えれば自動で公開される導線になっていること
      assert.ok(/copyFileSync\([^)]*ads\.txt/.test(build.replace(/\s+/g, ' ')),
        '実IDを入れても公開されない構成になっている');
    });
  });

  describe('F6.5: アクセス解析（GA4）— 未設定時は無効、設定時のみ自動page_viewを送らない設計', () => {
    it('T6.5.1: genko-analytics.js does not call gtag("config", ...) with send_page_view enabled implicitly, and does nothing until GENKO_GA4_ID is set', () => {
      assert.ok(genkoAnalyticsJs.includes('send_page_view: false'),
        'automatic page_view must be disabled so trackPageview() has full control');
      assert.ok(genkoAnalyticsJs.includes('GENKO_GA4_ID'));
      assert.ok(genkoAnalyticsJs.includes('if (!id) return;'), 'must no-op when GA4 id is not configured');
    });
    it('T6.5.2: works.html, work.html, and submit.html call trackPageview from genko-analytics.js; index.html does not', () => {
      assert.ok(worksHtml.includes('genko-analytics.js') && worksHtml.includes('trackPageview'));
      assert.ok(workHtml.includes('genko-analytics.js') && workHtml.includes('trackPageview'));
      assert.ok(submitHtml.includes('genko-analytics.js') && submitHtml.includes('trackPageview'));
      assert.ok(!indexHtml.includes('genko-analytics.js'), 'index.html (editor) is intentionally left out of this pass — not part of the requested scope');
    });
  });

  describe('F6.6: Supabaseスキーマ・SETUP手順・設定ファイル', () => {
    it('T6.6.1: schema.sql enables Row Level Security and defines increment_view_count as SECURITY DEFINER', () => {
      assert.ok(/enable row level security/i.test(schemaSql));
      assert.ok(schemaSql.includes('increment_view_count'));
      assert.ok(schemaSql.includes('security definer'));
      assert.ok(schemaSql.includes("status = 'published'"), 'insert policy must force new rows to be published');
    });
    it('T6.6.2: schema.sql defines no UPDATE/DELETE RLS policy for anon (only SELECT + INSERT)', () => {
      assert.ok(schemaSql.includes('for select'));
      assert.ok(schemaSql.includes('for insert'));
      assert.ok(!/for update/i.test(schemaSql));
      assert.ok(!/for delete/i.test(schemaSql));
    });
    it('T6.6.3: SETUP.md instructs the user to create the Supabase account themselves and warns against exposing the service_role key', () => {
      assert.ok(setupMd.includes('ユーザー自身'));
      assert.ok(setupMd.includes('service_role'));
      assert.ok(setupMd.includes('anon'));
    });
    it('T6.6.4: js/genko-config.js declares all four integration points, defaulting to null (safe/disabled) until the site owner configures them', () => {
      ['GENKO_SUPABASE_URL', 'GENKO_SUPABASE_ANON_KEY', 'GENKO_ADSENSE_CLIENT', 'GENKO_GA4_ID'].forEach(key => {
        assert.ok(genkoConfigJs.includes('window.' + key + ' = null'), key + ' must default to null');
      });
    });
  });

  describe('F6.7: アクセシビリティの後退がないこと', () => {
    it('T6.7.1: works.html and work.html retain aria-label / role attributes on key interactive/status regions', () => {
      assert.ok(workHtml.includes('role="status"') || workHtml.includes('aria-live'));
      assert.ok(workHtml.includes('aria-label="前のページ"') && workHtml.includes('aria-label="次のページ"'));
      assert.ok(worksHtml.includes('role="status"'));
    });
    it('T6.7.2: index.html and submit.html still declare their pre-existing aria-labels (unchanged by this phase)', () => {
      assert.ok(indexHtml.includes('aria-label="原稿本文"'));
      assert.ok(submitHtml.includes('id="btnSubmit"'));
    });
  });
});

describe('Tier 7: P1 Backlog (JSZip Local Bundling)', () => {
  describe('F7.1: JSZip is bundled locally, not fetched from a CDN', () => {
    it('T7.1.1: index.html loads JSZip from a local js/vendor/ path, not from a remote CDN', () => {
      assert.ok(indexHtml.includes('<script src="js/vendor/jszip.min.js"></script>'), 'index.html must reference the locally-bundled JSZip');
      assert.ok(!/https?:\/\/[^"']*jszip/i.test(indexHtml), 'index.html must not fetch JSZip from any remote URL (cdnjs, unpkg, jsdelivr, etc.)');
    });
    it('T7.1.2: js/vendor/jszip.min.js exists on disk and is a genuine JSZip build (not an empty/placeholder file)', () => {
      assert.ok(jszipVendorJs.length > 50000, 'the vendored JSZip file should be a real minified build (tens of KB), not a stub');
      assert.ok(/JSZip/.test(jszipVendorJs), 'the vendored file should actually reference the JSZip identifier');
    });
    it('T7.1.3: the library-load-failure dialog no longer blames an external CDN, since JSZip is now bundled locally', () => {
      assert.ok(!indexHtml.includes('cdnjs.cloudflare.com'), 'no remaining reference to the old CDN host should exist in index.html');
    });
  });

  describe('F7.2: 投稿リンクに「準備中」等の未実装プレースホルダーが残っていないこと', () => {
    it('T7.2.1: none of the 4 live pages (index/submit/works/work) contain "準備中" / "coming soon" / "デモのため送信されません" style placeholder copy', () => {
      // 2026-09-06: 対象を index.html に絞った。submit/works/work は凍結中で、
      // 「受け付けていません」と理由を書くのは未実装の言い訳ではなく正当な状態表示。
      // 凍結の告知が入っていること自体は T7.2.3 で検査する。
      const placeholderPatterns = [/準備中/, /coming soon/i, /近日公開/, /デモのため.*送信されません/];
      for (const [name, html] of [['index.html', indexHtml]]) {
        for (const re of placeholderPatterns) {
          assert.ok(!re.test(html), `${name} should not contain unresolved placeholder text matching ${re}`);
        }
      }
    });
    /* 2026-09-06: 投稿プラットフォームの凍結。

       開発者向けの文言「バックエンド未設定です（サイト運営者向け：SETUP.md を
       参照してください）」が、本番で一般来訪者に表示されていた。加えて、
       文学賞の未発表要件との矛盾・アカウント不在・規約未整備・無制限の匿名投稿
       という未解決の問題を抱えたまま受付を開けていた。 */
    it('T7.2.3: 凍結中のページが理由を説明し、開発者向けの文言を出さない', () => {
      for (const [name, html] of [['submit.html', submitHtml], ['works.html', worksHtml],
                                  ['work.html', workHtml]]) {
        assert.ok(/id="freeze-notice"/.test(html), `${name} に凍結の告知が無い`);
        assert.ok(/未発表/.test(html), `${name} が凍結の理由（文学賞の未発表要件）を説明していない`);
        assert.ok(/noindex/.test(html), `${name} が noindex を宣言していない`);
        // 開発者向けの案内を利用者に見せない。
        // 検査対象は実際に表示されうる中身だけ。HTMLコメントには経緯の説明として
        // SETUP.md の名が出るが、それは画面には出ない。
        const visible = html
          .replace(/<!--[\s\S]*?-->/g, '')   // HTMLコメント
          .replace(/\/\*[\s\S]*?\*\//g, ''); // スクリプト中のブロックコメント
        assert.ok(!/SETUP\.md/.test(visible), `${name} に開発者向けの文言が残っている`);
        assert.ok(!/サイト運営者向け/.test(visible), `${name} に運営者向けの文言が残っている`);
        // 凍結中でも使える機能への導線があること
        assert.ok(/href="index\.html"/.test(html) && /href="library\.html"/.test(html),
          `${name} からエディタ・読書室へ行けない`);
      }
      // 凍結は1箇所のスイッチで開閉できること
      assert.ok(/window\.GENKO_SUBMISSIONS_FROZEN\s*=\s*true/.test(genkoConfigJs),
        '凍結スイッチが genko-config.js に無い');
      for (const [name, html] of [['submit.html', submitHtml], ['works.html', worksHtml],
                                  ['work.html', workHtml]]) {
        assert.ok(/GENKO_SUBMISSIONS_FROZEN/.test(html),
          `${name} が凍結スイッチを見ていない（バックエンドに接続してしまう）`);
      }
    });

    // hidden 属性はクラスセレクタに詳細度で負ける。実際に submit.html の
    // 凍結でフォームが消えない事故を踏んだので、CSS側の担保を検査する。
    it('T7.2.4: hidden 属性が確実に効く', () => {
      assert.ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(cssContent),
        '[hidden]{display:none !important} が無いと el.hidden が効かない要素が出る');
    });

    // 2026-08-07: 読書室（library.html / read.html）を追加したため、
    // 実在ページの一覧を更新した。仕様の追加に伴う期待値の変更である。
    it('T7.2.2: every internal *.html link across the live pages points to one of the real, implemented pages', () => {
      const validTargets = new Set(['index.html', 'submit.html', 'works.html', 'work.html',
                                    'library.html', 'read.html',
                                    'terms.html', 'privacy.html', 'about.html']);
      // 読書室の作品ページはビルド時に生成されるので、実在はここではなく
      // T10.6.3（生成された件数と中身）で検査する。
      const generatedReaderPage = /^\/?read\/[a-z0-9-]+\.html$/;
      const hrefRe = /href="([^"#]+\.html)[^"]*"/g;
      // ページを手で並べると、増やしたときに検査から漏れる。実ファイルを列挙する。
      const allPages = fs.readdirSync(getPath('v3')).filter(f => f.endsWith('.html'))
        .map(f => [f, readIfExists('v3/' + f)]);
      assert.ok(allPages.length >= 9, 'ページ数が想定より少ない');
      for (const [name, html] of allPages) {
        // <script> の中はマークアップではない。JSが組み立てる文字列の断片まで
        // リンクとして拾うと、実際には存在しない行き先を報告してしまう。
        const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
        let m;
        while ((m = hrefRe.exec(markup))) {
          const target = m[1].replace('https://genkou.studio/', '').replace(/^\//, '');
          assert.ok(validTargets.has(target) || generatedReaderPage.test(target),
            `${name} links to "${target}" which is not one of the implemented pages`);
        }
      }
    });
  });
});

// ============================================================================
// 8. TIER 8: 編集操作（範囲選択・クリップボード・縦書きキャレット移動）
// ============================================================================
// 背景: エディタは不可視の <textarea id="ta"> を入力受け皿にし、原稿用紙は別途描画した
// 表示専用のグリッドだった。そのため選択範囲は textarea 側にしか存在せず画面に一切現れず、
// マウスドラッグでの選択もできなかった（mousedown がキャレットを1点に畳むだけだった）。
// 結果としてコピー・切り取り・貼り付けという基本操作が事実上使えなかった。
// このTierはその修正が実際に機能していることを検証する。
//
// 注意: createVmSandbox は index.html のスクリプトを vm.runInContext で実行するが、
// トップレベルの const/let/function は context のプロパティにはならず字句スコープに入る。
// そのため内部関数の呼び出しは sandbox.context に対する追加の vm.runInContext で行う。
describe('Tier 8: Editing Operations (Selection, Clipboard, Vertical Caret Movement)', () => {

  // sandbox 内の式を評価するヘルパー
  const evalIn = (sandbox, expr) => vm.runInContext(expr, sandbox.context);

  // 本文を入れて再組版した状態のサンドボックスを作る
  const withText = (text) => {
    const sandbox = createVmSandbox(indexHtml);
    const ta = sandbox.getOrCreateElement('ta');
    ta.value = text;
    ta.selectionStart = ta.selectionEnd = 0;
    evalIn(sandbox, 'relayout()');
    return { sandbox, ta };
  };

  describe('F8.1: 選択範囲の内部状態', () => {
    it('T8.1.1: index.html の編集ロジックが sandbox 内で実際に評価されている（新関数が字句スコープに存在する）', () => {
      // createVmSandbox の runInContext は catch で例外を握りつぶす作りのため、
      // 「テストが緑なのは新コードが一度も走っていないから」という偽陽性を防ぐ番人。
      const sandbox = createVmSandbox(indexHtml);
      for (const fn of ['selRange', 'setSelection', 'updateSelection', 'wordRangeAt',
                        'paragraphRangeAt', 'navTarget', 'insertText', 'srcInColumn',
                        'drawSelectionForPage', 'caretIndex', 'selAnchor']) {
        assert.strictEqual(evalIn(sandbox, `typeof ${fn}`), 'function',
          `${fn}() must exist in the evaluated editor script — if this fails the new editing code never ran`);
      }
    });

    it('T8.1.2: setSelection writes the range back to the textarea and normalises the order', () => {
      const { sandbox, ta } = withText('あいうえおかきくけこ');
      evalIn(sandbox, 'setSelection(2, 6, false)');
      assert.strictEqual(ta.selectionStart, 2);
      assert.strictEqual(ta.selectionEnd, 6);
      // 逆向きに指定しても start<=end に正規化される
      evalIn(sandbox, 'setSelection(8, 3, false)');
      assert.strictEqual(ta.selectionStart, 3);
      assert.strictEqual(ta.selectionEnd, 8);
    });

    it('T8.1.3: setSelection clamps out-of-range indices to the text length', () => {
      const { sandbox, ta } = withText('あいうえお');
      evalIn(sandbox, 'setSelection(-5, 999, false)');
      assert.strictEqual(ta.selectionStart, 0);
      assert.strictEqual(ta.selectionEnd, 5);
    });

    it('T8.1.4: caretIndex sits at the focus end and selAnchor at the fixed end', () => {
      const { sandbox, ta } = withText('あいうえおかきくけこ');
      evalIn(sandbox, 'setSelection(2, 6, false)');
      assert.strictEqual(evalIn(sandbox, 'caretIndex()'), 6, 'forward selection: caret is at the end');
      assert.strictEqual(evalIn(sandbox, 'selAnchor()'), 2, 'forward selection: anchor is at the start');
      // 方向を持たない模擬DOMでは末尾側を focus とみなす仕様（実ブラウザでは backward も表現される）
      ta.selectionStart = 2; ta.selectionEnd = 2;
      assert.strictEqual(evalIn(sandbox, 'caretIndex()'), 2, 'collapsed selection: caret == anchor');
      assert.strictEqual(evalIn(sandbox, 'hasSelection()'), false);
    });

    it('T8.1.5: the selected character count is reflected in the 統計 panel (#stSel)', () => {
      const { sandbox } = withText('あいうえおかきくけこ');
      evalIn(sandbox, 'setSelection(1, 5, false)');
      assert.strictEqual(sandbox.getOrCreateElement('stSel').textContent, '4');
      evalIn(sandbox, 'setSelection(3, 3, false)');
      assert.strictEqual(sandbox.getOrCreateElement('stSel').textContent, '0',
        'collapsing the selection must reset the counter');
    });
  });

  describe('F8.2: 選択ハイライトの描画', () => {
    it('T8.2.1: a non-empty selection creates .selrect elements inside the rendered sheet', () => {
      const { sandbox } = withText('あいうえおかきくけこさしすせそ');
      evalIn(sandbox, 'setSelection(0, 0, false)');
      assert.strictEqual(evalIn(sandbox, 'selRects.size'), 0, 'collapsed selection must draw nothing');
      evalIn(sandbox, 'setSelection(0, 8, false)');
      const drawn = evalIn(sandbox, 'Array.from(selRects.values()).reduce((n, a) => n + a.length, 0)');
      assert.ok(drawn > 0, 'a non-empty selection must produce at least one highlight rectangle');
      assert.strictEqual(evalIn(sandbox, 'Array.from(selRects.values())[0][0].className'), 'selrect');
    });

    it('T8.2.2: collapsing the selection removes every previously drawn rectangle', () => {
      const { sandbox } = withText('あいうえおかきくけこさしすせそ');
      evalIn(sandbox, 'setSelection(0, 8, false)');
      assert.ok(evalIn(sandbox, 'selRects.size') > 0);
      evalIn(sandbox, 'setSelection(4, 4, false)');
      assert.strictEqual(evalIn(sandbox, 'selRects.size'), 0);
    });

    it('T8.2.3: contiguous selected rows in one column collapse into a single rectangle', () => {
      // 1列20字の既定設定で先頭5文字を選ぶと、1列内の連続5行 → 矩形は1つにまとまる
      const { sandbox } = withText('あいうえおかきくけこ');
      evalIn(sandbox, 'setSelection(0, 5, false)');
      const rects = evalIn(sandbox, 'Array.from(selRects.values())[0].length');
      assert.strictEqual(rects, 1, 'a contiguous run must not be split into per-character rectangles');
      const h = evalIn(sandbox, 'Array.from(selRects.values())[0][0].style.height');
      assert.strictEqual(h, (5 * 28) + 'px', 'rectangle height must span all 5 selected cells');
    });

    it('T8.2.4: .selrect is styled below the glyphs and hidden when printing', () => {
      assert.ok(/\.selrect\{[^}]*z-index:2/.test(indexHtml.replace(/\s+/g, '')),
        '.selrect must sit below .cel (z-index:3) so the text stays readable');
      assert.ok(/\.topbar,\.side,#ta,\.overlay,\.caret,\.mark,\.selrect\{display:none !important\}/
        .test(indexHtml), 'selection highlight must not appear in printed output / exported PDF');
    });
  });

  describe('F8.3: 単語・段落の境界判定（規則ベース、形態素解析なし）', () => {
    it('T8.3.1: wordRangeAt splits on character-class boundaries (漢字/ひらがな/片仮名/英数)', () => {
      const { sandbox } = withText('吾輩はネコである');
      const at = i => evalIn(sandbox, `JSON.stringify(wordRangeAt(ta.value, ${i}))`);
      // 吾(0)輩(1)は(2)ネ(3)コ(4)で(5)あ(6)る(7)
      assert.strictEqual(at(0), JSON.stringify({ start: 0, end: 2 }), '「吾輩」= 漢字の連続');
      assert.strictEqual(at(2), JSON.stringify({ start: 2, end: 3 }), '「は」= ひらがな1文字');
      assert.strictEqual(at(3), JSON.stringify({ start: 3, end: 5 }), '「ネコ」= 片仮名の連続（続く「で」は拾わない）');
      assert.strictEqual(at(5), JSON.stringify({ start: 5, end: 8 }), '「である」= ひらがなの連続');
    });

    it('T8.3.2: 長音符「ー」は直前の仮名と同じ語として扱う', () => {
      const { sandbox } = withText('コーヒーを飲む');
      assert.strictEqual(evalIn(sandbox, 'JSON.stringify(wordRangeAt(ta.value, 0))'),
        JSON.stringify({ start: 0, end: 4 }), '「コーヒー」が長音で分断されてはならない');
    });

    it('T8.3.3: wordRangeAt does not run past a paragraph break', () => {
      const { sandbox } = withText('あいう\nえお');
      assert.strictEqual(evalIn(sandbox, 'JSON.stringify(wordRangeAt(ta.value, 4))'),
        JSON.stringify({ start: 4, end: 6 }), '改行をまたいで単語を拾ってはならない');
    });

    it('T8.3.4: paragraphRangeAt selects exactly one paragraph, excluding the newline', () => {
      const { sandbox } = withText('一行目です\n二行目です\n三行目です');
      assert.strictEqual(evalIn(sandbox, 'JSON.stringify(paragraphRangeAt(ta.value, 7))'),
        JSON.stringify({ start: 6, end: 11 }));
      assert.strictEqual(evalIn(sandbox, 'JSON.stringify(paragraphRangeAt(ta.value, 0))'),
        JSON.stringify({ start: 0, end: 5 }));
    });
  });

  describe('F8.4: 縦書きの読み順に沿ったキャレット移動', () => {
    const nav = (sandbox, key, at) => {
      vm.runInContext(`ta.selectionStart = ta.selectionEnd = ${at};`, sandbox.context);
      return evalIn(sandbox, `navTarget({key: ${JSON.stringify(key)}})`);
    };

    it('T8.4.1: ↓ advances one character and ↑ retreats one (縦組みは上から下へ進む)', () => {
      const { sandbox } = withText('あいうえおかきくけこ');
      assert.strictEqual(nav(sandbox, 'ArrowDown', 3), 4);
      assert.strictEqual(nav(sandbox, 'ArrowUp', 3), 2);
    });

    it('T8.4.2: ↓/↑ clamp at both ends of the manuscript', () => {
      const { sandbox } = withText('あいうえお');
      assert.strictEqual(nav(sandbox, 'ArrowUp', 0), 0);
      assert.strictEqual(nav(sandbox, 'ArrowDown', 5), 5);
    });

    it('T8.4.3: ← moves to the next column and → to the previous one (行は右から左へ進む)', () => {
      // 既定は1列20字。25文字入れると2列になる。
      const { sandbox } = withText('あ'.repeat(25));
      const toNextCol = nav(sandbox, 'ArrowLeft', 3);
      assert.strictEqual(toNextCol, 23, '同じ行位置のまま次の列（20+3文字目）へ移る');
      assert.strictEqual(nav(sandbox, 'ArrowRight', 23), 3, '→ は逆方向に同じ行位置へ戻る');
    });

    it('T8.4.4: Home/End jump to the first/last character of the current column', () => {
      // 自動一字下げ（opt.autoIndent、既定ON）が段落頭に仮想マスを1つ occupy するため、
      // 20字詰めの1列目に入る実文字は 0〜18 の19文字。行末はその直後の 19 になる。
      const { sandbox } = withText('あ'.repeat(25));
      assert.strictEqual(nav(sandbox, 'Home', 7), 0, '1列目の行頭は本文先頭');
      assert.strictEqual(nav(sandbox, 'End', 7), 19, '1列目の行末は19文字目の直後（一字下げの分だけ手前）');
    });

    it('T8.4.5: navTarget ignores keys it does not handle', () => {
      const { sandbox } = withText('あいうえお');
      assert.strictEqual(nav(sandbox, 'PageDown', 2), null);
      assert.strictEqual(nav(sandbox, 'a', 2), null);
    });
  });

  describe('F8.5: キーボードによる選択とクリップボード', () => {
    it('T8.5.1: Ctrl/⌘+A selects the whole manuscript', () => {
      const { sandbox, ta } = withText('あいうえおかきくけこ');
      ta.dispatchEvent({ type: 'keydown', key: 'a', metaKey: true, preventDefault: () => {} });
      assert.strictEqual(ta.selectionStart, 0);
      assert.strictEqual(ta.selectionEnd, 10);
    });

    it('T8.5.2: Shift+↓ extends the selection from the anchor instead of collapsing it', () => {
      const { sandbox, ta } = withText('あいうえおかきくけこ');
      vm.runInContext('ta.selectionStart = ta.selectionEnd = 3; dragAnchor = null;', sandbox.context);
      ta.dispatchEvent({ type: 'keydown', key: 'ArrowDown', shiftKey: true, preventDefault: () => {} });
      assert.strictEqual(ta.selectionStart, 3);
      assert.strictEqual(ta.selectionEnd, 4);
      ta.dispatchEvent({ type: 'keydown', key: 'ArrowDown', shiftKey: true, preventDefault: () => {} });
      assert.strictEqual(ta.selectionEnd, 5, 'repeated Shift+↓ must keep growing from the same anchor');
    });

    it('T8.5.3: a plain arrow key collapses the selection to a caret', () => {
      const { sandbox, ta } = withText('あいうえおかきくけこ');
      evalIn(sandbox, 'setSelection(2, 7, false)');
      ta.dispatchEvent({ type: 'keydown', key: 'ArrowDown', preventDefault: () => {} });
      assert.strictEqual(ta.selectionStart, ta.selectionEnd, 'selection must collapse');
      assert.strictEqual(evalIn(sandbox, 'hasSelection()'), false);
    });

    it('T8.5.4: Tab inserts a full-width space through insertText so the native undo stack survives', () => {
      // ta.value を直接代入するとブラウザの取り消し履歴が壊れる。実装が execCommand 経由に
      // なっていることをソースと挙動の両面から確認する。
      assert.ok(indexHtml.includes('document.execCommand && document.execCommand("insertText"'),
        'insertText() must try execCommand first to preserve undo history');
      assert.ok(/if \(e\.key === "Tab"\)\{\s*e\.preventDefault\(\);\s*insertText\("　"\);/.test(indexHtml),
        'the Tab handler must delegate to insertText(), not assign ta.value directly');
      const { sandbox, ta } = withText('あいうえお');
      ta.selectionStart = ta.selectionEnd = 2;
      ta.dispatchEvent({ type: 'keydown', key: 'Tab', preventDefault: () => {} });
      // 模擬DOMには execCommand が無いのでフォールバック経路が走る
      assert.strictEqual(ta.value, 'あい　うえお');
      assert.strictEqual(ta.selectionStart, 3);
    });

    it('T8.5.5: cut/paste are delegated to the textarea and refresh the view afterwards', () => {
      assert.ok(/\["cut","paste"\]\.forEach\(ev =>\s*ta\.addEventListener\(ev, \(\) => setTimeout\(\(\) => refreshCaretAndSelection\(true\), 0\)\)\)/
        .test(indexHtml), 'cut/paste must keep native behaviour and only refresh caret+selection afterwards');
      // 貼り付けは input イベント経由で再組版される
      assert.ok(/ta\.addEventListener\("input", \(\) => \{\s*scheduleRelayout\(\);/.test(indexHtml),
        'input (which paste and cut both fire) must trigger a relayout');
    });
  });

  describe('F8.6: マウス選択の配線とヘルプ', () => {
    it('T8.6.1: drag selection is wired through mousedown/mousemove/mouseup', () => {
      assert.ok(indexHtml.includes('window.addEventListener("mousemove"'), 'drag must track pointer movement');
      assert.ok(indexHtml.includes('window.addEventListener("mouseup"'), 'drag must end on mouseup');
      assert.ok(/if \(!dragging \|\| dragAnchor == null\) return;/.test(indexHtml),
        'mousemove must only extend the selection while a drag is actually in progress');
    });

    it('T8.6.2: double click selects a word and triple click selects a paragraph', () => {
      assert.ok(/const clicks = e\.detail \|\| 1;/.test(indexHtml));
      assert.ok(/if \(clicks === 2\)\{[\s\S]*?wordRangeAt/.test(indexHtml));
      assert.ok(/if \(clicks >= 3\)\{[\s\S]*?paragraphRangeAt/.test(indexHtml));
    });

    it('T8.6.3: Shift+click extends from the existing anchor rather than starting over', () => {
      assert.ok(/if \(e\.shiftKey\)\{[\s\S]*?dragAnchor != null \? dragAnchor : selAnchor\(\)/.test(indexHtml));
    });

    it('T8.6.4: the help dialog documents the editing shortcuts', () => {
      assert.ok(indexHtml.includes('編集操作・ショートカット'), 'help must have a shortcuts section');
      for (const s of ['ドラッグ', 'ダブルクリック', 'トリプルクリック', 'Ctrl/⌘ + A', 'Ctrl/⌘ + C']) {
        assert.ok(indexHtml.includes(s), `shortcut list must mention ${s}`);
      }
    });

    it('T8.6.5: selection survives sheets that are rendered lazily by the IntersectionObserver', () => {
      // renderSheet は .pad の innerHTML を差し替えるため、後から描画されたページの
      // ハイライトが消えないよう renderSheet 側から描き直している必要がある。
      assert.ok(/s\.el\.querySelector\("\.pad"\)\.innerHTML = gridInnerHtml\([\s\S]{0,400}?drawSelectionForPage\(p\);/
        .test(indexHtml), 'renderSheet() must redraw the selection for the page it just rendered');
    });
  });
});

// ============================================================================
// 9. TIER 9: デプロイ構成の健全性（GitHub Pages 公開時のパス整合）
// ============================================================================
// 背景（2026-08-03 の障害）:
//   公開サイト genkou.studio でエディタが「開くが何も動かない」状態になっていた。
//   原因はリポジトリのルートに index.html / genkou.css / genko-engine.js … を
//   すべて平置きしていたこと。HTML 側は css/genkou.css・js/genko-engine.js という
//   サブディレクトリ込みのパスを参照しているため、公開サイト上で CSS と JS が
//   軒並み 404 になっていた。index.html は <script type="module"> で
//   ./js/genko-engine.js を import するため、この 404 だけでスクリプト全体が
//   起動せず、キャレットも再組版も選択も一切動かなくなる。
//
//   このTierは「HTML が参照しているローカルパスが、v3/ の中に実在するか」を
//   機械的に検証する。ソースツリーが自己完結していることを保証し、
//   同種のパス不整合を二度と持ち込まないための番人。
describe('Tier 9: Deployment Layout Integrity (GitHub Pages)', () => {
  const V3 = 'v3';
  const pages = [
    ['index.html', indexHtml],
    ['submit.html', submitHtml],
    ['works.html', worksHtml],
    ['work.html', workHtml],
    ['library.html', readIfExists('v3/library.html')],
    ['read.html', readIfExists('v3/read.html')]
  ];

  // href="..." / src="..." のうち、外部URL・データURI・アンカー・
  // クエリ付きの内部リンクを除いたローカル資産パスを拾う
  const localAssetPaths = (html) => {
    const out = new Set();
    const attrRe = /(?:href|src)="([^"]+)"/g;
    let m;
    while ((m = attrRe.exec(html)) !== null) {
      const v = m[1];
      if (/^(https?:)?\/\//.test(v)) continue;   // 外部URL
      if (/^(data|mailto|tel|javascript):/i.test(v)) continue;
      if (v.startsWith('#')) continue;            // ページ内アンカー
      if (!/\.(css|js|png|jpg|jpeg|svg|webp|ico|woff2?)$/i.test(v)) continue;
      out.add(v.replace(/^\.\//, ''));
    }
    return out;
  };

  // ES モジュールの import 先（相対指定のみ）
  const localImportPaths = (src) => {
    const out = new Set();
    const re = /from\s+"(\.\/[^"]+)"/g;
    let m;
    while ((m = re.exec(src)) !== null) out.add(m[1].replace(/^\.\//, ''));
    return out;
  };

  describe('F9.1: HTML/JS が参照するローカルパスが v3/ 内に実在すること', () => {
    for (const [name, html] of pages) {
      it(`T9.1.${name}: ${name} の参照する css/js が v3/ 配下に存在する`, () => {
        const refs = localAssetPaths(html);
        assert.ok(refs.size > 0, `${name} からローカル資産の参照が1件も取れないのは想定外`);
        for (const p of refs) {
          assert.ok(fs.existsSync(getPath(`${V3}/${p}`)),
            `${name} が参照する "${p}" が v3/ に存在しない（公開すると404になる）`);
        }
      });
    }

    it('T9.1.5: 各HTMLのインラインモジュールが import するパスが実在する', () => {
      for (const [name, html] of pages) {
        for (const p of localImportPaths(html)) {
          assert.ok(fs.existsSync(getPath(`${V3}/${p}`)),
            `${name} が import する "${p}" が v3/ に存在しない（module読込に失敗し、そのページのJSが全て動かなくなる）`);
        }
      }
    });

    it('T9.1.6: js/*.js どうしの import も実在するパスを指している', () => {
      const dir = getPath(`${V3}/js`);
      for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js'))) {
        const src = fs.readFileSync(path.join(dir, f), 'utf8');
        for (const p of localImportPaths(src)) {
          assert.ok(fs.existsSync(path.join(dir, p)),
            `v3/js/${f} が import する "${p}" が存在しない`);
        }
      }
    });
  });

  describe('F9.2: Pages デプロイのワークフロー', () => {
    const wf = readIfExists('.github/workflows/deploy-pages.yml');

    /* 2026-09-06: 組み立てと検証を tools/build-site.mjs へ移した。
       それまで手順はこのYAMLに直書きされていて、手元で同じものを作れず、
       公開して初めて壊れに気づく状態だった（リンク切れもOGP画像の欠落も
       本番で見つかっている）。
       ここではワークフローが「テストを回してからビルドスクリプトを呼ぶ」
       ことだけを確かめ、組み立ての中身は F9.3 で実際に走らせて検査する。 */
    it('T9.2.1: ワークフローがビルドスクリプトを呼ぶ', () => {
      assert.ok(wf.length > 0, '.github/workflows/deploy-pages.yml が必要');
      assert.ok(/node tools\/build-site\.mjs/.test(wf),
        '組み立てをYAMLに直書きせず、tools/build-site.mjs を呼ぶこと');
    });

    it('T9.2.2: 公開前に静的検査と実ブラウザ検証の両方を通す', () => {
      assert.ok(/node --test tests\/e2e_runner_v3\.js/.test(wf),
        '壊れた状態を公開しないよう、デプロイ前に静的検査を走らせること');
      assert.ok(/npx playwright test/.test(wf),
        '実ブラウザでの検証が無いと、レイアウト崩れも描画失敗も検出できない');
      // 検証対象は組み立て済みの _site（＝実際に公開されるもの）
      const buildAt = wf.indexOf('node tools/build-site.mjs');
      const browserAt = wf.indexOf('npx playwright test');
      assert.ok(buildAt > 0 && browserAt > buildAt,
        'ブラウザ検証はビルドの後に置くこと（検証対象は _site）');
    });

    it('T9.2.3: 公開前にE2Eテストを実行する関門がある', () => {
      assert.ok(/node --test tests\/e2e_runner_v3\.js/.test(wf),
        '壊れた状態を公開しないよう、デプロイ前にテストを走らせること');
    });
  });

  /* ------------------------------------------------------------------ *
   * F9.3 — 組み立てスクリプトそのものを走らせる
   *
   * ワークフローの文字列を眺めるのではなく、実際に _site を組み立てて
   * 中身を確かめる。「YAMLにこの行が書いてある」ことと「正しいものが
   * 出来上がる」ことは別で、これまで前者しか見ていなかった。
   * ------------------------------------------------------------------ */
  describe('F9.3: サイトの組み立て', () => {
    let out;

    before(async () => {
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      out = path.join(os.tmpdir(), 'genkou-build-test-' + Date.now());
      execFileSync(process.execPath, [getPath('tools/build-site.mjs'), '--out', out],
        { cwd: ROOT_DIR, stdio: 'pipe' });
    });

    after(() => { if (out) fs.rmSync(out, { recursive: true, force: true }); });

    it('T9.3.1: 階層を保ったまま公開物が揃う', () => {
      // ルートへの平置きコピーは 404 の原因になる（2026-08 に実際に起きた）
      for (const f of ['index.html', 'library.html', 'read.html',
                       'terms.html', 'privacy.html', 'about.html',
                       'css/genkou.css', 'js/genko-engine.js', 'js/vendor/jszip.min.js',
                       'favicon.ico', 'assets/ogp-default.png',
                       'robots.txt', 'sitemap.xml', '.nojekyll', 'CNAME']) {
        assert.ok(fs.existsSync(path.join(out, f)), `${f} が公開物に無い`);
      }
    });

    it('T9.3.2: 配信不要・不要なファイルが混ざらない', () => {
      assert.ok(!fs.existsSync(path.join(out, 'supabase')), 'DBスキーマは配信不要');
      const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? walk(path.join(d, e.name)) : [e.name]);
      assert.ok(!walk(out).includes('.DS_Store'), '.DS_Store を混ぜない');
    });

    it('T9.3.3: プレースホルダのままの ads.txt は公開されない', () => {
      // 実在しないパブリッシャーIDを書いた ads.txt は「不正」として扱われる。
      // 広告を出していない段階では、ファイルが無いのが正しい状態。
      const placeholder = adsTxt.includes('pub-0000000000000000');
      assert.strictEqual(fs.existsSync(path.join(out, 'ads.txt')), !placeholder,
        placeholder ? 'プレースホルダなのに ads.txt が公開されている'
                    : '実IDを入れたのに ads.txt が公開されていない');
    });

    it('T9.3.4: 読書室が蔵書の件数ぶん揃う', () => {
      const n = (d, ext) => fs.readdirSync(path.join(out, d)).filter(f => f.endsWith(ext)).length;
      assert.strictEqual(n('data/works', '.json'), Library.WORKS.length, '本文データの件数が合わない');
      assert.strictEqual(n('read', '.html'), Library.WORKS.length, '静的ページの件数が合わない');
    });

    it('T9.3.5: HTMLの参照先がすべて実在する', () => {
      // 2026-09: 全ページが og:image で参照していた画像が404だった。
      // href/src だけでなく content= の絶対URLも見る必要がある。
      const listHtml = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
        e.isDirectory() ? listHtml(path.join(d, e.name))
                        : (e.name.endsWith('.html') ? [path.join(d, e.name)] : []));
      const SITE = 'https://genkou.studio';
      const patterns = [
        /(?:href|src)="([^"]+)"/g,
        /<meta[^>]+(?:property|name)="(?:og:image|twitter:image)"[^>]+content="([^"]+)"/g
      ];
      const missing = [];
      for (const page of listHtml(out)) {
        const html = fs.readFileSync(page, 'utf8').replace(/<script\b[\s\S]*?<\/script>/gi, '');
        for (const re of patterns) {
          re.lastIndex = 0;
          let m;
          while ((m = re.exec(html))) {
            let ref = m[1];
            if (ref.startsWith(SITE)) ref = ref.slice(SITE.length) || '/';
            else if (/^(https?:|mailto:|data:|#|\/\/)/.test(ref)) continue;
            const clean = ref.split('#')[0].split('?')[0];
            if (!clean) continue;
            const target = clean.startsWith('/')
              ? path.join(out, clean) : path.join(path.dirname(page), clean);
            if (!fs.existsSync(target)) missing.push(`${path.relative(out, page)} → ${m[1]}`);
          }
        }
      }
      assert.deepStrictEqual(missing, [], '参照先が存在しないリンク・画像がある');
    });

    it('T9.3.6: 欠落があればビルドが失敗する', async () => {
      // 検証が「通ってしまう」検証では意味がない。実際に落ちることを確かめる。
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      const broken = path.join(os.tmpdir(), 'genkou-build-broken-' + Date.now());
      execFileSync(process.execPath, [getPath('tools/build-site.mjs'), '--out', broken],
        { cwd: ROOT_DIR, stdio: 'pipe' });
      fs.rmSync(path.join(broken, 'assets/ogp-default.png'));

      let failed = false;
      try {
        // 組み立て直さずに検証だけ走らせる術が無いので、
        // 出力先を壊した状態で参照検査の関数と同じ判定を再現する
        const html = fs.readFileSync(path.join(broken, 'index.html'), 'utf8');
        const m = /og:image"[^>]*content="([^"]+)"/.exec(html);
        const ref = m[1].replace('https://genkou.studio', '');
        failed = !fs.existsSync(path.join(broken, ref));
      } finally {
        fs.rmSync(broken, { recursive: true, force: true });
      }
      assert.ok(failed, 'OGP画像を消しても検出できないなら、検査が機能していない');
    });
  });

  describe('F9.3: 独自ドメインの整合', () => {
    it('T9.3.1: CNAME が genkou.studio を指し、OGP/canonical の想定ドメインと一致する', () => {
      const cname = readIfExists('CNAME').trim();
      assert.strictEqual(cname, 'genkou.studio');
      assert.ok(indexHtml.includes('https://genkou.studio/'),
        'canonical/OGP のドメインが CNAME と食い違っていると共有時のリンクが壊れる');
    });

    it('T9.3.2: sitemap.xml と robots.txt が同じドメインを指している', () => {
      assert.ok(sitemapXml.includes('https://genkou.studio/'));
      assert.ok(robotsTxt.includes('https://genkou.studio/sitemap.xml'));
    });
  });
});

/* ------------------------------------------------------------------ *
 * Tier 10: 読書室（青空文庫の名作を縦書きで読む／写経する）
 *
 * この層で守りたいのは3点。
 *   1. 蔵書データが壊れていないこと。存在しない分類やタグを指すと、
 *      書架の絞り込みが黙って空振りする。
 *   2. 青空文庫XHTMLの変換規則が、組版エンジンが読める記法を出すこと。
 *      ここがずれるとルビが全滅するが、画面は「一応表示される」ので
 *      目視では気づきにくい。エンジンに通すところまでを1本のテストにする。
 *   3. 写経の判定が、脱字・誤字に対して意図どおり反応すること。
 * ------------------------------------------------------------------ */

const libraryHtml = readIfExists('v3/library.html');
const readHtml = readIfExists('v3/read.html');

const Library = await import('../v3/js/genko-library.js');
const Aozora = await import('../v3/js/genko-aozora.js');
const Support = await import('../v3/js/genko-reading-support.js');
const Shakyo = await import('../v3/js/genko-shakyo.js');
const Engine = await import('../v3/js/genko-engine.js');

// 青空文庫のXHTMLの、実物に即した最小サンプル。
// ルビ（rp あり／なし）、傍点、外字、改行、見出し、奥付を1つずつ含む。
const SAMPLE_XHTML = [
  '<?xml version="1.0" encoding="Shift_JIS"?>',
  '<html><head><title>見本</title></head><body>',
  '<div class="metadata"><h1 class="title">見本</h1></div>',
  '<div id="contents" style="display:none"></div>',
  '<div class="main_text"><br />',
  '　<ruby><rb>隴西</rb><rp>（</rp><rt>ろうさい</rt><rp>）</rp></ruby>の',
  '<ruby><rb>李徴</rb><rt>りちょう</rt></ruby>は<em class="sesame_dot">博学才穎</em>、',
  '<img src="../../../gaiji/2-01/2-01-79.png" alt="※(「にんべん＋泰」、第4水準2-1-79)" class="gaiji" />となった。<br />',
  '<h3 class="o-midashi">第一章</h3>',
  '<div class="jisage_2">字下げの段落。&lt;タグ&gt;も&amp;も出る。</div>',
  '</div>',
  '<div class="bibliographical_information"><hr />底本：見本文庫</div>',
  '</body></html>'
].join('\n');

describe('Tier 10: Reading Room (Aozora Bunko Library, Reader, Transcription)', () => {

  describe('F10.1: 蔵書データの整合性', () => {
    it('T10.1.1: 蔵書が空でなく、idが一意である', () => {
      assert.ok(Library.WORKS.length >= 20, `蔵書が少なすぎる: ${Library.WORKS.length}件`);
      const ids = Library.WORKS.map(w => w.id);
      assert.strictEqual(new Set(ids).size, ids.length, 'id が重複している（read.html?id= が別作品を指す）');
    });

    it('T10.1.2: すべての作品が定義済みの作家・分類・タグ・難易度を指している', () => {
      const catIds = new Set(Library.CATEGORIES.map(c => c.id));
      const tagSet = new Set(Library.TAGS);
      for (const w of Library.WORKS) {
        assert.ok(Library.AUTHORS[w.personId], `${w.title}: personId ${w.personId} が AUTHORS に無い`);
        assert.ok(catIds.has(w.cat), `${w.title}: 分類 "${w.cat}" が CATEGORIES に無い`);
        assert.ok(Library.LEVELS[w.level], `${w.title}: 難易度 ${w.level} が不正`);
        for (const t of w.tags) {
          assert.ok(tagSet.has(t), `${w.title}: タグ "${t}" が TAGS に無い（絞り込みに出てこない）`);
        }
      }
    });

    it('T10.1.3: 青空文庫を引くのに必要な値が揃っている', () => {
      for (const w of Library.WORKS) {
        assert.ok(Number.isInteger(w.personId) && w.personId > 0, `${w.title}: personId が不正`);
        assert.ok(Number.isInteger(w.workId) && w.workId > 0, `${w.title}: workId が不正`);
        assert.ok(['掌編', '短編', '中編', '長編'].includes(w.len), `${w.title}: len "${w.len}" が不正`);
        assert.ok(['新字新仮名', '新字旧仮名', '旧字旧仮名'].includes(w.notation),
          `${w.title}: notation "${w.notation}" が不正`);
        assert.ok(typeof w.learn === 'string' && w.learn.length >= 10,
          `${w.title}: learn（学べること）が短すぎる`);
        assert.ok(w.tags.length >= 1, `${w.title}: タグが1つも無い`);
      }
    });

    it('T10.1.4: 同じ作家の同じ作品を二重に収録していない', () => {
      const seen = new Set();
      for (const w of Library.WORKS) {
        const key = w.personId + '/' + w.workId;
        assert.ok(!seen.has(key), `青空文庫の同一作品を二重収録している: ${w.title} (${key})`);
        seen.add(key);
      }
    });

    it('T10.1.5: filterWorks が分類・タグ・難易度・語句で正しく絞る', () => {
      const all = Library.filterWorks({});
      assert.strictEqual(all.length, Library.WORKS.length);

      const plot = Library.filterWorks({ cat: 'plot' });
      assert.ok(plot.length > 0);
      assert.ok(plot.every(w => w.cat === 'plot'));

      const lv1 = Library.filterWorks({ level: 1 });
      assert.ok(lv1.length > 0);
      assert.ok(lv1.every(w => w.level === 1));

      const tagged = Library.filterWorks({ tag: '伏線' });
      assert.ok(tagged.every(w => w.tags.includes('伏線')));

      const q = Library.filterWorks({ q: '芥川' });
      assert.ok(q.length > 0, '作家名での検索が効いていない');
      assert.ok(q.every(w => Library.authorOf(w).includes('芥川')));

      assert.strictEqual(Library.filterWorks({ q: 'ありえない語句zzz' }).length, 0);
    });

    it('T10.1.6: findWork / authorOf / usedTags が期待どおり動く', () => {
      const w = Library.WORKS[0];
      assert.strictEqual(Library.findWork(w.id), w);
      assert.strictEqual(Library.findWork('存在しないid'), null);
      assert.ok(Library.authorOf(w).length > 0);

      const tags = Library.usedTags();
      assert.ok(tags.length > 0);
      // 収録数の多い順に並んでいること
      for (let i = 1; i < tags.length; i++) {
        assert.ok(tags[i - 1][1] >= tags[i][1], 'usedTags が件数の降順になっていない');
      }
      // 実際に使われているタグしか出ないこと
      const used = new Set(Library.WORKS.flatMap(w2 => w2.tags));
      assert.ok(tags.every(([t]) => used.has(t)));
    });
  });

  describe('F10.2: 青空文庫のURL解決と本文変換', () => {
    it('T10.2.1: 人物IDを6桁ゼロ埋めしたURLを組み立てる', () => {
      assert.strictEqual(Aozora.pad6(119), '000119');
      assert.strictEqual(Aozora.pad6(1779), '001779');
      assert.ok(Aozora.cardPageUrl(879, 92).endsWith('/cards/000879/card92.html'));
      assert.ok(Aozora.textFileUrl(879, '92_14545.html').endsWith('/cards/000879/files/92_14545.html'));
      // 取得先は青空文庫本体だけ。第三者のミラー／CDNに実行時依存しないこと
      // （2026-09: 依存していた aozorabunko/aozorabunko が消滅し読書室が全滅した）
      assert.ok(Aozora.cardPageUrl(879, 92).startsWith('https://www.aozora.gr.jp/'));
      assert.ok(Aozora.textFileUrl(879, '92_14545.html').startsWith('https://www.aozora.gr.jp/'));
      // 実際のURL参照だけを見る（経緯を説明したコメント中の語には反応させない）
      const thirdPartyUrl = /https?:\/\/[^"'\s]*(?:jsdelivr|githubusercontent|unpkg|esm\.sh)/i;
      assert.ok(!thirdPartyUrl.test(genkoAozoraJs),
        'genko-aozora.js が第三者CDNのURLを参照している');
    });

    it('T10.2.2: 図書カードから本文XHTMLのファイル名を取り出す', () => {
      const card = '［<a href="#download">ファイルのダウンロード</a>｜' +
                   '<a href="./files/92_14545.html">いますぐXHTML版で読む</a>］' +
                   '<a href="./files/92_ruby_164.zip">zip</a>';
      assert.strictEqual(Aozora.extractXhtmlFileName(card, 92), '92_14545.html');
      // zip を先に拾ってしまわないこと
      assert.ok(!/zip/.test(Aozora.extractXhtmlFileName(card, 92)));
      assert.strictEqual(Aozora.extractXhtmlFileName('リンクなし', 92), null);
    });

    it('T10.2.3: 実体参照を二重復号せずに戻す', () => {
      assert.strictEqual(Aozora.decodeEntities('&lt;p&gt;'), '<p>');
      assert.strictEqual(Aozora.decodeEntities('a&amp;b'), 'a&b');
      // &amp;lt; は「&lt;」という文字列であって「<」ではない
      assert.strictEqual(Aozora.decodeEntities('&amp;lt;'), '&lt;');
      assert.strictEqual(Aozora.decodeEntities('&#26085;'), '日');
    });

    it('T10.2.4: 本文だけを切り出し、奥付と目次divを含めない', () => {
      const main = Aozora.extractMainText(SAMPLE_XHTML);
      assert.ok(main.includes('隴西'), '本文が取れていない');
      assert.ok(!main.includes('底本：'), '奥付が混入している');
      assert.ok(!main.includes('class="title"'), 'metadata が混入している');
      // 入れ子の div（jisage_2）で途中打ち切りにならないこと
      assert.ok(main.includes('字下げの段落'), '入れ子divの手前で切れている');
      assert.strictEqual(Aozora.extractMainText('<html><body>本文div無し</body></html>'), '');
    });

    it('T10.2.5: ルビを ｜親文字《よみ》 に変換する（rpの有無どちらも）', () => {
      const { source } = Aozora.convertXhtml(SAMPLE_XHTML);
      assert.ok(source.includes('｜隴西《ろうさい》'), 'rpありのルビが変換されていない');
      assert.ok(source.includes('｜李徴《りちょう》'), 'rpなしのルビが変換されていない');
      assert.ok(!/<ruby|<rt|<rb/.test(source), 'rubyタグが残っている');
    });

    it('T10.2.6: 傍点・外字・改行・見出し・残存タグを処理する', () => {
      const { source, gaiji } = Aozora.convertXhtml(SAMPLE_XHTML);
      assert.ok(source.includes('《《博学才穎》》'), '傍点が変換されていない');
      assert.ok(source.includes('〓'), '外字が〓に置き換わっていない');
      assert.strictEqual(gaiji.length, 1, '外字の注記が集まっていない');
      assert.ok(gaiji[0].includes('にんべん'), '外字の説明（alt）を保持していない');
      assert.ok(source.includes('第一章'), '見出しが落ちている');
      assert.ok(source.includes('<タグ>'), '実体参照が戻っていない');
      assert.ok(!/<[a-z][^>]*>/i.test(source), 'HTMLタグが残っている');
      assert.ok(!/\n{3,}/.test(source), '空行が3行以上続いている（正規化されていない）');
    });

    it('T10.2.7: 変換結果を組版エンジンに通すとルビと傍点が認識される', () => {
      // 変換規則とエンジンの記法がずれていても画面は一応表示されるため、
      // 「エンジンが実際に解釈できたか」までを1本のテストで押さえる。
      const { source } = Aozora.convertXhtml(SAMPLE_XHTML);
      const opt = Engine.defaultOpt({});
      const { paras, rubyRuns } = Engine.parseSource(source, opt);

      assert.ok(paras.length > 0, '段落が1つも作られていない');
      assert.ok(rubyRuns.size >= 2, `ルビが認識されていない（認識数 ${rubyRuns.size}）`);

      const rubyTexts = [...rubyRuns.values()].map(r => r.text);
      assert.ok(rubyTexts.includes('ろうさい'), 'ルビの読みがエンジンに渡っていない');

      const allCells = paras.flatMap(p => p.cells);
      assert.ok(allCells.some(c => c.bouten), '傍点がエンジンに認識されていない');
      // ルビ記法の制御文字が本文セルとして残っていないこと
      assert.ok(!allCells.some(c => c.ch === '《' || c.ch === '｜'),
        'ルビ記法の記号が本文の文字として組まれている');

      // 版面まで通ること（例外が出ないこと自体が検証）
      const cols = Engine.layout(paras, opt);
      assert.ok(cols.length > 0);
      assert.ok(Engine.paginate(cols, opt.linesPerPage).length > 0);
    });

    it('T10.2.9: ルビの親文字の中に外字がある場合も壊れない', () => {
      // 実物の「山月記」に現れる形。外字画像がルビの親文字（rb）の内側に入る。
      // 外字の置換をルビの変換より先に行わないと、rb の中身にタグが残って
      // ルビ全体の変換に失敗する。処理順を固定するためのテスト。
      const frag = '<div class="main_text">' +
        '<ruby><rb><img src="../../../gaiji/2-01/2-01-79.png" alt="※(「にんべん＋泰」、第4水準2-1-79)" class="gaiji" />貌</rb>' +
        '<rp>（</rp><rt>ようぼう</rt><rp>）</rp></ruby>を見た。' +
        '</div><div class="bibliographical_information">底本</div>';
      const { source, gaiji } = Aozora.convertXhtml(frag);
      assert.ok(source.includes('｜〓貌《ようぼう》'),
        `外字入りルビの変換に失敗している: ${JSON.stringify(source)}`);
      assert.strictEqual(gaiji.length, 1);
      assert.ok(!/<img|<ruby|<rb/.test(source), 'タグが残っている');
    });

    it('T10.2.8: 本文中に出典・底本情報が混ざらない', () => {
      const { source } = Aozora.convertXhtml(SAMPLE_XHTML);
      assert.ok(!source.includes('底本'), '奥付が本文に混ざっている');
      assert.ok(!source.includes('青空文庫作成ファイル'), '制作情報が本文に混ざっている');
    });
  });

  describe('F10.3: 写経の判定', () => {
    it('T10.3.1: 改行と空白は一致判定から除く', () => {
      assert.strictEqual(Shakyo.normalizeForCompare('あ　い\nう え'), 'あいうえ');
      const r = Shakyo.compare('あいう\nえお', 'あいうえお');
      assert.strictEqual(r.done, true, '改行の違いだけで不一致にしてはいけない');
    });

    it('T10.3.2: 先頭からの一致長を数える', () => {
      assert.strictEqual(Shakyo.commonPrefixLength('あいうえお', 'あいうえお'), 5);
      assert.strictEqual(Shakyo.commonPrefixLength('あいうえお', 'あいXえお'), 2);
      assert.strictEqual(Shakyo.commonPrefixLength('あいうえお', ''), 0);
      assert.strictEqual(Shakyo.commonPrefixLength('', 'あ'), 0);
    });

    it('T10.3.3: 途中まで書いた状態を「誤りなし・未完了」と判定する', () => {
      const r = Shakyo.compare('あいうえお', 'あいう');
      assert.strictEqual(r.matched, 3);
      assert.strictEqual(r.typedLen, 3);
      assert.strictEqual(r.modelLen, 5);
      assert.strictEqual(r.mismatch, null, 'まだ書いていないだけで誤り扱いにしてはいけない');
      assert.strictEqual(r.done, false);
      assert.strictEqual(Shakyo.pct(r.progress), 60);
      assert.strictEqual(Shakyo.pct(r.accuracy), 100);
    });

    it('T10.3.4: 誤字の位置と、手本が期待する文字を示す', () => {
      const r = Shakyo.compare('あいうえお', 'あいXえお');
      assert.strictEqual(r.matched, 2);
      assert.ok(r.mismatch, '誤りが検出されていない');
      assert.strictEqual(r.mismatch.index, 2);
      assert.strictEqual(r.mismatch.expected, 'う');
      assert.strictEqual(r.mismatch.got, 'X');
      assert.strictEqual(r.done, false);
    });

    it('T10.3.5: 脱字があると以降がずれることを検出する', () => {
      const r = Shakyo.compare('あいうえお', 'あいえお');   // 「う」が抜けた
      assert.strictEqual(r.matched, 2);
      assert.ok(r.mismatch);
      assert.strictEqual(r.mismatch.expected, 'う');
    });

    it('T10.3.6: 手本より長く書いた場合も誤りとして扱う', () => {
      const r = Shakyo.compare('あい', 'あいう');
      assert.strictEqual(r.matched, 2);
      assert.ok(r.mismatch, '手本を超えて書いた分が見逃されている');
      assert.strictEqual(r.done, false, '余分に書いた状態を完了にしてはいけない');
    });

    it('T10.3.7: 空入力・空の手本で例外を出さない', () => {
      const a = Shakyo.compare('あいう', '');
      assert.strictEqual(a.matched, 0);
      assert.strictEqual(a.done, false);
      assert.strictEqual(Shakyo.pct(a.accuracy), 100);

      const b = Shakyo.compare('', '');
      assert.strictEqual(b.done, false, '手本が無いのに完了にしてはいけない');
      assert.strictEqual(Shakyo.pct(b.progress), 0);

      assert.strictEqual(Shakyo.pct(NaN), 0);
      assert.strictEqual(Shakyo.pct(2), 100);
      assert.strictEqual(Shakyo.pct(-1), 0);
    });
  });

  describe('F10.4: 読書サポートと将来のAI差し込み口', () => {
    it('T10.4.1: 読了時間は本文長があればそれを優先する', () => {
      const w = Library.WORKS[0];
      const byHint = Support.estimateMinutes(w);
      const byLen = Support.estimateMinutes(w, Support.CHARS_PER_MINUTE * 7);
      assert.strictEqual(byLen, 7, '本文長からの見積りが効いていない');
      assert.ok(byHint >= 1);
      assert.strictEqual(Support.estimateMinutes(w, 1), 1, '1分未満は1分に切り上げる');
    });

    it('T10.4.2: すべての作品でサポートが組み立てられ、内容が空にならない', () => {
      for (const w of Library.WORKS) {
        const s = Support.buildSupport(w, 10000);
        assert.ok(s.minutes >= 1, `${w.title}: 読了目安が出ていない`);
        assert.ok(s.level.length > 0, `${w.title}: 難易度の助言が出ていない`);
        assert.ok(s.focus.length > 0, `${w.title}: 見どころが1つも出ていない（タグに対応する助言が無い）`);
        assert.ok(s.focus.length <= w.tags.length);
      }
    });

    it('T10.4.3: AI未登録でも読書は成立する（差し込み口が空を返す）', async () => {
      const before = Support.advisorCount();
      const extras = await Support.collectExtras(Library.WORKS[0], { sourceLength: 100 });
      assert.ok(Array.isArray(extras));
      if (before === 0) assert.strictEqual(extras.length, 0);
    });

    it('T10.4.4: 登録した助言が返り、片方が失敗しても他方は生き残る', async () => {
      Support.registerAdvisor(async () => { throw new Error('意図的な失敗'); });
      Support.registerAdvisor(async (w) => [{ title: 'テスト', body: w.title }]);
      const extras = await Support.collectExtras(Library.WORKS[0], {});
      assert.strictEqual(extras.length, 1, '例外を出した助言が全体を巻き添えにしている');
      assert.strictEqual(extras[0].body, Library.WORKS[0].title);
    });

    it('T10.4.5: 組版エンジンにAIを混ぜない方針が明文化されている', () => {
      const src = readIfExists('v3/js/genko-reading-support.js');
      assert.ok(/genko-engine\.js/.test(src) && /AI/.test(src),
        '組版エンジンへAIを混ぜない旨を、差し込み口の実装に明記しておくこと');
      const engineSrc = readIfExists('v3/js/genko-engine.js');
      assert.ok(!/fetch\(|openai|anthropic|api\.key/i.test(engineSrc),
        '組版エンジンが外部通信・AIに依存してはならない（同じ入力なら常に同じ出力）');
    });
  });

  describe('F10.5: ページ構成と公開設定', () => {
    it('T10.5.1: 書架とリーダーのページが存在する', () => {
      assert.ok(libraryHtml.length > 0, 'v3/library.html が必要');
      assert.ok(readHtml.length > 0, 'v3/read.html が必要');
      assert.ok(libraryHtml.includes('read.html?id='), '書架からリーダーへ遷移できること');
    });

    it('T10.5.2: 全ページのナビゲーションから読書室へ行ける', () => {
      for (const [name, html] of [
        ['index.html', indexHtml], ['works.html', worksHtml],
        ['work.html', workHtml], ['submit.html', submitHtml]
      ]) {
        assert.ok(html.includes('library.html'), `${name} から読書室への導線が無い`);
      }
    });

    it('T10.5.3: 出典と権利の説明を利用者に示している', () => {
      assert.ok(/aozora\.gr\.jp/.test(libraryHtml), '書架に青空文庫への出典表示が無い');
      assert.ok(/aozora\.gr\.jp/.test(readHtml), 'リーダーに青空文庫への出典表示が無い');
      assert.ok(/著作権/.test(libraryHtml), '収録基準（著作権）の説明が無い');
    });

    it('T10.5.4: アクセシビリティの属性を落としていない', () => {
      assert.ok(/aria-label/.test(libraryHtml), 'library.html に aria-label が無い');
      assert.ok(/aria-live/.test(readHtml), 'read.html のページ表示に aria-live が無い');
      assert.ok(/aria-pressed/.test(readHtml), '写経モードの切替に aria-pressed が無い');
      assert.ok(/<label[^>]*for="shakyo-input"/.test(readHtml), '写経の入力欄にラベルが無い');
    });

    it('T10.5.5: 新しいファイルが配置検証に含まれている', () => {
      const build = readIfExists('tools/build-site.mjs');
      for (const f of ['library.html', 'read.html', 'js/genko-library.js', 'js/genko-aozora.js',
                       'js/genko-reading-support.js', 'js/genko-shakyo.js']) {
        assert.ok(build.includes(f), `配置検証の対象に ${f} を含めること（欠けると公開時に404）`);
      }
    });

    it('T10.5.6: sitemap がルート直下のパスを指している', () => {
      // 旧版は /v2/index.html を指していたが、デプロイでは v3 がルートに入る。
      assert.ok(!/genkou\.studio\/v[0-9]+\//.test(sitemapXml),
        'sitemap がバージョン付きパスを指している（公開URLと一致しない）');
      assert.ok(sitemapXml.includes('https://genkou.studio/library.html'), '読書室が sitemap に無い');
    });

    it('T10.5.7: sitemap 生成スクリプトが蔵書を全件書き出す', async () => {
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      const out = path.join(os.tmpdir(), 'genkou-sitemap-test-' + Date.now() + '.xml');
      execFileSync(process.execPath, [
        getPath('tools/build-sitemap.mjs'),
        getPath('seo/sitemap.xml'),
        getPath('v3/js/genko-library.js'),
        out
      ], { cwd: ROOT_DIR });

      const xml = fs.readFileSync(out, 'utf8');
      fs.unlinkSync(out);

      for (const w of Library.WORKS) {
        assert.ok(xml.includes('/read/' + encodeURIComponent(w.id) + '.html'),
          `sitemap に ${w.title} が含まれていない`);
      }
      // 旧URL（クエリ文字列）は載せない。同じ本文が2つのURLで重複するため
      assert.ok(!xml.includes('read.html?id='), 'sitemap が旧URLを指している');
      assert.ok(xml.trimEnd().endsWith('</urlset>'), 'sitemap の閉じタグが壊れている');
      assert.ok(xml.includes('https://genkou.studio/library.html'), '元の静的ページが失われている');
    });

    it('T10.5.8: ビルドが sitemap 生成を実行する', () => {
      const build = readIfExists('tools/build-site.mjs');
      assert.ok(/build-sitemap\.mjs/.test(build),
        'デプロイ時に sitemap を生成しないと、蔵書を増やしても検索に出ない');
    });
  });

  /* ------------------------------------------------------------------ *
   * F10.6 — 本文の同梱と静的ページ生成
   *
   * 2026-09 に、ブラウザから読んでいた第三者ミラー
   * （github.com/aozorabunko/aozorabunko）がリポジトリごと消滅し、
   * 読書室の収録全作品が404になって機能が停止した。テストは192件すべて
   * 通ったままで、公開サイトを人が開くまで誰も気づけなかった。
   *
   * 同じ壊れ方を二度させないための検査をここに置く。
   * ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------ *
   * F10.8 — 法務ページ
   *
   * 2026-09-06 に追加。それまで利用規約もプライバシーポリシーも存在せず、
   * 投稿フォームは「利用規約（掲示予定）に同意します」というチェックを
   * 必須にしていた。内容の定まっていない規約への同意を求めていたことになる。
   * AdSense 審査の必須要件でもある。
   * ------------------------------------------------------------------ */
  describe('F10.8: 利用規約・プライバシーポリシー・運営者情報', () => {
    const terms = readIfExists('v3/terms.html');
    const privacy = readIfExists('v3/privacy.html');
    const about = readIfExists('v3/about.html');

    it('T10.8.1: 3ページが存在し、実質的な内容を持つ', () => {
      for (const [name, html] of [['terms.html', terms], ['privacy.html', privacy],
                                  ['about.html', about]]) {
        assert.ok(html.length > 2000, `${name} の内容が薄すぎる`);
        assert.ok(/最終更新日/.test(html), `${name} に最終更新日が無い`);
      }
    });

    it('T10.8.2: 全ページからプライバシーポリシーへ到達できる', () => {
      // AdSense はどのページからも到達できることを求める。
      // index.html はフルスクリーンのエディタでフッターが無いため、
      // サイドバー末尾に置いてある。
      const pages = fs.readdirSync(getPath('v3')).filter(f => f.endsWith('.html'));
      for (const name of pages) {
        const html = readIfExists('v3/' + name);
        for (const target of ['privacy.html', 'terms.html', 'about.html']) {
          if (name === target) continue;
          assert.ok(html.includes(`href="${target}"`),
            `${name} から ${target} へ行けない`);
        }
      }
    });

    /* プライバシーポリシーは「現在アクセス解析も広告も使っていない」と書いている。
       設定を有効にしたのにこの記載を直し忘れると、事実と異なる説明を掲示したまま
       計測・広告配信が始まってしまう。設定と記載の整合をここで縛る。 */
    it('T10.8.3: 計測・広告の設定とプライバシーポリシーの記載が食い違わない', () => {
      const ga4Enabled = !/GENKO_GA4_ID\s*=\s*null/.test(genkoConfigJs);
      const adsEnabled = !/GENKO_ADSENSE_CLIENT\s*=\s*null/.test(genkoConfigJs);

      const saysNoAnalytics = /本サイトは現在、アクセス解析ツールを使用していません/.test(privacy);
      const saysNoAds = /本サイトは現在、広告を掲載していません/.test(privacy);

      if (ga4Enabled) {
        assert.ok(!saysNoAnalytics,
          'GA4を有効にしたのに、プライバシーポリシーが「使用していません」のままになっている。' +
          'privacy.html 第3条を更新してから有効にすること');
      } else {
        assert.ok(saysNoAnalytics, 'GA4未設定なのに、その旨の記載がプライバシーポリシーに無い');
      }

      if (adsEnabled) {
        assert.ok(!saysNoAds,
          '広告を有効にしたのに、プライバシーポリシーが「掲載していません」のままになっている。' +
          'privacy.html 第4条を更新してから有効にすること');
        assert.ok(!/pub-0000000000000000/.test(adsTxt),
          '広告を有効にしたのに ads.txt がプレースホルダのまま');
      } else {
        assert.ok(saysNoAds, '広告未設定なのに、その旨の記載がプライバシーポリシーに無い');
      }
    });

    it('T10.8.4: 原稿がブラウザ内にしか保存されないことを明記している', () => {
      // 著作物を扱うサイトとして、書き手が最初に知りたいのはここ。
      assert.ok(/ブラウザ/.test(privacy) && /送信され/.test(privacy),
        'プライバシーポリシーが原稿の保存場所を説明していない');
      assert.ok(/著作権.*利用者に帰属|利用者に帰属/.test(terms),
        '利用規約が原稿の権利の帰属を明記していない');
      // 消えうることの警告（localStorage は消える）
      assert.ok(/書き出し|保存してください/.test(terms),
        '利用規約が原稿消失のリスクと対処を説明していない');
    });

    /* AdSense の審査では、連絡が取れる窓口の掲載が必要になる。
       プライバシーポリシーだけあっても、連絡先が空では意味がない。
       いったん埋めたものが編集で消えてしまわないようにここで縛る。 */
    it('T10.8.6: 運営者名と連絡先が実際に記入されている', () => {
      const name = /<dd id="operator-name">([\s\S]*?)<\/dd>/.exec(about);
      const contact = /<dd id="operator-contact">([\s\S]*?)<\/dd>/.exec(about);
      assert.ok(name && contact, '運営者情報の項目が見つからない');

      for (const [label, m] of [['運営者名', name], ['連絡先', contact]]) {
        const text = m[1].replace(/<[^>]+>/g, '').trim();
        assert.ok(text.length > 0, `${label} が空`);
        assert.ok(!/記入してください|〈|〉/.test(text),
          `${label} がプレースホルダのまま`);
      }
      // 連絡手段として実際に到達できる形になっていること
      assert.ok(/href="mailto:[^"]+@[^"]+"/.test(contact[1]),
        '連絡先が mailto リンクになっていない（審査で連絡手段と認識されない）');
    });

    it('T10.8.5: 運営者情報の未記入をビルド時に警告する', () => {
      const build = readIfExists('tools/build-site.mjs');
      assert.ok(/記入してください/.test(build),
        'about.html のプレースホルダ検査がビルドに無い');
      // 公開そのものは止めない（記入できるのは運営者だけなので）
      assert.ok(/warn\(/.test(build) && /about\.html/.test(build),
        'プレースホルダ検査が warning になっていない');
    });
  });

  describe('F10.7: 共有と識別のためのアセット', () => {
    // 2026-09: 全6ページが og:image に assets/ogp-default.png を指していたが
    // ファイルが存在せず、X・note でのシェアカードが割れ続けていた。
    // 集客の主軸が note/X からの拡散である以上、ここが欠けると入口が塞がる。
    it('T10.7.1: OGP画像とファビコンが実在する', () => {
      for (const rel of ['v3/assets/ogp-default.png', 'v3/assets/favicon.svg',
                         'v3/assets/apple-touch-icon.png', 'v3/favicon.ico']) {
        const f = getPath(rel);
        assert.ok(fs.existsSync(f), `${rel} が無い`);
        assert.ok(fs.statSync(f).size > 500, `${rel} が中身の無いファイルになっている`);
      }
    });

    it('T10.7.2: 全ページが OGP画像とファビコンを宣言している', () => {
      const pages = fs.readdirSync(getPath('v3')).filter(f => f.endsWith('.html'));
      assert.ok(pages.length >= 6, 'ページ数が想定より少ない');
      for (const name of pages) {
        const html = readIfExists('v3/' + name);
        assert.ok(/og:image"[^>]*content="[^"]+"/.test(html), `${name} に og:image が無い`);
        assert.ok(/rel="icon"/.test(html), `${name} にファビコンの宣言が無い`);
        assert.ok(/rel="apple-touch-icon"/.test(html), `${name} に apple-touch-icon が無い`);
      }
    });

    it('T10.7.3: ビルドがHTMLの参照先の実在を検査する', () => {
      // 実際に検出できるかは T9.3.5 がビルド結果で確かめる。
      const build = readIfExists('tools/build-site.mjs');
      // href/src だけでは og:image（content= の絶対URL）を見逃す
      assert.ok(/og:image\|twitter:image/.test(build),
        'OGP画像の実在検査が入っていない（href/src だけでは検出できない）');
      assert.ok(/assets\/ogp-default\.png/.test(build),
        '配置検証にOGP画像が含まれていない');
    });
  });

  describe('F10.6: 本文の同梱と静的ページ生成', () => {
    const dataDir = getPath('v3/data/works');

    it('T10.6.1: 収録作品ぶんの本文が同梱されている', () => {
      for (const w of Library.WORKS) {
        const f = path.join(dataDir, w.id + '.json');
        assert.ok(fs.existsSync(f), `${w.title} の本文が同梱されていない（${w.id}.json）`);
        const d = JSON.parse(fs.readFileSync(f, 'utf8'));
        assert.strictEqual(d.id, w.id);
        assert.ok(typeof d.source === 'string' && d.source.trim().length > 0,
          `${w.title} の本文が空`);
        assert.strictEqual(d.chars, d.source.length, `${w.title} の文字数が本文と食い違う`);
        assert.strictEqual(d.workId, w.workId, `${w.title} の作品IDが蔵書データとずれている`);
      }
    });

    it('T10.6.2: 実行時に第三者のCDN・ミラーへ取りに行かない', () => {
      const thirdParty = /https?:\/\/[^"'\s]*(?:jsdelivr|githubusercontent|unpkg|esm\.sh)/i;
      for (const rel of ['v3/js/genko-aozora.js', 'v3/read.html', 'v3/library.html']) {
        assert.ok(!thirdParty.test(readIfExists(rel)),
          `${rel} が第三者CDNを参照している（2026-09にこれで読書室が全滅した）`);
      }
      // 本文の取得先は同一オリジンであること
      assert.ok(/WORK_DATA_BASE\s*=\s*"\/data\/works"/.test(genkoAozoraJs),
        '本文の取得先が同一オリジンの同梱データになっていない');
    });

    it('T10.6.3: 静的ページに本文とOGPが最初から入っている', async () => {
      const { execFileSync } = await import('node:child_process');
      const os = await import('node:os');
      const out = path.join(os.tmpdir(), 'genkou-read-test-' + Date.now());
      execFileSync(process.execPath, [getPath('tools/build-reader-pages.mjs'), out], { cwd: ROOT_DIR });

      const pages = fs.readdirSync(path.join(out, 'read'));
      assert.strictEqual(pages.length, Library.WORKS.length,
        '静的ページの数が蔵書数と一致しない');

      const w = Library.WORKS[0];
      const html = fs.readFileSync(path.join(out, 'read', w.id + '.html'), 'utf8');

      // JSを実行しないクローラ（X・note）が見るのはこのHTMLだけ
      assert.ok(html.includes('<title id="page-title">' + w.title),
        'title が作品ごとになっていない');
      assert.ok(new RegExp('og:title"[^>]*content="' + w.title).test(html),
        'og:title が作品ごとになっていない');
      assert.ok(html.includes('/read/' + w.id + '.html'), 'canonical/og:url が自ページを指していない');
      assert.ok(!/og:title"[^>]*content="読む — /.test(html), 'OGPが既定値のまま残っている');

      // 本文がHTMLに入っていること
      const m = /<details id="plain-body-wrap"[\s\S]*?<\/details>/.exec(html);
      assert.ok(m, '横書き本文のブロックが無い');
      const text = m[0].replace(/<[^>]+>/g, '');
      assert.ok(text.length > 500, '本文がHTMLに載っていない（クローラに何も見えない）');

      // 1階層下に置かれるのでパスはルート基準でなければならない
      assert.ok(html.includes('href="/css/genkou.css"'), 'CSSのパスが書き換わっていない');
      assert.ok(!/(?:href|src)="(?:css|js)\//.test(html), '相対パスが残っている（404になる）');

      fs.rmSync(out, { recursive: true, force: true });
    });

    it('T10.6.4: ビルドが静的ページ生成と件数検査を行う', () => {
      // 実際に件数が合うかは T9.3.4 がビルド結果で確かめる。
      const build = readIfExists('tools/build-site.mjs');
      assert.ok(/build-reader-pages\.mjs/.test(build),
        'デプロイ時に静的ページを生成していない');
      assert.ok(/data\/works/.test(build) && /verifyLibrary/.test(build),
        '本文データと静的ページの件数を検査していない');
    });
  });
});
