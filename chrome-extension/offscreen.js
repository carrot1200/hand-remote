// Hidden page: reads the camera, finds your hand, turns it into moves.
import { FilesetResolver, GestureRecognizer } from './lib/vision_bundle.mjs';
import { GESTURES, label, REPEAT } from './shared.js';

const G = Object.fromEntries(GESTURES.map(g => [g.id, g]));
const send = m => chrome.runtime.sendMessage(m).catch(() => {});
let S = await chrome.runtime.sendMessage({ type: 'getSettings' });
let rec = null, stream = null, running = false, wantLm = 0;

chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'settings') { S = m.S; if (m.cameraChanged) restartCam(); }
  if (m.type === 'want-lm') wantLm = Date.now() + 3000;
});

// ---- Status sent to the page (throttled) ----
let lastTxt = '', lastProg = -1, lastSent = 0;
function status(text, prog = 0, hand = false) {
  const now = performance.now();
  if (text === lastTxt && Math.abs(prog - lastProg) < .05 && prog !== 1) return;
  if (text === lastTxt && now - lastSent < 80 && prog !== 1 && prog !== 0) return;
  lastTxt = text; lastProg = prog; lastSent = now;
  send({ type: 'status', text, prog, hand });
}
function hold(name, prog = 0) {
  if (!name) return status('Show your hand to the camera');
  if (name === 'hand') return status('Hand found. Make a sign or flick', 0, true);
  const g = G[name], a = S.map[name];
  status(`${g.e} ${g.name} → ${S.locked && a !== 'lock' ? 'locked' : label(a, S)}`, prog, true);
}
const unlockHint = () => { const g = GESTURES.find(x => S.map[x.id] === 'lock'); return g ? `Hold ${g.e} to unlock` : 'Unlock from the toolbar button'; };
function fireG(id) {
  const g = G[id], a = S.map[id] || 'none';
  if (a === 'none') return;
  if (a === 'lock') {
    S.locked = !S.locked; send({ type: 'setLocked', locked: S.locked });
    return send({ type: 'toast', e: g.e, text: S.locked ? 'Remote locked' : 'Remote unlocked' });
  }
  if (S.locked) return send({ type: 'toast', e: g.e, text: `Locked. ${unlockHint()}` });
  send({ type: 'act', act: a, e: g.e, step: S.step });
}

// ---- Turning hand positions into moves (same logic as the web page) ----
const D = { names: [], stable: 'None', cur: null, since: 0, fired: false, rep: 0, cool: 0, scool: 0, hist: [], pend: null, still: null, restAt: null, last: null, sp: null, block: null, lostAt: null };
const OPP = { Swipe_Up: 'Swipe_Down', Swipe_Down: 'Swipe_Up', Swipe_Left: 'Swipe_Right', Swipe_Right: 'Swipe_Left' };
function step(t, raw, p) {
  // The sign must win 4 of the last 6 frames.
  D.lostAt = null;
  D.names.push(raw); if (D.names.length > 6) D.names.shift();
  const n = {}; for (const x of D.names) n[x] = (n[x] || 0) + 1;
  for (const k in n) if (n[k] >= 4) D.stable = k;
  // Smooth the palm position (less on slow cameras).
  const k = D.sp ? 1 - Math.exp(-(t - D.sp.t) / 40) : 1;
  p = D.sp = D.sp ? { x: D.sp.x + k * (p.x - D.sp.x), y: D.sp.y + k * (p.y - D.sp.y), s: p.s, t } : { ...p, t };
  // A flick down fires only if the hand is still in view a moment later (not just dropping away).
  if (D.pend && t - D.pend.t >= 180) { fireG(D.pend.id); D.pend = null; }
  const h = D.hist; h.push({ t, x: p.x, y: p.y }); while (h.length > 3 && t - h[0].t > 450 || t - h[0].t > 700) h.shift();
  let b = h[0]; for (let i = h.length - 2; i >= 0; i--) if (t - h[i].t >= 100) { b = h[i]; break; }
  const moving = h.length > 1 && Math.hypot(p.x - b.x, p.y - b.y) / Math.max(t - b.t, 1) * 1000 > .2;
  if (moving) D.still = null; else { D.still ??= t; if (t - D.still >= 150) D.restAt = t; }
  // Flicks: a quick move that starts from a resting hand.
  const a = h[0], dx = p.x - a.x, dy = p.y - a.y, need = Math.max(S.swipe / 100, .6 * p.s);
  if (t >= D.scool && D.restAt != null && t - D.restAt <= 800) {
    let id = null;
    if (Math.abs(dx) > need && Math.abs(dx) > 1.5 * Math.abs(dy)) id = dx > 0 ? 'Swipe_Right' : 'Swipe_Left';
    else if (Math.abs(dy) > need && Math.abs(dy) > 1.5 * Math.abs(dx)) id = dy > 0 ? 'Swipe_Down' : 'Swipe_Up';
    if (id) {
      D.hist = [{ t, x: p.x, y: p.y }]; D.restAt = null; D.still = null; D.cur = null; D.cool = t + 600; D.scool = t + 450;
      D.block = { flick: true };
      const back = D.last && OPP[id] === D.last.id && t - D.last.t < 1200; // the hand coming back after a flick
      if (!back) { D.last = { id, t }; if (id === 'Swipe_Down') D.pend = { id, t }; else fireG(id); }
      return hold('hand');
    }
  }
  // Signs: the same sign held still for the hold time; it can't fire again until it's been gone 0.4 s.
  const name = D.stable;
  if (D.block?.flick && name !== 'None' && t >= D.cool) D.block = { id: name, gone: null };
  if (D.block && !D.block.flick) { if (name === D.block.id) D.block.gone = null; else { D.block.gone ??= t; if (t - D.block.gone >= 400) D.block = null; } }
  const blocked = D.block?.flick || D.block?.id === name;
  if (name !== D.cur) { D.cur = name; D.since = t; D.fired = false; }
  if (moving && !D.fired) D.since = t;
  if (name === 'None') return hold('hand');
  const act = S.map[name] || 'none';
  if (act === 'none' || S.locked && act !== 'lock' || blocked && !D.fired) return hold(name, 0);
  const prog = Math.min(1, (t - D.since) / (S.hold * (act === 'lock' ? 2 : 1)));
  hold(name, t < D.cool ? 0 : prog);
  if (t < D.cool) { D.since = t; return; }
  if (!D.fired && prog >= 1) { D.fired = true; D.rep = t; D.scool = Math.max(D.scool, t + 400); D.block = { id: name, gone: null }; fireG(name); }
  else if (D.fired && REPEAT.has(act) && t - D.rep >= 600) { D.rep = t; fireG(name); }
}
function lost(t) {
  D.lostAt ??= t; if (t - D.lostAt < 250) return;
  Object.assign(D, { names: [], stable: 'None', cur: null, hist: [], pend: null, still: null, restAt: null, sp: null, block: null, last: null });
  hold(null);
}

// ---- Camera ----
async function loadModel() {
  status('Loading hand tracker…');
  const fs = await FilesetResolver.forVisionTasks(chrome.runtime.getURL('lib/wasm'));
  const make = d => GestureRecognizer.createFromOptions(fs, {
    baseOptions: { modelAssetPath: chrome.runtime.getURL('lib/gesture_recognizer.task'), delegate: d },
    runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5,
  });
  try { rec = await make('GPU'); } catch { rec = await make('CPU'); }
}
async function openCam() {
  try {
    return await navigator.mediaDevices.getUserMedia({ video: S.camera ? { deviceId: { exact: S.camera } } : true });
  } catch (e) {
    if (S.camera && (e.name === 'OverconstrainedError' || e.name === 'NotFoundError')) return navigator.mediaDevices.getUserMedia({ video: true });
    throw e;
  }
}
let frames = 0, lastFrame = 0, handAt = 0;
function process(img, t) {
  frames++; lastFrame = t;
  let r; try { r = rec.recognizeForVideo(img, t); } catch (e) { console.error(e); return; }
  const lm = r.landmarks?.[0];
  if (wantLm > Date.now()) send({ type: 'lm', lm: lm || null });
  if (!lm) return lost(t);
  handAt = t;
  const g = r.gestures?.[0]?.[0], name = g && g.score >= .65 && g.categoryName !== 'None' ? g.categoryName : 'None';
  let px = 0, py = 0; for (const i of [0, 5, 9, 13, 17]) { px += lm[i].x; py += lm[i].y; }
  const size = Math.hypot(lm[0].x - lm[9].x, lm[0].y - lm[9].y);
  step(t, name, { x: 1 - px / 5, y: py / 5, s: size }); // mirrored, so your right is the screen's right
}
let runId = 0, retry = null, backoff = 2000, modelP = null;
const model = () => (modelP ||= loadModel().catch(e => { modelP = null; throw e; }));
async function loop(track, my) {
  if (self.MediaStreamTrackProcessor) {
    // Reads frames as the camera delivers them, so it keeps going while this page is hidden.
    const reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
    while (running && my === runId) {
      let r; try { r = await reader.read(); } catch { break; }
      if (r.done) break;
      try { process(r.value, performance.now()); } finally { r.value.close(); }
    }
    reader.cancel().catch(() => {});
    if (running && my === runId) camLost();
  } else {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play();
    let last = -1;
    const tick = () => { if (!running || my !== runId) return; if (v.currentTime !== last) { last = v.currentTime; process(v, performance.now()); } setTimeout(tick, 30); };
    tick();
  }
}
function scheduleRetry() { clearTimeout(retry); retry = setTimeout(startCam, backoff); backoff = Math.min(backoff * 2, 30000); }
// The webcam was unplugged, the iPhone app restarted, or the computer woke from sleep.
function camLost() {
  running = false; runId++; stream?.getTracks().forEach(t => t.stop()); stream = null; sink.srcObject = null;
  const text = 'The camera stopped. Trying again…';
  status(text); send({ type: 'toast', e: '', text }); scheduleRetry();
}
async function startCam() {
  const my = ++runId; clearTimeout(retry);
  let s = null;
  try {
    status('Starting camera…');
    s = await openCam();
    await model();
    if (my !== runId) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; running = true; backoff = 2000; hold(null); lastFrame = performance.now();
    sink.srcObject = s; sink.play().catch(() => {});
    const track = s.getVideoTracks()[0];
    track.addEventListener('ended', () => { if (my === runId && running) camLost(); });
    loop(track, my);
  } catch (e) {
    console.error(e);
    s?.getTracks().forEach(t => t.stop());
    if (my !== runId) return;
    const name = e?.name || 'Error';
    const text = name === 'NotAllowedError' ? 'Camera not allowed yet. Allow it in Hand Remote’s settings'
      : name === 'NotFoundError' ? 'No camera found. Is the webcam app running? Trying again…'
      : name === 'NotReadableError' ? 'Another app is using the camera. Trying again…' : 'Camera didn’t start. Trying again…';
    status(text); send({ type: 'toast', e: '', text });
    send({ type: 'camError', name });
    if (name !== 'NotAllowedError') scheduleRetry();
  }
}
function stopCam() { running = false; runId++; clearTimeout(retry); stream?.getTracks().forEach(t => t.stop()); stream = null; sink.srcObject = null; }

// A playing copy of the camera picture: some cameras only keep sending frames while something shows them.
const sink = document.createElement('video'); sink.muted = true; sink.playsInline = true; document.body.append(sink);
// Every second: report frames per second, and restart the camera if the picture froze.
setInterval(() => {
  const now = performance.now();
  send({ type: 'stats', fps: frames, hand: now - handAt < 1000, running });
  frames = 0;
  if (running && now - lastFrame > 4000) camLost();
}, 1000);
function restartCam() { stopCam(); backoff = 2000; startCam(); }
navigator.mediaDevices.addEventListener('devicechange', () => { if (!running) { backoff = 2000; startCam(); } });
addEventListener('pagehide', stopCam);
startCam();
