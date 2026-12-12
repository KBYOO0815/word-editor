import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import { buildExtensions } from './editor/extensions';
import { Pagination, fillTokens } from './editor/pagination';
import { Ribbon, type DialogName, type RibbonActions } from './components/Ribbon';
import {
  AlertDialog,
  FindReplace,
  LinkDialog,
  PageSetupDialog,
  ParagraphDialog,
  PromptDialog,
  PropertiesDialog,
  SymbolDialog,
  WordCountDialog,
} from './components/Dialogs';
import { importDocx } from './docx/importDocx';
import { exportDocx } from './docx/exportDocx';
import { defaultDocDefaults, defaultPage, defaultProps, pageDims, MM_TO_PX, type DocDefaults, type DocProperties, type PageSettings } from './docModel';
import { isElectron, openDocument, pickImage, readPath, saveDocument } from './platform';

const GAP = 24;
const RECENT_KEY = 'recent-files';

interface DocState {
  key: number;
  content: JSONContent | string;
  path: string | null;
  name: string;
}

function useRecent() {
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const push = (p: string | null) => {
    if (!p) return;
    const next = [p, ...recent.filter((x) => x !== p)].slice(0, 12);
    setRecent(next);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  };
  return { recent, push };
}

export default function App() {
  const [doc, setDoc] = useState<DocState>({ key: 0, content: '<p></p>', path: null, name: '문서1.docx' });
  const [page, setPageState] = useState<PageSettings>(defaultPage);
  const [defaults, setDefaults] = useState<DocDefaults>(defaultDocDefaults);
  const [props, setProps] = useState<DocProperties>(defaultProps);
  const [dirty, setDirty] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [dialog, setDialogState] = useState<DialogName | null>(null);
  const editorRef = useRef<Editor | null>(null);
  const setDialog = (d: DialogName | null) => {
    setDialogState(d);
    if (!d) setTimeout(() => editorRef.current?.commands.focus(), 0);
  };
  const [alert, setAlert] = useState<{ title: string; message: React.ReactNode } | null>(null);
  const [showNav, setShowNav] = useState(false);
  const [spellcheck, setSpellcheck] = useState(true);
  const [painter, setPainter] = useState<{ marks: any[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, force] = useReducer((x) => x + 1, 0);
  const { recent, push: pushRecent } = useRecent();
  const scrollRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLInputElement>(null);
  const footerRef = useRef<HTMLInputElement>(null);
  const [sheetH, setSheetH] = useState(1123);
  const savingRef = useRef(false);

  const extensions = useMemo(() => [...buildExtensions(), Pagination], []);

  const editor = useEditor(
    {
      extensions,
      content: doc.content,
      autofocus: 'start',
      editorProps: {
        attributes: { spellcheck: 'true', class: 'doc-body', 'aria-label': '문서 본문' },
      },
      onUpdate: () => setDirty(true),
      onTransaction: () => force(),
    },
    [doc.key],
  );

  /* ---------------- 페이지 레이아웃 → 페이지 나누기 플러그인 ---------------- */
  const dims = pageDims(page);
  const px = {
    w: dims.w * MM_TO_PX,
    h: dims.h * MM_TO_PX,
    mt: page.marginTop * MM_TO_PX,
    mb: page.marginBottom * MM_TO_PX,
    ml: page.marginLeft * MM_TO_PX,
    mr: page.marginRight * MM_TO_PX,
  };
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const st = editor.storage.pagination;
    if (!st) return;
    st.layout = { pageW: px.w, pageH: px.h, mt: px.mt, mb: px.mb, ml: px.ml, gap: GAP, header: page.headerText, footer: page.footerText };
    st.version++;
    editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false));
  }, [editor, page, defaults]);

  useEffect(() => {
    editor?.view.dom.setAttribute('spellcheck', String(spellcheck));
  }, [editor, spellcheck]);

  // 시트 높이 추적 (확대/축소 시 스크롤 영역 계산)
  useEffect(() => {
    if (!sheetRef.current) return;
    const ro = new ResizeObserver(() => setSheetH(sheetRef.current!.offsetHeight));
    ro.observe(sheetRef.current);
    return () => ro.disconnect();
  }, []);

  const setPage = (p: PageSettings) => {
    setPageState(p);
    setDirty(true);
  };

  /* ---------------- 제목 표시줄 / 변경 표시 ---------------- */
  useEffect(() => {
    const title = `${doc.name.replace(/\.docx$/i, '')}${dirty ? ' •' : ''} - 문서 편집기`;
    document.title = title;
    window.api?.setTitle(title);
    window.api?.setDirty(dirty);
  }, [doc.name, dirty]);

  /* ---------------- 파일 작업 ---------------- */
  const confirmDiscard = () => !dirty || window.confirm('저장하지 않은 변경 내용이 있습니다. 계속하시겠습니까?');

  const loadBytes = useCallback(async (data: Uint8Array, name: string, path: string | null) => {
    setBusy('문서를 여는 중…');
    try {
      const loaded = await importDocx(data);
      setPageState(loaded.page);
      setDefaults(loaded.defaults);
      setProps(loaded.props);
      setDoc((d) => ({ key: d.key + 1, content: loaded.content, path, name }));
      setDirty(false);
      pushRecent(path);
      if (loaded.warnings.length)
        setAlert({
          title: '문서 열기 알림',
          message: (
            <>
              <p>문서를 열었지만 일부 요소는 아직 지원되지 않습니다:</p>
              <ul>
                {loaded.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          ),
        });
    } catch (e: any) {
      setAlert({ title: '열기 실패', message: `문서를 열 수 없습니다.\n${e?.message || e}` });
    } finally {
      setBusy(null);
    }
  }, [recent]);

  const open = async () => {
    if (!confirmDiscard()) return;
    const f = await openDocument();
    if (f) await loadBytes(f.data, f.name, f.path);
  };
  const openRecent = async (p: string) => {
    if (!confirmDiscard()) return;
    const f = await readPath(p);
    if (f) await loadBytes(f.data, f.name, f.path);
    else setAlert({ title: '열기 실패', message: `파일을 찾을 수 없습니다:\n${p}` });
  };
  const newDoc = () => {
    if (!confirmDiscard()) return;
    setPageState(defaultPage());
    setDefaults(defaultDocDefaults());
    setProps(defaultProps());
    setDoc((d) => ({ key: d.key + 1, content: '<p></p>', path: null, name: '문서1.docx' }));
    setDirty(false);
  };

  const save = async (as = false): Promise<boolean> => {
    if (!editor || savingRef.current) return false;
    savingRef.current = true;
    setBusy('저장하는 중…');
    try {
      const bytes = await exportDocx(editor.getJSON(), page, defaults, props);
      const r = await saveDocument(as ? null : doc.path, bytes, doc.name);
      if (!r) return false;
      setDoc((d) => ({ ...d, path: r.path, name: r.name }));
      setDirty(false);
      pushRecent(r.path);
      return true;
    } catch (e: any) {
      setAlert({ title: '저장 실패', message: String(e?.message || e) });
      return false;
    } finally {
      savingRef.current = false;
      setBusy(null);
    }
  };

  const print = () => {
    if (window.api) window.api.print();
    else window.print();
  };
  const exportPdf = async () => {
    if (!window.api) return print();
    setBusy('PDF를 만드는 중…');
    try {
      await window.api.exportPdf(doc.name.replace(/\.docx$/i, '') + '.pdf', {
        landscape: page.orientation === 'landscape',
        widthMm: dims.w,
        heightMm: dims.h,
        header: page.headerText,
        footer: page.footerText,
      });
    } finally {
      setBusy(null);
    }
  };

  // Electron: 시작 파일, 닫기 전 저장 요청
  const saveRef = useRef(save);
  saveRef.current = save;
  const loadRef = useRef(loadBytes);
  loadRef.current = loadBytes;
  useEffect(() => {
    if (!window.api) return;
    window.api.onRequestSaveAndClose(async () => {
      if (await saveRef.current()) window.api!.closeConfirmed();
    });
    window.api.getInitialFile().then(async (p) => {
      if (!p) return;
      const f = await readPath(p);
      if (f) loadRef.current(f.data, f.name, f.path);
    });
  }, []);

  // 브라우저에서 닫기 경고
  useEffect(() => {
    if (window.api) return;
    const h = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  /* ---------------- 서식 복사 ---------------- */
  const capturePainter = (ed: Editor) => {
    const { $from } = ed.state.selection;
    const marks = (ed.state.storedMarks || $from.marks()).map((m) => m.toJSON());
    return { marks };
  };
  const applyPainter = (ed: Editor, p: { marks: any[] }) => {
    const ch = ed.chain().focus().unsetAllMarks();
    for (const m of p.marks) ch.setMark(m.type, m.attrs);
    ch.run();
  };
  const togglePainter = () => {
    if (!editor) return;
    setPainter((p) => (p ? null : capturePainter(editor)));
  };
  useEffect(() => {
    if (!editor || !painter) return;
    const up = () => {
      setTimeout(() => {
        if (!editor.state.selection.empty) {
          applyPainter(editor, painter);
          setPainter(null);
        }
      }, 0);
    };
    editor.view.dom.addEventListener('mouseup', up);
    return () => editor.view.dom.removeEventListener('mouseup', up);
  }, [editor, painter]);
  const clipboardFormat = useRef<{ marks: any[] } | null>(null);

  /* ---------------- 확대/축소 ---------------- */
  const fitWidth = () => {
    const w = scrollRef.current?.clientWidth || px.w;
    setZoom(Math.max(0.3, Math.min(3, +((w - 72) / px.w).toFixed(2))));
  };

  /* ---------------- 바로 가기 키 ---------------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === 'F12') {
        e.preventDefault();
        save(true);
      } else if (mod && !e.shiftKey && k === 's') {
        e.preventDefault();
        save();
      } else if (mod && e.shiftKey && k === 's') {
        e.preventDefault();
        save(true);
      } else if (mod && k === 'o') {
        e.preventDefault();
        open();
      } else if (mod && k === 'n') {
        e.preventDefault();
        newDoc();
      } else if (mod && k === 'p') {
        e.preventDefault();
        print();
      } else if (mod && k === 'f') {
        e.preventDefault();
        setDialog('find');
      } else if (mod && k === 'h') {
        e.preventDefault();
        setDialog('replace');
      } else if (mod && k === 'k') {
        e.preventDefault();
        setDialog('link');
      } else if (mod && e.key === ']' && editor) {
        e.preventDefault();
        const cur = parseFloat(editor.getAttributes('textStyle').fontSize || '') || defaults.fontSize;
        editor.chain().focus().setFontSize(`${cur + 1}pt`).run();
      } else if (mod && e.key === '[' && editor) {
        e.preventDefault();
        const cur = parseFloat(editor.getAttributes('textStyle').fontSize || '') || defaults.fontSize;
        editor.chain().focus().setFontSize(`${Math.max(1, cur - 1)}pt`).run();
      } else if (mod && e.shiftKey && k === 'c' && editor) {
        e.preventDefault();
        clipboardFormat.current = capturePainter(editor);
      } else if (mod && e.shiftKey && k === 'v' && editor && clipboardFormat.current) {
        e.preventDefault();
        applyPainter(editor, clipboardFormat.current);
      } else if (e.key === 'Escape' && painter) setPainter(null);
      else if (mod && (e.key === '=' || e.key === '+') && e.altKey) {
        e.preventDefault();
        setZoom((z) => Math.min(5, +(z + 0.1).toFixed(2)));
      } else if (mod && e.key === '-' && e.altKey) {
        e.preventDefault();
        setZoom((z) => Math.max(0.1, +(z - 0.1).toFixed(2)));
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // Ctrl+휠 확대/축소
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const h = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setZoom((z) => Math.max(0.1, Math.min(5, +(z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2))));
    };
    el.addEventListener('wheel', h, { passive: false });
    return () => el.removeEventListener('wheel', h);
  }, []);

  editorRef.current = editor;
  if (!editor) return null;

  const pages = editor.storage.pagination?.pages || 1;
  const words = (editor.state.doc.textBetween(0, editor.state.doc.content.size, ' ', ' ').match(/\S+/g) || []).length;

  // 현재 커서가 있는 페이지
  let curPage = 1;
  try {
    const coords = editor.view.coordsAtPos(editor.state.selection.head);
    const top = sheetRef.current?.getBoundingClientRect().top || 0;
    curPage = Math.min(pages, Math.max(1, Math.floor((coords.top - top) / zoom / (px.h + GAP)) + 1));
  } catch {
    /* 아직 렌더 전 */
  }

  const headings: { level: number; text: string; pos: number }[] = [];
  if (showNav)
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === 'heading' || (n.type.name === 'paragraph' && n.attrs.pStyle === 'Title')) headings.push({ level: n.attrs.level || 1, text: n.textContent, pos });
      return n.isBlock && !n.isTextblock;
    });

  const actions: RibbonActions = {
    newDoc,
    open,
    save: () => void save(),
    saveAs: () => void save(true),
    exportPdf,
    print,
    openRecent,
    recent,
    openDialog: setDialog,
    page,
    setPage,
    defaults,
    zoom,
    setZoom,
    fitWidth,
    showNav,
    toggleNav: () => setShowNav((v) => !v),
    spellcheck,
    toggleSpell: () => setSpellcheck((v) => !v),
    painterActive: !!painter,
    togglePainter,
    insertImage: async () => {
      const src = await pickImage();
      if (!src) return;
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => {});
      const maxW = px.w - px.ml - px.mr;
      const w = Math.min(img.naturalWidth || 300, maxW);
      const h = img.naturalWidth ? Math.round((w * img.naturalHeight) / img.naturalWidth) : undefined;
      editor.chain().focus().setImage({ src, width: Math.round(w), height: h }).run();
    },
    focusHeader: (which) => {
      const el = which === 'header' ? headerRef.current : footerRef.current;
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
    },
    isElectron: isElectron(),
  };

  const docStyle = {
    '--doc-font': defaults.fontFamily.split(',').map((f) => `"${f.trim().replace(/['"]/g, '')}"`).join(', '),
    '--doc-size': `${defaults.fontSize}pt`,
    '--doc-lh': String(defaults.lineHeight * 1.2),
    '--doc-sa': `${defaults.spaceAfter}pt`,
    '--doc-sb': `${defaults.spaceBefore}pt`,
    width: px.w,
    paddingTop: px.mt,
    paddingBottom: px.mb,
    paddingLeft: px.ml,
    paddingRight: px.mr,
    transform: `scale(${zoom})`,
  } as React.CSSProperties;

  return (
    <div className={`app ${painter ? 'painting' : ''}`}>
      <style>{`@page { size: ${dims.w}mm ${dims.h}mm; margin: ${page.marginTop}mm ${page.marginRight}mm ${page.marginBottom}mm ${page.marginLeft}mm; }`}</style>
      <div className="titlebar">
        <div className="qat">
          <button title="저장 (Ctrl+S)" aria-label="저장" onClick={() => save()}>
            💾
          </button>
          <button title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={!editor.can().undo()} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().undo().run()}>
            ↶
          </button>
          <button title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={!editor.can().redo()} onMouseDown={(e) => e.preventDefault()} onClick={() => editor.chain().focus().redo().run()}>
            ↷
          </button>
        </div>
        <div className="doc-title">
          {doc.name.replace(/\.docx$/i, '')}
          {dirty && <span className="dirty"> • 저장되지 않음</span>}
        </div>
      </div>

      <Ribbon editor={editor} a={actions} />

      <div className="workspace">
        {showNav && (
          <aside className="nav-pane">
            <div className="nav-title">
              탐색
              <button className="modal-x" onClick={() => setShowNav(false)} aria-label="탐색 창 닫기">
                ✕
              </button>
            </div>
            {headings.length === 0 && <p className="muted">문서에 제목이 없습니다. 홈 › 스타일에서 '제목 1' 등을 적용하면 여기에 표시됩니다.</p>}
            {headings.map((h) => (
              <button
                key={h.pos}
                className="nav-item"
                style={{ paddingLeft: 8 + (h.level - 1) * 14 }}
                onClick={() => {
                  editor.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run();
                  (editor.view.nodeDOM(h.pos) as HTMLElement)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                }}
              >
                {h.text || '(빈 제목)'}
              </button>
            ))}
          </aside>
        )}

        <div className="scroller" ref={scrollRef}>
          <div className="zoom-box" style={{ width: px.w * zoom, height: sheetH * zoom }}>
            <div className="sheet" ref={sheetRef} style={docStyle} onMouseDown={(e) => e.target === e.currentTarget && editor.commands.focus('end')}>
              <div className="hf header" style={{ height: px.mt, left: 0, width: px.w }}>
                <input ref={headerRef} value={page.headerText} placeholder="머리글" aria-label="머리글" title="머리글 ({PAGE} = 쪽 번호)" onChange={(e) => setPage({ ...page, headerText: e.target.value })} />
                {page.headerText && <span className="hf-preview">{fillTokens(page.headerText, 1, pages)}</span>}
              </div>
              <EditorContent editor={editor} />
              <div className="hf footer" style={{ height: px.mb, left: 0, width: px.w }}>
                <input ref={footerRef} value={page.footerText} placeholder="바닥글" aria-label="바닥글" title="바닥글 ({PAGE} = 쪽 번호)" onChange={(e) => setPage({ ...page, footerText: e.target.value })} />
                {page.footerText && <span className="hf-preview">{fillTokens(page.footerText, pages, pages)}</span>}
              </div>
            </div>
          </div>
        </div>

        {(dialog === 'find' || dialog === 'replace') && <FindReplace key={dialog} editor={editor} replaceMode={dialog === 'replace'} onClose={() => { setDialog(null); editor.commands.focus(); }} />}
      </div>

      <div className="statusbar">
        <span>
          {curPage}/{pages} 페이지
        </span>
        <button className="sb-btn" onClick={() => setDialog('wordCount')}>
          {words.toLocaleString()} 단어
        </button>
        <span>한국어</span>
        {painter && <span className="sb-hint">서식 복사: 적용할 텍스트를 드래그하세요 (Esc 취소)</span>}
        {busy && <span className="sb-hint">{busy}</span>}
        <span className="spacer" />
        <button className="sb-btn" onClick={() => setZoom(Math.max(0.1, +(zoom - 0.1).toFixed(2)))} aria-label="축소">
          −
        </button>
        <input className="zoom-slider" type="range" min={0.1} max={3} step={0.05} value={zoom} onChange={(e) => setZoom(+e.target.value)} aria-label="확대/축소" />
        <button className="sb-btn" onClick={() => setZoom(Math.min(5, +(zoom + 0.1).toFixed(2)))} aria-label="확대">
          +
        </button>
        <button className="sb-btn zoom-pct" onClick={() => setZoom(1)} title="100%로">
          {Math.round(zoom * 100)}%
        </button>
      </div>

      {dialog === 'link' && <LinkDialog editor={editor} onClose={() => setDialog(null)} />}
      {dialog === 'paragraph' && <ParagraphDialog editor={editor} defaults={defaults} onClose={() => setDialog(null)} />}
      {dialog === 'pageSetup' && <PageSetupDialog page={page} onChange={setPage} onClose={() => setDialog(null)} />}
      {dialog === 'wordCount' && <WordCountDialog editor={editor} pages={pages} onClose={() => setDialog(null)} />}
      {dialog === 'symbol' && <SymbolDialog onPick={(s) => editor.chain().focus().insertContent(s).run()} onClose={() => setDialog(null)} />}
      {dialog === 'props' && <PropertiesDialog props={props} onChange={(p) => { setProps(p); setDirty(true); }} info={{ path: doc.path, pages, words }} onClose={() => setDialog(null)} />}
      {dialog === 'listStart' && (
        <PromptDialog
          title="번호 매기기 값 설정"
          label="시작 번호"
          initial={String(editor.getAttributes('orderedList').start || 1)}
          onOk={(v) => {
            const n = parseInt(v, 10);
            if (!n || n < 0) return;
            if (!editor.isActive('orderedList')) editor.chain().focus().toggleOrderedList().run();
            editor.chain().focus().updateAttributes('orderedList', { start: n }).run();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {alert && <AlertDialog title={alert.title} message={alert.message} onClose={() => { setAlert(null); setTimeout(() => editor.commands.focus(), 0); }} />}
    </div>
  );
}
