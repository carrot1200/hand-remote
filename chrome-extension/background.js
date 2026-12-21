import { getSettings } from './shared.js';

// The camera runs in a hidden "offscreen" page so it keeps working whatever tab you're watching.
async function hasCamPage() {
  const c = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  return c.length > 0;
}
let opening = null;
async function openCamPage() {
  if (await hasCamPage()) return;
  opening ||= chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['USER_MEDIA'], justification: 'Watches the camera for hand signs',
  }).finally(() => { opening = null; });
  await opening;
}
async function closeCamPage() { await opening; if (await hasCamPage()) await chrome.offscreen.closeDocument(); }

// Run on/off changes one at a time, so quick double presses can't leave the camera on.
let chain = Promise.resolve();
const serial = f => (chain = chain.then(f, f));
const setEnabled = on => serial(async () => {
  await chrome.storage.local.set({ enabled: on });
  if (on) connectNative(); else disconnectNative();
  await chrome.action.setBadgeText({ text: on ? 'ON' : '' });
  await chrome.action.setBadgeBackgroundColor({ color: '#ff6a4d' });
  if (on) await openCamPage(); else await closeCamPage();
});
const restart = () => serial(async () => { await closeCamPage(); const S = await getSettings(); if (S.enabled) await openCamPage(); });
getSettings().then(S => setEnabled(S.enabled)); // also after Chrome starts or the extension is reloaded

// Tabs that were open before the extension was installed or reloaded have no page script yet:
// add it the first time one is needed, so you don't have to reload them.
const fixed = new Set();
chrome.tabs.onUpdated.addListener((id, i) => { if (i.status === 'loading') fixed.delete(id); });
chrome.tabs.onRemoved.addListener(id => fixed.delete(id));
async function addScripts(t) {
  await chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['content.js'] });
  if (/^https:\/\/([^/]+\.)?netflix\.com\//.test(t.url || ''))
    await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['netflix-main.js'], world: 'MAIN' });
}
async function send(t, msg, opts) {
  try { return await chrome.tabs.sendMessage(t.id, msg, opts); }
  catch (e) {
    if (fixed.has(t.id) || !/Receiving end does not exist/.test(e.message)) return null;
    fixed.add(t.id);
    try { await addScripts(t); } catch { return null; } // pages Chrome protects, like chrome:// and the Web Store
    return chrome.tabs.sendMessage(t.id, msg, opts).catch(() => null);
  }
}

// Send to the tab you're looking at. If the page itself has no video, players inside frames get a try.
async function toTabs(msg) {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) return;
  if (msg.type !== 'act') return send(t, msg, { frameId: 0 });
  const r = await send(t, msg, { frameId: 0 });
  if (!r?.done) send(t, { ...msg, sub: true }, {});
}
// ---- The real mouse, through the Windows helper (windows-mouse/install.bat), once it's set up ----
let nat = null, natOk = false, natErr = '', natTried = 0, natDown = false, pageCursor = false;
function connectNative() {
  natTried = Date.now();
  if (nat) return;
  try {
    const port = nat = chrome.runtime.connectNative('com.handremote.mouse');
    natOk = false;
    port.onMessage.addListener(m => { if (m.ok) { natOk = true; natErr = ''; } });
    port.onDisconnect.addListener(() => {
      natErr = chrome.runtime.lastError?.message || 'The helper stopped';
      if (nat === port) { nat = null; natOk = false; natDown = false; }
    });
  } catch (e) { natErr = e.message; nat = null; natOk = false; }
}
function disconnectNative() {
  if (nat) try { if (natDown) nat.postMessage({ b: 'up' }); nat.disconnect(); } catch {}
  nat = null; natOk = false; natDown = false;
}
// Pointer moves go to the real mouse if the helper is there, otherwise to the pointer drawn on the page.
function pointer(m) {
  if (!nat && Date.now() - natTried > 15000) connectNative(); // set up while Hand Remote was on
  if (!natOk) { pageCursor = m.on; return toTabs(m); }
  const o = {};
  if (m.dx || m.dy) { o.dx = m.dx; o.dy = m.dy; }
  if (m.click) { o.b = 'down'; natDown = true; }
  if (m.release || (!m.on && natDown)) { o.b = 'up'; natDown = false; }
  if (Object.keys(o).length) try { nat.postMessage(o); } catch {}
  if (pageCursor) { pageCursor = false; toTabs({ type: 'pointer', on: false }); }
}
async function nativeStatus() {
  if (!nat) connectNative();
  for (let i = 0; i < 40 && nat && !natOk; i++) await new Promise(r => setTimeout(r, 100));
  const r = { ok: natOk, err: natOk ? '' : natErr || 'No answer from the helper' };
  if (!(await getSettings()).enabled) disconnectNative();
  return r;
}

// Full screen for the player. Chrome lets a page go full screen only right after you press a key or click
// on it, so when the page needs that, Hand Remote gives it one through Chrome's debugger (Chrome shows its
// "started debugging this browser" bar for a moment).
async function grantPress(tabId) {
  const tgt = { tabId };
  await chrome.debugger.attach(tgt, '1.3');
  try { await chrome.debugger.sendCommand(tgt, 'Runtime.evaluate', { expression: '0', userGesture: true }); }
  finally { await chrome.debugger.detach(tgt).catch(() => {}); }
}
async function fullscreen(m) {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!t) return;
  const msg = { type: 'full', e: m.e };
  const r = await send(t, msg, { frameId: 0 });
  if (!r?.need) return;
  try { await grantPress(t.id); } catch (e) { console.warn(e); return toTabs({ type: 'toast', e: m.e, text: 'Couldn’t go full screen here' }); }
  await send(t, msg, { frameId: 0 });
}

// Moves that work on Chrome itself rather than on the page.
const BROWSER = {
  async nextTab(m, d = 1) {
    const tabs = await chrome.tabs.query({ lastFocusedWindow: true });
    if (tabs.length < 2) return 'Only one tab open';
    const i = tabs.findIndex(t => t.active), t = tabs[(i + d + tabs.length) % tabs.length];
    await chrome.tabs.update(t.id, { active: true });
    await new Promise(r => setTimeout(r, 150)); // let the tab come to the front before showing the message
    return `Tab ${t.index + 1} of ${tabs.length}`;
  },
  prevTab(m) { return BROWSER.nextTab(m, -1); },
};
async function browserAct(m) {
  let text;
  try { text = await BROWSER[m.act](m); } catch (e) { text = 'Couldn’t do that here'; console.warn(e); }
  toTabs({ type: 'toast', e: m.e, text });
}

async function openSettingsOnce() {
  const url = chrome.runtime.getURL('setup.html');
  const open = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  if (!open.some(c => c.documentUrl?.startsWith(url))) chrome.tabs.create({ url: url + '#camera' });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  switch (m.type) {
    case 'act': if (m.act === 'fullscreen') fullscreen(m); else if (BROWSER[m.act]) browserAct(m); else toTabs(m); break;
    case 'status': case 'toast': toTabs(m); break;
    case 'pointer': pointer(m); break;
    case 'nativeStatus': nativeStatus().then(reply); return true;
    case 'getSettings': getSettings().then(reply); return true;
    case 'setLocked': chrome.storage.local.set({ locked: m.locked }); break;
    case 'enable': setEnabled(m.on).then(() => reply(true)); return true;
    case 'restart': restart().then(() => reply(true)); return true;
    case 'camError': if (m.name === 'NotAllowedError') openSettingsOnce(); break;
  }
});

// Settings changed: tell the camera page.
chrome.storage.onChanged.addListener(async (c) => {
  const S = await getSettings();
  chrome.runtime.sendMessage({ type: 'settings', S, cameraChanged: 'camera' in c }).catch(() => {});
});

chrome.commands.onCommand.addListener(async (cmd) => {
  const S = await getSettings();
  if (cmd === 'toggle-enabled') {
    await setEnabled(!S.enabled);
    toTabs({ type: 'toast', e: '', text: S.enabled ? 'Hand control off' : 'Hand control on' });
  }
  if (cmd === 'toggle-bubble') {
    await chrome.storage.local.set({ bubble: !S.bubble });
    toTabs({ type: 'toast', e: '', text: S.bubble ? 'Hand status hidden' : 'Hand status shown' });
  }
});
