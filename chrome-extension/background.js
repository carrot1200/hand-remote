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
async function openSettingsOnce() {
  const url = chrome.runtime.getURL('setup.html');
  const open = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
  if (!open.some(c => c.documentUrl?.startsWith(url))) chrome.tabs.create({ url: url + '#camera' });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  switch (m.type) {
    case 'status': case 'act': case 'toast': toTabs(m); break;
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
