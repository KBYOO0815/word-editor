/**
 * .docx → 에디터(ProseMirror JSON) 변환기
 * 지원: 단락/제목/스타일, 글꼴·크기·색·형광펜·음영, 굵게/기울임/밑줄/취소선/위·아래 첨자,
 *       정렬·간격·들여쓰기, 글머리 기호/번호 목록(중첩), 표(병합·음영), 그림, 하이퍼링크,
 *       탭/줄바꿈/페이지 나누기, 용지 크기·방향·여백, 머리글/바닥글 텍스트, 문서 속성
 */
import JSZip from 'jszip';
import type { JSONContent } from '@tiptap/core';
import {
  type LoadedDocument,
  type PageSettings,
  type DocDefaults,
  defaultPage,
  defaultDocDefaults,
  defaultProps,
  HIGHLIGHT_COLORS,
} from '../docModel';

const TWIP_TO_MM = 25.4 / 1440;
const TWIP_TO_PT = 1 / 20;
const EMU_TO_PX = 1 / 9525;

type El = Element;

/* ---------------- XML 도우미 ---------------- */
const kids = (el: El | null | undefined, name?: string): El[] => {
  if (!el) return [];
  const out: El[] = [];
  for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
  return out;
};
const kid = (el: El | null | undefined, name: string): El | null => kids(el, name)[0] || null;
const attr = (el: El | null | undefined, name: string): string | null => {
  if (!el) return null;
  for (const p of ['w:', 'r:', '', 'a:', 'wp:', 'v:', 'o:', 'm:', 'mc:']) {
    const v = el.getAttribute(p + name);
    if (v != null) return v;
  }
  for (let i = 0; i < el.attributes.length; i++) if (el.attributes[i].localName === name) return el.attributes[i].value;
  return null;
};
const descendants = (el: El, name: string): El[] => Array.from(el.getElementsByTagName('*')).filter((e) => e.localName === name);
const onOff = (el: El | null): boolean | null => {
  if (!el) return null;
  const v = attr(el, 'val');
  return v == null || !['0', 'false', 'off', 'none'].includes(v);
};
const parseXml = (text: string) => new DOMParser().parseFromString(text, 'application/xml');

/* ---------------- 서식 모델 ---------------- */
interface RunProps {
  bold?: boolean | null;
  italic?: boolean | null;
  underline?: boolean | null;
  strike?: boolean | null;
  vert?: 'sub' | 'sup' | null;
  color?: string | null;
  highlight?: string | null;
  shade?: string | null;
  size?: number | null; // pt
  font?: string | null;
  fontEA?: string | null;
  caps?: boolean | null;
}
interface ParaProps {
  align?: string | null;
  lineHeight?: number | null;
  spaceBefore?: number | null;
  spaceAfter?: number | null;
  indentLeft?: number | null;
  indentRight?: number | null;
  firstLine?: number | null;
  numId?: string | null;
  ilvl?: number | null;
  pageBreakBefore?: boolean | null;
  styleId?: string | null;
}
interface StyleDef {
  id: string;
  name: string;
  type: string;
  basedOn: string | null;
  rPr: RunProps;
  pPr: ParaProps;
}

const merge = <T extends object>(...objs: (T | undefined | null)[]): T => {
  const r: any = {};
  for (const o of objs) if (o) for (const [k, v] of Object.entries(o)) if (v != null) r[k] = v;
  return r;
};

class Ctx {
  zip!: JSZip;
  styles = new Map<string, StyleDef>();
  defaultParaStyle: string | null = null;
  numbering = new Map<string, Map<number, { fmt: string; start: number; indent: number }>>();
  rels = new Map<string, { target: string; external: boolean }>();
  themeMinor = 'Calibri';
  themeMajor = 'Calibri Light';
  themeMinorEA = '';
  images = new Map<string, string>(); // path → data URL
  warnings = new Set<string>();
  defaults!: DocDefaults;
}

function resolveTheme(ctx: Ctx, name: string | null, isEA = false): string | null {
  if (!name) return null;
  if (name.startsWith('major')) return ctx.themeMajor;
  if (name.startsWith('minor')) return isEA && ctx.themeMinorEA ? ctx.themeMinorEA : ctx.themeMinor;
  return null;
}

function readRPr(ctx: Ctx, rPr: El | null): RunProps {
  if (!rPr) return {};
  const p: RunProps = {};
  p.bold = onOff(kid(rPr, 'b'));
  p.italic = onOff(kid(rPr, 'i'));
  const u = kid(rPr, 'u');
  if (u) p.underline = (attr(u, 'val') || 'single') !== 'none';
  const s = onOff(kid(rPr, 'strike'));
  const ds = onOff(kid(rPr, 'dstrike'));
  if (s != null || ds != null) p.strike = !!(s || ds);
  const va = attr(kid(rPr, 'vertAlign'), 'val');
  if (va) p.vert = va === 'subscript' ? 'sub' : va === 'superscript' ? 'sup' : null;
  const color = attr(kid(rPr, 'color'), 'val');
  if (color && color !== 'auto') p.color = '#' + color.toUpperCase();
  const hl = attr(kid(rPr, 'highlight'), 'val');
  if (hl && hl !== 'none') p.highlight = HIGHLIGHT_COLORS[hl] || null;
  const shd = kid(rPr, 'shd');
  const fill = attr(shd, 'fill');
  if (fill && fill !== 'auto' && fill.toUpperCase() !== 'FFFFFF') p.shade = '#' + fill.toUpperCase();
  const sz = attr(kid(rPr, 'sz'), 'val');
  if (sz) p.size = Number(sz) / 2;
  const rf = kid(rPr, 'rFonts');
  if (rf) {
    p.font = attr(rf, 'ascii') || attr(rf, 'hAnsi') || resolveTheme(ctx, attr(rf, 'asciiTheme') || attr(rf, 'hAnsiTheme'));
    p.fontEA = attr(rf, 'eastAsia') || resolveTheme(ctx, attr(rf, 'eastAsiaTheme'), true);
  }
  p.caps = onOff(kid(rPr, 'caps'));
  return p;
}

function readPPr(pPr: El | null): ParaProps {
  if (!pPr) return {};
  const p: ParaProps = {};
  p.styleId = attr(kid(pPr, 'pStyle'), 'val');
  const jc = attr(kid(pPr, 'jc'), 'val');
  if (jc)
    p.align = ({ left: 'left', start: 'left', center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' } as any)[jc] || null;
  const sp = kid(pPr, 'spacing');
  if (sp) {
    const before = attr(sp, 'before');
    const after = attr(sp, 'after');
    if (before != null) p.spaceBefore = Number(before) * TWIP_TO_PT;
    if (after != null) p.spaceAfter = Number(after) * TWIP_TO_PT;
    if (attr(sp, 'beforeAutospacing') === '1') p.spaceBefore = 14;
    if (attr(sp, 'afterAutospacing') === '1') p.spaceAfter = 14;
    const line = attr(sp, 'line');
    const rule = attr(sp, 'lineRule') || 'auto';
    if (line != null) {
      if (rule === 'auto') p.lineHeight = Math.round((Number(line) / 240) * 100) / 100;
      else p.lineHeight = Math.max(1, Math.round((Number(line) / 20 / 12) * 100) / 100); // 고정 값은 근사치
    }
  }
  const ind = kid(pPr, 'ind');
  if (ind) {
    const left = attr(ind, 'left') ?? attr(ind, 'start');
    const right = attr(ind, 'right') ?? attr(ind, 'end');
    if (left != null) p.indentLeft = Number(left) * TWIP_TO_PT;
    if (right != null) p.indentRight = Number(right) * TWIP_TO_PT;
    const fl = attr(ind, 'firstLine');
    const hg = attr(ind, 'hanging');
    if (fl != null) p.firstLine = Number(fl) * TWIP_TO_PT;
    if (hg != null) p.firstLine = -Number(hg) * TWIP_TO_PT;
  }
  const numPr = kid(pPr, 'numPr');
  if (numPr) {
    p.numId = attr(kid(numPr, 'numId'), 'val');
    const il = attr(kid(numPr, 'ilvl'), 'val');
    p.ilvl = il != null ? Number(il) : 0;
  }
  p.pageBreakBefore = onOff(kid(pPr, 'pageBreakBefore'));
  return p;
}

function styleChain(ctx: Ctx, id: string | null | undefined): StyleDef[] {
  const chain: StyleDef[] = [];
  const seen = new Set<string>();
  let cur = id ? ctx.styles.get(id) : undefined;
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.basedOn ? ctx.styles.get(cur.basedOn) : undefined;
  }
  return chain;
}

/** 단락 스타일 → 에디터 블록 종류 */
function classifyStyle(ctx: Ctx, styleId: string | null): { kind: 'heading' | 'p' | 'title' | 'subtitle' | 'quote' | 'code'; level?: number } {
  for (const s of styleChain(ctx, styleId).reverse()) {
    const n = s.name.toLowerCase().replace(/\s+/g, ' ');
    const m = n.match(/^heading ([1-9])$/) || s.id.match(/^Heading([1-9])$/);
    if (m) return { kind: 'heading', level: Math.min(6, Number(m[1])) };
    if (n === 'title') return { kind: 'title' };
    if (n === 'subtitle') return { kind: 'subtitle' };
    if (n === 'quote' || n === 'intense quote') return { kind: 'quote' };
    if (n === 'html preformatted' || n === 'code') return { kind: 'code' };
  }
  return { kind: 'p' };
}

/* ---------------- 본문 변환 ---------------- */

function runMarks(rp: RunProps, text: string): JSONContent['marks'] {
  const marks: NonNullable<JSONContent['marks']> = [];
  if (rp.bold) marks.push({ type: 'bold' });
  if (rp.italic) marks.push({ type: 'italic' });
  if (rp.underline) marks.push({ type: 'underline' });
  if (rp.strike) marks.push({ type: 'strike' });
  if (rp.vert === 'sub') marks.push({ type: 'subscript' });
  if (rp.vert === 'sup') marks.push({ type: 'superscript' });
  if (rp.highlight) marks.push({ type: 'highlight', attrs: { color: rp.highlight } });
  const ts: Record<string, string> = {};
  if (rp.color) ts.color = rp.color;
  if (rp.size) ts.fontSize = `${rp.size}pt`;
  const hasEA = /[ᄀ-ᇿ㄰-㆏가-힯぀-ヿ一-鿿]/.test(text);
  const font = hasEA && rp.fontEA ? rp.fontEA : rp.font || rp.fontEA;
  if (font) ts.fontFamily = font;
  if (rp.shade && !rp.highlight) ts.backgroundColor = rp.shade;
  if (Object.keys(ts).length) marks.push({ type: 'textStyle', attrs: ts });
  return marks.length ? marks : undefined;
}

type Inline = JSONContent | { type: '__pagebreak' };

class BodyConverter {
  constructor(private ctx: Ctx) {}

  /** 단락 내부(인라인) 요소 수집 */
  async inlines(el: El, baseRp: RunProps, link: string | null, out: Inline[]) {
    for (const c of kids(el)) {
      switch (c.localName) {
        case 'r':
          await this.run(c, baseRp, link, out);
          break;
        case 'hyperlink': {
          const rid = attr(c, 'id');
          let href = rid ? this.ctx.rels.get(rid)?.target || null : null;
          const anchor = attr(c, 'anchor');
          if (!href && anchor) href = '#' + anchor;
          await this.inlines(c, baseRp, href, out);
          break;
        }
        case 'ins':
        case 'smartTag':
        case 'fldSimple':
        case 'customXml':
        case 'dir':
        case 'bdo':
          await this.inlines(c, baseRp, link, out);
          break;
        case 'sdt':
          await this.inlines(kid(c, 'sdtContent')!, baseRp, link, out);
          break;
        case 'oMath':
        case 'oMathPara':
          this.ctx.warnings.add('수식은 텍스트로만 표시됩니다.');
          out.push({ type: 'text', text: c.textContent || '' });
          break;
        default:
          break; // del, bookmark, proofErr, commentRange 등 무시
      }
    }
  }

  fieldDepth = 0; // 복합 필드: instrText ~ separate 구간은 건너뜀
  inFieldCode = false;

  async run(r: El, baseRp: RunProps, link: string | null, out: Inline[]) {
    const rPr = kid(r, 'rPr');
    const rStyle = attr(kid(rPr, 'rStyle'), 'val');
    const styleRp = merge<RunProps>(...styleChain(this.ctx, rStyle).filter((s) => s.id !== 'Hyperlink').map((s) => s.rPr));
    const rp = merge<RunProps>(baseRp, styleRp, readRPr(this.ctx, rPr));
    const push = (text: string) => {
      if (!text || this.inFieldCode) return;
      if (rp.caps) text = text.toUpperCase();
      let marks = runMarks(rp, text) || [];
      if (link) marks = [...marks, { type: 'link', attrs: { href: link } }];
      out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
    };
    for (const c of kids(r)) {
      switch (c.localName) {
        case 't':
          push(c.textContent || '');
          break;
        case 'tab':
          push('\t');
          break;
        case 'noBreakHyphen':
          push('‑');
          break;
        case 'softHyphen':
          break;
        case 'sym': {
          const ch = attr(c, 'char');
          if (ch) {
            let code = parseInt(ch, 16);
            if (code >= 0xf000) code -= 0xf000;
            push(String.fromCharCode(code));
          }
          break;
        }
        case 'br':
        case 'cr':
          if (attr(c, 'type') === 'page') out.push({ type: '__pagebreak' });
          else if (!this.inFieldCode) out.push({ type: 'hardBreak' });
          break;
        case 'fldChar': {
          const t = attr(c, 'fldCharType');
          if (t === 'begin') this.inFieldCode = true;
          else if (t === 'separate' || t === 'end') this.inFieldCode = false;
          break;
        }
        case 'drawing':
        case 'pict':
        case 'object':
        case 'AlternateContent': {
          const img = await this.image(c);
          if (img) out.push(img);
          // 텍스트 상자 내용은 단순 텍스트로 끌어옴
          else {
            const txbx = descendants(c, 'txbxContent')[0];
            if (txbx) {
              this.ctx.warnings.add('텍스트 상자는 일반 텍스트로 변환되었습니다.');
              for (const p of kids(txbx, 'p')) {
                await this.inlines(p, rp, link, out);
                out.push({ type: 'hardBreak' });
              }
            }
          }
          break;
        }
        default:
          break;
      }
    }
  }

  async image(el: El): Promise<JSONContent | null> {
    const blip = descendants(el, 'blip')[0];
    const vimg = descendants(el, 'imagedata')[0];
    const rid = blip ? attr(blip, 'embed') : vimg ? attr(vimg, 'id') : null;
    if (!rid) return null;
    const rel = this.ctx.rels.get(rid);
    if (!rel || rel.external) return null;
    const path = rel.target.startsWith('/') ? rel.target.slice(1) : 'word/' + rel.target.replace(/^\.\//, '');
    const src = await loadImage(this.ctx, normalizePath(path));
    if (!src) {
      this.ctx.warnings.add('일부 그림(EMF/WMF 등)은 표시할 수 없어 생략되었습니다.');
      return null;
    }
    const ext = descendants(el, 'extent')[0];
    let width: number | null = null;
    let height: number | null = null;
    if (ext) {
      width = Math.round(Number(attr(ext, 'cx')) * EMU_TO_PX);
      height = Math.round(Number(attr(ext, 'cy')) * EMU_TO_PX);
    } else {
      const shape = descendants(el, 'shape')[0];
      const style = shape?.getAttribute('style') || '';
      const w = style.match(/width:([\d.]+)pt/);
      const h = style.match(/height:([\d.]+)pt/);
      if (w && h) {
        width = Math.round((Number(w[1]) * 96) / 72);
        height = Math.round((Number(h[1]) * 96) / 72);
      }
    }
    const docPr = descendants(el, 'docPr')[0];
    return { type: 'image', attrs: { src, width, height, alt: attr(docPr, 'descr') || null } };
  }

  async paragraph(p: El): Promise<JSONContent[]> {
    const ctx = this.ctx;
    const pPr = kid(p, 'pPr');
    const direct = readPPr(pPr);
    const styleId = direct.styleId || ctx.defaultParaStyle;
    const chain = styleChain(ctx, styleId);
    const cls = classifyStyle(ctx, styleId);
    const isNormal = !direct.styleId || direct.styleId === ctx.defaultParaStyle;
    const stylePPr = merge<ParaProps>(...chain.map((s) => s.pPr));
    const pp = merge<ParaProps>(stylePPr, direct);
    // 제목/표준 스타일의 글자 서식은 에디터 CSS가 담당. 그 밖의 사용자 스타일은 run에 반영
    const baseRp: RunProps = cls.kind === 'p' && !isNormal ? merge<RunProps>(...chain.filter((s) => s.id !== ctx.defaultParaStyle).map((s) => s.rPr)) : {};

    const items: Inline[] = [];
    await this.inlines(p, baseRp, null, items);

    const attrs: Record<string, any> = {};
    if (pp.align && pp.align !== 'left') attrs.textAlign = pp.align;
    const d = ctx.defaults;
    // 스타일 기본값과 다른 것만 직접 서식으로 보관
    if (direct.lineHeight != null && direct.lineHeight !== d.lineHeight) attrs.lineHeight = direct.lineHeight;
    else if (cls.kind === 'p' && !isNormal && stylePPr.lineHeight != null && stylePPr.lineHeight !== d.lineHeight) attrs.lineHeight = stylePPr.lineHeight;
    if (cls.kind === 'p' || direct.spaceBefore != null) if (pp.spaceBefore != null && pp.spaceBefore !== d.spaceBefore) attrs.spaceBefore = pp.spaceBefore;
    if (cls.kind === 'p' || direct.spaceAfter != null) if (pp.spaceAfter != null && pp.spaceAfter !== d.spaceAfter) attrs.spaceAfter = pp.spaceAfter;
    const isList = !!(pp.numId && pp.numId !== '0');
    if (!isList) {
      if (pp.indentLeft) attrs.indentLeft = pp.indentLeft;
      if (pp.firstLine) attrs.firstLine = pp.firstLine;
    }
    if (pp.indentRight) attrs.indentRight = pp.indentRight;

    // 페이지 나누기로 단락 분할
    const blocks: JSONContent[] = [];
    if (pp.pageBreakBefore) blocks.push({ type: 'pageBreak' });
    let cur: JSONContent[] = [];
    const makeBlock = (content: JSONContent[]): JSONContent => {
      const content2 = mergeTextNodes(content);
      const c = content2.length ? { content: content2 } : {};
      switch (cls.kind) {
        case 'heading':
          return { type: 'heading', attrs: { ...attrs, level: cls.level }, ...c };
        case 'title':
          return { type: 'paragraph', attrs: { ...attrs, pStyle: 'Title' }, ...c };
        case 'subtitle':
          return { type: 'paragraph', attrs: { ...attrs, pStyle: 'Subtitle' }, ...c };
        case 'quote':
          return { type: 'paragraph', attrs: { ...attrs, pStyle: 'Quote' }, ...c };
        default:
          return { type: 'paragraph', attrs, ...c };
      }
    };
    let sawBreak = false;
    for (const it of items) {
      if (it.type === '__pagebreak') {
        if (cur.length || !sawBreak) blocks.push(makeBlock(cur));
        blocks.push({ type: 'pageBreak' });
        cur = [];
        sawBreak = true;
      } else cur.push(it as JSONContent);
    }
    if (cur.length || !sawBreak) blocks.push(makeBlock(cur));
    // 빈 단락 + 페이지 나누기 조합 정리
    const cleaned = blocks.filter((b, i) => !(sawBreak && b.type === 'paragraph' && !b.content && blocks[i + 1]?.type === 'pageBreak' && i === 0));

    if (isList) {
      const lvlDef = ctx.numbering.get(pp.numId!)?.get(pp.ilvl || 0);
      for (const b of cleaned) (b as any).__list = { numId: pp.numId, indent: direct.indentLeft ?? lvlDef?.indent ?? pp.indentLeft ?? 0, level: pp.ilvl || 0, fmt: lvlDef?.fmt || 'bullet', start: lvlDef?.start ?? 1 };
    }
    return cleaned;
  }

  async table(tbl: El): Promise<JSONContent> {
    const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => Math.round(Number(attr(g, 'w') || 0) / 15));
    type Cell = { node: JSONContent; col: number; span: number; vmerge: 'restart' | 'continue' | null };
    const rows: { cells: Cell[]; header: boolean }[] = [];
    for (const tr of kids(tbl, 'tr')) {
      const header = !!kid(kid(tr, 'trPr'), 'tblHeader');
      const cells: Cell[] = [];
      let col = 0;
      const tcs: El[] = [];
      for (const c of kids(tr)) {
        if (c.localName === 'tc') tcs.push(c);
        else if (c.localName === 'sdt') tcs.push(...kids(kid(c, 'sdtContent'), 'tc'));
      }
      const gridBefore = Number(attr(kid(kid(tr, 'trPr'), 'gridBefore'), 'val') || 0);
      col += gridBefore;
      for (const tc of tcs) {
        const tcPr = kid(tc, 'tcPr');
        const span = Number(attr(kid(tcPr, 'gridSpan'), 'val') || 1);
        const vm = kid(tcPr, 'vMerge');
        const vmerge = vm ? ((attr(vm, 'val') || 'continue') === 'restart' ? 'restart' : 'continue') : null;
        const fill = attr(kid(tcPr, 'shd'), 'fill');
        const content = await this.blocks(tc);
        const colwidth = grid.length ? grid.slice(col, col + span) : null;
        const node: JSONContent = {
          type: header ? 'tableHeader' : 'tableCell',
          attrs: {
            colspan: span,
            rowspan: 1,
            colwidth: colwidth && colwidth.every((w) => w > 0) ? colwidth : null,
            backgroundColor: fill && fill !== 'auto' ? '#' + fill : null,
          },
          content: content.length ? content : [{ type: 'paragraph' }],
        };
        cells.push({ node, col, span, vmerge });
        col += span;
      }
      rows.push({ cells, header });
    }
    // 세로 병합 처리
    for (let r = 0; r < rows.length; r++) {
      for (const cell of rows[r].cells) {
        if (cell.vmerge !== 'continue') continue;
        for (let up = r - 1; up >= 0; up--) {
          const above = rows[up].cells.find((c) => c.col === cell.col && c.vmerge !== 'continue');
          if (above) {
            above.node.attrs!.rowspan++;
            break;
          }
          if (!rows[up].cells.find((c) => c.col === cell.col)) break;
        }
      }
    }
    const content = rows
      .map((r) => ({ type: 'tableRow', content: r.cells.filter((c) => c.vmerge !== 'continue').map((c) => c.node) }))
      .filter((r) => r.content.length);
    return { type: 'table', content };
  }

  /** 블록 컨테이너(body, 셀 등)의 자식 변환 + 목록 묶기 */
  async blocks(container: El): Promise<JSONContent[]> {
    const flat: JSONContent[] = [];
    const walk = async (el: El) => {
      for (const c of kids(el)) {
        if (c.localName === 'p') flat.push(...(await this.paragraph(c)));
        else if (c.localName === 'tbl') flat.push(await this.table(c));
        else if (c.localName === 'sdt') await walk(kid(c, 'sdtContent')!);
        else if (c.localName === 'customXml' || c.localName === 'ins') await walk(c);
        else if (c.localName === 'AlternateContent') await walk(kid(c, 'Fallback') || kid(c, 'Choice')!);
      }
    };
    await walk(container);
    return groupLists(flat);
  }
}

function mergeTextNodes(nodes: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const n of nodes) {
    const prev = out[out.length - 1];
    if (prev && prev.type === 'text' && n.type === 'text' && JSON.stringify(prev.marks || []) === JSON.stringify(n.marks || [])) prev.text += n.text!;
    else out.push({ ...n });
  }
  return out;
}

const FMT_TO_TYPE: Record<string, string> = {
  decimal: '1',
  decimalZero: '1',
  lowerLetter: 'a',
  upperLetter: 'A',
  lowerRoman: 'i',
  upperRoman: 'I',
};

/** __list 표시가 붙은 연속 단락을 중첩 목록 노드로 묶음 */
function groupLists(blocks: JSONContent[]): JSONContent[] {
  // 같은 수준(ilvl)인데 들여쓰기가 다른 항목(예: 'List Bullet 2' 스타일)은 들여쓰기로 수준 추정
  for (let i = 0; i < blocks.length; ) {
    if (!(blocks[i] as any).__list) {
      i++;
      continue;
    }
    let j = i;
    while (j < blocks.length && (blocks[j] as any).__list) j++;
    const run = blocks.slice(i, j).map((b) => (b as any).__list);
    const byLevel = new Map<number, number[]>();
    for (const r of run) byLevel.set(r.level, [...new Set([...(byLevel.get(r.level) || []), r.indent])].sort((a, b) => a - b));
    for (const r of run) r.level += byLevel.get(r.level)!.indexOf(r.indent);
    i = j;
  }
  const out: JSONContent[] = [];
  type Frame = { level: number; list: JSONContent; lastItem: JSONContent | null; numId: string; ordered: boolean };
  let stack: Frame[] = [];
  for (const b of blocks) {
    const info = (b as any).__list;
    if (!info) {
      stack = [];
      out.push(b);
      continue;
    }
    delete (b as any).__list;
    const ordered = info.fmt !== 'bullet' && info.fmt !== 'none';
    while (stack.length && stack[stack.length - 1].level > info.level) stack.pop();
    let top = stack[stack.length - 1];
    if (top && top.level === info.level && (top.ordered !== ordered || (stack.length === 1 && top.numId !== info.numId && ordered))) {
      stack.pop();
      top = stack[stack.length - 1];
    }
    if (!top || top.level < info.level) {
      const list: JSONContent = ordered
        ? { type: 'orderedList', attrs: { start: info.start, type: FMT_TO_TYPE[info.fmt] || '1' }, content: [] }
        : { type: 'bulletList', content: [] };
      if (top && top.lastItem) top.lastItem.content!.push(list);
      else out.push(list);
      stack.push({ level: info.level, list, lastItem: null, numId: info.numId, ordered });
      top = stack[stack.length - 1];
    }
    const para = b.type === 'pageBreak' ? { type: 'paragraph' } : b;
    if (para.type === 'heading') para.type = 'paragraph';
    const item: JSONContent = { type: 'listItem', content: [para] };
    top.list.content!.push(item);
    top.lastItem = item;
  }
  return out;
}

function normalizePath(p: string) {
  const parts: string[] = [];
  for (const s of p.split('/')) {
    if (s === '..') parts.pop();
    else if (s && s !== '.') parts.push(s);
  }
  return parts.join('/');
}

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml', tif: 'image/tiff', tiff: 'image/tiff' };

async function loadImage(ctx: Ctx, path: string): Promise<string | null> {
  if (ctx.images.has(path)) return ctx.images.get(path)!;
  const f = ctx.zip.file(path);
  if (!f) return null;
  const ext = path.split('.').pop()!.toLowerCase();
  const mime = MIME[ext];
  if (!mime) return null;
  const b64 = await f.async('base64');
  const url = `data:${mime};base64,${b64}`;
  ctx.images.set(path, url);
  return url;
}

async function readRels(zip: JSZip, path: string) {
  const map = new Map<string, { target: string; external: boolean }>();
  const f = zip.file(path);
  if (!f) return map;
  const xml = parseXml(await f.async('text'));
  for (const r of Array.from(xml.getElementsByTagName('Relationship'))) {
    map.set(r.getAttribute('Id')!, { target: r.getAttribute('Target')!, external: r.getAttribute('TargetMode') === 'External' });
  }
  return map;
}

async function headerFooterText(zip: JSZip, path: string): Promise<string> {
  const f = zip.file(path);
  if (!f) return '';
  const xml = parseXml(await f.async('text'));
  const lines: string[] = [];
  for (const p of descendants(xml.documentElement, 'p')) {
    let s = '';
    let inInstr = false;
    let instr = '';
    for (const el of Array.from(p.getElementsByTagName('*'))) {
      if (el.localName === 'fldChar') {
        const t = attr(el, 'fldCharType');
        if (t === 'begin') {
          inInstr = true;
          instr = '';
        } else if (t === 'separate') {
          inInstr = false;
          const code = instr.trim().split(/\s+/)[0]?.toUpperCase();
          if (code === 'PAGE') s += '{PAGE}';
          else if (code === 'NUMPAGES') s += '{PAGES}';
          instr = code === 'PAGE' || code === 'NUMPAGES' ? '__skip' : '';
        } else if (t === 'end') {
          inInstr = false;
          instr = '';
        }
      } else if (el.localName === 'instrText') instr += el.textContent;
      else if (el.localName === 'fldSimple') {
        const code = (attr(el, 'instr') || '').trim().split(/\s+/)[0]?.toUpperCase();
        if (code === 'PAGE') s += '{PAGE}';
        else if (code === 'NUMPAGES') s += '{PAGES}';
      } else if (el.localName === 't' && !inInstr && instr !== '__skip') {
        if (el.parentElement?.parentElement?.localName === 'fldSimple') continue;
        s += el.textContent;
      } else if (el.localName === 'tab' && el.parentElement?.localName === 'r') s += '\t';
    }
    if (s.trim()) lines.push(s);
  }
  return lines.join(' ');
}

export async function importDocx(data: ArrayBuffer | Uint8Array): Promise<LoadedDocument> {
  const zip = await JSZip.loadAsync(data);
  const ctx = new Ctx();
  ctx.zip = zip;

  const docFile = zip.file('word/document.xml');
  if (!docFile) throw new Error('올바른 Word 문서(.docx)가 아닙니다. (word/document.xml 없음)');

  // 테마 글꼴
  const theme = zip.file('word/theme/theme1.xml');
  if (theme) {
    const t = parseXml(await theme.async('text'));
    const minor = descendants(t.documentElement, 'minorFont')[0];
    const major = descendants(t.documentElement, 'majorFont')[0];
    const latin = (f: El | undefined) => (f ? attr(kid(f, 'latin'), 'typeface') : null);
    ctx.themeMinor = latin(minor) || ctx.themeMinor;
    ctx.themeMajor = latin(major) || ctx.themeMajor;
    const hang = minor ? kids(minor, 'font').find((f) => attr(f, 'script') === 'Hang') : undefined;
    ctx.themeMinorEA = (hang && attr(hang, 'typeface')) || '';
  }

  // 스타일
  const defaults = defaultDocDefaults();
  defaults.fontFamily = 'Calibri';
  defaults.lineHeight = 1;
  defaults.spaceAfter = 0;
  const stylesFile = zip.file('word/styles.xml');
  if (stylesFile) {
    const sx = parseXml(await stylesFile.async('text')).documentElement;
    const dd = kid(sx, 'docDefaults');
    const drp = readRPr(ctx, kid(kid(dd, 'rPrDefault'), 'rPr'));
    const dpp = readPPr(kid(kid(dd, 'pPrDefault'), 'pPr'));
    for (const s of kids(sx, 'style')) {
      const id = attr(s, 'styleId')!;
      ctx.styles.set(id, {
        id,
        name: attr(kid(s, 'name'), 'val') || id,
        type: attr(s, 'type') || 'paragraph',
        basedOn: attr(kid(s, 'basedOn'), 'val'),
        rPr: readRPr(ctx, kid(s, 'rPr')),
        pPr: readPPr(kid(s, 'pPr')),
      });
      if (attr(s, 'type') === 'paragraph' && (attr(s, 'default') === '1' || attr(s, 'default') === 'true')) ctx.defaultParaStyle = id;
    }
    const normal = ctx.defaultParaStyle ? ctx.styles.get(ctx.defaultParaStyle) : undefined;
    const rp = merge<RunProps>(drp, normal?.rPr);
    const pp = merge<ParaProps>(dpp, normal?.pPr);
    if (rp.fontEA && /[가-힣]/.test(rp.fontEA)) defaults.fontFamily = `${rp.font || 'Calibri'}, ${rp.fontEA}`;
    else if (rp.font) defaults.fontFamily = rp.font;
    defaults.fontSize = rp.size || 10;
    defaults.lineHeight = pp.lineHeight ?? 1;
    defaults.spaceAfter = pp.spaceAfter ?? 0;
    defaults.spaceBefore = pp.spaceBefore ?? 0;
  } else {
    defaults.fontSize = 10;
  }
  ctx.defaults = defaults;

  // 번호 매기기
  const numFile = zip.file('word/numbering.xml');
  if (numFile) {
    const nx = parseXml(await numFile.async('text')).documentElement;
    const abstract = new Map<string, Map<number, { fmt: string; start: number; indent: number }>>();
    for (const a of kids(nx, 'abstractNum')) {
      const lv = new Map<number, { fmt: string; start: number; indent: number }>();
      for (const l of kids(a, 'lvl')) {
        lv.set(Number(attr(l, 'ilvl')), { fmt: attr(kid(l, 'numFmt'), 'val') || 'bullet', start: Number(attr(kid(l, 'start'), 'val') || 1), indent: readPPr(kid(l, 'pPr')).indentLeft ?? 0 });
      }
      abstract.set(attr(a, 'abstractNumId')!, lv);
    }
    for (const n of kids(nx, 'num')) {
      const base = abstract.get(attr(kid(n, 'abstractNumId'), 'val')!);
      if (!base) continue;
      const lv = new Map(base);
      for (const o of kids(n, 'lvlOverride')) {
        const il = Number(attr(o, 'ilvl'));
        const so = attr(kid(o, 'startOverride'), 'val');
        if (so != null && lv.get(il)) lv.set(il, { ...lv.get(il)!, start: Number(so) });
      }
      ctx.numbering.set(attr(n, 'numId')!, lv);
    }
  }

  ctx.rels = await readRels(zip, 'word/_rels/document.xml.rels');

  const doc = parseXml(await docFile.async('text'));
  const body = descendants(doc.documentElement, 'body')[0];
  const conv = new BodyConverter(ctx);
  const content = await conv.blocks(body);

  // 섹션(마지막 sectPr 기준)
  const page: PageSettings = defaultPage();
  const sect = kids(body, 'sectPr').pop() || descendants(body, 'sectPr').pop();
  if (sect) {
    const sz = kid(sect, 'pgSz');
    if (sz) {
      const w = Number(attr(sz, 'w')) * TWIP_TO_MM;
      const h = Number(attr(sz, 'h')) * TWIP_TO_MM;
      page.orientation = attr(sz, 'orient') === 'landscape' || w > h ? 'landscape' : 'portrait';
      page.width = Math.round(Math.min(w, h) * 10) / 10;
      page.height = Math.round(Math.max(w, h) * 10) / 10;
    }
    const mg = kid(sect, 'pgMar');
    if (mg) {
      const m = (n: string) => Math.round(Math.abs(Number(attr(mg, n) || 1440)) * TWIP_TO_MM * 10) / 10;
      page.marginTop = m('top');
      page.marginBottom = m('bottom');
      page.marginLeft = m('left');
      page.marginRight = m('right');
    }
    const pick = (tag: string) => {
      const refs = kids(sect, tag);
      return refs.find((r) => attr(r, 'type') === 'default') || refs[0];
    };
    const hdr = pick('headerReference');
    const ftr = pick('footerReference');
    const relPath = (r: El | undefined) => {
      const rel = r ? ctx.rels.get(attr(r, 'id')!) : undefined;
      return rel ? normalizePath('word/' + rel.target) : null;
    };
    const hp = relPath(hdr);
    const fp = relPath(ftr);
    if (hp) page.headerText = await headerFooterText(zip, hp);
    if (fp) page.footerText = await headerFooterText(zip, fp);
  }
  if (descendants(body, 'sectPr').length > 1) ctx.warnings.add('여러 구역(섹션)이 있는 문서는 마지막 구역의 페이지 설정만 적용됩니다.');
  if (descendants(body, 'footnoteReference').length) ctx.warnings.add('각주는 아직 지원되지 않아 생략되었습니다.');
  if (descendants(body, 'commentRangeStart').length) ctx.warnings.add('메모는 아직 지원되지 않아 생략되었습니다.');
  if (descendants(body, 'del').length || descendants(body, 'ins').length) ctx.warnings.add('변경 내용 추적 기록은 모두 적용된 상태로 열렸습니다.');

  // 문서 속성
  const props = defaultProps();
  const core = zip.file('docProps/core.xml');
  if (core) {
    const cx = parseXml(await core.async('text')).documentElement;
    props.title = descendants(cx, 'title')[0]?.textContent || '';
    props.author = descendants(cx, 'creator')[0]?.textContent || '';
    props.subject = descendants(cx, 'subject')[0]?.textContent || '';
  }

  return {
    content: { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] },
    page,
    defaults,
    props,
    warnings: [...ctx.warnings],
  };
}
