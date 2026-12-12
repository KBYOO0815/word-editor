/* 리본에 쓰는 작은 SVG 아이콘 모음 (16×16 기준) */
const S = (p: { children: any; size?: number }) => (
  <svg width={p.size || 16} height={p.size || 16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {p.children}
  </svg>
);
const lines = (rows: [number, number][]) => rows.map(([x1, x2], i) => <line key={i} x1={x1} x2={x2} y1={3 + i * 3.3} y2={3 + i * 3.3} />);

export const Icon = {
  alignLeft: () => <S>{lines([[2, 14], [2, 10], [2, 14], [2, 9]])}</S>,
  alignCenter: () => <S>{lines([[2, 14], [4, 12], [2, 14], [5, 11]])}</S>,
  alignRight: () => <S>{lines([[2, 14], [6, 14], [2, 14], [7, 14]])}</S>,
  alignJustify: () => <S>{lines([[2, 14], [2, 14], [2, 14], [2, 14]])}</S>,
  bullets: () => (
    <S>
      <circle cx="3" cy="4" r="1" fill="currentColor" />
      <circle cx="3" cy="8" r="1" fill="currentColor" />
      <circle cx="3" cy="12" r="1" fill="currentColor" />
      <line x1="6" x2="14" y1="4" y2="4" />
      <line x1="6" x2="14" y1="8" y2="8" />
      <line x1="6" x2="14" y1="12" y2="12" />
    </S>
  ),
  numbers: () => (
    <S>
      <text x="1" y="6" fontSize="5" fill="currentColor" stroke="none">1</text>
      <text x="1" y="10" fontSize="5" fill="currentColor" stroke="none">2</text>
      <text x="1" y="14" fontSize="5" fill="currentColor" stroke="none">3</text>
      <line x1="6" x2="14" y1="4" y2="4" />
      <line x1="6" x2="14" y1="8" y2="8" />
      <line x1="6" x2="14" y1="12" y2="12" />
    </S>
  ),
  outdent: () => (
    <S>
      {lines([[2, 14], [7, 14], [7, 14], [2, 14]])}
      <path d="M5 6.5 L2.5 8 L5 9.5" />
    </S>
  ),
  indent: () => (
    <S>
      {lines([[2, 14], [7, 14], [7, 14], [2, 14]])}
      <path d="M2.5 6.5 L5 8 L2.5 9.5" />
    </S>
  ),
  lineSpacing: () => (
    <S>
      {lines([[7, 14], [7, 14], [7, 14], [7, 14]])}
      <path d="M3 2 V14 M1.5 3.5 L3 2 L4.5 3.5 M1.5 12.5 L3 14 L4.5 12.5" />
    </S>
  ),
  undo: () => (
    <S>
      <path d="M5 3 L2 6 L5 9" />
      <path d="M2 6 H10 A4 4 0 0 1 10 14 H6" />
    </S>
  ),
  redo: () => (
    <S>
      <path d="M11 3 L14 6 L11 9" />
      <path d="M14 6 H6 A4 4 0 0 0 6 14 H10" />
    </S>
  ),
  cut: () => (
    <S>
      <circle cx="4.5" cy="12" r="2" />
      <circle cx="11.5" cy="12" r="2" />
      <path d="M6 10.5 L12 2 M10 10.5 L4 2" />
    </S>
  ),
  copy: () => (
    <S>
      <rect x="5" y="5" width="8" height="9" rx="1" />
      <path d="M3 11 V3 A1 1 0 0 1 4 2 H10" />
    </S>
  ),
  paste: () => (
    <S size={24}>
      <rect x="3" y="3" width="10" height="12" rx="1" />
      <rect x="6" y="1.5" width="4" height="3" rx="0.5" />
      <rect x="8" y="7" width="7" height="8" rx="0.5" fill="white" />
    </S>
  ),
  painter: () => (
    <S>
      <rect x="2" y="2" width="10" height="4" rx="1" />
      <path d="M12 4 H14 V8 H8 V10" />
      <rect x="7" y="10" width="2" height="5" />
    </S>
  ),
  clear: () => (
    <S>
      <path d="M4 3 H12 M8 3 L6 13" />
      <path d="M10 10 L14 14 M14 10 L10 14" stroke="#d13438" />
    </S>
  ),
  table: () => (
    <S size={24}>
      <rect x="2" y="2" width="12" height="12" rx="1" />
      <path d="M2 6 H14 M2 10 H14 M6 2 V14 M10 2 V14" />
    </S>
  ),
  image: () => (
    <S size={24}>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <circle cx="5.5" cy="6.5" r="1.2" />
      <path d="M2 12 L6 8.5 L9 11 L11 9 L14 12" />
    </S>
  ),
  link: () => (
    <S size={24}>
      <path d="M7 9 A2.5 2.5 0 0 0 10.5 9 L13 6.5 A2.5 2.5 0 0 0 9.5 3 L8.5 4" />
      <path d="M9 7 A2.5 2.5 0 0 0 5.5 7 L3 9.5 A2.5 2.5 0 0 0 6.5 13 L7.5 12" />
    </S>
  ),
  pageBreak: () => (
    <S size={24}>
      <path d="M3 1 V5 H13 V1 M3 15 V11 H13 V15" />
      <path d="M1 8 H4 M6 8 H10 M12 8 H15" strokeDasharray="1.5 1" />
    </S>
  ),
  hr: () => (
    <S size={24}>
      <path d="M1 8 H15" strokeWidth="2" />
    </S>
  ),
  symbol: () => (
    <S size={24}>
      <text x="2" y="13" fontSize="13" fill="currentColor" stroke="none">Ω</text>
    </S>
  ),
  date: () => (
    <S size={24}>
      <rect x="2" y="3" width="12" height="11" rx="1" />
      <path d="M2 6.5 H14 M5 1.5 V4 M11 1.5 V4" />
    </S>
  ),
  header: () => (
    <S size={24}>
      <rect x="3" y="1.5" width="10" height="13" rx="1" />
      <rect x="4.5" y="3" width="7" height="2.5" fill="currentColor" stroke="none" />
    </S>
  ),
  footer: () => (
    <S size={24}>
      <rect x="3" y="1.5" width="10" height="13" rx="1" />
      <rect x="4.5" y="10.5" width="7" height="2.5" fill="currentColor" stroke="none" />
    </S>
  ),
  pageNum: () => (
    <S size={24}>
      <rect x="3" y="1.5" width="10" height="13" rx="1" />
      <text x="6" y="13" fontSize="5" fill="currentColor" stroke="none">#</text>
    </S>
  ),
  margins: () => (
    <S size={24}>
      <rect x="3" y="1.5" width="10" height="13" />
      <rect x="5" y="3.5" width="6" height="9" strokeDasharray="1 1" />
    </S>
  ),
  orientation: () => (
    <S size={24}>
      <rect x="2" y="4" width="8" height="10" />
      <rect x="6" y="2" width="9" height="7" fill="white" />
    </S>
  ),
  size: () => (
    <S size={24}>
      <rect x="4" y="1.5" width="9" height="13" />
      <path d="M1.5 3 V13 M0.5 4 L1.5 3 L2.5 4 M0.5 12 L1.5 13 L2.5 12" />
    </S>
  ),
  find: () => (
    <S>
      <circle cx="6.5" cy="6.5" r="4" />
      <path d="M9.5 9.5 L14 14" />
    </S>
  ),
  replace: () => (
    <S>
      <path d="M2 5 H11 L9 3 M14 11 H5 L7 13" />
    </S>
  ),
  select: () => (
    <S>
      <path d="M3 2 L3 13 L6 10 L8.5 14.5 L10 13.7 L7.6 9.4 L11.5 9.4 Z" />
    </S>
  ),
  spell: () => (
    <S size={24}>
      <text x="1" y="9" fontSize="7" fill="currentColor" stroke="none">abc</text>
      <path d="M4 12 L7 14.5 L13 9" stroke="#107c10" strokeWidth="1.6" />
    </S>
  ),
  count: () => (
    <S size={24}>
      <text x="1" y="8" fontSize="7" fill="currentColor" stroke="none">ABC</text>
      <text x="3" y="15" fontSize="7" fill="currentColor" stroke="none">123</text>
    </S>
  ),
  nav: () => (
    <S size={24}>
      <rect x="1.5" y="2" width="13" height="12" rx="1" />
      <path d="M6 2 V14 M3 5 H4.5 M3 8 H4.5 M3 11 H4.5" />
    </S>
  ),
  zoomIn: () => (
    <S>
      <circle cx="6.5" cy="6.5" r="4.5" />
      <path d="M10 10 L14 14 M4.5 6.5 H8.5 M6.5 4.5 V8.5" />
    </S>
  ),
  zoomOut: () => (
    <S>
      <circle cx="6.5" cy="6.5" r="4.5" />
      <path d="M10 10 L14 14 M4.5 6.5 H8.5" />
    </S>
  ),
  pageWidth: () => (
    <S size={24}>
      <rect x="3" y="2" width="10" height="12" />
      <path d="M1 8 H15 M2.5 6.5 L1 8 L2.5 9.5 M13.5 6.5 L15 8 L13.5 9.5" />
    </S>
  ),
  onePage: () => (
    <S size={24}>
      <rect x="4" y="1.5" width="8" height="13" />
    </S>
  ),
  props: () => (
    <S size={24}>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7 V11.5 M8 4.5 V5" strokeWidth="1.6" />
    </S>
  ),
  rowAbove: () => (
    <S size={24}>
      <rect x="2" y="7" width="12" height="7" />
      <path d="M2 10.5 H14 M8 1 V5 M6 3 H10" />
    </S>
  ),
  rowBelow: () => (
    <S size={24}>
      <rect x="2" y="2" width="12" height="7" />
      <path d="M2 5.5 H14 M8 11 V15 M6 13 H10" />
    </S>
  ),
  colLeft: () => (
    <S size={24}>
      <rect x="7" y="2" width="7" height="12" />
      <path d="M10.5 2 V14 M1 8 H5 M3 6 V10" />
    </S>
  ),
  colRight: () => (
    <S size={24}>
      <rect x="2" y="2" width="7" height="12" />
      <path d="M5.5 2 V14 M11 8 H15 M13 6 V10" />
    </S>
  ),
  del: () => (
    <S size={24}>
      <rect x="2" y="2" width="12" height="12" />
      <path d="M5 5 L11 11 M11 5 L5 11" stroke="#d13438" />
    </S>
  ),
  merge: () => (
    <S size={24}>
      <rect x="2" y="3" width="12" height="10" />
      <path d="M4 8 H12 M5.5 6.5 L4 8 L5.5 9.5 M10.5 6.5 L12 8 L10.5 9.5" />
    </S>
  ),
  split: () => (
    <S size={24}>
      <rect x="2" y="3" width="12" height="10" />
      <path d="M8 3 V13 M3.5 8 H6.5 M9.5 8 H12.5" />
    </S>
  ),
  headerRow: () => (
    <S size={24}>
      <rect x="2" y="2" width="12" height="12" />
      <rect x="2" y="2" width="12" height="4" fill="currentColor" stroke="none" opacity="0.5" />
      <path d="M2 10 H14 M6 2 V14 M10 2 V14" />
    </S>
  ),
  shade: () => (
    <S>
      <path d="M3 9 L8 3 L13 9 L8 14 Z" />
      <path d="M13 11 Q14 13 13 14 Q12 13 13 11" fill="currentColor" />
    </S>
  ),
  quote: () => (
    <S>
      <text x="2" y="14" fontSize="14" fill="currentColor" stroke="none">"</text>
    </S>
  ),
  code: () => (
    <S>
      <path d="M5 4 L1.5 8 L5 12 M11 4 L14.5 8 L11 12" />
    </S>
  ),
};
