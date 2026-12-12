import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  openFile: () => ipcRenderer.invoke('file:open'),
  readFile: (p: string) => ipcRenderer.invoke('file:read', p),
  saveFile: (p: string | null, data: Uint8Array, name: string) => ipcRenderer.invoke('file:save', p, data, name),
  exportPdf: (name: string, opts: any) => ipcRenderer.invoke('file:pdf', name, opts),
  print: () => ipcRenderer.invoke('print'),
  setTitle: (t: string) => ipcRenderer.send('title', t),
  setDirty: (d: boolean) => ipcRenderer.send('dirty', d),
  getInitialFile: () => ipcRenderer.invoke('initial-file'),
  onRequestSaveAndClose: (cb: () => void) => ipcRenderer.on('save-and-close', () => cb()),
  onOpenPath: (cb: (p: string) => void) => ipcRenderer.on('open-path', (_e, p) => cb(p)),
  closeConfirmed: () => ipcRenderer.send('close-confirmed'),
});
