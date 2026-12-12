import { Extension, Node, mergeAttributes } from '@tiptap/core';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import StarterKit from '@tiptap/starter-kit';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import { CharacterCount, Placeholder } from '@tiptap/extensions';

/* ------------------------------------------------------------------ */
/* 단락 서식: 줄 간격, 단락 앞/뒤 간격, 들여쓰기, 첫 줄 들여쓰기, 스타일   */
/* ------------------------------------------------------------------ */

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    paragraphFormat: {
      setParagraphFormat: (attrs: Partial<ParagraphFormat>) => ReturnType;
      changeIndent: (deltaPt: number) => ReturnType;
    };
    pageBreak: {
      setPageBreak: () => ReturnType;
    };
    search: {
      setSearch: (term: string, caseSensitive?: boolean) => ReturnType;
    };
  }
}

export interface ParagraphFormat {
  lineHeight: number | null; // 배수 (1.0, 1.15 …)
  spaceBefore: number | null; // pt
  spaceAfter: number | null; // pt
  indentLeft: number | null; // pt
  indentRight: number | null; // pt
  firstLine: number | null; // pt (음수 = 내어쓰기)
  pStyle: string | null; // Title, Subtitle 등
}

const num = (v: string | null) => (v == null || v === '' ? null : Number(v));

export const ParagraphFormatting = Extension.create({
  name: 'paragraphFormat',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          lineHeight: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-lh')),
            renderHTML: (a) => (a.lineHeight ? { 'data-lh': a.lineHeight, style: `line-height:${+(a.lineHeight * 1.2).toFixed(3)}` } : {}),
          },
          spaceBefore: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-sb')),
            renderHTML: (a) => (a.spaceBefore != null ? { 'data-sb': a.spaceBefore, style: `margin-top:${a.spaceBefore}pt` } : {}),
          },
          spaceAfter: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-sa')),
            renderHTML: (a) => (a.spaceAfter != null ? { 'data-sa': a.spaceAfter, style: `margin-bottom:${a.spaceAfter}pt` } : {}),
          },
          indentLeft: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-il')),
            renderHTML: (a) => (a.indentLeft ? { 'data-il': a.indentLeft, style: `margin-left:${a.indentLeft}pt` } : {}),
          },
          indentRight: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-ir')),
            renderHTML: (a) => (a.indentRight ? { 'data-ir': a.indentRight, style: `margin-right:${a.indentRight}pt` } : {}),
          },
          firstLine: {
            default: null,
            parseHTML: (el) => num(el.getAttribute('data-fl')),
            renderHTML: (a) => (a.firstLine ? { 'data-fl': a.firstLine, style: `text-indent:${a.firstLine}pt` } : {}),
          },
          pStyle: {
            default: null,
            parseHTML: (el) => el.getAttribute('data-pstyle'),
            renderHTML: (a) => (a.pStyle ? { 'data-pstyle': a.pStyle } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setParagraphFormat:
        (attrs) =>
        ({ commands }) => {
          const a = commands.updateAttributes('paragraph', attrs);
          const b = commands.updateAttributes('heading', attrs);
          return a || b;
        },
      changeIndent:
        (delta) =>
        ({ editor, commands, state }) => {
          if (editor.isActive('listItem')) {
            return delta > 0 ? commands.sinkListItem('listItem') : commands.liftListItem('listItem');
          }
          const { from, to } = state.selection;
          const tr = state.tr;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (node.type.name === 'paragraph' || node.type.name === 'heading') {
              const cur = node.attrs.indentLeft || 0;
              const next = Math.max(0, cur + delta);
              tr.setNodeMarkup(pos, undefined, { ...node.attrs, indentLeft: next || null });
              return false;
            }
            return true;
          });
          editor.view.dispatch(tr);
          return true;
        },
    };
  },
});

/* ------------------------------------------------------------------ */
/* 페이지 나누기                                                        */
/* ------------------------------------------------------------------ */

export const PageBreak = Node.create({
  name: 'pageBreak',
  priority: 1000,
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: 'div[data-page-break]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-page-break': 'true', class: 'page-break' })];
  },
  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain }) =>
          chain()
            .insertContent({ type: this.name })
            .command(({ tr, state }) => {
              // 삽입된 나누기 뒤 단락으로 커서 이동 (없으면 새 단락 생성)
              if (!(tr.selection instanceof NodeSelection)) return true;
              const after = tr.selection.to;
              const next = tr.doc.resolve(after).nodeAfter;
              if (!next || !next.isTextblock) tr.insert(after, state.schema.nodes.paragraph.create());
              tr.setSelection(TextSelection.create(tr.doc, after + 1));
              return true;
            })
            .scrollIntoView()
            .focus()
            .run(),
    };
  },
  addKeyboardShortcuts() {
    return { 'Mod-Enter': () => this.editor.commands.setPageBreak() };
  },
});

/* ------------------------------------------------------------------ */
/* 표 셀 음영                                                           */
/* ------------------------------------------------------------------ */

const cellBg = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute('data-bg') || el.style.backgroundColor || null,
    renderHTML: (a: Record<string, any>) =>
      a.backgroundColor ? { 'data-bg': a.backgroundColor, style: `background-color:${a.backgroundColor}` } : {},
  },
};
const ShadedCell = TableCell.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBg };
  },
});
const ShadedHeader = TableHeader.extend({
  addAttributes() {
    return { ...this.parent?.(), ...cellBg };
  },
});

/* ------------------------------------------------------------------ */
/* 탭 키: 목록에서는 수준 변경, 표에서는 셀 이동, 그 외엔 탭 문자 입력     */
/* ------------------------------------------------------------------ */

const TabKey = Extension.create({
  name: 'tabKey',
  priority: 50,
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const e = this.editor;
        if (e.isActive('table')) return e.commands.goToNextCell() || e.commands.addRowAfter();
        if (e.isActive('listItem')) return e.commands.sinkListItem('listItem');
        return e.commands.insertContent('\t');
      },
      'Shift-Tab': () => {
        const e = this.editor;
        if (e.isActive('table')) return e.commands.goToPreviousCell();
        if (e.isActive('listItem')) return e.commands.liftListItem('listItem');
        return true;
      },
      'Mod-l': () => this.editor.commands.setTextAlign('left'),
      'Mod-e': () => this.editor.commands.setTextAlign('center'),
      'Mod-r': () => this.editor.commands.setTextAlign('right'),
      'Mod-j': () => this.editor.commands.setTextAlign('justify'),
      'Mod-=': () => this.editor.commands.toggleSubscript(),
      'Mod-Shift-=': () => this.editor.commands.toggleSuperscript(),
      'Mod-Shift-+': () => this.editor.commands.toggleSuperscript(),
      'Mod-Alt-1': () => this.editor.commands.toggleHeading({ level: 1 }),
      'Mod-Alt-2': () => this.editor.commands.toggleHeading({ level: 2 }),
      'Mod-Alt-3': () => this.editor.commands.toggleHeading({ level: 3 }),
      'Mod-Shift-n': () => this.editor.commands.setParagraph(),
    };
  },
});

/* ------------------------------------------------------------------ */
/* 찾기 하이라이트                                                       */
/* ------------------------------------------------------------------ */

export const searchKey = new PluginKey<{ term: string; cs: boolean; deco: DecorationSet; matches: { from: number; to: number }[] }>('search');

export function findMatches(doc: any, term: string, cs: boolean) {
  const res: { from: number; to: number }[] = [];
  if (!term) return res;
  const needle = cs ? term : term.toLowerCase();
  doc.descendants((node: any, pos: number) => {
    if (!node.isTextblock) return true;
    // 텍스트 블록 단위로 문자열과 위치 매핑 생성
    let text = '';
    const map: number[] = [];
    node.forEach((child: any, offset: number) => {
      if (child.isText) {
        for (let i = 0; i < child.text.length; i++) {
          text += child.text[i];
          map.push(pos + 1 + offset + i);
        }
      } else {
        text += '￼';
        map.push(pos + 1 + offset);
      }
    });
    const hay = cs ? text : text.toLowerCase();
    let idx = hay.indexOf(needle);
    while (idx !== -1) {
      res.push({ from: map[idx], to: map[idx + needle.length - 1] + 1 });
      idx = hay.indexOf(needle, idx + needle.length);
    }
    return false;
  });
  return res;
}

const Search = Extension.create({
  name: 'search',
  addCommands() {
    return {
      setSearch:
        (term, cs = false) =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(searchKey, { term, cs });
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: searchKey,
        state: {
          init: () => ({ term: '', cs: false, deco: DecorationSet.empty, matches: [] as { from: number; to: number }[] }),
          apply(tr, old, _o, newState) {
            const meta = tr.getMeta(searchKey);
            if (!meta && !tr.docChanged) return old;
            const term = meta ? meta.term : old.term;
            const cs = meta ? meta.cs : old.cs;
            const matches = findMatches(newState.doc, term, cs);
            const deco = DecorationSet.create(
              newState.doc,
              matches.map((m) => Decoration.inline(m.from, m.to, { class: 'search-hit' })),
            );
            return { term, cs, deco, matches };
          },
        },
        props: {
          decorations(state) {
            return searchKey.getState(state)?.deco;
          },
        },
      }),
    ];
  },
});

/* ------------------------------------------------------------------ */

export function buildExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } },
      undoRedo: { depth: 500 },
    }),
    TextStyleKit.configure({ lineHeight: false }),
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
    Highlight.configure({ multicolor: true }),
    Subscript,
    Superscript,
    Table.configure({ resizable: true, allowTableNodeSelection: true }),
    TableRow,
    ShadedHeader,
    ShadedCell,
    Image.configure({
      inline: true,
      allowBase64: true,
      resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 20, minHeight: 20 },
    }),
    ParagraphFormatting,
    PageBreak,
    TabKey,
    Search,
    CharacterCount,
    Placeholder.configure({ placeholder: '여기에 입력하세요…' }),
  ];
}
