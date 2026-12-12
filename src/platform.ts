/** Electron(preload의 window.api) 또는 일반 브라우저에서 동작하는 파일 입출력 추상화 */
export interface OpenedFile {
  path: string | null;
  name: string;
  data: Uint8Array;
}

interface ElectronApi {
  openFile(): Promise<OpenedFile | null>;
  readFile(path: string): Promise<OpenedFile | null>;
  saveFile(path: string | null, data: Uint8Array, defaultName: string): Promise<{ path: string; name: string } | null>;
  exportPdf(defaultName: string, opts: { landscape: boolean; widthMm: number; heightMm: number; header: string; footer: string }): Promise<string | null>;
  print(): Promise<void>;
  setTitle(title: string): void;
  setDirty(dirty: boolean): void;
  getInitialFile(): Promise<string | null>;
  onRequestSaveAndClose(cb: () => void): void;
  onOpenPath(cb: (path: string) => void): void;
  closeConfirmed(): void;
}

declare global {
  interface Window {
    api?: ElectronApi;
  }
}

export const isElectron = () => !!window.api;

function pickFileInBrowser(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });
}

export async function openDocument(): Promise<OpenedFile | null> {
  if (window.api) return window.api.openFile();
  const f = await pickFileInBrowser('.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  if (!f) return null;
  return { path: null, name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
}

export async function readPath(path: string) {
  return window.api ? window.api.readFile(path) : null;
}

export async function saveDocument(path: string | null, data: Uint8Array, defaultName: string) {
  if (window.api) return window.api.saveFile(path, data, defaultName);
  const blob = new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = defaultName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return { path: null as any, name: defaultName };
}

export async function pickImage(): Promise<string | null> {
  const f = await pickFileInBrowser('image/png,image/jpeg,image/gif,image/bmp,image/webp,image/svg+xml');
  if (!f) return null;
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.readAsDataURL(f);
  });
}
