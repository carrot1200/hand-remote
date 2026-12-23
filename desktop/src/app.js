// Hand Remote Desktop: puts the pieces together. Loaded by main.js once Electron is ready.
import { app, BrowserWindow, clipboard, Menu, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, protocol, safeStorage, screen, session, shell, utilityProcess } from 'electron';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { makeStore } from './store.js'; import { makeMemory } from './memory.js'; import { makeListener, yesNo, like, scrap } from './listen.js'; import { makeCommands, matchApp } from './commands.js';
import { makeTools } from './tools.js'; import { makeBrain, MODELS } from './brain.js'; import { makeAbilities } from './abilities.js'; import { makeSandbox } from './sandbox.js'; import { makeLink } from './link.js'; import { tongue, sentences, speakable } from './speech.js';
import { makeOllama, goodList } from './ollama.js'; import { makeSee } from './see.js'; import { makeOwn } from './own.js'; import { makeStudy } from './study.js'; import * as web from './web.js';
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
let last = '', up = false, looking = null;
function state() { if (quitting || !up) return; const s = { mode: mode(), step: acting, big: hud.isVisible(), hands: S().handsOn, listen: S().listen, orb: S().orb, name: S().name, link: link?.on || false, mic: micOk, voice: voiceOk, smart: brain.ready(), brain: brainName(), study: study.now }, j = JSON.stringify(s); if (j !== last) { last = j; show('state', s); } if (looking !== s.big) { looking = s.big; to(engine, 'look', looking); } esc(asking || thinking || acting || speakingNow); }
setInterval(state, 250);
// Esc stops everything, but only while there's something to stop.
let escOn = false, escHold = false;
function esc(want) { want = !!want && !escHold; if (want === escOn) return; escOn = want; if (want) escOn = globalShortcut.register('Escape', stopAll); else globalShortcut.unregister('Escape'); }
async function around(keys, f) { if (!/esc/i.test(keys)) return f(); escHold = true; esc(false); try { return await f(); } finally { await sleep(80); escHold = false; } }

// ---- For "Copy problem report": what it heard, said and did lately. It stays here unless you copy it and send it to someone. ----
const trail = []; let micName = ''; function trace(k, t = '') { trail.push(`${new Date().toISOString().slice(11, 23)} ${k} ${String(t).replace(/\s+/g, ' ').slice(0, 160)}`); if (trail.length > 250) trail.shift(); }
const complain = console.error; console.error = (...a) => { trace('ERROR', a.map(x => x?.stack || x).join(' ')); complain(...a); };
function report() { const s = S(); clipboard.writeText([`Hand Remote Desktop ${app.getVersion()}, Windows ${os.release()}, ${os.cpus()[0]?.model} x${os.cpus().length}, ${Math.round(os.totalmem() / 1e9)} GB, graphics ${JSON.stringify(card)}`, `Brain: ${brainName()}. Models: ${(ollama.models || []).map(m => m.name).join(', ') || 'none'}`, `Voice ready ${voiceOk}, crashes ${crashes}, microphone ${micName || micOk}, speak ${s.speak}, listen ${s.listen}, voice ${s.voice}, speed ${s.speed}`, ...trail].join('\n')); return true; }

// ---- Speaking ----
let sayId = 0, lines = [], held = [], saying = ['', '']; const speaker = sentences(t => say(t));
function say(text, { force } = {}) {
  const t = speakable(text); if (!t) return; show('said', { text: t });
  trace('SAY', t); if (!S().speak && !force) return; const id = ++sayId; lines.push(t);
  // While its voice is still loading, the words wait: two voices at once is a mess.
  if (voiceOk) voice.postMessage({ type: 'say', id, text: t, voice: S().voice, speed: S().speed, lang: tongue(t) }); else if (voice && Date.now() - voiceAt < 30000) held.push({ id, text: t }); else to(engine, 'read', { id, text: t });
}
function unhold() { for (const h of held.splice(0)) if (voiceOk) voice.postMessage({ type: 'say', ...h, voice: S().voice, speed: S().speed, lang: tongue(h.text) }); else to(engine, 'read', h); }
function hush() { if (speakingNow) trace('HUSH'); speaker.clear(); lines = []; held = []; if (voiceOk) { voice.postMessage({ type: 'hush' }); voice.postMessage({ type: 'own', on: false }); } to(engine, 'hush'); ear.speaking('', 0); speakingNow = false; state(); }
const chime = n => to(engine, 'chime', n);

// ---- Hearing ----
const models = process.env.HR_MODELS || (app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(HERE, '../models')); let voice = null, crashes = 0, voiceAt = 0, called = '';
function startVoice() {
  if (!fs.existsSync(path.join(models, 'silero_vad.onnx'))) { console.error('The voice files are missing:', models); return; }
  voice = utilityProcess.fork(path.join(HERE, 'voice.js'), [models, dir], { serviceName: 'Voice', env: { ...process.env, ...(process.platform === 'linux' ? { LD_LIBRARY_PATH: path.join(HERE, '../node_modules/sherpa-onnx-linux-x64') } : {}) } });
  voice.on('message', m => {
    if (m.type === 'ready') { voiceOk = true; crashes = 0; called = S().name; voice.postMessage({ type: 'name', name: called }); if (held.length) { greeted = true; unhold(); } state(); hello(); }
    if (m.type === 'talking') { hearing = m.on; state(); }
    if (m.type === 'name') named(); if (m.type === 'waiting' && ear.awake(Date.now()) && !speakingNow) chime('wake'); if (m.type === 'stop' && speakingNow) stopAll();
    if (m.type === 'partial') { if (!speakingNow && (ear.awake(Date.now()) || ear.named(m.text))) { ear.wake(Date.now(), 4000); show('heard', { text: m.text, partial: true }); state(); } }
    if (m.type === 'heard' && m.text) hear(m.text, m);
    if (m.type === 'voice') to(engine, 'play', { id: m.id, text: m.text, samples: m.samples, rate: m.rate }); if (m.type === 'novoice') { console.error('voice:', m.error); to(engine, 'read', { id: m.id, text: m.text }); }
  });
  voiceAt = Date.now(); voice.on('spawn', () => { try { os.setPriority(voice.pid, os.constants.priority.PRIORITY_ABOVE_NORMAL); } catch {} }); // keeps talking smoothly while the free brain works hard
  voice.on('exit', c => { trace('VOICE STOPPED', c); voiceOk = false; voice = null; unhold(); state(); if (!quitting) setTimeout(startVoice, Math.min(30000, 1500 * ++crashes)); });
}
setInterval(() => { if (held.length && Date.now() - voiceAt > 30000) unhold(); }, 1000);
// The wake model caught the name, even in the middle of its own talking. It may also have heard itself say it.
function named() {
  trace('NAMED'); if (process.env.HR_TEST) console.log('NAMED'); const now = Date.now(); if (speakingNow && saying.some(t => t.split(' ').some(w => like(w, S().name)))) return;
  if (!asking) { brain.hello(); hush(); } ear.wake(now, 8000); show('heard', { text: S().name, partial: true }); state();
}
// The tail of its own last word can arrive after it stopped talking. That must never count as an answer, least of all as a yes.
let yourLoudness = .05;
function hear(text, { over = false, named = false, late = false, loud = 0, seconds = 0 } = {}) {
  trace(over ? 'HEARD-OVER' : late ? 'HEARD-LATE' : named ? 'HEARD-NAMED' : 'HEARD', `${text} (${loud.toFixed(3)}, ${seconds.toFixed(1)} s)`); if (process.env.HR_TEST) console.log('HEARD', text, over ? '(over its own voice)' : late ? '(right after)' : '', loud.toFixed(4), seconds.toFixed(1));
  const now = Date.now();
  if (late && seconds < 1.2 && loud < yourLoudness * .5) return show('heard', { text, ignored: true });
  if (scrap(text) && !named && loud && loud < yourLoudness * .5) return show('heard', { text, ignored: true });
  if (asking && !over && !named && scrap(text)) return show('heard', { text: 'Say “yes” or “no”', partial: true });
  if (asking && !over) { const y = yesNo(text.replace(new RegExp(`^(hey )?${S().name}[,.]? `, 'i'), '')); if (y != null) return answer(y); }
  const r = ear.hear(text, now, { busy: thinking || speakingNow, over, called: named }); if (!r) return show('heard', { text, ignored: true });
  if (!late && loud) yourLoudness = Math.min(.12, Math.max(.03, yourLoudness * .7 + loud * .3));
  if (r.stop) { show('heard', { text }); return stopAll(); }
  if (r.wake) { brain.hello(); hush(); chime('wake'); show('heard', { text }); return state(); }
  if (r.more) return show('heard', { text: r.soFar + ' …', partial: true });
  command(r.cmd);
}
setInterval(() => { const c = ear.flush(Date.now()); if (c) command(c); }, 500);

// ---- Doing what you ask ----
let improveTimer = null;
async function command(text) {
  clearTimeout(improveTimer); text = String(text).trim().slice(0, 4000); if (!text) return; if (asking) answer(false); hush(); follow = 0; show('heard', { text, final: true }); ear.sleep();
  // "No, that's wrong": it takes back what its own brain just did, and lets the teacher do it.
  if (done && Date.now() - done.at < 45000 && /^(no\b|nope|wrong|not that|that's not|that’s not|that is not|that's wrong|i said|i meant|undo that)/i.test(text)) { clearTimeout(done.keep); if (done.own) { own.wrong(done.own, done.text); brain.note(`Your own quick answer to "${done.text}" was wrong`); if (/^(no|nope|wrong|not that|that.s (not|wrong)( right| it)?)[.! ]*$/i.test(text) && brain.ready()) { const t = done.text; done = null; say('Let me think about that properly.'); return think(t); } } done = null; } else if (done && !done.own) { clearTimeout(done.keep); keep(done); done = null; }
  const ab = abilities.match(text);
  if (ab) { thinking = true; acting = ab; state(); const c = job = new AbortController(), r = await abilities.run(ab, {}, { stop: c.signal }); thinking = false; acting = ''; memory.record({ said: text, how: 'own code', errors: r.error ? 1 : 0 }); if (c.signal.aborted) return state(); if (!r.error) { brain.note(`ran ${ab}`); if (r.text && r.text !== 'Done') say(r.text); else chime('ok'); return state(); } brain.note(`the ability "${ab}" failed: ${r.error}`); if (!brain.ready()) { say('That didn’t work this time.'); return state(); } }
  let r = null; try { r = await commands(text); } catch (e) { console.error(e); r = { say: `That didn’t work. ${String(e.message || '')}`.slice(0, 160) }; }
  if (r && !r.again) { memory.record({ said: text, how: 'simple command' }); brain.note(`${text} → ${r.say || 'done'}`); if (r.quiet || !r.say) chime('ok'); else say(r.say); return state(); }
  const o = !r && own.think(text); if (o && await alone(o, text)) return state();
  if (r?.did?.length) { say(r.did.join(' ')); brain.note(r.did.join(' ')); }
  await think(r?.again || text);
}
// ---- Its own brain ----
let done = null; const keep = d => { if (d.used) own.learn(d.text, d.used); };
async function alone(o, text) {
  if (o.note) { say(o.note.answer); } else { thinking = true; state(); const c = job = new AbortController(); let bad = null, words = ''; for (const u of o.move.do) { const r = await tools.run(u.name, u.input, { stop: c.signal, loose: true }); if (r.is_error) { bad = r.content; break; } if (u.name === 'open') words = String(r.content).split(' in the browser')[0]; } thinking = false; if (c.signal.aborted) return true; if (bad) { brain.note(`Doing "${text}" from memory failed: ${bad}`); return false; } if (words) say(words + '.'); else chime('ok'); }
  own.tally(true); show('own', { text: o.note ? 'Answered with its own brain' : 'Done with its own brain' }); brain.note(`"${text}" was handled by your own small brain`); memory.record({ said: text, how: 'own brain' }); done = { own: o.id, text, at: Date.now() }; return true;
}
const own = makeOwn(path.join(dir, 'own.json'), () => up && show('learned', learned()));
const LIST = JSON.parse(fs.readFileSync(path.join(HERE, '../free-models.json'), 'utf8')).models, ollama = makeOllama({ url: process.env.HR_OLLAMA || undefined, list: LIST, changed: () => { if (up) { show('free', freeState()); state(); } } });
const freeState = () => ({ on: ollama.on, installed: ollama.installed(), models: ollama.models.map(({ name, gb, tools, vision }) => ({ name, gb, tools, vision })), auto: ollama.auto()?.name || '', list: ollama.list, best: ollama.best().name, card, pulling: ollama.pulling && { name: ollama.pulling.name, part: ollama.pulling.part, text: ollama.pulling.text } });
const brainName = () => { const c = brain.chosen(); return !c || !brain.ready() ? '' : c.startsWith('local:') ? c.slice(6) : MODELS[c]?.label || c; };
let card = null;
async function wakeFree() {
  if (win.graphics) { const L = await win.graphics(); card = L[0] || null; ollama.gpu = card?.gb || 0; } await ollama.start(); newer(); setInterval(() => ollama.refresh(), 60000); setInterval(newer, 24 * 36e5);
}
// Free models keep getting better. Once a day: is there a smarter one that fits this computer? You decide if it's downloaded.
async function newer() { try { const j = await (await fetch('https://raw.githubusercontent.com/carrot1200/hand-remote/main/desktop/free-models.json', { signal: AbortSignal.timeout(8000) })).json(); if (goodList(j)) ollama.list = j.models; } catch {} const b = ollama.best(); if (ollama.on && ollama.auto() && !ollama.find(b.name) && ollama.vram() && S().offered !== b.name) { store.set({ offered: b.name }); show('toast', { e: '🧠', text: `A smarter free brain fits this computer: ${b.label}. You can get it in settings.` }); show('improved', [`A smarter free brain fits this computer: ${b.label} (${b.gb} GB). Settings, then Brain.`]); } }
function pickModel(w) {
  if (w === undefined) { const n = brainName(), c = brain.chosen(); return { say: !n ? 'Only my own small brain right now. A big free one can be set up in settings.' : c.startsWith('local:') ? `My own brain first, then ${n.replace(/[:_-]/g, ' ')}. It runs on this computer and it’s free.` : `My own brain first, then ${n}. That one uses your Claude credit.` }; }
  if (w === '') { set({ model: '' }); return { say: brain.ready() ? 'Using the free brain.' : 'I’ll use the free brain, but it isn’t set up yet. You can do that in settings.' }; }
  if (w.startsWith('claude')) { if (!store.key()) return { say: 'There’s no Claude key yet. You can add one in settings. I’ll stay on the free brain.' }; const id = Object.keys(MODELS).find(k => k.includes(w.split(' ')[1])); set({ model: id }); return { say: `Using ${MODELS[id].label}. That uses your Claude credit.` }; }
  const q = w.replace(/[^a-z0-9]/g, ''), m = ollama.models.filter(x => x.tools).find(x => x.name.replace(/[^a-z0-9]/gi, '').toLowerCase().includes(q)); if (!m) return null; set({ model: 'local:' + m.name }); return { say: `Using ${m.name.replace(/[:_-]/g, ' ')}.` };
}
const study = makeStudy({ brain: { json: o => brain.json(o), busy: () => brain.busy() }, own, memory, look: web.search, read: web.read, on: { state: () => state() } });
const lesson = {
  go(topic) { if (!brain.ready()) return { say: brain.free() ? 'To study I need my free teacher brain. You can set it up in settings.' : 'To study I need a Claude key, or the free brain. Both are in settings.' }; if (study.now?.asked) return { say: `I’m still studying ${study.now.topic}. I’ll tell you when I’m done.` }; study.stop(); (async () => { while (study.now) await sleep(200); const r = await study.run(topic, { asked: true }); if (r.stopped || r.busy) return; if (r.error && !r.notes) return say(`I tried to study ${r.topic}, but it didn’t work. ${r.error}`); say(`I’m done studying ${r.topic}. I read ${r.pages} page${r.pages === 1 ? '' : 's'} and learned ${r.notes} new thing${r.notes === 1 ? '' : 's'}.${r.example ? ` For example: ${r.example}` : ''}`); })().catch(e => console.error('study:', e)); return { say: topic ? `Studying ${topic}. I’ll tell you when I’m done.` : 'I’ll pick something useful and study it. I’ll tell you when I’m done.' }; },
  stop: () => study.stop(),
  report() { const s = own.sum(), t = own.data.studied.slice(-3).map(x => x.topic).reverse(), e = s.exam; return [study.now ? `Right now I’m studying ${study.now.topic || 'something new'}.` : '', s.notes || s.moves ? `My own brain knows ${s.notes + s.moves} things.` : 'My own brain is still empty. Tell me to study something.', e?.of > 4 ? `On its last test it got ${e.right} out of ${e.of} right.` : '', s.week.all > 4 ? `This week it handled ${Math.round(s.week.own / s.week.all * 100)} percent of what you asked by itself.` : '', t.length ? `Lately I studied ${t.join(', then ')}.` : ''].filter(Boolean).join(' '); },
};
// Always studying: whenever you've been away for a few minutes, unless it's on battery, a game or film fills the screen, or the brain in use costs money.
let studiedAt = Date.now(); const AWAY = +process.env.HR_AWAY || 180, REST = +process.env.HR_REST || 300000;
const filled = () => { try { const r = win.rect?.(win.active().h), s = win.size(); return !!r && r.w >= s.w && r.h >= s.h && !/^(Progman|WorkerW)$/.test(win.active().cls); } catch { return false; } };
setInterval(async () => {
  if (ollama.on && filled()) ollama.cool(); const away = process.env.HR_AWAY ? 1e6 : powerMonitor.getSystemIdleTime(); if (study.now) { if (!study.now.asked && away < 5) study.stop(); return; }
  if (!S().study || !S().ready || !brain.free() || !brain.ready() || thinking || asking || speakingNow || away < AWAY || powerMonitor.isOnBatteryPower() || Date.now() - studiedAt < REST || filled()) return;
  studiedAt = Date.now(); const r = await study.run('').catch(e => ({ error: e.message })); studiedAt = Date.now(); if (r.notes) show('improved', [`Studied ${r.topic}: ${r.notes} new thing${r.notes === 1 ? '' : 's'}`]); else if (r.error) console.error('study:', r.error);
}, 3000);
let job = null, updateAt = 0, follow = 0; // follow: it asked you something, so listen for the answer without its name
async function think(text) {
  if (!brain.ready()) { memory.record({ said: text, how: 'not understood' }); say(brain.free() ? 'I can’t do that one yet. Set up my free brain in settings and I’ll be able to.' : 'I need a Claude key for that, or you can switch me to the free brain.'); show('needkey'); return state(); }
  thinking = true; acting = ''; updateAt = Date.now(); state(); const my = think.id = (think.id || 0) + 1;
  const r = await brain.run(text); if (my !== think.id) return;
  thinking = false; acting = ''; win.letGo();
  if (!r.stopped) { own.tally(false); if (r.used) { const d = done = { text, used: r.used, at: Date.now() }; d.keep = setTimeout(() => { if (done === d) { done = null; keep(d); } }, 45000); } if (r.spoken) speaker.end(); else if (r.say) say(r.say); follow = /\?["')\s]*$/.test(r.say || '') ? 10000 : 0; if (follow && !speakingNow && !S().speak) ear.wake(Date.now(), follow); if (r.needKey) show('needkey'); improveLater(); }
  state();
}
// When you've been quiet for a bit, it looks back at what it did and improves itself.
function improveLater() { clearTimeout(improveTimer); if (S().improve) improveTimer = setTimeout(async () => { if (thinking || asking || speakingNow || hearing) return improveLater(); const got = await brain.improve(); if (got.length) { show('learned', learned()); show('improved', got.map(g => ({ learn_skill: `Learned how to: ${g.input.name}`, write_ability: `Wrote code for: ${g.input.name}. ${g.input.why || ''}`, learn_lesson: `Lesson: ${g.input.lesson}`, remember: `Remembered: ${g.input.fact}`, forget: 'Forgot something out of date' }[g.tool]))); } }, +process.env.HR_IMPROVE || 15000); }
function stopAll() { clearTimeout(improveTimer); const was = brain.stop() || thinking || speakingNow || asking || study.now?.asked; if (study.now?.asked) study.stop(); job?.abort(); if (asking) answer(false); hush(); win.letGo(); thinking = false; acting = ''; think.id = (think.id || 0) + 1; ear.sleep(); if (was) chime('stop'); show('stopped'); state(); }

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
let tools; const see = win.see || makeSee(win.rect); const abilities = makeAbilities({ file: path.join(dir, 'abilities.json'), sandbox: makeSandbox(serve), tools: () => tools, pixel: p => { const v = win.size(), [x, y] = tools.real(p), d = win.grab(Math.min(x, v.w - 1), Math.min(y, v.h - 1), 1, 1).data; return '#' + [d[2], d[1], d[0]].map(n => n.toString(16).padStart(2, '0')).join(''); }, say: t => say(t), changed: () => show('learned', learned()) });
tools = makeTools({ win, memory, see, web: (i, stop) => web.look(i, stop), encode: jpeg, ask, quiet, apps: async q => matchApp(await win.listApps(), q.toLowerCase()), openUrl, openPath: p => /^[a-z-]{3,}:/i.test(p) ? shell.openExternal(p).then(() => '') : shell.openPath(p), act, around, abilities: () => abilities });
const NAMES = { read_window: 'Reading the window', click: 'Clicking', press: 'Pressing keys', look: 'Looking at the screen', web: 'Looking it up', screenshot: 'Looking at the screen', zoom: 'Looking closer', left_click: 'Clicking', double_click: 'Double-clicking', right_click: 'Right-clicking', type: 'Typing', key: 'Pressing keys', hold_key: 'Holding a key', scroll: 'Scrolling', wait: 'Waiting', left_click_drag: 'Dragging', mouse_move: 'Moving the mouse', windows: 'Arranging windows', system: 'Changing a setting', player: 'Controlling the player', powershell: 'Checking the computer', read_file: 'Reading a file', write_file: 'Writing a file', remember: 'Remembering', learn_skill: 'Learning', use_skill: 'Recalling how', reflex: 'Watching for the moment', ask_permission: 'Asking you', write_ability: 'Writing its own code', read_ability: 'Reading its own code', learn_lesson: 'Learning' };
const brain = makeBrain({
  ollama, notes: t => { const L = own.near(t); return L.length ? `From your own notes (use them if they help): ${L.map(n => n.answer).join(' | ')}` : ''; },
  key: store.key, baseURL: process.env.HR_CLAUDE || undefined, settings: S, tools, memory, abilities: abilities.snapshot, spent: store.spent,
  context: () => { const L = win.windows(); return `It is ${new Date().toLocaleString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}.\nWindow in front: ${JSON.stringify(win.active().title)}\nOther open windows: ${L.slice(0, 12).map(w => JSON.stringify(w.title)).join(', ')}\nChrome extension: ${link.on ? 'connected' : 'not connected'}`; },
  on: {
    text: t => { speaker.add(t); }, cost: () => show('cost', { usd: store.spent.get(), limit: S().limit }),
    update(t) { acting = speakable(t).slice(0, 140) || acting; show('step', { text: acting }); if (Date.now() - updateAt > 9000 && !speakingNow) { updateAt = Date.now(); say(t); } state(); },
    step(n, i) { acting = n === 'open' ? `Opening ${i.what}` : n === 'run_ability' ? `Running ${i.name}` : n === 'web' && i.search ? `Looking up ${i.search}` : NAMES[n] || 'Working'; show('step', { text: acting, detail: i.text || i.command || i.title || i.keys || i.url || '' }); state(); },
  },
});
const pics = () => app.getPath('pictures');
const timer = (ms, text) => { const r = memory.remind(Date.now() + ms, text); arm(r); };
const arm = r => { const left = r.at - Date.now(); if (left > 2e9) return setTimeout(() => arm(r), 2e9); setTimeout(() => { memory.unremind(r.id); chime('timer'); show('toast', { e: '⏰', text: r.text, long: true }); say(r.text, { force: true }); }, Math.max(0, left)); };
const commands = makeCommands({ win, memory, openUrl, act, hands: on => set({ handsOn: on }), listen: on => set({ listen: on }), ui, timer, smart: () => brain.ready(), front, study: lesson, model: pickModel, async screenshot() { await quiet(); const { w, h } = win.size(), g = win.grab(0, 0, w, h); fs.writeFileSync(path.join(pics(), `Screenshot ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`), nativeImage.createFromBitmap(g.data, { width: w, height: h }).toPNG()); return 'Pictures'; } });
const learned = () => ({ own: { ...own.sum(), now: study.now }, facts: memory.data.facts, lessons: memory.data.lessons, phrases: memory.data.phrases, skills: memory.data.skills, abilities: Object.fromEntries(Object.entries(abilities.data).map(([k, a]) => [k, { when: a.when, phrases: a.phrases, off: a.off, uses: a.uses, version: a.cur + 1, versions: a.versions.length, why: a.versions[a.cur].why, code: a.versions[a.cur].code }])) });

// ---- Settings and the app's own pages ----
let link = null; link = makeLink({ port: +process.env.HR_PORT || undefined, hands: () => S().handsOn, changed: () => setTimeout(state, 50) });
function set(p) { const was = { ...S() }; store.set(p); const s = S(); if (was.handsOn !== s.handsOn) link.hands(s.handsOn); if (was.boot !== s.boot && app.isPackaged) app.setLoginItemSettings({ openAtLogin: s.boot, args: ['--quiet'] }); if (!s.listen) hearing = false; if (voiceOk && s.name !== called) { called = s.name; voice.postMessage({ type: 'name', name: called }); } to(engine, 'settings', s); show('settings', full()); state(); menu(); }
const full = () => ({ ...S(), hasKey: !!store.key(), models: MODELS, gestures: GESTURES, acts: Object.fromEntries(Object.keys(ACTS).map(a => [a, label(a, S())])), version: app.getVersion(), free: freeState() });
const ON = {
  audio: d => { if (voiceOk && S().listen) voice.postMessage({ type: 'audio', samples: d }); }, level: d => show('level', d), pointer, gesture, hold: d => show('hold', d), lm: d => to(hud, 'lm', d), hover: on => over.setIgnoreMouseEvents(!(on && asking), { forward: true }),
  spoke(d) { if (d.start) { trace('TALKING', d.text); speakingNow = true; saying = [d.text, saying[0]]; if (voiceOk) voice.postMessage({ type: 'own', on: true, text: lines.slice(-6).join(' ') }); ear.speaking(lines.slice(-6).join(' '), Date.now() + d.seconds * 1000 + 600); show('speaking', { text: d.text }); } else if (d.idle) { speakingNow = false; lines = []; saying = ['', '']; ear.speaking('', 0); if (voiceOk) voice.postMessage({ type: 'own', on: false }); if (follow && !thinking) ear.wake(Date.now(), follow); follow = 0; } state(); },
  mic: d => { micOk = d.ok; micName = d.name || d.why || ''; trace('MIC', micName); show('mic', d); state(); }, cam: d => { if (d.fps == null) { trace('CAMERA', `${d.name || ''} ${d.why || d.note || (d.ok ? 'works' : '')}`); to(engine, 'look', hud.isVisible()); } show('cam', d); }, pic: d => { if (hud.isVisible()) to(hud, 'pic', d); }, camera: () => to(engine, 'camera'), command: t => command(t), talk() { hush(); if (!S().listen) set({ listen: true }); ear.wake(Date.now(), 10000); chime('wake'); state(); }, stop: stopAll, answer, ui, set,
  learn({ what, id, op }) { if (what === 'own') return own.forget(id); if (op === 'remove') ({ facts: memory.forget, lessons: memory.unlesson, skills: memory.unlearn, phrases: k => memory.phrase(k, null), abilities: abilities.remove })[what]?.(id); if (what === 'abilities' && op === 'undo') abilities.undo(id); if (what === 'abilities' && (op === 'on' || op === 'off')) abilities.set(id, op === 'off'); show('learned', learned()); },
  try: () => { hush(); say(`Hello. I’m ${S().name}. This is how I sound.`, { force: true }); }, console: () => shell.openExternal('https://platform.claude.com/settings/keys'), credits: () => shell.openExternal('https://claude.ai/settings/billing'), ollama: () => shell.openExternal('https://ollama.com/download/windows'), pull: n => ollama.pull(n).then(ok => { if (ok) say('My new free brain is ready.'); }).catch(e => show('pullfail', /space/i.test(e.message) ? 'There isn’t enough room on the disk for it.' : `The download stopped: ${e.message}`)), unpull: () => ollama.pulling?.stop(), free: () => ollama.start(),
};
const ASK = {
  report, init: () => ({ settings: full(), learned: learned(), spent: store.spent.get(), data: dir }), async key(k) { if (!k) { await store.setKey(''); set({}); return { ok: true }; } const r = await brain.test(String(k).trim(), S().model in MODELS ? S().model : 'claude-opus-5-6'); if (r.ok) { if (!await store.setKey(k)) return { ok: false, why: 'Windows couldn’t lock the key away safely, so I didn’t save it.' }; set({}); } return r; }, system: stats, devices: () => null };
ipcMain.on('hr', (e, c, d) => { if (ours(e.senderFrame?.url) && Object.hasOwn(ON, c)) ON[c](d); }); ipcMain.handle('hr', (e, c, d) => ours(e.senderFrame?.url) && Object.hasOwn(ASK, c) ? ASK[c](d) : null);
let cpu0 = os.cpus(); function stats() { const c = os.cpus(); let idle = 0, all = 0; c.forEach((x, i) => { for (const k in x.times) { const d = x.times[k] - (cpu0[i]?.times[k] || 0); all += d; if (k === 'idle') idle += d; } }); cpu0 = c; return { cpu: all ? 1 - idle / all : 0, mem: 1 - os.freemem() / os.totalmem(), up: os.uptime(), host: os.release(), app: win.active().title }; }
let tray = null; function menu() { tray?.setContextMenu(Menu.buildFromTemplate([{ label: `Show ${S().name}`, click: () => ui('big') }, { label: 'Hand control', type: 'checkbox', checked: S().handsOn, click: i => set({ handsOn: i.checked }) }, { label: 'Listen for my voice', type: 'checkbox', checked: S().listen, click: i => set({ listen: i.checked }) }, { type: 'separator' }, { label: 'Quit', click: () => app.quit() }])); }
if (process.platform !== 'linux') { tray = new Tray(nativeImage.createFromPath(path.join(UI, 'icon.png')).resize({ width: 32 })); tray.setToolTip('Hand Remote Desktop'); tray.on('click', () => ui('toggle')); menu(); }
globalShortcut.register('Control+Alt+J', () => ON.talk()); globalShortcut.register('Control+Alt+H', () => ui('toggle'));
let greeted = false; function hello() { if (greeted || !S().ready) return; greeted = true; const h = new Date().getHours(); setTimeout(() => say(`Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}${S().callMe ? ', ' + S().callMe : ''}. All systems are online.`), 1200); }
for (const r of memory.data.reminders) arm(r);
up = true; wakeFree().catch(e => console.error('free brain:', e)); app.on('will-quit', () => { ollama.close(); see.close?.(); });
over.once('ready-to-show', () => over.showInactive()); if (!process.argv.includes('--quiet')) hud.once('ready-to-show', () => ui('big'));
startVoice(); app.on('will-quit', () => { globalShortcut.unregisterAll(); try { win.letGo(); } catch {} link.close(); voice?.kill(); });
