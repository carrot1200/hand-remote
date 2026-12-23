// Hidden page: the camera and hand tracking, the microphone, and playing the voice.
import { FilesetResolver, GestureRecognizer } from './hands/lib/vision_bundle.mjs';
import { GESTURES, label, REPEAT } from './hands/shared.js';
import { makeHands } from './hands/hands.js';
const { send, ask, on } = window.hr, G = Object.fromEntries(GESTURES.map(g => [g.id, g]));
let S = (await ask('init')).settings;

// ---- Playing the voice, without gaps, and small sounds ----
const out = new AudioContext(), gain = out.createGain(), meter = out.createAnalyser(); meter.fftSize = 256; gain.connect(meter).connect(out.destination);
let endAt = 0, live = new Set(), idleT = null, epoch = 0;
const idle = () => { clearTimeout(idleT); idleT = setTimeout(() => { if (!live.size) send('spoke', { idle: true }); }, 350); };
function play({ id, text, samples, rate }) {
  if (!samples?.length) return; const b = out.createBuffer(1, samples.length, rate); b.copyToChannel(samples instanceof Float32Array ? samples : new Float32Array(samples), 0);
  const s = out.createBufferSource(); s.buffer = b; s.connect(gain); const at = Math.max(out.currentTime + .03, endAt + (endAt > out.currentTime ? .12 : 0)); endAt = at + b.duration; s.start(at); live.add(s); clearTimeout(idleT);
  const my = epoch; setTimeout(() => { if (my === epoch) send('spoke', { start: true, id, text, seconds: b.duration }); }, Math.max(0, (at - out.currentTime) * 1000)); s.onended = () => { live.delete(s); if (!live.size && my === epoch) idle(); };
}
// Windows' own voice, if ours can't run.
function read({ id, text }) { const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices().find(v => /en-GB/.test(v.lang) && /George|Ryan|male/i.test(v.name)) || speechSynthesis.getVoices().find(v => /^en/.test(v.lang)); if (v) u.voice = v; live.add(u); u.onstart = () => send('spoke', { start: true, id, text, seconds: text.length / 14 }); u.onend = u.onerror = () => { live.delete(u); if (!live.size) idle(); }; speechSynthesis.speak(u); }
function hush() { epoch++; for (const s of live) try { s.stop?.(); } catch {} live.clear(); endAt = 0; speechSynthesis.cancel(); }
const TUNES = { wake: [[660, 0, .07], [990, .07, .1]], ok: [[880, 0, .08]], stop: [[520, 0, .08], [390, .08, .12]], ask: [[740, 0, .09], [740, .14, .09]], timer: [[880, 0, .15], [1175, .18, .15], [880, .36, .15], [1175, .54, .3]] };
function chime(n) { for (const [f, at, len] of TUNES[n] || []) { const o = out.createOscillator(), g = out.createGain(), t = out.currentTime + at; o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + len + .12); o.connect(g).connect(out.destination); o.start(t); o.stop(t + len + .15); } }

// ---- Microphone ----
let mic = null, micMeter = null, micId = 0, micWait = 2000; const ears = new AudioContext({ sampleRate: 16000 }); await ears.audioWorklet.addModule('mic.js');
async function startMic() {
  const my = ++micId; stopMic(); if (!S.listen) return;
  const want = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
  try {
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...want, ...(S.mic ? { deviceId: { exact: S.mic } } : {}) } }); } catch (e) { if (!S.mic) throw e; s = await navigator.mediaDevices.getUserMedia({ audio: want }); }
    if (my !== micId) return s.getTracks().forEach(t => t.stop());
    const src = ears.createMediaStreamSource(s), node = new AudioWorkletNode(ears, 'mic'); micMeter = ears.createAnalyser(); micMeter.fftSize = 256; src.connect(node); src.connect(micMeter); node.port.onmessage = e => send('audio', e.data); mic = { s, src, node }; ears.resume();
    s.getTracks()[0].onended = () => { if (my === micId) { send('mic', { ok: false, why: 'The microphone was unplugged' }); setTimeout(startMic, 2000); } }; micWait = 2000; send('mic', { ok: true, name: s.getTracks()[0].label });
  } catch (e) { if (my !== micId) return; send('mic', { ok: false, why: e.name === 'NotFoundError' ? 'No microphone found' : e.name === 'NotAllowedError' ? 'Windows is blocking the microphone. Turn it on in Settings, Privacy, Microphone' : 'The microphone didn’t start' }); setTimeout(() => { if (my === micId) startMic(); }, micWait); micWait = Math.min(micWait * 2, 30000); }
}
function stopMic() { if (!mic) return; mic.s.getTracks().forEach(t => { t.onended = null; t.stop(); }); mic.src.disconnect(); mic.node.disconnect(); mic = null; micMeter = null; }
const buf = new Uint8Array(128), loud = m => { if (!m) return 0; m.getByteTimeDomainData(buf); let s = 0; for (const v of buf) s += (v - 128) ** 2; return Math.min(1, Math.sqrt(s / buf.length) / 40); };
let quietFor = 0; setInterval(() => { const o = loud(meter), i = loud(micMeter); quietFor = o < .02 && i < .02 ? quietFor + 1 : 0; if (quietFor < 5) send('level', { out: o, mic: i }); }, 40);

// ---- Hands ----
let stream = null, rec = null, running = false, runId = 0, retry = null, wait = 2000, noGpu = false, errs = 0, lastFrame = 0, frames = 0, handAt = 0, lastHold = '', holdAt = 0;
const hold = (name, prog = 0) => { const t = !name ? '' : name === 'hand' ? 'Hand found' : `${G[name].e} ${label(S.map[name], S)}`, now = performance.now(); if (t === lastHold && (now - holdAt < 80 || !t)) return; lastHold = t; holdAt = now; send('hold', { text: t, prog, name }); };
const hands = makeHands({ settings: () => S, hold, repeat: REPEAT, fire: id => send('gesture', id), pointer: r => send('pointer', { x: r.x, y: r.y, dx: r.dx, dy: r.dy, click: !!r.click, release: !!r.release, down: !!r.pinched, rest: !!r.rest }) });
let modelP = null; const model = () => (modelP ||= (async () => {
  const fs = await FilesetResolver.forVisionTasks('hands/lib/wasm'), make = d => GestureRecognizer.createFromOptions(fs, { baseOptions: { modelAssetPath: 'hands/lib/gesture_recognizer.task', delegate: d }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .6, minHandPresenceConfidence: .6, minTrackingConfidence: .5 });
  try { rec = await make(noGpu ? 'CPU' : 'GPU'); } catch (e) { if (noGpu) throw e; rec = await make('CPU'); }
})().catch(e => { modelP = null; throw e; }));
function frame(img, t) {
  frames++; lastFrame = t; let r;
  try { r = rec.recognizeForVideo(img, t); errs = 0; lastFrame = performance.now(); } catch (e) { if (++errs === 10) { console.error(String(e)); errs = 0; noGpu = true; modelP = null; try { rec.close(); } catch {} startCam(); } return; }
  const lm = r.landmarks?.[0], g = r.gestures?.[0]?.[0]; if (lm) handAt = t; if (frames % 2) send('lm', lm ? lm.map(p => [p.x, p.y]) : null);
  hands.frame(t, lm, (img.displayWidth || 4) / (img.displayHeight || 3), g && [g.categoryName, g.score], r.handednesses?.[0]?.[0]?.categoryName);
}
function stopCam() { hands.stop(); running = false; runId++; clearTimeout(retry); stream?.getTracks().forEach(t => t.stop()); stream = null; sink.srcObject = null; }
const again = () => { clearTimeout(retry); retry = setTimeout(startCam, wait); wait = Math.min(wait * 2, 30000); };
function lost(why) { stopCam(); send('cam', { ok: false, why }); again(); }
async function startCam() {
  stopCam(); if (!S.handsOn) return send('cam', { ok: false, off: true }); const my = runId; let s = null;
  try {
    send('cam', { ok: false, why: 'Starting the camera' });
    try { s = await navigator.mediaDevices.getUserMedia({ video: S.camera ? { deviceId: { exact: S.camera } } : true }); } catch (e) { if (!S.camera || !/Overconstrained|NotFound/.test(e.name)) throw e; s = await navigator.mediaDevices.getUserMedia({ video: true }); }
    await model(); if (my !== runId) return s.getTracks().forEach(t => t.stop());
    stream = s; running = true; wait = 2000; lastFrame = performance.now(); sink.srcObject = s; sink.play().catch(() => {}); const track = s.getVideoTracks()[0]; send('cam', { ok: true, name: track.label }); track.addEventListener('ended', () => { if (my === runId) lost('The camera stopped'); });
    const rd = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader();
    while (running && my === runId) { let r; try { r = await rd.read(); } catch { break; } if (r.done) break; try { frame(r.value, performance.now()); } finally { r.value.close(); } }
    rd.cancel().catch(() => {}); if (running && my === runId) lost('The camera stopped');
  } catch (e) { s?.getTracks().forEach(t => t.stop()); if (my !== runId) return; console.error(String(e)); send('cam', { ok: false, why: e.name === 'NotFoundError' ? 'No camera found. Is the iPhone webcam app running?' : e.name === 'NotReadableError' ? 'Another app is using the camera' : e.name === 'NotAllowedError' ? 'Windows is blocking the camera. Turn it on in Settings, Privacy, Camera' : 'The camera didn’t start' }); again(); }
}
const sink = document.createElement('video'); sink.muted = true; document.body.append(sink); // some cameras only send pictures while something shows them
setInterval(() => { if (running) send('cam', { ok: true, fps: frames, hand: performance.now() - handAt < 1000 }); frames = 0; if (running && performance.now() - lastFrame > 4000) lost('The camera froze'); }, 1000);
navigator.mediaDevices.addEventListener('devicechange', () => { if (!running && S.handsOn) { wait = 2000; startCam(); } if (!mic && S.listen) startMic(); });
on((c, d) => {
  if (c === 'play') play(d); if (c === 'read') read(d); if (c === 'hush') hush(); if (c === 'chime') chime(d); if (c === 'duck') gain.gain.setTargetAtTime(d ? .35 : 1, out.currentTime, .05);
  if (c === 'settings') { const o = S; S = d; if (o.camera !== d.camera || o.handsOn !== d.handsOn) startCam(); if (o.mic !== d.mic || o.listen !== d.listen) startMic(); }
});
startMic(); startCam();
