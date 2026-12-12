import type { JSONContent } from '@tiptap/core';

/** 페이지/문서 단위 설정 (모든 길이는 mm, 글자 크기는 pt) */
export interface PageSettings {
  width: number; // mm (세로 방향 기준 실제 너비)
  height: number; // mm
  orientation: 'portrait' | 'landscape';
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  headerText: string; // {PAGE}, {PAGES} 토큰 지원
  footerText: string;
}

export interface DocDefaults {
  fontFamily: string;
  fontSize: number; // pt
  lineHeight: number; // 배수
  spaceAfter: number; // pt
  spaceBefore: number; // pt
}

export interface DocProperties {
  title: string;
  author: string;
  subject: string;
}

export interface LoadedDocument {
  content: JSONContent;
  page: PageSettings;
  defaults: DocDefaults;
  props: DocProperties;
  warnings: string[];
}

export const PAPER_SIZES: Record<string, { w: number; h: number; label: string }> = {
  A4: { w: 210, h: 297, label: 'A4 (210 × 297mm)' },
  Letter: { w: 215.9, h: 279.4, label: 'Letter (8.5 × 11in)' },
  Legal: { w: 215.9, h: 355.6, label: 'Legal (8.5 × 14in)' },
  A3: { w: 297, h: 420, label: 'A3 (297 × 420mm)' },
  A5: { w: 148, h: 210, label: 'A5 (148 × 210mm)' },
  B5: { w: 182, h: 257, label: 'B5 JIS (182 × 257mm)' },
};

export const defaultPage = (): PageSettings => ({
  width: 210,
  height: 297,
  orientation: 'portrait',
  marginTop: 25.4,
  marginBottom: 25.4,
  marginLeft: 25.4,
  marginRight: 25.4,
  headerText: '',
  footerText: '',
});

export const defaultDocDefaults = (): DocDefaults => ({
  fontFamily: '맑은 고딕',
  fontSize: 11,
  lineHeight: 1.08,
  spaceAfter: 8,
  spaceBefore: 0,
});

export const defaultProps = (): DocProperties => ({ title: '', author: '', subject: '' });

/** 방향을 반영한 실제 페이지 너비/높이 (mm) */
export function pageDims(p: PageSettings) {
  const portrait = { w: Math.min(p.width, p.height), h: Math.max(p.width, p.height) };
  return p.orientation === 'landscape' ? { w: portrait.h, h: portrait.w } : portrait;
}

export const MM_TO_PX = 96 / 25.4;
export const PT_TO_PX = 96 / 72;

export const FONT_LIST = [
  '맑은 고딕',
  '굴림',
  '돋움',
  '바탕',
  '궁서',
  '나눔고딕',
  'Arial',
  'Calibri',
  'Cambria',
  'Candara',
  'Consolas',
  'Courier New',
  'Georgia',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
];

export const FONT_SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];

/** Word의 형광펜 색 이름 ↔ 16진수 */
export const HIGHLIGHT_COLORS: Record<string, string> = {
  yellow: '#FFFF00',
  green: '#00FF00',
  cyan: '#00FFFF',
  magenta: '#FF00FF',
  blue: '#0000FF',
  red: '#FF0000',
  darkBlue: '#000080',
  darkCyan: '#008080',
  darkGreen: '#008000',
  darkMagenta: '#800080',
  darkRed: '#800000',
  darkYellow: '#808000',
  darkGray: '#808080',
  lightGray: '#C0C0C0',
  black: '#000000',
  white: '#FFFFFF',
};
