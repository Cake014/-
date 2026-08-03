/* js/genko-engine.js
   作品閲覧ページ（works.html / work.html）専用の縦書き組版エンジン。

   index.html の禁則処理エンジン（JIS X 4051準拠・parseSource/buildLine/layout/gridInnerHtml）を
   "手を加えない" という要件を守るため、index.htmlは一切変更・import せず、
   同じロジックをこのファイルへ移植（コピー）している。アルゴリズム部分（文字クラス定義、
   parseSource、packLine、buildLine、layout、gridInnerHtml の中身）は index.html 内の実装と
   一字一句同一になるよう転記した。挙動を変えないよう、index.html 側を今後変更した場合は
   このファイルにも同じ変更を手動で反映すること（意図的に共有モジュール化していない）。

   index.html との唯一の設計上の違いは、EditorState という単一のグローバル状態（1つの本文だけを
   前提とする）に依存させず、parseSource() がその場で { paras, rubyRuns } を返す純粋関数になっている点。
   これは作品閲覧側で「梗概・章ごとの本文」など複数のテキストを独立に組版する必要があるため。
*/

const S = s => new Set(Array.from(s));

export const OPEN_BRACKET  = S("（〔［｛〈《「『【〘〖〝‘“｟«([{");
export const CLOSE_BRACKET = S("）〕］｝〉》」』】〙〗〟’”｠»)]}");
const KUTEN         = S("。．");
const TOUTEN        = S("、，");
const KUTOUTEN      = S("。．、，");
const NAKATEN       = S("・：；:;");
const KUGIRI        = S("？！‼⁇⁈⁉?!");
const SMALL_KANA    = S("ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ");
const ITERATION     = S("ーゝゞヽヾ々〻ｰ");
const HYPHENS       = S("‐–〜～゠");
const NO_SPLIT      = S("—―…‥");

const LINE_START_PROHIBITED = new Set([
  ...CLOSE_BRACKET, ...KUTOUTEN, ...NAKATEN, ...KUGIRI,
  ...SMALL_KANA, ...ITERATION, ...HYPHENS, ...NO_SPLIT
]);
const LINE_END_PROHIBITED = OPEN_BRACKET;
const OIKOMI_OVERLAY = KUTOUTEN;
const OIKOMI_SHIFT   = CLOSE_BRACKET;

const isKanji = c => /[一-鿿々〆〇ヶヵ]/.test(c);
const isKatakana = c => /[ァ-ヺー]/.test(c);

export function defaultOpt(overrides){
  return Object.assign({
    charsPerLine: 20, linesPerPage: 20, cell: 26, gut: 10,
    hanshin: true, autoIndent: true, oikomi: true, oikomiAlways: false,
    burasage: false, tcy: true, showRuby: true, debug: false
  }, overrides || {});
}

function mkCell(ch, src, ex){
  return Object.assign({ch, src, rubyId:null, grp:null, tcy:false, bouten:false, virtual:false}, ex);
}

/** src（青空文庫記法の本文）を解析し、{paras, rubyRuns} を返す純粋関数。 */
export function parseSource(src, opt){
  const rubyRuns = new Map();
  let rubyCounter = 0;
  let wordCounter = 0;
  const paras = [];
  const lines = (src || "").split("\n");
  let pos = 0;

  for (const line of lines){
    const cells = [];
    let markIdx = -1;
    let i = 0;

    while (i < line.length){
      const src0 = pos + i;
      const c = line[i];

      if (line.startsWith("《《", i)){
        const close = line.indexOf("》》", i + 2);
        if (close > -1){
          const body = line.slice(i + 2, close);
          for (let k = 0; k < body.length; k++)
            cells.push(mkCell(body[k], src0 + 2 + k, {bouten:true}));
          i = close + 2; continue;
        }
      }

      if (c === "《"){
        const close = line.indexOf("》", i + 1);
        if (close > -1 && cells.length){
          const rt = line.slice(i + 1, close);
          let s;
          if (markIdx >= 0){ s = markIdx; markIdx = -1; }
          else {
            s = cells.length;
            const last = cells[cells.length - 1].ch;
            const test = isKanji(last) ? isKanji : (isKatakana(last) ? isKatakana : null);
            if (test){ while (s > 0 && test(cells[s-1].ch)) s--; }
            else s = cells.length - 1;
          }
          if (s < cells.length && rt.length){
            const id = ++rubyCounter;
            rubyRuns.set(id, {text: rt, len: cells.length - s});
            for (let k = s; k < cells.length; k++){ cells[k].rubyId = id; cells[k].grp = "r" + id; }
          }
          i = close + 1; continue;
        }
      }

      if (c === "｜" || c === "|"){ markIdx = cells.length; i++; continue; }

      if (opt.tcy && /[0-9A-Za-z]/.test(c)){
        let j = i;
        while (j < line.length && /[0-9A-Za-z]/.test(line[j])) j++;
        const word = line.slice(i, j);
        const chunks = [];
        for (let k = 0; k < word.length; k += 2) chunks.push(word.slice(k, k + 2));
        if (line[j] === " " && chunks[chunks.length - 1].length === 1){
          chunks[chunks.length - 1] += " "; j++;
        }
        const gid = "w" + (++wordCounter);
        chunks.forEach((ch, k) => cells.push(mkCell(ch, src0 + k * 2,
          {tcy:true, grp: chunks.length > 1 ? gid : null})));
        i = j; continue;
      }

      cells.push(mkCell(c, src0, {}));
      i++;
    }

    if (opt.autoIndent && cells.length){
      const f = cells[0].ch;
      if (f !== "　" && !OPEN_BRACKET.has(f))
        cells.unshift(mkCell("　", pos, {virtual:true}));
    }

    paras.push({cells, srcStart: pos, srcEnd: pos + line.length});
    pos += line.length + 1;
  }
  return {paras, rubyRuns};
}

function packLine(cells, start, N, opt){
  const slots = []; let i = start;
  while (i < cells.length && slots.length < N){
    const a = cells[i], b = cells[i+1];
    if (opt.oikomiAlways && b && KUTOUTEN.has(a.ch) && CLOSE_BRACKET.has(b.ch)){
      slots.push({cells:[a,b], merged:"overlay", note:"追い込み"}); i += 2;
    } else {
      slots.push({cells:[a]}); i++;
    }
  }
  return {slots, end:i};
}

function buildLine(cells, start, N, opt){
  let {slots, end} = packLine(cells, start, N, opt);
  let hang = null;
  const notes = new Set();

  for (let guard = 0; guard < 80 && end < cells.length; guard++){
    const next = cells[end];
    const lastSlot = slots[slots.length - 1];
    if (!lastSlot) break;
    const lastCell = lastSlot.cells[lastSlot.cells.length - 1];
    let acted = false;

    if (next.grp && lastCell.grp === next.grp){
      let k = slots.length - 1;
      while (k > 0 && slots[k-1].cells[slots[k-1].cells.length - 1].grp === next.grp) k--;
      if (k > 0){
        while (slots.length > k){ end -= slots[slots.length-1].cells.length; slots.pop(); }
        notes.add(next.grp[0] === "r" ? "ルビ分断回避" : "欧文分断回避");
        acted = true;
      }
    }
    else if (NO_SPLIT.has(next.ch) && lastCell.ch === next.ch && slots.length > 1){
      end -= lastSlot.cells.length; slots.pop();
      notes.add("分離禁止"); acted = true;
    }
    else if (LINE_END_PROHIBITED.has(lastCell.ch) && slots.length > 1){
      end -= lastSlot.cells.length; slots.pop();
      lastSlot.note = null;
      notes.add("行末禁則"); acted = true;
    }
    else if (LINE_START_PROHIBITED.has(next.ch)){
      const free = opt.oikomi && CLOSE_BRACKET.has(next.ch) && lastSlot.cells.length === 1;
      const mode = !free ? null
                 : OIKOMI_OVERLAY.has(lastCell.ch) ? "overlay"
                 : OIKOMI_SHIFT.has(lastCell.ch)   ? "shift" : null;
      const nextNext = cells[end + 1];
      const canHang = opt.burasage && KUTOUTEN.has(next.ch) && !hang
        && !(nextNext && LINE_START_PROHIBITED.has(nextNext.ch));

      if (mode){
        lastSlot.cells.push(next); lastSlot.merged = mode; lastSlot.note = "追い込み";
        end++; notes.add("追い込み"); acted = true;
      } else if (canHang){
        hang = next; end++; notes.add("ぶら下げ"); acted = true;
      } else if (slots.length > 1){
        end -= lastSlot.cells.length; slots.pop();
        if (slots.length) slots[slots.length-1].note = "追い出し";
        notes.add("追い出し"); acted = true;
      }
    }
    if (!acted) break;
  }
  return {slots, end, hang, notes:[...notes]};
}

/** paras（段落配列）→ cols（列＝行データの配列）。禁則処理込み。 */
export function layout(paras, opt){
  const cols = [];
  for (let p = 0; p < paras.length; p++){
    const cells = paras[p].cells;
    if (!cells.length){ cols.push({slots:[], hang:null, notes:[], para:p, srcEnd:paras[p].srcEnd}); continue; }
    let i = 0;
    while (i < cells.length){
      const r = buildLine(cells, i, opt.charsPerLine, opt);
      if (r.end <= i) r.end = i + 1;
      cols.push({slots:r.slots, hang:r.hang, notes:r.notes, para:p,
                 srcEnd: (r.end >= cells.length ? paras[p].srcEnd : null)});
      i = r.end;
    }
  }
  return cols;
}

export function esc(s){ return String(s).replace(/[&<>]/g, m => ({"&":"&amp;","<":"&lt;",">":"&gt;"}[m])); }

export function hanshinOn(opt){ return opt.hanshin && opt.linesPerPage % 2 === 0 && opt.linesPerPage >= 8; }

/** 版面メトリクス（原稿用紙の寸法）。index.html の metrics() と同一の式。 */
export function metrics(opt){
  const cell = opt.cell, gut = opt.gut, pitch = cell + gut;
  const gw = hanshinOn(opt) ? Math.round(cell * 1.5) : 0;
  const gridW = opt.linesPerPage * pitch + gw;
  const gridH = opt.charsPerLine * cell;
  const fp = Math.round(cell * 0.55);
  const frameW = gridW + fp * 2, frameH = gridH + fp * 2;
  const mx = Math.round(cell * 1.1);
  const mtop = Math.round(cell * 1.8), mbot = Math.round(cell * 1.4);
  return {cell, gut, pitch, gw, gridW, gridH, fp, frameW, frameH, mx, mtop, mbot,
          half: opt.linesPerPage / 2,
          sheetW: frameW + mx * 2, sheetH: frameH + mtop + mbot};
}

/** cols・rubyRunsから版心・文字・ルビ・傍点のHTMLを組み立てる。index.html の gridInnerHtml と同一ロジック。 */
export function gridInnerHtml(cols, rubyRuns, opt, G){
  const cell = opt.cell, gut = opt.gut, N = opt.charsPerLine;
  const colRight   = ci => G.gut + ci * G.pitch + (G.gw && ci >= G.half ? G.gw : 0);
  const stripRight = ci => ci * G.pitch + (G.gw && ci >= G.half ? G.gw : 0);
  let h = "";

  if (G.gw){
    const gy = Math.round(cell * 0.62), gyH = Math.round(cell * 0.72);
    h += '<div class="hanshin" style="right:' + (G.half * G.pitch) + 'px;width:' + G.gw +
         'px;height:' + G.gridH + 'px">' +
         '<div class="gyobi" style="top:' + Math.round(G.gridH * 0.20) + 'px;width:' + gy +
           'px;height:' + gyH + 'px"></div>' +
         '<div class="gbar" style="top:' + Math.round(G.gridH * 0.78) + 'px;width:' + gy +
           'px;height:' + Math.round(cell * 0.22) + 'px"></div></div>';
  }

  for (let ci = 0; ci < opt.linesPerPage; ci++){
    const right = colRight(ci), sright = stripRight(ci);
    h += '<div class="col" style="right:' + right + 'px;width:' + cell +
         'px;height:' + (N * cell) + 'px"></div>';
    const col = cols[ci]; if (!col) continue;

    let row = 0;
    for (const slot of col.slots){
      const top = row * cell;
      const c0 = slot.cells[0];
      if (slot.merged && slot.cells.length === 2){
        const upper = slot.merged === "shift" ? top - cell / 2 : top;
        h += '<div class="cel mergeA" style="right:' + right + 'px;top:' + upper + 'px">' +
             esc(slot.cells[0].ch) + '</div>' +
             '<div class="cel mergeB" style="right:' + right + 'px;top:' + top + 'px">' +
             esc(slot.cells[1].ch) + '</div>';
      } else {
        h += '<div class="cel' + (c0.tcy ? " tcy" : "") + '" style="right:' + right +
             'px;top:' + top + 'px">' + esc(c0.ch) + '</div>';
      }
      if (opt.debug && slot.note){
        const kind = slot.note === "追い込み" ? "oikomi" : "oidashi";
        h += '<div class="mark ' + kind + '" style="right:' + right + 'px;top:' + top +
             'px;width:' + cell + 'px;height:' + cell + 'px"></div>';
      }
      row++;
    }

    if (col.hang){
      h += '<div class="cel hang" style="right:' + right + 'px;top:' + (N * cell) + 'px">' +
           esc(col.hang.ch) + '</div>';
      if (opt.debug)
        h += '<div class="mark burasage" style="right:' + right + 'px;top:' + (N * cell) +
             'px;width:' + cell + 'px;height:' + cell + 'px"></div>';
    }

    if (opt.showRuby){
      let r = 0, runStart = -1, runId = null;
      const flush = endRow => {
        if (runId == null) return;
        const info = rubyRuns.get(runId);
        if (info && info.text.length){
          const n    = info.text.length;
          const len  = endRow - runStart;
          const fs0  = Math.max(5, Math.min(gut * 0.96, cell * 0.5));
          let   top  = runStart * cell, hgt = len * cell, fs = fs0;
          const need = fs0 * n;
          if (need > hgt){
            const over = Math.min(need - hgt, cell * 2);
            top -= over / 2; hgt += over;
            if (need > hgt) fs = hgt / n;
          }
          top = Math.max(0, Math.min(top, opt.charsPerLine * cell - hgt));
          const step = hgt / n, left = (gut - fs) / 2;
          let body = "";
          info.text.split("").forEach((ch, k) => {
            const t = k * step + (step - fs) / 2;
            body += '<span style="top:' + t.toFixed(2) + 'px;left:' + left.toFixed(2) +
                    'px;width:' + fs.toFixed(2) + 'px;height:' + fs.toFixed(2) +
                    'px;font-size:' + fs.toFixed(2) + 'px;line-height:' + fs.toFixed(2) +
                    'px">' + esc(ch) + '</span>';
          });
          h += '<div class="rubystrip" style="right:' + sright + 'px;top:' + top.toFixed(2) +
               'px;width:' + gut + 'px;height:' + hgt.toFixed(2) + 'px">' + body + '</div>';
        }
        runId = null; runStart = -1;
      };
      for (const slot of col.slots){
        const id = slot.cells[0].rubyId;
        if (id !== runId){ flush(r); if (id != null){ runId = id; runStart = r; } }
        if (slot.cells.some(x => x.bouten)){
          const d = Math.max(2, Math.round(cell * 0.16));
          h += '<div class="bouten" style="right:' + sright + 'px;top:' + (r * cell) +
               'px;width:' + gut + 'px;height:' + cell + 'px">' +
               '<i style="width:' + d + 'px;height:' + d + 'px"></i></div>';
        }
        r++;
      }
      flush(r);
    }
  }
  return h;
}

/** cols を linesPerPage 単位でページ分割する。index.html の relayout() 内のロジックと同一。 */
export function paginate(cols, linesPerPage){
  const pages = [];
  for (let i = 0; i < cols.length; i += linesPerPage)
    pages.push(cols.slice(i, i + linesPerPage));
  if (!pages.length) pages.push([]);
  return pages;
}

/** 本文を「# 見出し」で始まる行を章区切りとして分割する。見出しがなければ単一章として扱う。 */
export function splitChapters(body){
  const lines = (body || "").split("\n");
  const chapters = [];
  let current = { title: "", lines: [] };
  let hasHeading = false;
  for (const line of lines){
    const m = /^#\s+(.+)$/.exec(line);
    if (m){
      hasHeading = true;
      if (current.lines.length || current.title) chapters.push(current);
      current = { title: m[1].trim(), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  chapters.push(current);
  if (!hasHeading) return [{ title: "", lines: (body || "").split("\n") }];
  return chapters.filter(c => c.title || c.lines.some(l => l.length));
}
