// Hand Remote Desktop: puts the pieces together. Loaded by main.js once Electron is ready.
import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, protocol, safeStorage, screen, session, shell, utilityProcess } from 'electron';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { makeStore } from './store.js'; import { makeMemory } from './memory.js'; import { makeListener, yesNo } from './listen.js'; import { makeCommands, matchApp } from './commands.js';
import { makeTools } from './tools.js'; import { makeBrain, MODELS } from './brain.js'; import { makeAbilities } from './abilities.js'; import { makeSandbox } from './sandbox.js'; import { makeLink } from './link.js'; import { sentences, speakable } from './speech.js';
import { GESTURES, ACTS, label } from '../ui/hands/shared.js';

const HERE = import.meta.dirname, UI = path.join(HERE, '../ui'), sleep = ms => new Promise(r => setTimeout(r, ms));

// The app's own pages come from app://ui/…, and may load nothing from the internet.
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', woff2: 'font/woff2', png: 'image/png', task: 'application/octet-stream' };
const serve = p => p.handle('app', async r => {
  const u = new URL(r.url), f = path.normalize(path.join(UI, decodeURIComponent(u.pathname))); if (u.host !== 'ui' || !f.startsWith(UI + path.sep)) return new Response('', { status: 404 });
  const csp = u.pathname.startsWith('/sandbox') ? "default-src 'none'; script-src 'self' 'unsafe-eval'" : "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; media-src blob:; worker-src 'self' blob:";
  try { return new Response(await fs.promises.readFile(f), { headers: { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'content-security-policy': csp, 'cache-control': 'no-cache' } }); } catch { return new Response('', { status: 404 }); }
});
serve(protocol);

const win = process.platform === 'win32' ? await import('./win.js') : (await import('../test/fakes.js')).fakeWin();
const dir = app.getPath('userData'); fs.mkdirSync(dir, { recursive: true });
const store = await makeStore(dir, process.platform === 'linux' && process.env.HR_TEST ? { isAsyncEncryptionAvailable: async () => true, encryptStringAsync: async s => Buffer.from(s), decryptStringAsync: async b => ({ result: String(b) }) } : safeStorage), S = () => store.S, memory = makeMemory(path.join(dir, 'memory.json')), ear = makeListener({ name: () => S().name });

// ---- Windows of the app ----
const ours = u => u?.startsWith('app://ui/'); session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === 'media' && ours(w.getURL()))); session.defaultSession.setPermissionCheckHandler((w, p, o) => p === 'media' && ours(o + '/'));
const page = (file, o) => { const w = new BrowserWindow({ show: false, backgroundColor: '#04070b', title: 'Hand Remote', icon: path.join(UI, 'icon.png'), ...o, webPreferences: { preload: path.join(HERE, 'preload.cjs'), backgroundThrottling: false, sandbox: true, spellcheck: false } }); w.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; }); w.webContents.on('will-navigate', e => e.preventDefault()); w.webContents.on('console-message', e => { if (e.level === 'error') console.error(`[${file}]`, e.message); }); w.loadURL('app://ui/' + file); return w; };
const area = screen.getPrimaryDisplay();
const engine = page('engine.html', { width: 320, height: 240, skipTaskbar: true });
const hud = page('hud.html', { width: Math.min(1280, area.workArea.width), height: Math.min(800, area.workArea.height), minWidth: 860, minHeight: 560, frame: false });
const over = page('overlay.html', { ...area.bounds, transparent: true, backgroundColor: '#00000000', frame: false, focusable: false, skipTaskbar: true, resizable: false, movable: false, hasShadow: false, enableLargerThanScreen: true, roundedCorners: false });
over.setAlwaysOnTop(true, 'screen-saver'); over.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }); over.setIgnoreMouseEvents(true, { forward: true });
over.setContentProtection(true); // so the assistant's own screenshots show what's underneath
screen.on('display-metrics-changed', () => over.setBounds(screen.getPrimaryDisplay().bounds));
let quitting = false; app.on('before-quit', () => { quitting = true; }); hud.on('close', e => { if (!quitting) { e.preventDefault(); ui('small'); } }); app.on('second-instance', () => ui('big')); app.on('window-all-closed', () => {});
const to = (w, c, d) => { if (!quitting && !w.isDestroyed()) w.webContents.send('hr', c, d); }, show = (c, d) => { to(hud, c, d); to(over, c, d); };
function ui(how) { const big = how === 'big' || how === 'toggle' && !hud.isVisible(); if (big) { hud.show(); hud.focus(); } else hud.hide(); state(); }
// Get out of the way before touching other windows.
async function quiet() { if (hud.isVisible()) { ui('small'); await sleep(220); } }

// ---- What it's doing right now ----
let hearing = false, thinking = false, acting = '', speakingNow = false, asking = null, voiceOk = false, micOk = null;
function mode() { return asking ? 'asking' : speakingNow ? 'speaking' : acting ? 'acting' : thinking ? 'thinking' : hearing && ear.awake(Date.now()) ? 'hearing' : ear.awake(Date.now()) ? 'awake' : S().listen && voiceOk ? 'listening' : 'off'; }
let last = '';
function state() { if (quitting) return; const s = { mode: mode(), step: acting, big: hud.isVisible(), hands: S().handsOn, listen: S().listen, orb: S().orb, name: S().name, link: link?.on || false, mic: micOk, voice: voiceOk, smart: !!store.key() }, j = JSON.stringify(s); if (j !== last) { last = j; show('state', s); } esc(asking || thinking || acting || speakingNow); }
setInterval(state, 250);
// Esc stops everything, but only while there's something to stop.
let escOn = false, escHold = false;
function esc(want) { want = !!want && !escHold; if (want === escOn) return; escOn = want; if (want) escOn = globalShortcut.register('Escape', stopAll); else globalShortcut.unregister('Escape'); }
async function around(keys, f) { if (!/esc/i.test(keys)) return f(); escHold = true; esc(false); try { return await f(); } finally { await sleep(80); escHold = false; } }

// ---- Speaking ----
let sayId = 0, lines = []; const speaker = sentences(t => say(t));
function say(text, { force } = {}) {
  const t = speakable(text); if (!t) return; show('said', { text: t });
  if (!S().speak && !force) return; const id = ++sayId; lines.push(t);
  if (voiceOk) voice.postMessage({ type: 'say', id, text: t, voice: S().voice, speed: S().speed }); else to(engine, 'read', { id, text: t });
}
function hush() { speaker.clear(); lines = []; if (voiceOk) voice.postMessage({ type: 'hush' }); to(engine, 'hush'); speakingNow = false; state(); }
const chime = n => to(engine, 'chime', n);

// ---- Hearing ----
const models = process.env.HR_MODELS || (app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(HERE, '../models')); let voice = null, crashes = 0;
function startVoice() {
  if (!fs.existsSync(path.join(models, 'silero_vad.onnx'))) { console.error('The voice files are missing:', models); return; }
  voice = utilityProcess.fork(path.join(HERE, 'voice.js'), [models], { serviceName: 'Voice', env: { ...process.env, ...(process.platform === 'linux' ? { LD_LIBRARY_PATH: path.join(HERE, '../node_modules/sherpa-onnx-linux-x64') } : {}) } });
  voice.on('message', m => {
    if (m.type === 'ready') { voiceOk = true; crashes = 0; state(); hello(); }
    if (m.type === 'talking') { hearing = m.on; to(engine, 'duck', m.on); state(); }
    if (m.type === 'partial') { if (ear.awake(Date.now()) || ear.named(m.text)) { ear.wake(Date.now(), 4000); show('heard', { text: m.text, partial: true }); state(); } }
    if (m.type === 'heard' && m.text) hear(m.text);
    if (m.type === 'voice') to(engine, 'play', { id: m.id, text: m.text, samples: m.samples, rate: m.rate }); if (m.type === 'novoice') { console.error('voice:', m.error); to(engine, 'read', { id: m.id, text: m.text }); }
  });
  voice.on('exit', () => { voiceOk = false; state(); if (!quitting && ++crashes < 4) setTimeout(startVoice, 1500 * crashes); });
}
function hear(text) {
  if (process.env.HR_TEST) console.log('HEARD', text);
  const now = Date.now();
  if (asking) { const y = yesNo(text.replace(new RegExp(`^(hey )?${S().name}[,.]? `, 'i'), '')); if (y != null) return answer(y); }
  const r = ear.hear(text, now, { busy: thinking || speakingNow }); if (!r) return show('heard', { text, ignored: true });
  if (r.stop) { show('heard', { text }); return stopAll(); }
  if (r.wake) { hush(); chime('wake'); show('heard', { text }); return state(); }
  if (r.more) return show('heard', { text: r.soFar + ' …', partial: true });
  command(r.cmd);
}
setInterval(() => { const c = ear.flush(Date.now()); if (c) command(c); }, 500);

// ---- Doing what you ask ----
let improveTimer = null;
async function command(text) {
  clearTimeout(improveTimer); text = String(text).trim().slice(0, 4000); if (!text) return; if (asking) answer(false); hush(); follow = 0; show('heard', { text, final: true }); ear.sleep();
  const ab = abilities.match(text);
  if (ab) { thinking = true; acting = ab; state(); const c = job = new AbortController(), r = await abilities.run(ab, {}, { stop: c.signal }); thinking = false; acting = ''; memory.record({ said: text, how: 'own code', errors: r.error ? 1 : 0 }); if (c.signal.aborted) return state(); if (!r.error) { brain.note(`ran ${ab}`); if (r.text && r.text !== 'Done') say(r.text); else chime('ok'); return state(); } brain.note(`the ability "${ab}" failed: ${r.error}`); if (!brain.ready()) { say('That didn’t work this time.'); return state(); } }
  let r = null; try { r = await commands(text); } catch (e) { console.error(e); r = { say: `That didn’t work. ${String(e.message || '')}`.slice(0, 160) }; }
  if (r && !r.again) { memory.record({ said: text, how: 'simple command' }); brain.note(`${text} → ${r.say || 'done'}`); if (r.quiet || !r.say) chime('ok'); else say(r.say); return state(); }
  if (r?.did?.length) { say(r.did.join(' ')); brain.note(r.did.join(' ')); }
  await think(r?.again || text);
}
let job = null, updateAt = 0, follow = 0; // follow: it asked you something, so listen for the answer without its name
async function think(text) {
  if (!brain.ready()) { memory.record({ said: text, how: 'not understood' }); say('I can’t do that one on my own yet. Add a Claude key in settings and I’ll be able to.'); show('needkey'); return state(); }
  thinking = true; acting = ''; updateAt = Date.now(); state(); const my = think.id = (think.id || 0) + 1;
  const r = await brain.run(text); if (my !== think.id) return;
  thinking = false; acting = ''; win.letGo();
  if (!r.stopped) { if (r.spoken) speaker.end(); else if (r.say) say(r.say); follow = /\?["')\s]*$/.test(r.say || '') ? 10000 : 0; if (follow && !speakingNow && !S().speak) ear.wake(Date.now(), follow); if (r.needKey) show('needkey'); improveLater(); }
  state();
}
// When you've been quiet for a bit, it looks back at what it did and improves itself.
function improveLater() { clearTimeout(improveTimer); if (S().improve) improveTimer = setTimeout(async () => { if (thinking || asking || speakingNow || hearing) return improveLater(); const got = await brain.improve(); if (got.length) { show('learned', learned()); show('improved', got.map(g => ({ learn_skill: `Learned how to: ${g.input.name}`, write_ability: `Wrote code for: ${g.input.name}. ${g.input.why || ''}`, learn_lesson: `Lesson: ${g.input.lesson}`, remember: `Remembered: ${g.input.fact}`, forget: 'Forgot something out of date' }[g.tool]))); } }, +process.env.HR_IMPROVE || 15000); }
function stopAll() { clearTimeout(improveTimer); const was = brain.stop() || thinking || speakingNow || asking; job?.abort(); if (asking) answer(false); hush(); win.letGo(); thinking = false; acting = ''; think.id = (think.id || 0) + 1; ear.sleep(); if (was) chime('stop'); show('stopped'); state(); }

// ---- Asking you first ----
let queue = Promise.resolve();
const ask = (question, detail) => (queue = queue.then(() => new Promise(res => {
  if (!thinking) return res(false);
  const t = setTimeout(() => answer(false), 90000); asking = { res, t }; show('ask', { question, detail }); say(`${question.replace(/[.?]*$/, '')}. Yes or no?`); chime('ask'); state();
})));
function answer(y) { if (!asking) return; const a = asking; asking = null; clearTimeout(a.t); hush(); chime(y ? 'ok' : 'stop'); show('asked', { yes: y }); over.setIgnoreMouseEvents(true, { forward: true }); a.res(y); state(); }

// ---- Hands ----
let ring = null, dragging = false;
const front = async () => { await quiet(); };
function pointer(r) {
  const { w, h } = win.size(), x = Math.min(w - 1, Math.round(r.x * w)), y = Math.min(h - 1, Math.round(r.y * h)); ring = { x, y };
  to(over, 'ring', { x: r.x, y: r.y, down: r.down, rest: r.rest }); const busy = thinking && acting;
  try {
    if (r.click) { if (asking) return to(over, 'tap', { x: r.x, y: r.y }); if (busy) return; win.move(x, y); win.button('left', true); dragging = true; } else if (!r.rest && (r.dx || r.dy) && !busy) win.move(x, y);
    if (r.release && dragging) { dragging = false; win.button('left', false); }
  } catch (e) { dragging = false; toast('', e.message); }
}
const toast = (e, text) => show('toast', { e, text });
// Does a move. If Chrome is in front and the extension is there, it presses the player's own buttons; otherwise keys.
const KEYS = { toggle: 'media_play_pause', play: 'media_play_pause', pause: 'media_play_pause', next: 'media_next', nextTab: 'ctrl+Tab', prevTab: 'ctrl+shift+Tab', fwd: 'Right', back: 'Left', fullscreen: 'f', speed: 'shift+.' };
async function act(a) {
  if (a === 'mute') { await win.key('volume_mute'); return 'the volume keys'; } if (a === 'volUp' || a === 'volDown') { await win.key(a === 'volUp' ? 'volume_up' : 'volume_down', { repeat: 2 }); return 'the volume keys'; }
  if (a === 'scrollUp' || a === 'scrollDown') { if (ring) win.move(ring.x, ring.y); win.wheel(a === 'scrollUp' ? 2 : -2); return 'the mouse wheel'; }
  if (!hud.isFocused() || a !== 'toggle') await front();
  const chrome = /Google Chrome$/.test(win.active().title); if (link.on && chrome && link.act(a, S().step)) return 'the Chrome extension';
  if (a === 'intro') { toast('⏭️', 'Skipping intros needs the Hand Remote extension in Chrome'); throw new Error('Skipping intros needs the Hand Remote extension in Chrome, with the video in front'); }
  if ((a === 'fullscreen' || a === 'speed') && !/(Chrome|Edge|Firefox|Opera|Brave|VLC.*|Netflix|Media Player|Prime Video|Disney\+)$/i.test(win.active().title)) { toast('', 'Open a video first'); throw new Error('There is no video player in front'); }
  await win.key(KEYS[a]); return 'the keyboard';
}
const G = Object.fromEntries(GESTURES.map(g => [g.id, g]));
function gesture(id) {
  const g = G[id], a = S().map[id]; if (!g) return;
  if (asking && (id === 'Thumb_Up' || id === 'Thumb_Down')) return answer(id === 'Thumb_Up');
  if (thinking && id === 'Open_Palm') return stopAll();
  if (!a || a === 'none' || a === 'pointer') return; if (a === 'lock') { set({ locked: !S().locked }); return toast(g.e, S().locked ? 'Hands locked' : 'Hands unlocked'); }
  if (S().locked) return; toast(g.e, label(a, S())); act(a).catch(() => {});
}

// ---- The brain and its tools ----
const jpeg = ({ data, w, h }, W, H) => { let i = nativeImage.createFromBitmap(data, { width: w, height: h }); if (W !== w || H !== h) i = i.resize({ width: W, height: H, quality: 'best' }); return i.toJPEG(82).toString('base64'); };
const openUrl = u => { if (!win.chrome(u)) shell.openExternal(u); };
let tools; const abilities = makeAbilities({ file: path.join(dir, 'abilities.json'), sandbox: makeSandbox(serve), tools: () => tools, pixel: p => { const v = win.size(), [x, y] = tools.real(p), d = win.grab(Math.min(x, v.w - 1), Math.min(y, v.h - 1), 1, 1).data; return '#' + [d[2], d[1], d[0]].map(n => n.toString(16).padStart(2, '0')).join(''); }, say: t => say(t), changed: () => show('learned', learned()) });
tools = makeTools({ win, memory, encode: jpeg, ask, quiet, apps: async q => matchApp(await win.listApps(), q.toLowerCase()), openUrl, openPath: p => /^[a-z-]{3,}:/i.test(p) ? shell.openExternal(p).then(() => '') : shell.openPath(p), act, around, abilities: () => abilities });
const NAMES = { screenshot: 'Looking at the screen', zoom: 'Looking closer', left_click: 'Clicking', double_click: 'Double-clicking', right_click: 'Right-clicking', type: 'Typing', key: 'Pressing keys', hold_key: 'Holding a key', scroll: 'Scrolling', wait: 'Waiting', left_click_drag: 'Dragging', mouse_move: 'Moving the mouse', windows: 'Arranging windows', system: 'Changing a setting', player: 'Controlling the player', powershell: 'Checking the computer', read_file: 'Reading a file', write_file: 'Writing a file', remember: 'Remembering', learn_skill: 'Learning', use_skill: 'Recalling how', reflex: 'Watching for the moment', ask_permission: 'Asking you', write_ability: 'Writing its own code', read_ability: 'Reading its own code', learn_lesson: 'Learning' };
const brain = makeBrain({
  key: store.key, baseURL: process.env.HR_CLAUDE || undefined, settings: S, tools, memory, abilities: abilities.snapshot, spent: store.spent,
  context: () => { const L = win.windows(); return `It is ${new Date().toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}.\nWindow in front: ${JSON.stringify(win.active().title)}\nOther open windows: ${L.slice(0, 12).map(w => JSON.stringify(w.title)).join(', ')}\nChrome extension: ${link.on ? 'connected' : 'not connected'}`; },
  on: {
    text: t => { speaker.add(t); }, cost: () => show('cost', { usd: store.spent.get(), limit: S().limit }),
    update(t) { acting = speakable(t).slice(0, 140) || acting; show('step', { text: acting }); if (Date.now() - updateAt > 9000 && !speakingNow) { updateAt = Date.now(); say(t); } state(); },
    step(n, i) { acting = n === 'open' ? `Opening ${i.what}` : n === 'run_ability' ? `Running ${i.name}` : NAMES[n] || 'Working'; show('step', { text: acting, detail: i.text || i.command || i.title || '' }); state(); },
  },
});
const pics = () => app.getPath('pictures');
const timer = (ms, text) => { const r = memory.remind(Date.now() + ms, text); arm(r); };
const arm = r => { const left = r.at - Date.now(); if (left > 2e9) return setTimeout(() => arm(r), 2e9); setTimeout(() => { memory.unremind(r.id); chime('timer'); show('toast', { e: '⏰', text: r.text, long: true }); say(r.text, { force: true }); }, Math.max(0, left)); };
const commands = makeCommands({ win, memory, openUrl, act, hands: on => set({ handsOn: on }), listen: on => set({ listen: on }), ui, timer, smart: () => brain.ready(), front, async screenshot() { await quiet(); const { w, h } = win.size(), g = win.grab(0, 0, w, h); fs.writeFileSync(path.join(pics(), `Screenshot ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`), nativeImage.createFromBitmap(g.data, { width: w, height: h }).toPNG()); return 'Pictures'; } });
const learned = () => ({ facts: memory.data.facts, lessons: memory.data.lessons, phrases: memory.data.phrases, skills: memory.data.skills, abilities: Object.fromEntries(Object.entries(abilities.data).map(([k, a]) => [k, { when: a.when, phrases: a.phrases, off: a.off, uses: a.uses, version: a.cur + 1, versions: a.versions.length, why: a.versions[a.cur].why, code: a.versions[a.cur].code }])) });

// ---- Settings and the app's own pages ----
let link = null; link = makeLink({ port: +process.env.HR_PORT || undefined, hands: () => S().handsOn, changed: () => setTimeout(state, 50) });
function set(p) { const was = { ...S() }; store.set(p); const s = S(); if (was.handsOn !== s.handsOn) link.hands(s.handsOn); if (was.boot !== s.boot && app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.boot, args: ['--quiet'] }); if (!s.listen) hearing = false; to(engine, 'settings', s); show('settings', full()); state(); menu(); }
const full = () => ({ ...S(), hasKey: !!store.key(), models: MODELS, gestures: GESTURES, acts: Object.fromEntries(Object.keys(ACTS).map(a => [a, label(a, S())])), version: app.getVersion() });
const ON = {
  audio: d => { if (voiceOk && S().listen) voice.postMessage({ type: 'audio', samples: d }); }, level: d => show('level', d), pointer, gesture, hold: d => show('hold', d), lm: d => to(hud, 'lm', d), hover: on => over.setIgnoreMouseEvents(!(on && asking), { forward: true }),
  spoke(d) { if (d.start) { speakingNow = true; ear.speaking(lines.slice(-6).join(' '), Date.now() + d.seconds * 1000 + 600); show('speaking', { text: d.text }); } else if (d.idle) { speakingNow = false; lines = []; if (follow && !thinking) ear.wake(Date.now(), follow); follow = 0; } state(); },
  mic: d => { micOk = d.ok; show('mic', d); state(); }, cam: d => show('cam', d), command: t => command(t), talk() { hush(); if (!S().listen) set({ listen: true }); ear.wake(Date.now(), 10000); chime('wake'); state(); }, stop: stopAll, answer, ui, set,
  learn({ what, id, op }) { if (op === 'remove') ({ facts: memory.forget, lessons: memory.unlesson, skills: memory.unlearn, phrases: k => memory.phrase(k, null), abilities: abilities.remove })[what]?.(id); if (what === 'abilities' && op === 'undo') abilities.undo(id); if (what === 'abilities' && (op === 'on' || op === 'off')) abilities.set(id, op === 'off'); show('learned', learned()); },
  try: () => { hush(); say(`Hello. I’m ${S().name}. This is how I sound.`, { force: true }); }, console: () => shell.openExternal('https://platform.claude.com/settings/keys'),
};
const ASK = { init: () => ({ settings: full(), learned: learned(), spent: store.spent.get(), data: dir }), async key(k) { if (!k) { await store.setKey(''); set({}); return { ok: true }; } const r = await brain.test(String(k).trim(), S().model); if (r.ok) { if (!await store.setKey(k)) return { ok: false, why: 'Windows couldn’t lock the key away safely, so I didn’t save it.' }; set({}); } return r; }, system: stats, devices: () => null };
ipcMain.on('hr', (e, c, d) => { if (ours(e.senderFrame?.url) && Object.hasOwn(ON, c)) ON[c](d); }); ipcMain.handle('hr', (e, c, d) => ours(e.senderFrame?.url) && Object.hasOwn(ASK, c) ? ASK[c](d) : null);
let cpu0 = os.cpus(); function stats() { const c = os.cpus(); let idle = 0, all = 0; c.forEach((x, i) => { for (const k in x.times) { const d = x.times[k] - (cpu0[i]?.times[k] || 0); all += d; if (k === 'idle') idle += d; } }); cpu0 = c; return { cpu: all ? 1 - idle / all : 0, mem: 1 - os.freemem() / os.totalmem(), up: os.uptime(), host: os.release(), app: win.active().title }; }
let tray = null; function menu() { tray?.setContextMenu(Menu.buildFromTemplate([{ label: `Show ${S().name}`, click: () => ui('big') }, { label: 'Hand control', type: 'checkbox', checked: S().handsOn, click: i => set({ handsOn: i.checked }) }, { label: 'Listen for my voice', type: 'checkbox', checked: S().listen, click: i => set({ listen: i.checked }) }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }])); }
if (process.platform !== 'linux') { tray = new Tray(nativeImage.createFromPath(path.join(UI, 'icon.png')).resize({ width: 32 })); tray.setToolTip('Hand Remote Desktop'); tray.on('click', () => ui('toggle')); menu(); }
globalShortcut.register('Control+Alt+J', () => ON.talk()); globalShortcut.register('Control+Alt+H', () => ui('toggle'));
let greeted = false; function hello() { if (greeted || !S().ready) return; greeted = true; const h = new Date().getHours(); setTimeout(() => say(`Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}${S().callMe ? ', ' + S().callMe : ''}. All systems are online.`), 1200); }
for (const r of memory.data.reminders) arm(r);
over.once('ready-to-show', () => over.showInactive()); if (!process.argv.includes('--quiet')) hud.once('ready-to-show', () => ui('big'));
startVoice(); app.on('will-quit', () => { globalShortcut.unregisterAll(); try { win.letGo(); } catch {} link.close(); voice?.kill(); });
