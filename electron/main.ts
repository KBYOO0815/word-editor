import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type WebContents } from 'electron';
import { promises as fs } from 'fs';
import * as path from 'path';

const isDev = !!process.env.VITE_DEV_SERVER_URL;
const DOCX_FILTER = [{ name: 'Word 문서', extensions: ['docx'] }];

interface WinState {
  dirty: boolean;
  initialFile: string | null;
  forceClose: boolean;
}
const states = new Map<number, WinState>();

function fileArg(argv: string[]): string | null {
  const f = argv.slice(1).find((a) => /\.docx$/i.test(a) && !a.startsWith('-'));
  return f ? path.resolve(f) : null;
}

function createWindow(initialFile: string | null = null) {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 500,
    title: '문서 편집기',
    backgroundColor: '#f3f3f3',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  const id = win.webContents.id;
  states.set(id, { dirty: false, initialFile, forceClose: false });

  win.once('ready-to-show', () => win.show());
  if (isDev) win.loadURL(process.env.VITE_DEV_SERVER_URL!);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // 링크는 외부 브라우저에서 열기
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  // 맞춤법 검사 제안이 포함된 오른쪽 클릭 메뉴
  win.webContents.on('context-menu', (_e, params) => {
    const items: Electron.MenuItemConstructorOptions[] = [];
    for (const s of params.dictionarySuggestions.slice(0, 6)) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
    if (params.misspelledWord) {
      if (!params.dictionarySuggestions.length) items.push({ label: '추천 단어 없음', enabled: false });
      items.push({ label: '사전에 추가', click: () => win.webContents.session.addWordToSpellCheckerDictionary(params.misspelledWord) });
      items.push({ type: 'separator' });
    }
    items.push(
      { label: '잘라내기', role: 'cut', enabled: params.editFlags.canCut },
      { label: '복사', role: 'copy', enabled: params.editFlags.canCopy },
      { label: '붙여넣기', role: 'paste', enabled: params.editFlags.canPaste },
      { label: '텍스트만 붙여넣기', role: 'pasteAndMatchStyle', enabled: params.editFlags.canPaste },
      { type: 'separator' },
      { label: '모두 선택', role: 'selectAll' },
    );
    Menu.buildFromTemplate(items).popup({ window: win });
  });

  win.on('close', async (e) => {
    const st = states.get(id);
    if (!st || st.forceClose || !st.dirty) return;
    e.preventDefault();
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['저장', '저장 안 함', '취소'],
      defaultId: 0,
      cancelId: 2,
      title: '문서 편집기',
      message: '변경 내용을 저장하시겠습니까?',
      detail: '저장하지 않으면 변경 내용이 손실됩니다.',
    });
    if (response === 0) win.webContents.send('save-and-close');
    else if (response === 1) {
      st.forceClose = true;
      win.close();
    }
  });
  win.on('closed', () => states.delete(id));
  return win;
}

const winOf = (wc: WebContents) => BrowserWindow.fromWebContents(wc)!;

async function readDoc(p: string) {
  const data = await fs.readFile(p);
  return { path: p, name: path.basename(p), data: new Uint8Array(data) };
}

ipcMain.handle('file:open', async (e) => {
  const r = await dialog.showOpenDialog(winOf(e.sender), { title: '열기', filters: DOCX_FILTER, properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  app.addRecentDocument(r.filePaths[0]);
  return readDoc(r.filePaths[0]);
});

ipcMain.handle('file:read', async (_e, p: string) => {
  try {
    return await readDoc(p);
  } catch {
    return null;
  }
});

ipcMain.handle('file:save', async (e, p: string | null, data: Uint8Array, defaultName: string) => {
  let target = p;
  if (!target) {
    const r = await dialog.showSaveDialog(winOf(e.sender), {
      title: '다른 이름으로 저장',
      defaultPath: defaultName,
      filters: DOCX_FILTER,
    });
    if (r.canceled || !r.filePath) return null;
    target = r.filePath.toLowerCase().endsWith('.docx') ? r.filePath : r.filePath + '.docx';
  }
  try {
    await fs.writeFile(target, Buffer.from(data));
  } catch (err: any) {
    dialog.showErrorBox('저장 실패', `파일을 저장할 수 없습니다.\n${err?.message || err}\n\n다른 프로그램(예: Word)에서 파일이 열려 있는지 확인하세요.`);
    return null;
  }
  app.addRecentDocument(target);
  return { path: target, name: path.basename(target) };
});

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const hfTemplate = (t: string) =>
  `<div style="font-size:9pt;width:100%;text-align:center;font-family:'Malgun Gothic',sans-serif;color:#444">${esc(t)
    .replace(/\{PAGE\}/g, '<span class="pageNumber"></span>')
    .replace(/\{PAGES\}/g, '<span class="totalPages"></span>')}</div>`;

ipcMain.handle('file:pdf', async (e, defaultName: string, opts: { landscape: boolean; header: string; footer: string }) => {
  const win = winOf(e.sender);
  const r = await dialog.showSaveDialog(win, { title: 'PDF로 내보내기', defaultPath: defaultName, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  const hasHF = !!(opts.header || opts.footer);
  const pdf = await e.sender.printToPDF({
    printBackground: true,
    preferCSSPageSize: true,
    displayHeaderFooter: hasHF,
    headerTemplate: hasHF ? hfTemplate(opts.header || '') : undefined,
    footerTemplate: hasHF ? hfTemplate(opts.footer || '') : undefined,
  });
  await fs.writeFile(r.filePath, pdf);
  shell.openPath(r.filePath);
  return r.filePath;
});

ipcMain.handle('print', (e) => new Promise<void>((res) => e.sender.print({ printBackground: true }, () => res())));
ipcMain.on('title', (e, t: string) => winOf(e.sender)?.setTitle(t));
ipcMain.on('dirty', (e, d: boolean) => {
  const st = states.get(e.sender.id);
  if (st) st.dirty = d;
  winOf(e.sender)?.setDocumentEdited(d);
});
ipcMain.handle('initial-file', (e) => {
  const st = states.get(e.sender.id);
  const f = st?.initialFile || null;
  if (st) st.initialFile = null;
  return f;
});
ipcMain.on('close-confirmed', (e) => {
  const st = states.get(e.sender.id);
  if (st) st.forceClose = true;
  winOf(e.sender)?.close();
});

// 단일 인스턴스: 탐색기에서 다른 .docx를 열면 새 창으로 열기
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    createWindow(fileArg(argv));
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    app.setAppUserModelId('com.wordeditor.app');
    createWindow(fileArg(process.argv));
  });
  app.on('window-all-closed', () => app.quit());
}
