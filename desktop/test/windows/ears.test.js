// Its real ears and voice: catches its name in a quiet room and over its own talking, and gets the rest of the sentence.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module'; import { makeEars, notOwn, spell } from '../../src/ears.js'; import { makeListener } from '../../src/listen.js';
const so = createRequire(import.meta.url)('sherpa-onnx-node'), dir = path.join(import.meta.dirname, '../../models'), S = path.join(dir, 'speak') + path.sep, RATE = 16000, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hr-ears-'));
const tts = new so.OfflineTts({ model: { supertonic: { durationPredictor: S + 'duration_predictor.int8.onnx', textEncoder: S + 'text_encoder.int8.onnx', vectorEstimator: S + 'vector_estimator.int8.onnx', vocoder: S + 'vocoder.int8.onnx', ttsJson: S + 'tts.json', unicodeIndexer: S + 'unicode_indexer.bin', voiceStyle: S + 'voice.bin' }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 });
const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
function talk(text, sid, loud) { const r = tts.generate({ text, sid, speed: 1, enableExternalBuffer: false, generationConfig: { sid, speed: 1, numSteps: 5, extra: { lang: 'en' } } }), q = r.sampleRate / RATE, o = new Float32Array(Math.floor(r.samples.length / q)); for (let i = 0; i < o.length; i++) { const a = Math.floor(i * q), b = Math.max(a + 1, Math.floor((i + 1) * q)); let s = 0; for (let x = a; x < b; x++) s += r.samples[x] || 0; o[i] = s / (b - a); } const k = loud / rms(o); return o.map(x => x * k); }
let ev = []; const ears = makeEars({ so, dir, tmp, send: m => ev.push(m) }), OWN = 'The weather looks calm and sunny until the evening. Your next meeting is at ten, and it should take about half an hour.', own = talk(OWN, 9, .028);
// Plays one sentence into the ears. → { name, cmd }
function hear(words, { over = false, echo = 1, sid = 4 } = {}) {
  const L = makeListener(), a = Array.isArray(words) ? words[0] : talk(words, sid, .08), n = a.length + RATE * 2.6 | 0, o = Float32Array.from({ length: n }, (_, i) => Math.sin(i * 7919) * .002 + (over ? own[i % own.length] * echo : 0) + (a[i - RATE * 1.2] || 0)); ears.audio(new Float32Array(RATE * 9)); ears.own(over, over ? OWN : ''); ev = []; let name = false, cmd = '', raw = '', quiet = false; // it stops talking when it hears its name
  const take = () => { for (const m of ev.splice(0)) { if (m.type === 'name') { name = true; if (over) { ears.own(false); quiet = true; } } if (m.type === 'heard') { raw += m.text; const r = L.hear(m.text, 5000, { over: m.over, called: m.named }); if (r) name = true; cmd = r?.cmd || (r?.stop ? 'stop' : cmd); } } };
  for (let i = 0; i + 1600 <= n; i += 1600) { ears.audio(quiet ? o.slice(i, i + 1600).map((x, j) => x - own[(i + j) % own.length] * echo) : o.slice(i, i + 1600)); take(); } ears.audio(new Float32Array(RATE)); take(); ears.own(false); return { name, cmd, raw };
}
test('it knows its name, also a new one', () => { assert.ok(ears.name('Friday')); assert.ok(!ears.name('Max')); assert.ok(ears.name('Jarvis')); assert.deepEqual(spell('Ana', new Set(['▁A'])), []); assert.equal(notOwn('The weather looks calm, turn the volume down.', 'The weather looks calm and sunny.'), 'turn the volume down.'); assert.equal(notOwn('Open Spotify.', 'I can open Spotify for you.'), ''); assert.equal(notOwn('Open the door', 'I can open Spotify.'), 'Open the door'); });
// The voice says it a bit differently every time, so these count over several voices. (Version 0.1.0 caught its name 1 time in 60 here.)
test('hears “Hey Jarvis” and “Jarvis” in a quiet room', () => {
  let right = 0, n = 0; const L = []; for (const sid of [0, 4, 6, 8]) for (const [w, want] of [['Hey Jarvis, open Spotify.', /^open spotify/i], ['Jarvis, turn the volume down.', /volume down/i]]) { const r = hear(w, { sid }); n++; right += want.test(r.cmd); L.push(r.name ? r.cmd || '(only the name)' : 'nothing'); }
  console.log(`quiet room: ${right}/${n}: ${L.join(' | ')}`); assert.ok(right >= n * .6);
});
test('hears them while it is talking itself', () => {
  let names = 0, right = 0, n = 0; const L = []; for (const sid of [0, 4, 6, 8]) for (const [w, want] of [['Hey Jarvis, open Spotify.', /open spotify/i], ['Jarvis, turn the volume down.', /volume down/i]]) { const r = hear(w, { over: true, echo: .8, sid }); n++; names += r.name; right += want.test(r.cmd); L.push(r.name ? r.cmd || '(only the name)' : 'nothing'); }
  console.log(`over its own voice: name ${names}/${n}, command ${right}/${n}: ${L.join(' | ')}`); assert.ok(names >= n / 2, 'names'); assert.ok(right >= n * .35, 'commands');
});
test('hears short words', () => {
  let ok = 0, n = 0; const L = []; for (const sid of [0, 4, 6, 8]) for (const [w, want] of [['Yes, do it.', /yes|do it/i], ['Jarvis, stop.', /stop/i], ['Cancel.', /cancel/i]]) { const r = hear(w, { sid }), t = r.raw + ' ' + r.cmd; n++; ok += want.test(t); L.push(t.trim() || 'nothing'); }
  console.log(`short words: ${ok}/${n}: ${L.join(' | ')}`); assert.ok(ok >= n / 2);
});
test('stays quiet when nobody calls it, and never answers its own voice', () => { for (const r of [hear('Did you see the game last night? It was very close.'), hear([own.map(x => x * 2.5)], { over: true })]) assert.ok(!r.name && !r.cmd, JSON.stringify(r)); });
