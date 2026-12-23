// Everything that touches Windows itself: the mouse, the keyboard, the screen's pixels, windows, apps and the volume.
import koffi from 'koffi';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseKeys } from './keys.js';

const u = koffi.load('user32.dll'), g = koffi.load('gdi32.dll');
const POINT = koffi.struct('POINT', { x: 'long', y: 'long' });
const RECT = koffi.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const MOUSEINPUT = koffi.struct('MOUSEINPUT', { dx: 'long', dy: 'long', mouseData: 'int32', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
const KEYBDINPUT = koffi.struct('KEYBDINPUT', { wVk: 'uint16', wScan: 'uint16', dwFlags: 'uint32', time: 'uint32', dwExtraInfo: 'uintptr_t' });
const INPUT = koffi.struct('INPUT', { type: 'uint32', u: koffi.union({ mi: MOUSEINPUT, ki: KEYBDINPUT }) });
const BITMAPINFOHEADER = koffi.struct('BITMAPINFOHEADER', { biSize: 'uint32', biWidth: 'int32', biHeight: 'int32', biPlanes: 'uint16', biBitCount: 'uint16', biCompression: 'uint32', biSizeImage: 'uint32', biXPelsPerMeter: 'int32', biYPelsPerMeter: 'int32', biClrUsed: 'uint32', biClrImportant: 'uint32' });
const EnumProc = koffi.proto('bool __stdcall EnumProc(intptr_t hwnd, intptr_t l)');
const f = {
  SendInput: u.func('uint32 __stdcall SendInput(uint32 n, INPUT *p, int size)'),
  SetCursorPos: u.func('bool __stdcall SetCursorPos(int x, int y)'),
  GetCursorPos: u.func('bool __stdcall GetCursorPos(_Out_ POINT *p)'),
  GetSystemMetrics: u.func('int __stdcall GetSystemMetrics(int i)'),
  MapVirtualKeyW: u.func('uint32 __stdcall MapVirtualKeyW(uint32 code, uint32 type)'),
  SetProcessDpiAwarenessContext: u.func('bool __stdcall SetProcessDpiAwarenessContext(intptr_t v)'),
  EnumWindows: u.func('bool __stdcall EnumWindows(EnumProc *cb, intptr_t l)'),
  IsWindowVisible: u.func('bool __stdcall IsWindowVisible(intptr_t h)'),
  IsIconic: u.func('bool __stdcall IsIconic(intptr_t h)'),
  GetWindowTextW: u.func('int __stdcall GetWindowTextW(intptr_t h, _Out_ uint16_t *buf, int n)'),
  GetClassNameW: u.func('int __stdcall GetClassNameW(intptr_t h, _Out_ uint16_t *buf, int n)'),
  GetWindowLongW: u.func('long __stdcall GetWindowLongW(intptr_t h, int i)'),
  GetWindowRect: u.func('bool __stdcall GetWindowRect(intptr_t h, _Out_ int *r)'),
  GetWindow: u.func('intptr_t __stdcall GetWindow(intptr_t h, uint32 c)'),
  GetForegroundWindow: u.func('intptr_t __stdcall GetForegroundWindow()'),
  SetForegroundWindow: u.func('bool __stdcall SetForegroundWindow(intptr_t h)'),
  ShowWindow: u.func('bool __stdcall ShowWindow(intptr_t h, int c)'),
  PostMessageW: u.func('bool __stdcall PostMessageW(intptr_t h, uint32 m, uintptr_t w, intptr_t l)'),
  GetWindowThreadProcessId: u.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t h, _Out_ uint32 *pid)'),
  LockWorkStation: u.func('bool __stdcall LockWorkStation()'),
  GetDC: u.func('intptr_t __stdcall GetDC(intptr_t h)'), ReleaseDC: u.func('int __stdcall ReleaseDC(intptr_t h, intptr_t dc)'),
  CreateCompatibleDC: g.func('intptr_t __stdcall CreateCompatibleDC(intptr_t dc)'), DeleteDC: g.func('bool __stdcall DeleteDC(intptr_t dc)'),
  CreateCompatibleBitmap: g.func('intptr_t __stdcall CreateCompatibleBitmap(intptr_t dc, int w, int h)'),
  SelectObject: g.func('intptr_t __stdcall SelectObject(intptr_t dc, intptr_t o)'), DeleteObject: g.func('bool __stdcall DeleteObject(intptr_t o)'),
  BitBlt: g.func('bool __stdcall BitBlt(intptr_t d, int x, int y, int w, int h, intptr_t s, int sx, int sy, uint32 rop)'),
  GetDIBits: g.func('int __stdcall GetDIBits(intptr_t dc, intptr_t bmp, uint32 start, uint32 lines, _Out_ uint8_t *bits, _Inout_ BITMAPINFOHEADER *bi, uint32 usage)'),
};
try { f.SetProcessDpiAwarenessContext(-4); } catch {} // real pixels (Electron already does this for itself)
const sleep = ms => new Promise(r => setTimeout(r, ms));
const wait = async (ms, stop) => { const end = Date.now() + ms; while (Date.now() < end && !stop?.aborted) await sleep(Math.min(50, end - Date.now())); };

// ---- Screen ----
export const size = () => ({ w: f.GetSystemMetrics(0), h: f.GetSystemMetrics(1) });
// The pixels of part of the main screen, as BGRA bytes.
export function grab(x = 0, y = 0, w = size().w, h = size().h) {
  const scr = f.GetDC(0), mem = f.CreateCompatibleDC(scr), bmp = f.CreateCompatibleBitmap(scr, w, h), old = f.SelectObject(mem, bmp);
  try {
    if (!f.BitBlt(mem, 0, 0, w, h, scr, x, y, 0x00CC0020 | 0x40000000)) throw new Error('Windows didn’t let me see the screen (is it locked?)');
    f.SelectObject(mem, old);
    const data = Buffer.alloc(w * h * 4), bi = { biSize: 40, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: 0, biSizeImage: 0, biXPelsPerMeter: 0, biYPelsPerMeter: 0, biClrUsed: 0, biClrImportant: 0 };
    f.GetDIBits(mem, bmp, 0, h, data, bi, 0);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    return { data, w, h };
  } finally { f.DeleteObject(bmp); f.DeleteDC(mem); f.ReleaseDC(0, scr); }
}

// ---- Mouse ----
export const cursor = () => { const p = {}; f.GetCursorPos(p); return p; };
export const move = (x, y) => f.SetCursorPos(Math.round(x), Math.round(y));
const mouse = (flags, data = 0) => send([{ type: 0, u: { mi: { dx: 0, dy: 0, mouseData: data, dwFlags: flags, time: 0, dwExtraInfo: 0 } } }]);
function send(list) {
  if (f.SendInput(list.length, list, koffi.sizeof(INPUT)) !== list.length) throw new Error('Windows blocked that input (a window running as administrator is in front)');
}
const BTN = { left: [2, 4], right: [8, 16], middle: [32, 64] };
const held = new Set();
export function button(name, down) { mouse(BTN[name][down ? 0 : 1]); down ? held.add(name) : held.delete(name); }
export async function click({ button: b = 'left', count = 1, x, y, mods = '' } = {}) {
  if (x != null) { move(x, y); await sleep(30); }
  await withMods(mods, async () => { for (let i = 0; i < count; i++) { button(b, true); await sleep(25); button(b, false); if (i < count - 1) await sleep(60); } });
}
export async function drag(x0, y0, x1, y1, mods = '') {
  move(x0, y0); await sleep(60);
  await withMods(mods, async () => {
    button('left', true);
    try { for (let i = 1; i <= 20; i++) { move(x0 + (x1 - x0) * i / 20, y0 + (y1 - y0) * i / 20); await sleep(12); } await sleep(60); } finally { button('left', false); }
  });
}
// clicks: notches of the wheel, up or right positive.
export function wheel(clicks, sideways = false) { mouse(sideways ? 0x1000 : 0x0800, Math.round(clicks * 120)); }

// ---- Keyboard ----
const keyEv = (k, up) => ({ type: 1, u: { ki: { wVk: k.vk, wScan: f.MapVirtualKeyW(k.vk, 0), dwFlags: (k.ext ? 1 : 0) | (up ? 2 : 0), time: 0, dwExtraInfo: 0 } } });
const downKeys = new Map();
const press = k => { send([keyEv(k, false)]); downKeys.set(k.vk, k); }, release = k => { send([keyEv(k, true)]); downKeys.delete(k.vk); };
async function withMods(text, fn) {
  const m = text ? parseKeys(text) : []; m.forEach(press);
  try { return await fn(); } finally { m.reverse().forEach(release); }
}
export async function key(text, { ms = 25, repeat = 1, stop } = {}) {
  const ks = parseKeys(text);
  for (let i = 0; i < repeat && !stop?.aborted; i++) {
    ks.forEach(press);
    try { await wait(ms, stop); } finally { [...ks].reverse().forEach(release); }
    if (i < repeat - 1) await sleep(30);
  }
}
export async function type(text, stop) {
  for (const part of String(text).replace(/\r\n?/g, '\n').split(/(\n|\t)/)) {
    if (part === '\n') { await key('Return'); continue; } if (part === '\t') { await key('Tab'); continue; }
    for (let i = 0; i < part.length && !stop?.aborted; i += 12) {
      const list = []; for (const c of part.slice(i, i + 12).split('')) for (const up of [0, 2]) list.push({ type: 1, u: { ki: { wVk: 0, wScan: c.charCodeAt(0), dwFlags: 4 | up, time: 0, dwExtraInfo: 0 } } });
      send(list); await sleep(12);
    }
  }
}
// Never leave a key or button stuck down.
export function letGo() { for (const k of [...downKeys.values()]) try { release(k); } catch {} for (const b of [...held]) try { button(b, false); } catch {} }

// ---- Windows ----
const title = h => { const b = Buffer.alloc(1024); const n = f.GetWindowTextW(h, b, 512); return b.toString('utf16le', 0, n * 2); };
const pidOf = h => { const p = [0]; f.GetWindowThreadProcessId(h, p); return p[0]; };
const cls = h => { const b = Buffer.alloc(512), n = f.GetClassNameW(h, b, 256); return b.toString('utf16le', 0, n * 2); };
export const active = () => { const h = f.GetForegroundWindow(); return h ? { h, title: title(h), pid: pidOf(h), cls: cls(h) } : { h: 0, title: '', pid: 0, cls: '' }; };
export function windows() {
  const out = [];
  f.EnumWindows(h => { if (f.IsWindowVisible(h) && !f.GetWindow(h, 4) && !(f.GetWindowLongW(h, -20) & 0x80)) { const t = title(h); if (t && t !== 'Program Manager') out.push({ h, title: t, minimized: f.IsIconic(h), pid: pidOf(h) }); } return true; }, 0);
  return out.filter(w => w.pid !== process.pid && w.title !== 'Windows Input Experience');
}
export const rect = h => { const b = Buffer.alloc(16); return f.GetWindowRect(h, b) ? { x: b.readInt32LE(0), y: b.readInt32LE(4), w: b.readInt32LE(8) - b.readInt32LE(0), h: b.readInt32LE(12) - b.readInt32LE(4) } : null; };
export function findWindow(q) {
  const s = String(q || '').toLowerCase().trim(), L = windows(); if (!s) return null;
  return L.find(w => w.title.toLowerCase() === s) || L.find(w => w.title.toLowerCase().includes(s)) || L.find(w => s.split(/\s+/).every(p => w.title.toLowerCase().includes(p))) || null;
}
export async function focus(h) {
  if (f.IsIconic(h)) f.ShowWindow(h, 9);
  for (let i = 0; i < 3; i++) {
    if (f.GetForegroundWindow() === h) return true;
    send([keyEv({ vk: 18 }, false), keyEv({ vk: 18 }, true)]); // Windows lets a program switch windows right after a key press
    f.SetForegroundWindow(h); await sleep(120);
  }
  return f.GetForegroundWindow() === h;
}
export const show = (h, how) => how === 'close' ? f.PostMessageW(h, 0x10, 0, 0) : f.ShowWindow(h, { minimize: 6, maximize: 3, restore: 9 }[how]);
export const lockScreen = () => f.LockWorkStation();

// ---- Volume: Windows' own volume keys move it 2% a press ----
export async function volume(percent) { const n = Math.round(Math.min(100, Math.max(0, percent)) / 2), k = parseKeys('volume_down')[0], up = parseKeys('volume_up')[0]; for (let i = 0; i < 50; i++) send([keyEv(k, false), keyEv(k, true)]); await sleep(60); for (let i = 0; i < n; i++) send([keyEv(up, false), keyEv(up, true)]); }

// ---- PowerShell and apps ----
export function powershell(cmd, { timeout = 60000, stop } = {}) {
  const enc = Buffer.from("$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;" + cmd, 'utf16le').toString('base64');
  return new Promise(res => execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc], { timeout, signal: stop, maxBuffer: 4e6, windowsHide: true }, (e, out, err) =>
    res({ ok: !e, out: String(out).trim(), err: e?.killed ? `Stopped after ${timeout / 1000} seconds` : cleanErr(String(err)) || (e && !out ? e.message : '') })));
}
const cleanErr = s => s.startsWith('#< CLIXML') ? [...s.matchAll(/<S S="Error">(.*?)<\/S>/g)].map(m => m[1].replace(/_x000D__x000A_/g, '\n')).join('').trim() : s.trim();
let apps = null;
export async function listApps(again) {
  if (apps && !again) return apps;
  const r = await powershell('Get-StartApps | Select-Object Name,AppID | ConvertTo-Json -Compress');
  try { const L = JSON.parse(r.out); apps = (Array.isArray(L) ? L : [L]).map(a => ({ name: a.Name, id: a.AppID })); } catch { apps = []; }
  return apps;
}
export const launch = id => spawn('explorer.exe', ['shell:AppsFolder\\' + id], { detached: true, stdio: 'ignore' }).unref();
const E = process.env, CHROME = [E.ProgramFiles, E['ProgramFiles(x86)'], E.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'));
// Opens a web page in Chrome (where the Hand Remote extension lives). False if Chrome isn't installed.
export function chrome(url) { const p = CHROME.find(x => fs.existsSync(x)); if (!p) return false; spawn(p, [url], { detached: true, stdio: 'ignore' }).unref(); return true; }
// Every graphics card and its memory in GB, biggest first.
export async function graphics() { const r = await powershell(`Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ n = $_.DriverDesc; m = [double]$_.'HardwareInformation.qwMemorySize' } } | ConvertTo-Json -Compress`); try { const L = JSON.parse(r.out); return (Array.isArray(L) ? L : [L]).filter(x => x.n).map(x => ({ name: x.n, gb: Math.round(x.m / 2 ** 30 * 10) / 10 })).sort((a, b) => b.gb - a.gb); } catch { return []; } }
export const brightness = p => powershell(`(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop) | Invoke-CimMethod -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]${Math.round(Math.min(100, Math.max(0, p)))}} | Out-Null`);
