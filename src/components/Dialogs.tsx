import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { searchKey } from '../editor/extensions';
import { PAPER_SIZES, type PageSettings, type DocProperties } from '../docModel';

export function Modal(props: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [props.onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="modal" style={{ width: props.width || 420 }} role="dialog" aria-label={props.title}>
        <div className="modal-title">
          <span>{props.title}</span>
          <button className="modal-x" onClick={props.onClose} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-footer">{props.footer}</div>}
      </div>
    </div>
  );
}

/* ---------------- 일반 입력 ---------------- */
export function PromptDialog(props: { title: string; label: string; initial?: string; onOk: (v: string) => void; onClose: () => void }) {
  const [v, setV] = useState(props.initial || '');
  const ok = () => {
    props.onOk(v);
    props.onClose();
  };
  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      footer={
        <>
          <button className="btn primary" onClick={ok}>
            확인
          </button>
          <button className="btn" onClick={props.onClose}>
            취소
          </button>
        </>
      }
    >
      <label className="field">
        {props.label}
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />
      </label>
    </Modal>
  );
}

/* ---------------- 하이퍼링크 ---------------- */
export function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const cur = editor.getAttributes('link').href || '';
  const { from, to } = editor.state.selection;
  const selText = editor.state.doc.textBetween(from, to, ' ');
  const [href, setHref] = useState(cur);
  const [text, setText] = useState(selText);
  const ok = () => {
    let url = href.trim();
    if (url && !/^[a-z]+:|^#|^\//i.test(url)) url = (url.includes('@') ? 'mailto:' : 'https://') + url;
    if (!url) editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (from === to || text !== selText) {
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: text || url, marks: [{ type: 'link', attrs: { href: url } }] })
        .run();
    } else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
    onClose();
  };
  return (
    <Modal
      title="하이퍼링크 삽입"
      onClose={onClose}
      footer={
        <>
          {cur && (
            <button
              className="btn"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                onClose();
              }}
            >
              링크 제거
            </button>
          )}
          <button className="btn primary" onClick={ok}>
            확인
          </button>
          <button className="btn" onClick={onClose}>
            취소
          </button>
        </>
      }
    >
      <label className="field">
        표시할 텍스트
        <input value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="field">
        주소 (URL 또는 전자 메일)
        <input autoFocus value={href} placeholder="https://" onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} />
      </label>
    </Modal>
  );
}

/* ---------------- 찾기 및 바꾸기 ---------------- */
export function FindReplace({ editor, onClose, replaceMode }: { editor: Editor; onClose: () => void; replaceMode: boolean }) {
  const [term, setTerm] = useState('');
  const [rep, setRep] = useState('');
  const [cs, setCs] = useState(false);
  const [showReplace, setShowReplace] = useState(replaceMode);
  const [idx, setIdx] = useState(-1);
  const [msg, setMsg] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    editor.commands.setSearch(term, cs);
    setIdx(-1);
    setMsg('');
  }, [term, cs]);
  useEffect(() => () => void editor.commands.setSearch(''), []);
  useEffect(() => inputRef.current?.focus(), []);

  const matches = () => searchKey.getState(editor.state)?.matches || [];
  const go = (dir: 1 | -1) => {
    const m = matches();
    if (!m.length) return setMsg('검색 결과가 없습니다.');
    const sel = editor.state.selection.from;
    let i = dir === 1 ? m.findIndex((x) => x.from >= (idx >= 0 ? m[idx].to : sel)) : [...m].reverse().findIndex((x) => x.to <= (idx >= 0 ? m[idx].from : sel));
    if (dir === -1 && i !== -1) i = m.length - 1 - i;
    if (i === -1) i = dir === 1 ? 0 : m.length - 1;
    setIdx(i);
    setMsg(`${m.length}개 중 ${i + 1}번째`);
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, m[i].from, m[i].to)).scrollIntoView());
  };
  const replaceOne = () => {
    const m = matches();
    const { from, to } = editor.state.selection;
    const hit = m.find((x) => x.from === from && x.to === to);
    if (hit) editor.chain().insertContentAt({ from, to }, rep).run();
    setIdx(-1);
    go(1);
  };
  const replaceAll = () => {
    const m = matches();
    if (!m.length) return setMsg('검색 결과가 없습니다.');
    const { state, view } = editor;
    const tr = state.tr;
    for (let i = m.length - 1; i >= 0; i--) {
      const marks = state.doc.resolve(m[i].from).marks();
      if (rep) tr.replaceWith(m[i].from, m[i].to, state.schema.text(rep, marks));
      else tr.delete(m[i].from, m[i].to);
    }
    view.dispatch(tr);
    setMsg(`${m.length}개 항목을 바꿨습니다.`);
  };

  return (
    <div className="find-panel">
      <div className="find-head">
        <b>{showReplace ? '찾기 및 바꾸기' : '찾기'}</b>
        <button className="modal-x" onClick={onClose} aria-label="닫기">
          ✕
        </button>
      </div>
      <input
        ref={inputRef}
        placeholder="찾을 내용"
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') go(e.shiftKey ? -1 : 1);
          if (e.key === 'Escape') onClose();
        }}
      />
      {showReplace && <input placeholder="바꿀 내용" value={rep} onChange={(e) => setRep(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && onClose()} />}
      <div className="find-row">
        <label className="chk">
          <input type="checkbox" checked={cs} onChange={(e) => setCs(e.target.checked)} /> 대/소문자 구분
        </label>
        {!showReplace && (
          <button className="linkbtn" onClick={() => setShowReplace(true)}>
            바꾸기 ▸
          </button>
        )}
      </div>
      <div className="find-row">
        <button className="btn" onClick={() => go(-1)}>
          ▲ 이전
        </button>
        <button className="btn" onClick={() => go(1)}>
          ▼ 다음
        </button>
        {showReplace && (
          <>
            <button className="btn" onClick={replaceOne}>
              바꾸기
            </button>
            <button className="btn" onClick={replaceAll}>
              모두 바꾸기
            </button>
          </>
        )}
      </div>
      <div className="find-msg">{msg || (term ? `${matches().length}개 결과` : '')}</div>
    </div>
  );
}

/* ---------------- 단락 ---------------- */
export function ParagraphDialog({ editor, onClose, defaults }: { editor: Editor; onClose: () => void; defaults: { lineHeight: number; spaceAfter: number; spaceBefore: number } }) {
  const a = { ...editor.getAttributes('paragraph'), ...editor.getAttributes('heading') };
  const [align, setAlign] = useState<string>(a.textAlign || 'left');
  const [il, setIl] = useState<number>(a.indentLeft || 0);
  const [ir, setIr] = useState<number>(a.indentRight || 0);
  const [special, setSpecial] = useState<string>(a.firstLine > 0 ? 'first' : a.firstLine < 0 ? 'hanging' : 'none');
  const [by, setBy] = useState<number>(Math.abs(a.firstLine || 0) || 20);
  const [sb, setSb] = useState<number>(a.spaceBefore ?? defaults.spaceBefore);
  const [sa, setSa] = useState<number>(a.spaceAfter ?? defaults.spaceAfter);
  const [lh, setLh] = useState<number>(a.lineHeight ?? defaults.lineHeight);
  const ok = () => {
    editor
      .chain()
      .focus()
      .setTextAlign(align)
      .setParagraphFormat({
        indentLeft: il || null,
        indentRight: ir || null,
        firstLine: special === 'none' ? null : special === 'first' ? by : -by,
        spaceBefore: sb,
        spaceAfter: sa,
        lineHeight: lh,
      })
      .run();
    onClose();
  };
  return (
    <Modal
      title="단락"
      onClose={onClose}
      width={460}
      footer={
        <>
          <button className="btn primary" onClick={ok}>
            확인
          </button>
          <button className="btn" onClick={onClose}>
            취소
          </button>
        </>
      }
    >
      <fieldset>
        <legend>일반</legend>
        <label className="field row">
          맞춤
          <select value={align} onChange={(e) => setAlign(e.target.value)}>
            <option value="left">왼쪽</option>
            <option value="center">가운데</option>
            <option value="right">오른쪽</option>
            <option value="justify">양쪽</option>
          </select>
        </label>
      </fieldset>
      <fieldset>
        <legend>들여쓰기 (pt)</legend>
        <div className="grid2">
          <label className="field">
            왼쪽
            <input type="number" step={1} value={il} onChange={(e) => setIl(+e.target.value)} />
          </label>
          <label className="field">
            오른쪽
            <input type="number" step={1} value={ir} onChange={(e) => setIr(+e.target.value)} />
          </label>
          <label className="field">
            첫 줄
            <select value={special} onChange={(e) => setSpecial(e.target.value)}>
              <option value="none">(없음)</option>
              <option value="first">첫 줄</option>
              <option value="hanging">내어쓰기</option>
            </select>
          </label>
          <label className="field">
            값
            <input type="number" disabled={special === 'none'} value={by} onChange={(e) => setBy(+e.target.value)} />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>간격</legend>
        <div className="grid2">
          <label className="field">
            단락 앞 (pt)
            <input type="number" min={0} value={sb} onChange={(e) => setSb(+e.target.value)} />
          </label>
          <label className="field">
            단락 뒤 (pt)
            <input type="number" min={0} value={sa} onChange={(e) => setSa(+e.target.value)} />
          </label>
          <label className="field">
            줄 간격 (배수)
            <input type="number" min={0.5} max={5} step={0.05} value={lh} onChange={(e) => setLh(+e.target.value)} />
          </label>
        </div>
      </fieldset>
    </Modal>
  );
}

/* ---------------- 페이지 설정 ---------------- */
export function PageSetupDialog({ page, onChange, onClose }: { page: PageSettings; onChange: (p: PageSettings) => void; onClose: () => void }) {
  const [p, setP] = useState<PageSettings>(page);
  const sizeKey = Object.entries(PAPER_SIZES).find(([, s]) => Math.abs(s.w - page.width) < 1 && Math.abs(s.h - page.height) < 1)?.[0] || 'custom';
  const [size, setSize] = useState(sizeKey);
  const num = (k: keyof PageSettings) => (
    <input type="number" step={0.1} min={0} value={p[k] as number} onChange={(e) => setP({ ...p, [k]: +e.target.value })} />
  );
  return (
    <Modal
      title="페이지 설정"
      onClose={onClose}
      width={480}
      footer={
        <>
          <button
            className="btn primary"
            onClick={() => {
              onChange(p);
              onClose();
            }}
          >
            확인
          </button>
          <button className="btn" onClick={onClose}>
            취소
          </button>
        </>
      }
    >
      <fieldset>
        <legend>여백 (mm)</legend>
        <div className="grid2">
          <label className="field">위쪽{num('marginTop')}</label>
          <label className="field">아래쪽{num('marginBottom')}</label>
          <label className="field">왼쪽{num('marginLeft')}</label>
          <label className="field">오른쪽{num('marginRight')}</label>
        </div>
      </fieldset>
      <fieldset>
        <legend>용지</legend>
        <div className="grid2">
          <label className="field">
            용지 크기
            <select
              value={size}
              onChange={(e) => {
                setSize(e.target.value);
                const s = PAPER_SIZES[e.target.value];
                if (s) setP({ ...p, width: s.w, height: s.h });
              }}
            >
              {Object.entries(PAPER_SIZES).map(([k, s]) => (
                <option key={k} value={k}>
                  {s.label}
                </option>
              ))}
              <option value="custom">사용자 지정</option>
            </select>
          </label>
          <label className="field">
            용지 방향
            <select value={p.orientation} onChange={(e) => setP({ ...p, orientation: e.target.value as any })}>
              <option value="portrait">세로</option>
              <option value="landscape">가로</option>
            </select>
          </label>
          {size === 'custom' && (
            <>
              <label className="field">너비 (mm){num('width')}</label>
              <label className="field">높이 (mm){num('height')}</label>
            </>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>머리글/바닥글 ({'{PAGE}'} = 쪽 번호, {'{PAGES}'} = 전체 쪽 수)</legend>
        <label className="field">
          머리글
          <input value={p.headerText} onChange={(e) => setP({ ...p, headerText: e.target.value })} />
        </label>
        <label className="field">
          바닥글
          <input value={p.footerText} onChange={(e) => setP({ ...p, footerText: e.target.value })} />
        </label>
      </fieldset>
    </Modal>
  );
}

/* ---------------- 단어 개수 ---------------- */
export function WordCountDialog({ editor, pages, onClose }: { editor: Editor; pages: number; onClose: () => void }) {
  const { from, to, empty } = editor.state.selection;
  const text = empty ? editor.state.doc.textBetween(0, editor.state.doc.content.size, '\n', ' ') : editor.state.doc.textBetween(from, to, '\n', ' ');
  const words = (text.match(/[^\s]+/g) || []).length;
  const chars = text.replace(/\n/g, '').length;
  const charsNoSpace = text.replace(/\s/g, '').length;
  let paras = 0;
  editor.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.textContent.trim() && (empty || (pos >= from - n.nodeSize && pos <= to))) paras++;
    return !n.isTextblock;
  });
  const lines = text.split('\n').length;
  return (
    <Modal
      title={empty ? '단어 개수' : '단어 개수 (선택 영역)'}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          닫기
        </button>
      }
    >
      <table className="stats">
        <tbody>
          <tr>
            <td>페이지</td>
            <td>{pages}</td>
          </tr>
          <tr>
            <td>단어</td>
            <td>{words.toLocaleString()}</td>
          </tr>
          <tr>
            <td>문자 (공백 제외)</td>
            <td>{charsNoSpace.toLocaleString()}</td>
          </tr>
          <tr>
            <td>문자 (공백 포함)</td>
            <td>{chars.toLocaleString()}</td>
          </tr>
          <tr>
            <td>단락</td>
            <td>{paras.toLocaleString()}</td>
          </tr>
          <tr>
            <td>줄</td>
            <td>{lines.toLocaleString()}</td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
}

/* ---------------- 기호 ---------------- */
const SYMBOLS =
  '©®™§¶†‡•·…‰′″‹›«»¡¿–—±×÷≠≈≤≥∞√∑∏∫∂∆∇∈∉∩∪⊂⊃∀∃¬∧∨⇒⇔←↑→↓↔↵°℃℉µΩαβγδεζηθλμπσφψω€£¥₩¢¤½⅓⅔¼¾①②③④⑤⑥⑦⑧⑨⑩★☆●○◎◇◆□■△▲▽▼※☎☞♠♣♥♦♪♬✓✔✗✘☑☐';
export function SymbolDialog({ onPick, onClose }: { onPick: (s: string) => void; onClose: () => void }) {
  return (
    <Modal title="기호" onClose={onClose} width={520}>
      <div className="symbols">
        {Array.from(SYMBOLS).map((s) => (
          <button
            key={s}
            className="sym"
            title={`U+${s.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`}
            onClick={() => {
              onPick(s);
            }}
          >
            {s}
          </button>
        ))}
      </div>
    </Modal>
  );
}

/* ---------------- 문서 속성 ---------------- */
export function PropertiesDialog({ props, onChange, onClose, info }: { props: DocProperties; onChange: (p: DocProperties) => void; onClose: () => void; info: { path: string | null; pages: number; words: number } }) {
  const [p, setP] = useState(props);
  return (
    <Modal
      title="문서 정보"
      onClose={onClose}
      width={460}
      footer={
        <>
          <button
            className="btn primary"
            onClick={() => {
              onChange(p);
              onClose();
            }}
          >
            확인
          </button>
          <button className="btn" onClick={onClose}>
            취소
          </button>
        </>
      }
    >
      <label className="field">
        제목
        <input value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} />
      </label>
      <label className="field">
        주제
        <input value={p.subject} onChange={(e) => setP({ ...p, subject: e.target.value })} />
      </label>
      <label className="field">
        만든 이
        <input value={p.author} onChange={(e) => setP({ ...p, author: e.target.value })} />
      </label>
      <p className="muted">
        위치: {info.path || '(저장되지 않음)'}
        <br />
        페이지: {info.pages} · 단어: {info.words.toLocaleString()}
      </p>
    </Modal>
  );
}

/* ---------------- 알림 ---------------- */
export function AlertDialog({ title, message, onClose }: { title: string; message: ReactNode; onClose: () => void }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <button className="btn primary" autoFocus onClick={onClose}>
          확인
        </button>
      }
    >
      <div className="alert-msg">{message}</div>
    </Modal>
  );
}
