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

$('power').onclick = async () => {
  S.enabled = !S.enabled; show();
  if (S.enabled) $('status').textContent = 'Starting camera…';
  await chrome.runtime.sendMessage({ type: 'enable', on: S.enabled });
};
for (const k of ['bubble', 'toasts', 'locked']) $(k).onchange = e => chrome.storage.local.set({ [k]: e.target.checked });
$('setup').onclick = () => chrome.runtime.openOptionsPage();

chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'status' && S.enabled) { $('status').textContent = m.text; $('bar').style.width = (m.prog * 100) + '%'; }
});
chrome.storage.onChanged.addListener(async () => { S = await getSettings(); show(); });
