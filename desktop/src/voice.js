// Runs in its own process: hears speech and speaks, all on this computer. Nothing you say is sent anywhere by this part.
import path from 'node:path';
import { createRequire } from 'node:module'; import { makeEars } from './ears.js';
const so = createRequire(import.meta.url)('sherpa-onnx-node');
const port = process.parentPort, dir = process.argv[2], send = m => port.postMessage(m);
const S = path.join(dir, 'speak') + path.sep, ears = makeEars({ so, dir, tmp: process.argv[3], send });

const tts = new so.OfflineTts({ model: { supertonic: { durationPredictor: S + 'duration_predictor.int8.onnx', textEncoder: S + 'text_encoder.int8.onnx', vectorEstimator: S + 'vector_estimator.int8.onnx', vocoder: S + 'vocoder.int8.onnx', ttsJson: S + 'tts.json', unicodeIndexer: S + 'unicode_indexer.bin', voiceStyle: S + 'voice.bin' }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 });

const queue = []; let speaking = false, gen = 0;
async function next() {
  if (speaking || !queue.length) return; speaking = true; const q = queue.shift(), my = gen;
  try { const a = Date.now(), r = await tts.generateAsync({ text: q.text, sid: q.voice, speed: q.speed, enableExternalBuffer: false, generationConfig: { sid: q.voice, speed: q.speed, numSteps: 5, extra: { lang: q.lang || 'en' } } }); if (my === gen) send({ type: 'voice', id: q.id, text: q.text, samples: r.samples, rate: r.sampleRate, ms: Date.now() - a }); }
  catch (e) { send({ type: 'novoice', id: q.id, text: q.text, error: String(e.message || e) }); }
  speaking = false; next();
}
port.on('message', ({ data: m }) => {
  if (m.type === 'audio') ears.audio(m.samples); else if (m.type === 'name') { let ok = false; try { ok = ears.name(m.name); } catch (e) { console.error('wake word:', e.message); } send({ type: 'wakeword', ok }); } else if (m.type === 'own') ears.own(m.on, m.text); else if (m.type === 'say') { queue.push(m); next(); } else if (m.type === 'hush') { gen++; queue.length = 0; }
});
send({ type: 'ready', voices: tts.numSpeakers });
