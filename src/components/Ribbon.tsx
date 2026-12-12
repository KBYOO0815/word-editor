import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { Icon } from './Icons';
import { FONT_LIST, FONT_SIZES, HIGHLIGHT_COLORS, PAPER_SIZES, type PageSettings, type DocDefaults } from '../docModel';

export type DialogName = 'link' | 'find' | 'replace' | 'paragraph' | 'pageSetup' | 'wordCount' | 'symbol' | 'props' | 'listStart';

export interface RibbonActions {
  newDoc(): void;
  open(): void;
  save(): void;
  saveAs(): void;
  exportPdf(): void;
  print(): void;
  openRecent(path: string): void;
  recent: string[];
  openDialog(d: DialogName): void;
  page: PageSettings;
  setPage(p: PageSettings): void;
  defaults: DocDefaults;
  zoom: number;
  setZoom(z: number): void;
  fitWidth(): void;
  showNav: boolean;
  toggleNav(): void;
  spellcheck: boolean;
  toggleSpell(): void;
  painterActive: boolean;
  togglePainter(): void;
  insertImage(): void;
  focusHeader(which: 'header' | 'footer'): void;
  isElectron: boolean;
}

/* ---------------- 공통 위젯 ---------------- */
const keep = (e: React.MouseEvent) => e.preventDefault(); // 에디터 선택 유지

function Btn(p: { title: string; onClick: () => void; active?: boolean; disabled?: boolean; children: ReactNode; big?: boolean; label?: string; className?: string }) {
  return (
    <button
      className={`rb ${p.big ? 'big' : ''} ${p.active ? 'on' : ''} ${p.className || ''}`}
      title={p.title}
      aria-label={p.title}
      aria-pressed={p.active}
      disabled={p.disabled}
      onMouseDown={keep}
      onClick={p.onClick}
    >
      <span className="ico">{p.children}</span>
      {p.label && <span className="lbl">{p.label}</span>}
    </button>
  );
}

function Drop(p: { title: string; button: ReactNode; children: (close: () => void) => ReactNode; big?: boolean; label?: string; className?: string; split?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className={`drop ${p.className || ''}`} ref={ref}>
      {p.split ? (
        <span className="split">
          <button className="rb" title={p.title} aria-label={p.title} onMouseDown={keep} onClick={p.split}>
            <span className="ico">{p.button}</span>
          </button>
          <button className="rb caret-only" title={p.title + ' 옵션'} aria-label={p.title + ' 옵션'} onMouseDown={keep} onClick={() => setOpen(!open)}>
            ▾
          </button>
        </span>
      ) : (
        <button className={`rb ${p.big ? 'big' : ''} ${open ? 'on' : ''}`} title={p.title} aria-label={p.title} aria-expanded={open} onMouseDown={keep} onClick={() => setOpen(!open)}>
          <span className="ico">{p.button}</span>
          {p.label && <span className="lbl">{p.label} ▾</span>}
          {!p.label && <span className="caret">▾</span>}
        </button>
      )}
      {open && (
        <div className="popover" onMouseDown={(e) => (e.target as HTMLElement).tagName !== 'INPUT' && e.preventDefault()}>
          {p.children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function Group(p: { title: string; children: ReactNode; onLauncher?: () => void }) {
  return (
    <div className="group">
      <div className="group-body">{p.children}</div>
      <div className="group-title">
        {p.title}
        {p.onLauncher && (
          <button className="launcher" title={`${p.title} 설정`} onMouseDown={keep} onClick={p.onLauncher}>
            ⇲
          </button>
        )}
      </div>
    </div>
  );
}

const THEME = ['#000000', '#FFFFFF', '#E7E6E6', '#44546A', '#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47'];
const STANDARD = ['#C00000', '#FF0000', '#FFC000', '#FFFF00', '#92D050', '#00B050', '#00B0F0', '#0070C0', '#002060', '#7030A0'];
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(f > 0 ? c + (255 - c) * f : c * (1 + f)));
  return '#' + ch.map((c) => c.toString(16).padStart(2, '0')).join('').toUpperCase();
}

function ColorGrid({ onPick, noneLabel, colors }: { onPick: (c: string | null) => void; noneLabel: string; colors?: string[] }) {
  return (
    <div className="colors">
      <button className="menu-item" onClick={() => onPick(null)}>
        {noneLabel}
      </button>
      {colors ? (
        <div className="swatches">
          {colors.map((c) => (
            <button key={c} className="sw" style={{ background: c }} title={c} onClick={() => onPick(c)} />
          ))}
        </div>
      ) : (
        <>
          <div className="pal-title">테마 색</div>
          <div className="swatches">
            {THEME.map((c) => (
              <button key={c} className="sw" style={{ background: c }} title={c} onClick={() => onPick(c)} />
            ))}
            {[0.8, 0.6, 0.4, -0.25, -0.5].map((f) =>
              THEME.map((c) => {
                const v = shade(c, c === '#FFFFFF' ? -Math.abs(f) / 2 - 0.05 : c === '#000000' ? Math.abs(f) : f);
                return <button key={c + f} className="sw" style={{ background: v }} title={v} onClick={() => onPick(v)} />;
              }),
            )}
          </div>
          <div className="pal-title">표준 색</div>
          <div className="swatches">
            {STANDARD.map((c) => (
              <button key={c} className="sw" style={{ background: c }} title={c} onClick={() => onPick(c)} />
            ))}
          </div>
          <label className="menu-item custom-color">
            다른 색… <input type="color" onChange={(e) => onPick(e.target.value.toUpperCase())} />
          </label>
        </>
      )}
    </div>
  );
}

function TableGrid({ onPick }: { onPick: (r: number, c: number) => void }) {
  const [h, setH] = useState<[number, number]>([0, 0]);
  return (
    <div className="tgrid-wrap">
      <div className="pal-title">{h[0] ? `${h[1]} × ${h[0]} 표` : '표 삽입'}</div>
      <div className="tgrid" onMouseLeave={() => setH([0, 0])}>
        {Array.from({ length: 8 }, (_, r) =>
          Array.from({ length: 10 }, (_, c) => (
            <div key={r + '-' + c} className={`tcell ${r < h[0] && c < h[1] ? 'hl' : ''}`} onMouseEnter={() => setH([r + 1, c + 1])} onClick={() => onPick(r + 1, c + 1)} />
          )),
        )}
      </div>
    </div>
  );
}

/* ---------------- 리본 ---------------- */
const TABS = ['파일', '홈', '삽입', '레이아웃', '검토', '보기'] as const;

export function Ribbon({ editor, a }: { editor: Editor; a: RibbonActions }) {
  const [tab, setTab] = useState<string>('홈');
  const [fileOpen, setFileOpen] = useState(false);
  const inTable = editor.isActive('table');
  const shownTab = tab === '표' && !inTable ? '홈' : tab;
  const c = () => editor.chain().focus();

  const ts = editor.getAttributes('textStyle');
  const curFont = (ts.fontFamily || a.defaults.fontFamily).split(',')[0].replace(/['"]/g, '').trim();
  const curSize = ts.fontSize ? parseFloat(ts.fontSize) : a.defaults.fontSize;
  const [fontInput, setFontInput] = useState(curFont);
  const [sizeInput, setSizeInput] = useState(String(curSize));
  useEffect(() => setFontInput(curFont), [curFont]);
  useEffect(() => setSizeInput(String(curSize)), [curSize]);
  const [lastColor, setLastColor] = useState('#C00000');
  const [lastHl, setLastHl] = useState('#FFFF00');

  const applySize = (v: number) => {
    if (v >= 1 && v <= 1638) c().setFontSize(`${v}pt`).run();
  };
  const grow = (dir: 1 | -1) => {
    const list = FONT_SIZES;
    const next = dir > 0 ? list.find((s) => s > curSize) || curSize + 10 : [...list].reverse().find((s) => s < curSize) || Math.max(1, curSize - 1);
    applySize(next);
  };
  const changeCase = (mode: 'upper' | 'lower' | 'sentence' | 'title' | 'toggle') => {
    const { state, view } = editor;
    const { from, to, empty } = state.selection;
    if (empty) return;
    const tr = state.tr;
    let startOfSentence = true;
    const segs: { pos: number; text: string; marks: any }[] = [];
    state.doc.nodesBetween(from, to, (n, pos) => {
      if (n.isText) {
        const s = Math.max(from, pos);
        const e = Math.min(to, pos + n.nodeSize);
        segs.push({ pos: s, text: n.text!.slice(s - pos, e - pos), marks: n.marks });
      }
    });
    for (const sg of segs) {
      let out = '';
      for (let i = 0; i < sg.text.length; i++) {
        const ch = sg.text[i];
        const prev = i > 0 ? sg.text[i - 1] : ' ';
        switch (mode) {
          case 'upper':
            out += ch.toUpperCase();
            break;
          case 'lower':
            out += ch.toLowerCase();
            break;
          case 'toggle':
            out += ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
            break;
          case 'title':
            out += /\s/.test(prev) ? ch.toUpperCase() : ch.toLowerCase();
            break;
          case 'sentence':
            out += startOfSentence && /\S/.test(ch) ? ch.toUpperCase() : ch.toLowerCase();
            if (/\S/.test(ch)) startOfSentence = /[.!?]/.test(ch);
            break;
        }
      }
      sg.text = out;
    }
    for (const sg of segs.reverse()) tr.replaceWith(sg.pos, sg.pos + sg.text.length, state.schema.text(sg.text, sg.marks));
    view.dispatch(tr);
  };

  const styleBtn = (label: string, active: boolean, apply: () => void, css: React.CSSProperties) => (
    <button className={`style-card ${active ? 'on' : ''}`} onMouseDown={keep} onClick={apply} title={label}>
      <span style={css}>가나AaBb</span>
      <small>{label}</small>
    </button>
  );
  const pStyle = editor.getAttributes('paragraph').pStyle;
  const lineH = editor.getAttributes('paragraph').lineHeight ?? editor.getAttributes('heading').lineHeight ?? a.defaults.lineHeight;

  return (
    <div className="ribbon">
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={shownTab === t}
            className={`tab ${t === '파일' ? 'file-tab' : ''} ${shownTab === t ? 'sel' : ''}`}
            onClick={() => (t === '파일' ? setFileOpen(true) : setTab(t))}
          >
            {t}
          </button>
        ))}
        {inTable && (
          <button role="tab" aria-selected={shownTab === '표'} className={`tab ctx ${shownTab === '표' ? 'sel' : ''}`} onClick={() => setTab('표')}>
            표 레이아웃
          </button>
        )}
      </div>

      <div className="panel">
        {shownTab === '홈' && (
          <>
            <Group title="클립보드">
              <Btn big title="붙여넣기 (Ctrl+V)" label="붙여넣기" onClick={() => { editor.commands.focus(); document.execCommand('paste'); }}>
                <Icon.paste />
              </Btn>
              <div className="col">
                <Btn title="잘라내기 (Ctrl+X)" onClick={() => { editor.commands.focus(); document.execCommand('cut'); }}>
                  <Icon.cut />
                </Btn>
                <Btn title="복사 (Ctrl+C)" onClick={() => { editor.commands.focus(); document.execCommand('copy'); }}>
                  <Icon.copy />
                </Btn>
                <Btn title="서식 복사 (선택 후 클릭, 다른 곳을 드래그하면 적용)" active={a.painterActive} onClick={a.togglePainter}>
                  <Icon.painter />
                </Btn>
              </div>
            </Group>

            <Group title="글꼴">
              <div className="rows">
                <div className="row">
                  <input
                    className="font-name"
                    list="font-list"
                    title="글꼴"
                    aria-label="글꼴"
                    value={fontInput}
                    onChange={(e) => {
                      setFontInput(e.target.value);
                      if (FONT_LIST.includes(e.target.value)) c().setFontFamily(e.target.value).run();
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && c().setFontFamily(fontInput).run()}
                    onFocus={(e) => e.target.select()}
                  />
                  <datalist id="font-list">
                    {FONT_LIST.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                  <input
                    className="font-size"
                    list="size-list"
                    title="글꼴 크기"
                    aria-label="글꼴 크기"
                    value={sizeInput}
                    onChange={(e) => {
                      setSizeInput(e.target.value);
                      if (FONT_SIZES.includes(Number(e.target.value))) applySize(Number(e.target.value));
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && applySize(parseFloat(sizeInput))}
                    onFocus={(e) => e.target.select()}
                  />
                  <datalist id="size-list">
                    {FONT_SIZES.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  <Btn title="글꼴 크기 크게 (Ctrl+])" onClick={() => grow(1)}>
                    <span className="glyph">A<sup>▲</sup></span>
                  </Btn>
                  <Btn title="글꼴 크기 작게 (Ctrl+[)" onClick={() => grow(-1)}>
                    <span className="glyph small">A<sup>▼</sup></span>
                  </Btn>
                  <Drop title="대/소문자 바꾸기" button={<span className="glyph">Aa</span>}>
                    {(close) => (
                      <div className="menu">
                        {(
                          [
                            ['sentence', '문장의 첫 글자를 대문자로'],
                            ['lower', '소문자로'],
                            ['upper', '대문자로'],
                            ['title', '각 단어의 첫 글자를 대문자로'],
                            ['toggle', '대/소문자 전환'],
                          ] as const
                        ).map(([k, l]) => (
                          <button key={k} className="menu-item" onClick={() => { changeCase(k); close(); }}>
                            {l}
                          </button>
                        ))}
                      </div>
                    )}
                  </Drop>
                  <Btn title="모든 서식 지우기" onClick={() => c().unsetAllMarks().clearNodes().setParagraphFormat({ lineHeight: null, spaceAfter: null, spaceBefore: null, indentLeft: null, indentRight: null, firstLine: null, pStyle: null }).unsetTextAlign().run()}>
                    <Icon.clear />
                  </Btn>
                </div>
                <div className="row">
                  <Btn title="굵게 (Ctrl+B)" active={editor.isActive('bold')} onClick={() => c().toggleBold().run()}>
                    <b className="glyph">가</b>
                  </Btn>
                  <Btn title="기울임꼴 (Ctrl+I)" active={editor.isActive('italic')} onClick={() => c().toggleItalic().run()}>
                    <i className="glyph serif">가</i>
                  </Btn>
                  <Btn title="밑줄 (Ctrl+U)" active={editor.isActive('underline')} onClick={() => c().toggleUnderline().run()}>
                    <u className="glyph">가</u>
                  </Btn>
                  <Btn title="취소선" active={editor.isActive('strike')} onClick={() => c().toggleStrike().run()}>
                    <s className="glyph">가</s>
                  </Btn>
                  <Btn title="아래 첨자 (Ctrl+=)" active={editor.isActive('subscript')} onClick={() => c().toggleSubscript().run()}>
                    <span className="glyph">x<sub>2</sub></span>
                  </Btn>
                  <Btn title="위 첨자 (Ctrl+Shift++)" active={editor.isActive('superscript')} onClick={() => c().toggleSuperscript().run()}>
                    <span className="glyph">x<sup>2</sup></span>
                  </Btn>
                  <Drop
                    title="텍스트 강조 색"
                    split={() => c().toggleHighlight({ color: lastHl }).run()}
                    button={
                      <span className="glyph hl-glyph">
                        ab<span className="bar" style={{ background: lastHl }} />
                      </span>
                    }
                  >
                    {(close) => (
                      <ColorGrid
                        noneLabel="색 없음"
                        colors={Object.values(HIGHLIGHT_COLORS)}
                        onPick={(col) => {
                          if (col) {
                            setLastHl(col);
                            c().setHighlight({ color: col }).run();
                          } else c().unsetHighlight().unsetBackgroundColor().run();
                          close();
                        }}
                      />
                    )}
                  </Drop>
                  <Drop
                    title="글꼴 색"
                    split={() => c().setColor(lastColor).run()}
                    button={
                      <span className="glyph">
                        가<span className="bar" style={{ background: lastColor }} />
                      </span>
                    }
                  >
                    {(close) => (
                      <ColorGrid
                        noneLabel="자동"
                        onPick={(col) => {
                          if (col) {
                            setLastColor(col);
                            c().setColor(col).run();
                          } else c().unsetColor().run();
                          close();
                        }}
                      />
                    )}
                  </Drop>
                </div>
              </div>
            </Group>

            <Group title="단락" onLauncher={() => a.openDialog('paragraph')}>
              <div className="rows">
                <div className="row">
                  <Drop title="글머리 기호" split={() => c().toggleBulletList().run()} button={<Icon.bullets />}>
                    {(close) => (
                      <div className="menu">
                        <button className="menu-item" onClick={() => { c().toggleBulletList().run(); close(); }}>
                          ● 글머리 기호 목록
                        </button>
                        <button className="menu-item" onClick={() => { c().liftListItem('listItem').run(); close(); }}>
                          없음
                        </button>
                      </div>
                    )}
                  </Drop>
                  <Drop title="번호 매기기" split={() => c().toggleOrderedList().run()} button={<Icon.numbers />}>
                    {(close) => (
                      <div className="menu">
                        {[
                          ['1', '1. 2. 3.'],
                          ['a', 'a. b. c.'],
                          ['A', 'A. B. C.'],
                          ['i', 'i. ii. iii.'],
                          ['I', 'I. II. III.'],
                        ].map(([t, l]) => (
                          <button
                            key={t}
                            className="menu-item"
                            onClick={() => {
                              if (!editor.isActive('orderedList')) c().toggleOrderedList().run();
                              c().updateAttributes('orderedList', { type: t }).run();
                              close();
                            }}
                          >
                            {l}
                          </button>
                        ))}
                        <button
                          className="menu-item"
                          onClick={() => {
                            close();
                            a.openDialog('listStart');
                          }}
                        >
                          번호 매기기 값 설정…
                        </button>
                      </div>
                    )}
                  </Drop>
                  <Btn title="내어쓰기 (Shift+Tab)" onClick={() => c().changeIndent(-36).run()}>
                    <Icon.outdent />
                  </Btn>
                  <Btn title="들여쓰기 (Tab)" onClick={() => c().changeIndent(36).run()}>
                    <Icon.indent />
                  </Btn>
                </div>
                <div className="row">
                  {(
                    [
                      ['left', '왼쪽 맞춤 (Ctrl+L)', Icon.alignLeft],
                      ['center', '가운데 맞춤 (Ctrl+E)', Icon.alignCenter],
                      ['right', '오른쪽 맞춤 (Ctrl+R)', Icon.alignRight],
                      ['justify', '양쪽 맞춤 (Ctrl+J)', Icon.alignJustify],
                    ] as const
                  ).map(([al, t, I]) => (
                    <Btn key={al} title={t} active={editor.isActive({ textAlign: al }) || (al === 'left' && !['center', 'right', 'justify'].some((x) => editor.isActive({ textAlign: x })))} onClick={() => c().setTextAlign(al).run()}>
                      <I />
                    </Btn>
                  ))}
                  <Drop title="줄 및 단락 간격" button={<Icon.lineSpacing />}>
                    {(close) => (
                      <div className="menu">
                        {[1.0, 1.08, 1.15, 1.5, 2.0, 2.5, 3.0].map((v) => (
                          <button key={v} className={`menu-item ${Math.abs(lineH - v) < 0.01 ? 'checked' : ''}`} onClick={() => { c().setParagraphFormat({ lineHeight: v }).run(); close(); }}>
                            {v.toFixed(v === 1.08 || v === 1.15 ? 2 : 1)}
                          </button>
                        ))}
                        <hr />
                        <button className="menu-item" onClick={() => { c().setParagraphFormat({ spaceBefore: 12 }).run(); close(); }}>
                          단락 앞에 공백 추가
                        </button>
                        <button className="menu-item" onClick={() => { c().setParagraphFormat({ spaceBefore: 0 }).run(); close(); }}>
                          단락 앞 공백 제거
                        </button>
                        <button className="menu-item" onClick={() => { c().setParagraphFormat({ spaceAfter: 8 }).run(); close(); }}>
                          단락 뒤에 공백 추가
                        </button>
                        <button className="menu-item" onClick={() => { c().setParagraphFormat({ spaceAfter: 0 }).run(); close(); }}>
                          단락 뒤 공백 제거
                        </button>
                        <hr />
                        <button className="menu-item" onClick={() => { close(); a.openDialog('paragraph'); }}>
                          줄 간격 옵션…
                        </button>
                      </div>
                    )}
                  </Drop>
                  <Drop title="음영" button={<Icon.shade />}>
                    {(close) => (
                      <ColorGrid
                        noneLabel="색 없음"
                        onPick={(col) => {
                          if (editor.isActive('table')) c().setCellAttribute('backgroundColor', col).run();
                          else if (col) c().setBackgroundColor(col).run();
                          else c().unsetBackgroundColor().run();
                          close();
                        }}
                      />
                    )}
                  </Drop>
                </div>
              </div>
            </Group>

            <Group title="스타일">
              <div className="styles">
                {styleBtn('표준', editor.isActive('paragraph') && !pStyle && !editor.isActive('codeBlock'), () => c().setParagraph().setParagraphFormat({ pStyle: null }).run(), {})}
                {styleBtn('제목 1', editor.isActive('heading', { level: 1 }), () => c().setHeading({ level: 1 }).run(), { color: '#2F5496', fontSize: 15 })}
                {styleBtn('제목 2', editor.isActive('heading', { level: 2 }), () => c().setHeading({ level: 2 }).run(), { color: '#2F5496', fontSize: 13 })}
                {styleBtn('제목 3', editor.isActive('heading', { level: 3 }), () => c().setHeading({ level: 3 }).run(), { color: '#1F3763', fontSize: 12 })}
                {styleBtn('제목', pStyle === 'Title', () => c().setParagraph().setParagraphFormat({ pStyle: 'Title' }).run(), { fontSize: 15 })}
                {styleBtn('부제', pStyle === 'Subtitle', () => c().setParagraph().setParagraphFormat({ pStyle: 'Subtitle' }).run(), { color: '#5A5A5A' })}
                {styleBtn('인용', pStyle === 'Quote', () => c().setParagraph().setParagraphFormat({ pStyle: 'Quote' }).run(), { fontStyle: 'italic', color: '#404040' })}
                {styleBtn('코드', editor.isActive('codeBlock'), () => c().toggleCodeBlock().run(), { fontFamily: 'Consolas' })}
                <Drop title="스타일 더 보기" button={<span>⋯</span>}>
                  {(close) => (
                    <div className="menu">
                      {[4, 5, 6].map((l) => (
                        <button key={l} className="menu-item" onClick={() => { c().setHeading({ level: l as any }).run(); close(); }}>
                          제목 {l}
                        </button>
                      ))}
                    </div>
                  )}
                </Drop>
              </div>
            </Group>

            <Group title="편집">
              <div className="col">
                <Btn title="찾기 (Ctrl+F)" label="찾기" onClick={() => a.openDialog('find')}>
                  <Icon.find />
                </Btn>
                <Btn title="바꾸기 (Ctrl+H)" label="바꾸기" onClick={() => a.openDialog('replace')}>
                  <Icon.replace />
                </Btn>
                <Btn title="모두 선택 (Ctrl+A)" label="선택" onClick={() => c().selectAll().run()}>
                  <Icon.select />
                </Btn>
              </div>
            </Group>
          </>
        )}

        {shownTab === '삽입' && (
          <>
            <Group title="페이지">
              <Btn big title="페이지 나누기 (Ctrl+Enter)" label="페이지 나누기" onClick={() => c().setPageBreak().run()}>
                <Icon.pageBreak />
              </Btn>
            </Group>
            <Group title="표">
              <Drop big title="표 삽입" label="표" button={<Icon.table />}>
                {(close) => (
                  <TableGrid
                    onPick={(r, col) => {
                      c().insertTable({ rows: r, cols: col, withHeaderRow: false }).run();
                      close();
                    }}
                  />
                )}
              </Drop>
            </Group>
            <Group title="일러스트레이션">
              <Btn big title="그림 삽입" label="그림" onClick={a.insertImage}>
                <Icon.image />
              </Btn>
              <Btn big title="가로줄" label="가로줄" onClick={() => c().setHorizontalRule().run()}>
                <Icon.hr />
              </Btn>
            </Group>
            <Group title="링크">
              <Btn big title="링크 (Ctrl+K)" label="링크" onClick={() => a.openDialog('link')}>
                <Icon.link />
              </Btn>
            </Group>
            <Group title="머리글/바닥글">
              <Btn big title="머리글 편집" label="머리글" onClick={() => a.focusHeader('header')}>
                <Icon.header />
              </Btn>
              <Btn big title="바닥글 편집" label="바닥글" onClick={() => a.focusHeader('footer')}>
                <Icon.footer />
              </Btn>
              <Drop big title="페이지 번호" label="페이지 번호" button={<Icon.pageNum />}>
                {(close) => (
                  <div className="menu">
                    <button className="menu-item" onClick={() => { a.setPage({ ...a.page, headerText: '{PAGE}' }); close(); }}>
                      페이지 위쪽
                    </button>
                    <button className="menu-item" onClick={() => { a.setPage({ ...a.page, footerText: '{PAGE}' }); close(); }}>
                      페이지 아래쪽
                    </button>
                    <button className="menu-item" onClick={() => { a.setPage({ ...a.page, footerText: '{PAGE} / {PAGES}' }); close(); }}>
                      페이지 아래쪽 (1 / N)
                    </button>
                    <button className="menu-item" onClick={() => { a.setPage({ ...a.page, footerText: a.page.footerText.replace(/\s*\/?\s*\{PAGES?\}/g, ''), headerText: a.page.headerText.replace(/\s*\/?\s*\{PAGES?\}/g, '') }); close(); }}>
                      페이지 번호 제거
                    </button>
                  </div>
                )}
              </Drop>
            </Group>
            <Group title="텍스트">
              <Drop big title="날짜 및 시간" label="날짜/시간" button={<Icon.date />}>
                {(close) => {
                  const d = new Date();
                  const fmts = [
                    d.toLocaleDateString('ko-KR'),
                    d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }),
                    d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }),
                    d.toISOString().slice(0, 10),
                    d.toLocaleString('ko-KR'),
                    d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
                    d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
                  ];
                  return (
                    <div className="menu">
                      {fmts.map((f) => (
                        <button key={f} className="menu-item" onClick={() => { c().insertContent(f).run(); close(); }}>
                          {f}
                        </button>
                      ))}
                    </div>
                  );
                }}
              </Drop>
            </Group>
            <Group title="기호">
              <Btn big title="기호 삽입" label="기호" onClick={() => a.openDialog('symbol')}>
                <Icon.symbol />
              </Btn>
            </Group>
          </>
        )}

        {shownTab === '레이아웃' && (
          <>
            <Group title="페이지 설정" onLauncher={() => a.openDialog('pageSetup')}>
              <Drop big title="여백" label="여백" button={<Icon.margins />}>
                {(close) => (
                  <div className="menu">
                    {(
                      [
                        ['보통', 25.4, 25.4, 25.4, 25.4],
                        ['좁게', 12.7, 12.7, 12.7, 12.7],
                        ['중간', 25.4, 25.4, 19.1, 19.1],
                        ['넓게', 25.4, 25.4, 50.8, 50.8],
                        ['한국 공문서', 20, 15, 20, 20],
                      ] as const
                    ).map(([n, t, b, l, r]) => (
                      <button key={n} className="menu-item" onClick={() => { a.setPage({ ...a.page, marginTop: t, marginBottom: b, marginLeft: l, marginRight: r }); close(); }}>
                        <b>{n}</b> <small>위 {t} 아래 {b} 왼쪽 {l} 오른쪽 {r} mm</small>
                      </button>
                    ))}
                    <hr />
                    <button className="menu-item" onClick={() => { close(); a.openDialog('pageSetup'); }}>
                      사용자 지정 여백…
                    </button>
                  </div>
                )}
              </Drop>
              <Drop big title="용지 방향" label="용지 방향" button={<Icon.orientation />}>
                {(close) => (
                  <div className="menu">
                    <button className={`menu-item ${a.page.orientation === 'portrait' ? 'checked' : ''}`} onClick={() => { a.setPage({ ...a.page, orientation: 'portrait' }); close(); }}>
                      세로
                    </button>
                    <button className={`menu-item ${a.page.orientation === 'landscape' ? 'checked' : ''}`} onClick={() => { a.setPage({ ...a.page, orientation: 'landscape' }); close(); }}>
                      가로
                    </button>
                  </div>
                )}
              </Drop>
              <Drop big title="크기" label="크기" button={<Icon.size />}>
                {(close) => (
                  <div className="menu">
                    {Object.entries(PAPER_SIZES).map(([k, s]) => (
                      <button key={k} className={`menu-item ${Math.abs(a.page.width - s.w) < 1 && Math.abs(a.page.height - s.h) < 1 ? 'checked' : ''}`} onClick={() => { a.setPage({ ...a.page, width: s.w, height: s.h }); close(); }}>
                        {s.label}
                      </button>
                    ))}
                    <hr />
                    <button className="menu-item" onClick={() => { close(); a.openDialog('pageSetup'); }}>
                      기타 용지 크기…
                    </button>
                  </div>
                )}
              </Drop>
              <Btn big title="나누기" label="나누기" onClick={() => c().setPageBreak().run()}>
                <Icon.pageBreak />
              </Btn>
            </Group>
            <Group title="단락" onLauncher={() => a.openDialog('paragraph')}>
              <ParaNumbers editor={editor} defaults={a.defaults} />
            </Group>
          </>
        )}

        {shownTab === '검토' && (
          <>
            <Group title="언어 교정">
              <Btn big title="맞춤법 검사 표시 (오른쪽 클릭으로 추천 단어)" label="맞춤법 검사" active={a.spellcheck} onClick={a.toggleSpell}>
                <Icon.spell />
              </Btn>
              <Btn big title="단어 개수" label="단어 개수" onClick={() => a.openDialog('wordCount')}>
                <Icon.count />
              </Btn>
            </Group>
          </>
        )}

        {shownTab === '보기' && (
          <>
            <Group title="표시">
              <Btn big title="탐색 창" label="탐색 창" active={a.showNav} onClick={a.toggleNav}>
                <Icon.nav />
              </Btn>
            </Group>
            <Group title="확대/축소">
              <Btn big title="확대" label="확대" onClick={() => a.setZoom(Math.min(5, +(a.zoom + 0.1).toFixed(2)))}>
                <Icon.zoomIn />
              </Btn>
              <Btn big title="축소" label="축소" onClick={() => a.setZoom(Math.max(0.1, +(a.zoom - 0.1).toFixed(2)))}>
                <Icon.zoomOut />
              </Btn>
              <Btn big title="100%" label="100%" onClick={() => a.setZoom(1)}>
                <span className="glyph">100</span>
              </Btn>
              <Btn big title="페이지 너비" label="페이지 너비" onClick={a.fitWidth}>
                <Icon.pageWidth />
              </Btn>
            </Group>
          </>
        )}

        {shownTab === '표' && inTable && (
          <>
            <Group title="행 및 열">
              <Btn big title="위에 삽입" label="위에 삽입" onClick={() => c().addRowBefore().run()}>
                <Icon.rowAbove />
              </Btn>
              <Btn big title="아래에 삽입" label="아래에 삽입" onClick={() => c().addRowAfter().run()}>
                <Icon.rowBelow />
              </Btn>
              <Btn big title="왼쪽에 삽입" label="왼쪽에 삽입" onClick={() => c().addColumnBefore().run()}>
                <Icon.colLeft />
              </Btn>
              <Btn big title="오른쪽에 삽입" label="오른쪽에 삽입" onClick={() => c().addColumnAfter().run()}>
                <Icon.colRight />
              </Btn>
              <Drop big title="삭제" label="삭제" button={<Icon.del />}>
                {(close) => (
                  <div className="menu">
                    <button className="menu-item" onClick={() => { c().deleteRow().run(); close(); }}>
                      행 삭제
                    </button>
                    <button className="menu-item" onClick={() => { c().deleteColumn().run(); close(); }}>
                      열 삭제
                    </button>
                    <button className="menu-item" onClick={() => { c().deleteTable().run(); close(); }}>
                      표 삭제
                    </button>
                  </div>
                )}
              </Drop>
            </Group>
            <Group title="병합">
              <Btn big title="셀 병합" label="셀 병합" disabled={!editor.can().mergeCells()} onClick={() => c().mergeCells().run()}>
                <Icon.merge />
              </Btn>
              <Btn big title="셀 분할" label="셀 분할" disabled={!editor.can().splitCell()} onClick={() => c().splitCell().run()}>
                <Icon.split />
              </Btn>
            </Group>
            <Group title="표 스타일">
              <Btn big title="머리글 행" label="머리글 행" onClick={() => c().toggleHeaderRow().run()}>
                <Icon.headerRow />
              </Btn>
              <Drop big title="셀 음영" label="음영" button={<Icon.shade />}>
                {(close) => (
                  <ColorGrid
                    noneLabel="색 없음"
                    onPick={(col) => {
                      c().setCellAttribute('backgroundColor', col).run();
                      close();
                    }}
                  />
                )}
              </Drop>
            </Group>
          </>
        )}
      </div>

      {fileOpen && <Backstage a={a} onClose={() => setFileOpen(false)} />}
    </div>
  );
}

function ParaNumbers({ editor, defaults }: { editor: Editor; defaults: DocDefaults }) {
  const at = { ...editor.getAttributes('paragraph'), ...editor.getAttributes('heading') };
  const field = (label: string, key: 'indentLeft' | 'indentRight' | 'spaceBefore' | 'spaceAfter', fallback: number) => (
    <label className="mini-field">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        step={key.startsWith('indent') ? 9 : 2}
        value={at[key] ?? fallback}
        onChange={(e) => editor.chain().setParagraphFormat({ [key]: Number(e.target.value) }).run()}
      />
      <em>pt</em>
    </label>
  );
  return (
    <div className="para-nums">
      <div>
        <div className="mini-title">들여쓰기</div>
        {field('왼쪽', 'indentLeft', 0)}
        {field('오른쪽', 'indentRight', 0)}
      </div>
      <div>
        <div className="mini-title">간격</div>
        {field('앞', 'spaceBefore', defaults.spaceBefore)}
        {field('뒤', 'spaceAfter', defaults.spaceAfter)}
      </div>
    </div>
  );
}

function Backstage({ a, onClose }: { a: RibbonActions; onClose: () => void }) {
  const run = (f: () => void) => () => {
    onClose();
    f();
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="backstage">
      <nav>
        <button className="back" onClick={onClose}>
          ← 돌아가기
        </button>
        <button onClick={run(a.newDoc)}>새로 만들기</button>
        <button onClick={run(a.open)}>열기</button>
        <button onClick={run(a.save)}>저장</button>
        <button onClick={run(a.saveAs)}>다른 이름으로 저장</button>
        {a.isElectron && <button onClick={run(a.exportPdf)}>PDF로 내보내기</button>}
        <button onClick={run(a.print)}>인쇄</button>
        <button onClick={run(() => a.openDialog('props'))}>정보</button>
      </nav>
      <section>
        <h2>최근 문서</h2>
        {a.recent.length === 0 && <p className="muted">최근에 연 문서가 없습니다.</p>}
        <ul className="recent">
          {a.recent.map((p) => (
            <li key={p}>
              <button onClick={run(() => a.openRecent(p))}>
                <b>{p.split(/[\\/]/).pop()}</b>
                <small>{p}</small>
              </button>
            </li>
          ))}
        </ul>
        <h2>바로 가기 키</h2>
        <div className="shortcuts">
          <span>Ctrl+N 새로 만들기</span>
          <span>Ctrl+O 열기</span>
          <span>Ctrl+S 저장</span>
          <span>F12 다른 이름으로 저장</span>
          <span>Ctrl+P 인쇄</span>
          <span>Ctrl+F 찾기</span>
          <span>Ctrl+H 바꾸기</span>
          <span>Ctrl+K 링크</span>
          <span>Ctrl+Enter 페이지 나누기</span>
          <span>Ctrl+Alt+1~3 제목</span>
          <span>Ctrl+]/[ 글꼴 크기</span>
          <span>Ctrl+Shift+C/V 서식 복사/붙여넣기</span>
        </div>
      </section>
    </div>
  );
}
