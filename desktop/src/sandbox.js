// A locked, invisible page for the assistant's own code: Chromium's sandbox, no Node, no files, no internet.
// All it can do is ask for the tools it's allowed to use. An endless loop is ended by closing the page.
import { BrowserWindow, session } from 'electron';
import path from 'node:path';
export function makeSandbox(serve) {
  const ses = session.fromPartition('sandbox'); serve(ses.protocol);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !d.url.startsWith('app://ui/sandbox.') }));
  ses.setPermissionRequestHandler((w, p, cb) => cb(false)); ses.setPermissionCheckHandler(() => false);
  return (code, input, call, { ms, stop, hurry }) => new Promise(res => {
    const w = new BrowserWindow({ show: false, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, preload: path.join(import.meta.dirname, 'sandbox-preload.cjs') } }), c = w.webContents;
    let over = false; const end = r => { if (over) return; over = true; clearTimeout(t); stop?.removeEventListener('abort', halt); if (!w.isDestroyed()) w.destroy(); res(r); };
    const t = setTimeout(() => end({ error: `It took longer than ${ms / 1000} seconds`, timeout: true }), ms), halt = () => end({ error: 'Stopped' }); stop?.addEventListener('abort', halt);
    c.setWindowOpenHandler(() => ({ action: 'deny' })); c.on('will-navigate', e => e.preventDefault()); c.on('render-process-gone', () => end({ error: 'The code crashed' }));
    c.ipc.handle('job', () => ({ code, input, hurry })); c.ipc.once('done', (e, r) => end(r?.error ? { error: String(r.error) } : { result: String(r?.result ?? '') }));
    c.ipc.handle('call', async (e, k, n, i) => { if (over) return { error: 'Stopped' }; try { return { value: await call(String(k), String(n), i) }; } catch (x) { return { error: String(x.message || x) }; } });
    w.loadURL('app://ui/sandbox.html').catch(x => end({ error: String(x) }));
  });
}
