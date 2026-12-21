// Hidden page: reads the camera, finds your hand, turns it into moves.
import { FilesetResolver, GestureRecognizer } from './lib/vision_bundle.mjs';
import { GESTURES, label, REPEAT } from './shared.js';
import { makeDetector } from './detector.js';
import { pose, makePointer } from './poses.js';

const G = Object.fromEntries(GESTURES.map(g => [g.id, g]));
const send = m => chrome.runtime.sendMessage(m).catch(() => {});
let S = await chrome.runtime.sendMessage({ type: 'getSettings' });
let rec = null, stream = null, running = false, wantLm = 0;

chrome.runtime.onMessage.addListener(m => {
  if (m.type === 'settings') { S = m.S; if (m.cameraChanged) restartCam(); }
  if (m.type === 'want-lm') wantLm = Date.now() + 3000;
});

// ---- Status sent to the page (throttled) ----
const IDLE = 'Hand found. Make a sign or flick';
let lastTxt = '', lastProg = -1, lastSent = 0;
function status(text, prog = 0, hand = false) {
  const now = performance.now();
  // Nothing new: say it again only once a second, to keep the bubble up while you hold a sign or point.
  if (text === lastTxt && (prog === lastProg || Math.abs(prog - lastProg) < .05 && prog !== 1) && (!hand || text === IDLE || now - lastSent < 1000)) return;
  if (text === lastTxt && now - lastSent < 80 && prog !== 1 && prog !== 0) return;
  lastTxt = text; lastProg = prog; lastSent = now;
  send({ type: 'status', text, prog, hand });
}
function hold(name, prog = 0) {
  if (!name) return status('Show your hand to the camera');
  if (name === 'hand') return status(IDLE, 0, true);
  const g = G[name], a = S.map[name];
  status(`${g.e} ${g.name} → ${S.locked && a !== 'lock' ? 'locked' : label(a, S)}`, prog, true);
}
const unlockHint = () => { const g = GESTURES.find(x => S.map[x.id] === 'lock'); return g ? `Hold ${g.e} to unlock` : 'Unlock from the toolbar button'; };
function fireG(id) {
  const g = G[id], a = S.map[id] || 'none';
  if (a === 'none' || a === 'pointer') return;
  if (a === 'lock') {
    S.locked = !S.locked; send({ type: 'setLocked', locked: S.locked });
    return send({ type: 'toast', e: g.e, text: S.locked ? 'Remote locked' : 'Remote unlocked' });
  }
  if (S.locked) return send({ type: 'toast', e: g.e, text: `Locked. ${unlockHint()}` });
  send({ type: 'act', act: a, e: g.e, step: S.step });
}

// ---- Turning hand positions into moves ----
const det = makeDetector({ settings: () => S, fire: fireG, hold, repeat: REPEAT });

// ---- The mouse pointer: point to move it, pinch to click. Flicks and signs rest meanwhile. ----
const ptr = makePointer();
let ptrAt = 0, ptrSent = 0, pend = { dx: 0, dy: 0 };
function pointerFrame(t, ps) {
  ptrAt = t;
  const r = ptr.move(t, ps);
  pend.dx += r.dx; pend.dy += r.dy;
  if (r.click || r.release || t - ptrSent >= 30) {
    ptrSent = t;
    send({ type: 'pointer', on: true, x: r.x, y: r.y, dx: pend.dx, dy: pend.dy, click: r.click, release: r.release, down: r.pinched });
    pend = { dx: 0, dy: 0 };
  }
  status(r.pinched ? '☝️ Pinched' : '☝️ Pointer: move your hand, pinch to click', 0, true);
}
function pointerOff() { const { down, back } = ptr.stop(); send({ type: 'pointer', on: false, release: down, dx: pend.dx + back.dx, dy: pend.dy + back.dy }); pend = { dx: 0, dy: 0 }; det.reset(); }

// ---- Camera ----
let noGpu = false, errs = 0;
async function loadModel() {
  status('Loading hand tracker…');
  const fs = await FilesetResolver.forVisionTasks(chrome.runtime.getURL('lib/wasm'));
  const make = d => GestureRecognizer.createFromOptions(fs, {
    baseOptions: { modelAssetPath: chrome.runtime.getURL('lib/gesture_recognizer.task'), delegate: d },
    runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5,
  });
  try { rec = noGpu ? await make('CPU') : await make('GPU'); } catch (e) { if (noGpu) throw e; rec = await make('CPU'); }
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
  let r;
  try { r = rec.recognizeForVideo(img, t); errs = 0; } catch (e) {
    // The graphics card can drop the tracker (after sleep, for example): start it again without the card.
    if (++errs === 10) { console.error(e); errs = 0; noGpu = true; modelP = null; try { rec.close(); } catch {} restartCam(); }
    return;
  }
  const lm = r.landmarks?.[0];
  if (wantLm > Date.now()) send({ type: 'lm', lm: lm || null });
  if (!lm) { if (ptr.on && t - ptrAt > 300) pointerOff(); return det.lost(t); }
  handAt = t;
  // Measure in picture heights, so moves are the same size across and up and down.
  const ar = (img.displayWidth || img.videoWidth || 4) / (img.displayHeight || img.videoHeight || 3);
  const g = r.gestures?.[0]?.[0], ps = pose(lm, ar, g && [g.categoryName, g.score], r.handednesses?.[0]?.[0]?.categoryName), name = ps.name || 'None';
  // Pointing (or pinching while pointing) drives the pointer; a short wobble doesn't end it.
  if (!S.locked && (S.map[name] === 'pointer' || ptr.on && ps.pinch < .45 && ps.threeFolded)) return pointerFrame(t, ps);
  if (ptr.on) { if (t - ptrAt < 300) return; pointerOff(); }
  let px = 0, py = 0; for (const i of [0, 5, 9, 13, 17]) { px += lm[i].x; py += lm[i].y; }
  det.step(t, name, { x: (1 - px / 5) * ar, y: py / 5, s: ps.size }); // mirrored, so your right is the screen's right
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
