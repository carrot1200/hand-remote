import { getSettings } from './shared.js';
const $ = id => document.getElementById(id);
let S = await getSettings();

function show() {
  $('power').textContent = S.enabled ? 'Turn off' : 'Turn on';
  $('power').classList.toggle('off', S.enabled);
  if (!S.enabled) { $('status').textContent = 'Hand control is off'; $('bar').style.width = '0'; }
  else if ($('status').textContent === 'Hand control is off') $('status').textContent = 'Hand control is on';
  for (const k of ['bubble', 'toasts', 'locked']) $(k).checked = S[k];
}
show();
chrome.runtime.sendMessage({ type: 'app' }).then(a => { if (a) $('status').textContent = 'Your desktop app is watching your hands. Its moves work on videos here too.'; });

$('power').onclick = async () => {
  S.enabled = !S.enabled; show();
  if (S.enabled) $('status').textContent = 'Starting camera…';
  await chrome.runtime.sendMessage({ type: 'enable', on: S.enabled });
  preview();
};

// ---- Camera picture with your hand drawn on it ----
let pv = null;
async function preview() {
  pv?.getTracks().forEach(t => t.stop()); pv = null; $('pv').srcObject = null;
  if (!S.enabled) { $('pvMsg').hidden = false; $('pvMsg').textContent = 'Turn on to see the camera'; return; }
  try {
    pv = await navigator.mediaDevices.getUserMedia({ video: S.camera ? { deviceId: { exact: S.camera } } : true });
    $('pv').srcObject = pv; $('pvMsg').hidden = true;
  } catch (e) {
    $('pvMsg').hidden = false;
    $('pvMsg').textContent = e.name === 'NotAllowedError' ? 'Allow the camera in “Camera and moves…”' : 'No picture. Is the iPhone webcam app running?';
  }
}
const LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function draw(lm) {
  const c = $('cv'), x = c.getContext('2d'), v = $('pv');
  if (v.videoWidth && c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
  x.clearRect(0, 0, c.width, c.height); if (!lm) return;
  const w = c.width, h = c.height; x.lineWidth = Math.max(2, w / 120); x.strokeStyle = '#ff6a4d'; x.lineCap = 'round';
  x.beginPath(); for (const [a, b] of LINKS) { x.moveTo(lm[a].x * w, lm[a].y * h); x.lineTo(lm[b].x * w, lm[b].y * h); } x.stroke();
}
const want = () => chrome.runtime.sendMessage({ type: 'want-lm' }).catch(() => {});
setInterval(want, 1500); want();
preview();
for (const k of ['bubble', 'toasts', 'locked']) $(k).onchange = e => chrome.storage.local.set({ [k]: e.target.checked });
$('setup').onclick = () => chrome.runtime.openOptionsPage();

chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'status' && S.enabled) { $('status').textContent = m.text; $('bar').style.width = (m.prog * 100) + '%'; }
  if (m.type === 'lm') draw(m.lm);
  if (m.type === 'stats' && S.enabled) $('stats').textContent = m.running ? `Camera: ${m.fps} frames a second${m.hand ? ' · hand seen' : ''}` : 'Camera: not running';
});
chrome.storage.onChanged.addListener(async () => { S = await getSettings(); show(); });
