/**
 * 인쇄 모양(페이지) 보기: 최상위 블록 단위로 페이지를 나누고, 페이지 사이에
 * 간격·머리글·바닥글을 그리는 위젯을 삽입한다.
 * (한 블록이 한 페이지보다 긴 경우는 해당 블록이 다음 페이지로 넘쳐 보일 수 있음)
 */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';

export interface PageLayout {
  pageW: number; // px
  pageH: number;
  mt: number;
  mb: number;
  ml: number;
  gap: number;
  header: string;
  footer: string;
}

interface Spacer {
  pos: number;
  height: number;
  bandTop: number;
  page: number; // 끝나는 페이지 번호(1부터)
}

interface PState {
  spacers: Spacer[];
  pages: number;
  deco: DecorationSet;
  version: number;
}

declare module '@tiptap/core' {
  interface Storage {
    pagination: { layout: PageLayout | null; pages: number; version: number };
  }
}

export const paginationKey = new PluginKey<PState>('pagination');

export const fillTokens = (t: string, page: number, pages: number) => t.replace(/\{PAGE\}/g, String(page)).replace(/\{PAGES\}/g, String(pages));

function buildDeco(doc: any, spacers: Spacer[], layout: PageLayout | null, pages: number, version: number) {
  if (!layout) return DecorationSet.empty;
  const decos = spacers.map((s) =>
    Decoration.widget(
      s.pos,
      () => {
        const el = document.createElement('div');
        el.className = 'page-spacer';
        el.contentEditable = 'false';
        el.style.height = `${s.height}px`;
        const footerTop = s.bandTop - layout.mb;
        el.innerHTML = `
          <div class="ps-footer" style="top:${footerTop}px;height:${layout.mb}px;left:${-layout.ml}px;width:${layout.pageW}px"></div>
          <div class="ps-band" style="top:${s.bandTop}px;height:${layout.gap}px;left:${-layout.ml}px;width:${layout.pageW}px"></div>
          <div class="ps-header" style="top:${s.bandTop + layout.gap}px;height:${layout.mt}px;left:${-layout.ml}px;width:${layout.pageW}px"></div>`;
        (el.querySelector('.ps-footer') as HTMLElement).textContent = fillTokens(layout.footer, s.page, pages);
        (el.querySelector('.ps-header') as HTMLElement).textContent = fillTokens(layout.header, s.page + 1, pages);
        return el;
      },
      { side: -1, ignoreSelection: true, key: `ps-${s.pos}-${s.height}-${s.page}-${pages}-${version}` },
    ),
  );
  return DecorationSet.create(doc, decos);
}

export const Pagination = Extension.create<{}, { layout: PageLayout | null; pages: number; version: number }>({
  name: 'pagination',
  addStorage() {
    return { layout: null, pages: 1, version: 0 };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    let stamps: number[] = [];

    const measure = (view: EditorView) => {
      const L = storage.layout;
      if (!L || !view.dom.isConnected) return;
      const root = view.dom as HTMLElement;
      const contentH = L.pageH - L.mt - L.mb;
      const stride = L.pageH + L.gap;
      const spacerEls = Array.from(root.querySelectorAll(':scope > .page-spacer')) as HTMLElement[];
      const spacerInfo = spacerEls.map((e) => ({ top: e.offsetTop, h: e.offsetHeight }));
      const doc = view.state.doc;
      const spacers: Spacer[] = [];
      let acc = 0; // 새로 넣을 스페이서 누적 높이
      let page = 0; // 0부터
      let forceNext = false;
      let lastBottom = 0;
      let pos = 0;
      for (let i = 0; i < doc.childCount; i++) {
        const node = doc.child(i);
        const el = view.nodeDOM(pos) as HTMLElement | null;
        const nodePos = pos;
        pos += node.nodeSize;
        if (!el || !(el instanceof HTMLElement)) continue;
        const cs = getComputedStyle(el);
        const mTop = parseFloat(cs.marginTop) || 0;
        const mBot = parseFloat(cs.marginBottom) || 0;
        // 현재 레이아웃에서 기존 스페이서 높이를 빼서 '자연' 좌표 계산
        let before = 0;
        for (const s of spacerInfo) if (s.top < el.offsetTop) before += s.h;
        const t = el.offsetTop - before; // border-box top
        const b = t + el.offsetHeight;
        const outerTop = t - mTop;
        let top = t + acc;
        let bottom = b + acc;
        const pageStart = page * stride;
        const pageEnd = pageStart + contentH;
        const firstOnPage = outerTop + acc <= pageStart + 1;
        if (forceNext || (bottom > pageEnd + 0.5 && !firstOnPage)) {
          const targetPage = page + 1;
          const height = Math.max(0, targetPage * stride - (outerTop + acc));
          const spacerTop = outerTop + acc;
          spacers.push({ pos: nodePos, height: Math.round(height * 100) / 100, bandTop: page * stride + contentH + L.mb - spacerTop, page: page + 1 });
          acc += height;
          page = targetPage;
          top = t + acc;
          bottom = b + acc;
        }
        forceNext = node.type.name === 'pageBreak';
        // 한 페이지보다 큰 블록: 넘친 만큼 페이지 진행
        while (bottom > page * stride + contentH + stride * 0.5 && top < page * stride + contentH) page++;
        lastBottom = bottom + mBot;
      }
      const pages = page + 1;
      const fill = Math.max(0, page * stride + contentH - lastBottom);
      root.style.paddingBottom = `${fill}px`;
      const st = paginationKey.getState(view.state)!;
      const same =
        st.pages === pages &&
        st.version === storage.version &&
        st.spacers.length === spacers.length &&
        st.spacers.every((s, i) => s.pos === spacers[i].pos && Math.abs(s.height - spacers[i].height) < 1 && s.page === spacers[i].page);
      storage.pages = pages;
      if (same) return;
      // 무한 반복 방지
      const now = performance.now();
      stamps = stamps.filter((x) => now - x < 1000);
      if (stamps.length > 8) return;
      stamps.push(now);
      view.dispatch(view.state.tr.setMeta(paginationKey, { spacers, pages, version: storage.version }).setMeta('addToHistory', false));
    };

    return [
      new Plugin<PState>({
        key: paginationKey,
        state: {
          init: () => ({ spacers: [], pages: 1, deco: DecorationSet.empty, version: -1 }),
          apply(tr, old, _o, newState) {
            const meta = tr.getMeta(paginationKey);
            if (meta) return { ...meta, deco: buildDeco(newState.doc, meta.spacers, storage.layout, meta.pages, meta.version) };
            if (tr.docChanged) {
              const spacers = old.spacers
                .map((s) => ({ ...s, pos: tr.mapping.map(s.pos, -1) }))
                .filter((s) => {
                  const $p = newState.doc.resolve(Math.min(s.pos, newState.doc.content.size));
                  return $p.depth === 0;
                });
              return { ...old, spacers, deco: old.deco.map(tr.mapping, tr.doc) };
            }
            return old;
          },
        },
        props: {
          decorations: (s) => paginationKey.getState(s)!.deco,
        },
        view(view) {
          let raf = 0;
          const schedule = () => {
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => measure(view));
          };
          const ro = new ResizeObserver(schedule);
          ro.observe(view.dom);
          schedule();
          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc || storage.version !== paginationKey.getState(v.state)!.version) schedule();
            },
            destroy() {
              cancelAnimationFrame(raf);
              ro.disconnect();
            },
          };
        },
      }),
    ];
  },
});
