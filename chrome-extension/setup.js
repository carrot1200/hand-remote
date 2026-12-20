import { GESTURES, ACTS, label, DEFAULTS, getSettings } from './shared.js';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let S = await getSettings();
const save = o => chrome.storage.local.set(o);

// ---- Moves ----
function cards() {
  $('cards').innerHTML = GESTURES.map(g => `<div class="card"><span class="emo" aria-hidden="true">${g.e}</span><div class="cb"><label for="m-${g.id}"><b>${g.name}</b><small>${g.how}</small></label><select id="m-${g.id}" data-g="${g.id}">${Object.keys(ACTS).map(a => `<option value="${a}"${S.map[g.id] === a ? ' selected' : ''}>${esc(label(a, S))}</option>`).join('')}</select></div></div>`).join('');
}
$('cards').addEventListener('change', e => { const g = e.target.dataset.g; if (g) save({ map: { ...S.map, [g]: e.target.value } }); });

// ---- Settings ----
function fields() {
  for (const k of ['step', 'hold', 'swipe']) if (document.activeElement !== $(k)) $(k).value = S[k];
  for (const k of ['bubble', 'toasts']) $(k).checked = S[k];
  $('holdOut').textContent = `${(S.hold / 1000).toFixed(2)} seconds`;
  $('swipeOut').textContent = `${S.swipe}% of the camera view`;
  $('power').textContent = S.enabled ? 'Turn off' : 'Turn on';
  $('power').classList.toggle('off', S.enabled);
  if (!S.enabled) { $('status').textContent = 'Hand control is off'; $('bar').style.width = '0'; }
}
for (const k of ['step', 'hold', 'swipe']) $(k).addEventListener('input', e => { const v = +e.target.value; if (v > 0) save({ [k]: v }); });
for (const k of ['bubble', 'toasts']) $(k).onchange = e => save({ [k]: e.target.checked });
$('reset').onclick = () => save({ map: DEFAULTS.map, step: DEFAULTS.step, hold: DEFAULTS.hold, swipe: DEFAULTS.swipe, bubble: true, toasts: true, locked: false });
$('power').onclick = async () => { await chrome.runtime.sendMessage({ type: 'enable', on: !S.enabled }); };
chrome.storage.onChanged.addListener(async c => {
  S = await getSettings(); fields();
  if ('map' in c || 'step' in c) cards();
});

// ---- Camera picture and picker ----
let pv = null, asked = false;
async function listCams() {
  const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  $('camSel').innerHTML = '<option value="">Default camera</option>' + list.map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === S.camera ? ' selected' : ''}>${esc(d.label || 'Camera ' + (i + 1))}</option>`).join('');
}
async function preview() {
  asked = true;
  pv?.getTracks().forEach(t => t.stop()); pv = null;
  try {
    pv = await navigator.mediaDevices.getUserMedia({ video: S.camera ? { deviceId: { exact: S.camera } } : true });
  } catch (e) {
    $('pvMsg').hidden = false;
    $('pvMsg').textContent = e.name === 'NotAllowedError' ? 'The camera is blocked. Click the camera icon in the address bar to allow it.' : 'That camera didn’t start. Is the webcam app running? Pick another camera or start the app.';
    await listCams();
    return false;
  }
  $('pv').srcObject = pv; $('pvMsg').hidden = true; $('allow').hidden = true;
  await listCams();
  return true;
}
$('allow').onclick = async () => { if (await preview()) chrome.runtime.sendMessage({ type: S.enabled ? 'restart' : 'enable', on: true }); };
$('camSel').onchange = async e => { await save({ camera: e.target.value }); preview(); };
navigator.mediaDevices.addEventListener?.('devicechange', () => { if (asked) preview(); });
const perm = await navigator.permissions.query({ name: 'camera' }).catch(() => null);
if (perm?.state === 'granted') preview();

// ---- Live status and hand outline from the camera page ----
const LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function draw(lm) {
  const c = $('cv'), x = c.getContext('2d'), v = $('pv');
  if (v.videoWidth && c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  x.clearRect(0, 0, c.width, c.height); if (!lm) return;
  const w = c.width, h = c.height; x.lineWidth = Math.max(2, w / 120); x.strokeStyle = '#ff6a4d'; x.lineCap = 'round';
  x.beginPath(); for (const [a, b] of LINKS) { x.moveTo(lm[a].x * w, lm[a].y * h); x.lineTo(lm[b].x * w, lm[b].y * h); } x.stroke();
}
chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'status' && S.enabled) { $('status').textContent = m.text; $('bar').style.width = (m.prog * 100) + '%'; }
  if (m.type === 'lm') draw(m.lm);
});
setInterval(() => chrome.runtime.sendMessage({ type: 'want-lm' }).catch(() => {}), 1500);
chrome.runtime.sendMessage({ type: 'want-lm' }).catch(() => {});

cards(); fields();

// ---- The Windows mouse helper ----
$('extId').textContent = chrome.runtime.id;
async function checkHelper() {
  $('natState').textContent = 'Checking…';
  const r = await chrome.runtime.sendMessage({ type: 'nativeStatus' }).catch(() => null);
  $('natState').textContent = r?.ok ? 'Connected: pointing moves the real mouse.'
    : /not found/i.test(r?.err || '') ? 'Not set up yet: pointing works inside web pages only.'
    : /forbidden/i.test(r?.err || '') ? 'The helper is set up for a different copy of Hand Remote. Run install.bat again from this one.'
    : `Not connected${r?.err ? ': ' + r.err : ''}.`;
}
$('natCheck').onclick = checkHelper;
checkHelper();
