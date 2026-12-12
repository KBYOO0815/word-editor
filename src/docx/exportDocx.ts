/**
 * 에디터(ProseMirror JSON) → .docx 변환기 (docx 라이브러리 사용)
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  LineRuleType,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  type IParagraphOptions,
  type IRunOptions,
  type ParagraphChild,
} from 'docx';
import type { JSONContent } from '@tiptap/core';
import { type PageSettings, type DocDefaults, type DocProperties, HIGHLIGHT_COLORS, pageDims } from '../docModel';

const MM_TO_TWIP = 1440 / 25.4;
const PT_TO_TWIP = 20;

type Mark = NonNullable<JSONContent['marks']>[number];

const hex = (c: string | null | undefined): string | undefined => {
  if (!c) return undefined;
  c = c.trim();
  if (c.startsWith('#')) {
    let h = c.slice(1);
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return h.toUpperCase();
  }
  const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) return [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
  return undefined;
};

const HL_BY_HEX = Object.fromEntries(Object.entries(HIGHLIGHT_COLORS).map(([k, v]) => [v.slice(1), k]));

const firstFont = (f: string) => f.split(',')[0].trim().replace(/^['"]|['"]$/g, '');

interface ImgData {
  data: Uint8Array;
  type: 'png' | 'jpg' | 'gif' | 'bmp';
  width: number;
  height: number;
}

/** data URL → 바이트 (지원하지 않는 형식은 PNG로 변환) */
async function prepareImage(src: string, w: number | null, h: number | null): Promise<ImgData | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const nw = img.naturalWidth || 100;
    const nh = img.naturalHeight || 100;
    let width = w || nw;
    let height = h || (w ? Math.round((w * nh) / nw) : nh);
    const m = src.match(/^data:image\/(png|jpeg|jpg|gif|bmp);base64,(.*)$/);
    if (m) {
      const bin = atob(m[2]);
      const data = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
      const type = m[1] === 'jpeg' ? 'jpg' : (m[1] as ImgData['type']);
      return { data, type, width, height };
    }
    const canvas = document.createElement('canvas');
    canvas.width = nw;
    canvas.height = nh;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    const blob: Blob = await new Promise((res) => canvas.toBlob((b) => res(b!), 'image/png'));
    return { data: new Uint8Array(await blob.arrayBuffer()), type: 'png', width, height };
  } catch {
    return null;
  }
}

class Exporter {
  images = new Map<string, ImgData | null>();
  orderedInstance = 0;
  contentWidthPx: number;

  constructor(private page: PageSettings, private defaults: DocDefaults) {
    const d = pageDims(page);
    this.contentWidthPx = ((d.w - page.marginLeft - page.marginRight) * 96) / 25.4;
  }

  async preload(node: JSONContent) {
    if (node.type === 'image' && node.attrs?.src && !this.images.has(node.attrs.src + '|' + node.attrs.width)) {
      this.images.set(node.attrs.src + '|' + node.attrs.width, await prepareImage(node.attrs.src, node.attrs.width, node.attrs.height));
    }
    for (const c of node.content || []) await this.preload(c);
  }

  runOptions(marks: Mark[] = []): IRunOptions & { link?: string } {
    const o: any = {};
    for (const m of marks) {
      switch (m.type) {
        case 'bold':
          o.bold = true;
          break;
        case 'italic':
          o.italics = true;
          break;
        case 'underline':
          o.underline = {};
          break;
        case 'strike':
          o.strike = true;
          break;
        case 'subscript':
          o.subScript = true;
          break;
        case 'superscript':
          o.superScript = true;
          break;
        case 'code':
          o.font = 'Consolas';
          o.shading = { type: ShadingType.CLEAR, fill: 'F2F2F2', color: 'auto' };
          break;
        case 'highlight': {
          const h = hex(m.attrs?.color || '#FFFF00');
          if (h && HL_BY_HEX[h]) o.highlight = HL_BY_HEX[h];
          else if (h) o.shading = { type: ShadingType.CLEAR, fill: h, color: 'auto' };
          break;
        }
        case 'textStyle': {
          const a = m.attrs || {};
          if (a.color) o.color = hex(a.color);
          if (a.backgroundColor) {
            const h = hex(a.backgroundColor);
            if (h) o.shading = { type: ShadingType.CLEAR, fill: h, color: 'auto' };
          }
          if (a.fontFamily) {
            const f = firstFont(a.fontFamily);
            o.font = { ascii: f, hAnsi: f, eastAsia: f, cs: f };
          }
          if (a.fontSize) {
            const n = parseFloat(a.fontSize);
            const pt = a.fontSize.endsWith('px') ? (n * 72) / 96 : n;
            if (pt) o.size = Math.round(pt * 2);
          }
          break;
        }
        case 'link':
          o.link = m.attrs?.href;
          break;
      }
    }
    return o;
  }

  /** 인라인 노드 → 런 목록 */
  inlines(nodes: JSONContent[] = [], extra: Partial<IRunOptions> = {}): ParagraphChild[] {
    const out: ParagraphChild[] = [];
    let linkGroup: { href: string; runs: ParagraphChild[] } | null = null;
    const flush = () => {
      if (linkGroup) {
        out.push(new ExternalHyperlink({ link: linkGroup.href, children: linkGroup.runs as any }));
        linkGroup = null;
      }
    };
    for (const n of nodes) {
      let run: ParagraphChild | null = null;
      let link: string | undefined;
      if (n.type === 'text') {
        const { link: l, ...opt } = this.runOptions(n.marks);
        link = l;
        const parts = n.text!.split('\t');
        const children: (string | Tab)[] = [];
        parts.forEach((p, i) => {
          if (i > 0) children.push(new Tab());
          if (p) children.push(p);
        });
        const style = link ? { color: (opt as any).color || '0563C1', underline: (opt as any).underline || {} } : {};
        run = new TextRun({ ...extra, ...opt, ...style, children });
      } else if (n.type === 'hardBreak') {
        run = new TextRun({ break: 1 });
      } else if (n.type === 'image') {
        const img = this.images.get(n.attrs!.src + '|' + n.attrs!.width);
        if (img) {
          let { width, height } = img;
          if (width > this.contentWidthPx) {
            height = Math.round((height * this.contentWidthPx) / width);
            width = Math.round(this.contentWidthPx);
          }
          run = new ImageRun({
            type: img.type,
            data: img.data,
            transformation: { width, height },
            altText: n.attrs!.alt ? { name: 'image', description: n.attrs!.alt, title: n.attrs!.alt } : undefined,
          } as any);
        }
      }
      if (!run) continue;
      if (link) {
        if (linkGroup && linkGroup.href !== link) flush();
        if (!linkGroup) linkGroup = { href: link, runs: [] };
        linkGroup.runs.push(run);
      } else {
        flush();
        out.push(run);
      }
    }
    flush();
    return out;
  }

  paraOptions(node: JSONContent): Partial<IParagraphOptions> {
    const a = node.attrs || {};
    const o: any = {};
    const align = ({ left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED } as any)[a.textAlign];
    if (align && a.textAlign !== 'left') o.alignment = align;
    const spacing: any = {};
    if (a.spaceBefore != null) spacing.before = Math.round(a.spaceBefore * PT_TO_TWIP);
    if (a.spaceAfter != null) spacing.after = Math.round(a.spaceAfter * PT_TO_TWIP);
    if (a.lineHeight) {
      spacing.line = Math.round(a.lineHeight * 240);
      spacing.lineRule = LineRuleType.AUTO;
    }
    if (Object.keys(spacing).length) o.spacing = spacing;
    const indent: any = {};
    if (a.indentLeft) indent.left = Math.round(a.indentLeft * PT_TO_TWIP);
    if (a.indentRight) indent.right = Math.round(a.indentRight * PT_TO_TWIP);
    if (a.firstLine > 0) indent.firstLine = Math.round(a.firstLine * PT_TO_TWIP);
    if (a.firstLine < 0) indent.hanging = Math.round(-a.firstLine * PT_TO_TWIP);
    if (Object.keys(indent).length) o.indent = indent;
    return o;
  }

  blocks(nodes: JSONContent[] = [], ctx: { list?: { ref: string; level: number; instance: number } } = {}): (Paragraph | Table)[] {
    const out: (Paragraph | Table)[] = [];
    let pendingBreak = false;
    for (const n of nodes) {
      if (pendingBreak && n.type !== 'paragraph' && n.type !== 'heading') {
        out.push(new Paragraph({ children: [new PageBreak()] }));
        pendingBreak = false;
      }
      const brk = pendingBreak ? { pageBreakBefore: true } : {};
      pendingBreak = false;
      switch (n.type) {
        case 'paragraph': {
          const opt: any = { ...this.paraOptions(n), ...brk, children: this.inlines(n.content) };
          const ps = n.attrs?.pStyle;
          if (ps === 'Title') opt.heading = HeadingLevel.TITLE;
          else if (ps) opt.style = ps;
          if (ctx.list) opt.numbering = { reference: ctx.list.ref, level: ctx.list.level, instance: ctx.list.instance };
          out.push(new Paragraph(opt));
          break;
        }
        case 'heading': {
          const lv = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6][(n.attrs?.level || 1) - 1];
          out.push(new Paragraph({ ...this.paraOptions(n), ...brk, heading: lv, children: this.inlines(n.content) }));
          break;
        }
        case 'blockquote':
          for (const b of this.blocks(n.content, ctx)) out.push(b);
          // 인용 스타일 적용: 내부 단락을 Quote 스타일로
          break;
        case 'codeBlock': {
          const text = (n.content || []).map((t) => t.text).join('');
          for (const line of text.split('\n'))
            out.push(
              new Paragraph({
                style: 'Code',
                children: [new TextRun({ text: line.replace(/\t/g, '    ') })],
              }),
            );
          break;
        }
        case 'bulletList':
        case 'orderedList': {
          const level = ctx.list ? ctx.list.level + 1 : 0;
          let ref = 'bullet';
          let instance = 0;
          if (n.type === 'orderedList') {
            const t = n.attrs?.type || '1';
            ref = 'ol-' + ({ '1': 'decimal', a: 'lowerLetter', A: 'upperLetter', i: 'lowerRoman', I: 'upperRoman' } as any)[t];
            const start = n.attrs?.start || 1;
            if (start !== 1) ref += '-s' + start;
            this.usedOrdered.add(ref);
            instance = ++this.orderedInstance;
          } else if (ctx.list) instance = ctx.list.instance;
          for (const item of n.content || []) {
            const inner = item.content || [];
            inner.forEach((child, i) => {
              if (child.type === 'paragraph' || child.type === 'heading') {
                if (i === 0) out.push(...this.blocks([child], { list: { ref, level: Math.min(level, 8), instance } }));
                else out.push(new Paragraph({ ...this.paraOptions(child), indent: { left: 720 * (level + 1) }, children: this.inlines(child.content) }));
              } else out.push(...this.blocks([child], { list: { ref, level, instance } }));
            });
          }
          break;
        }
        case 'table':
          out.push(this.table(n));
          // Word는 표 뒤에 단락이 필요
          if (nodes[nodes.indexOf(n) + 1]?.type === 'table') out.push(new Paragraph({}));
          break;
        case 'horizontalRule':
          out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'AAAAAA', space: 1 } }, children: [] }));
          break;
        case 'pageBreak':
          pendingBreak = true;
          break;
        default:
          if (n.content) out.push(...this.blocks(n.content, ctx));
      }
    }
    if (pendingBreak) out.push(new Paragraph({ children: [new PageBreak()] }));
    return out;
  }

  usedOrdered = new Set<string>();

  table(n: JSONContent): Table {
    const rows = (n.content || []).map((r) => {
      const isHeader = (r.content || []).every((c) => c.type === 'tableHeader');
      return new TableRow({
        tableHeader: isHeader,
        children: (r.content || []).map((c) => {
          const a = c.attrs || {};
          const bg = hex(a.backgroundColor);
          const width = a.colwidth ? a.colwidth.reduce((s: number, w: number) => s + (w || 0), 0) : 0;
          const content = this.blocks(c.content);
          return new TableCell({
            columnSpan: a.colspan > 1 ? a.colspan : undefined,
            rowSpan: a.rowspan > 1 ? a.rowspan : undefined,
            shading: bg ? { type: ShadingType.CLEAR, fill: bg, color: 'auto' } : c.type === 'tableHeader' ? { type: ShadingType.CLEAR, fill: 'F2F2F2', color: 'auto' } : undefined,
            width: width ? { size: width * 15, type: WidthType.DXA } : undefined,
            children: content.length ? content : [new Paragraph({})],
          });
        }),
      });
    });
    // 열 너비
    const first = n.content?.[0];
    const widths: number[] = [];
    for (const c of first?.content || []) {
      const span = c.attrs?.colspan || 1;
      for (let i = 0; i < span; i++) widths.push(c.attrs?.colwidth?.[i] || 0);
    }
    const contentTw = this.contentWidthPx * 15;
    const known = widths.filter((w) => w > 0).reduce((s, w) => s + w * 15, 0);
    const unknownCount = widths.filter((w) => !w).length;
    const each = unknownCount ? Math.max(400, (contentTw - known) / unknownCount) : 0;
    const columnWidths = widths.map((w) => Math.round(w ? w * 15 : each));
    return new Table({
      rows,
      columnWidths,
      width: { size: columnWidths.reduce((s, w) => s + w, 0), type: WidthType.DXA },
    });
  }

  headerFooter(text: string): Paragraph[] {
    if (!text) return [];
    const children: any[] = [];
    const re = /\{(PAGE|PAGES)\}/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m.index > last) children.push(new TextRun(text.slice(last, m.index)));
      children.push(new TextRun({ children: [m[1] === 'PAGE' ? PageNumber.CURRENT : PageNumber.TOTAL_PAGES] }));
      last = m.index + m[0].length;
    }
    if (last < text.length) children.push(new TextRun(text.slice(last)));
    return [new Paragraph({ alignment: AlignmentType.CENTER, children })];
  }
}

const bulletChars = ['●', '○', '■', '●', '○', '■', '●', '○', '■'];

export async function exportDocx(content: JSONContent, page: PageSettings, defaults: DocDefaults, props: DocProperties): Promise<Uint8Array> {
  const ex = new Exporter(page, defaults);
  await ex.preload(content);
  // blockquote 내부 단락에 Quote 스타일 지정
  const markQuotes = (n: JSONContent, inQuote = false) => {
    if (inQuote && n.type === 'paragraph') n.attrs = { ...n.attrs, pStyle: n.attrs?.pStyle || 'Quote' };
    for (const c of n.content || []) markQuotes(c, inQuote || n.type === 'blockquote');
  };
  const clone: JSONContent = JSON.parse(JSON.stringify(content));
  markQuotes(clone);
  const children = ex.blocks(clone.content);

  const d = pageDims(page);
  const fonts = defaults.fontFamily.split(',').map((f) => f.trim().replace(/^['"]|['"]$/g, ''));
  const latin = fonts[0] || 'Calibri';
  const ea = fonts.find((f) => /[가-힣]/.test(f)) || (/[가-힣]/.test(latin) ? latin : '맑은 고딕');

  const levels = (fmt: string, start = 1) =>
    Array.from({ length: 9 }, (_, i) => ({
      level: i,
      format: fmt as any,
      text: `%${i + 1}.`,
      start: i === 0 ? start : 1,
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } },
    }));
  const numberingConfig: any[] = [
    {
      reference: 'bullet',
      levels: bulletChars.map((ch, i) => ({
        level: i,
        format: LevelFormat.BULLET,
        text: ch,
        alignment: AlignmentType.LEFT,
        style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } }, run: { font: 'Arial', size: 16 } },
      })),
    },
  ];
  for (const ref of ex.usedOrdered) {
    const m = ref.match(/^ol-(\w+?)(?:-s(\d+))?$/)!;
    numberingConfig.push({ reference: ref, levels: levels(m[1], m[2] ? Number(m[2]) : 1) });
  }

  const headingSizes = [16, 13, 12, 11, 11, 11];
  const doc = new Document({
    creator: props.author || '문서 편집기',
    title: props.title || undefined,
    subject: props.subject || undefined,
    styles: {
      default: {
        document: {
          run: { font: { ascii: latin, hAnsi: latin, eastAsia: ea, cs: latin }, size: Math.round(defaults.fontSize * 2) },
          paragraph: {
            spacing: {
              after: Math.round(defaults.spaceAfter * PT_TO_TWIP),
              before: Math.round(defaults.spaceBefore * PT_TO_TWIP),
              line: Math.round(defaults.lineHeight * 240),
              lineRule: LineRuleType.AUTO,
            },
          },
        },
        title: { run: { size: 56, font: latin }, paragraph: { spacing: { after: 80 } } },
        ...Object.fromEntries(
          headingSizes.map((s, i) => [
            `heading${i + 1}`,
            {
              run: { size: s * 2, bold: i < 3, color: i < 2 ? '2F5496' : '1F3763', italics: i === 3 },
              paragraph: { spacing: { before: i === 0 ? 240 : 40, after: 0 }, keepNext: true, keepLines: true },
            },
          ]),
        ),
      },
      paragraphStyles: [
        { id: 'Subtitle', name: 'Subtitle', basedOn: 'Normal', next: 'Normal', run: { color: '5A5A5A', size: 30 }, paragraph: { spacing: { after: 160 } } },
        { id: 'Quote', name: 'Quote', basedOn: 'Normal', next: 'Normal', run: { italics: true, color: '404040' }, paragraph: { indent: { left: 864, right: 864 }, alignment: AlignmentType.CENTER } },
        { id: 'Code', name: 'Code', basedOn: 'Normal', run: { font: 'Consolas', size: 20 }, paragraph: { spacing: { after: 0, line: 240 }, shading: { type: ShadingType.CLEAR, fill: 'F4F4F4', color: 'auto' } } },
      ],
    },
    numbering: { config: numberingConfig },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: Math.round(Math.min(d.w, d.h) * MM_TO_TWIP),
              height: Math.round(Math.max(d.w, d.h) * MM_TO_TWIP),
              orientation: page.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: {
              top: Math.round(page.marginTop * MM_TO_TWIP),
              bottom: Math.round(page.marginBottom * MM_TO_TWIP),
              left: Math.round(page.marginLeft * MM_TO_TWIP),
              right: Math.round(page.marginRight * MM_TO_TWIP),
              header: 708,
              footer: 708,
            },
          },
        },
        headers: page.headerText ? { default: new Header({ children: ex.headerFooter(page.headerText) }) } : undefined,
        footers: page.footerText ? { default: new Footer({ children: ex.headerFooter(page.footerText) }) } : undefined,
        children: children.length ? children : [new Paragraph({})],
      },
    ],
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}
