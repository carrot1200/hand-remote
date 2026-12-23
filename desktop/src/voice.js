// Runs in its own process: hears speech and speaks, all on this computer. Nothing you say is sent anywhere by this part.
import path from 'node:path';
import { createRequire } from 'node:module';
const so = createRequire(import.meta.url)('sherpa-onnx-node');
const port = process.parentPort, dir = process.argv[2], send = m => port.postMessage(m);
const S = path.join(dir, 'speak') + path.sep, H = path.join(dir, 'hear') + path.sep, RATE = 16000;

const vad = new so.Vad({ sileroVad: { model: path.join(dir, 'silero_vad.onnx'), threshold: .5, minSpeechDuration: .2, minSilenceDuration: .55, maxSpeechDuration: 25, windowSize: 512 }, sampleRate: RATE, numThreads: 1, provider: 'cpu' }, 60);
const rec = new so.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { moonshine: { preprocessor: H + 'preprocess.onnx', encoder: H + 'encode.int8.onnx', uncachedDecoder: H + 'uncached_decode.int8.onnx', cachedDecoder: H + 'cached_decode.int8.onnx' }, tokens: H + 'tokens.txt', numThreads: 2, provider: 'cpu' } });
const tts = new so.OfflineTts({ model: { supertonic: { durationPredictor: S + 'duration_predictor.int8.onnx', textEncoder: S + 'text_encoder.int8.onnx', vectorEstimator: S + 'vector_estimator.int8.onnx', vocoder: S + 'vocoder.int8.onnx', ttsJson: S + 'tts.json', unicodeIndexer: S + 'unicode_indexer.bin', voiceStyle: S + 'voice.bin' }, numThreads: 2, provider: 'cpu' }, maxNumSentences: 1 });

const read = samples => { const s = rec.createStream(); s.acceptWaveform({ samples, sampleRate: RATE }); rec.decode(s); return rec.getResult(s).text.trim(); };
let rest = new Float32Array(0), talk = [], talkLen = 0, on = false, partAt = 0;
const join = (L, n) => { const o = new Float32Array(n); let i = 0; for (const c of L) { o.set(c, i); i += c.length; } return o; };
function hear(chunk) {
  const all = join([rest, chunk], rest.length + chunk.length); let i = 0;
  for (; i + 512 <= all.length; i += 512) vad.acceptWaveform(all.slice(i, i + 512));
  rest = all.slice(i); talk.push(chunk); talkLen += chunk.length;
  const now = vad.isDetected(); if (now !== on) { on = now; send({ type: 'talking', on }); partAt = Date.now() + 500; }
  if (!on) while (talkLen > RATE * .6 && talk.length > 1) talkLen -= talk.shift().length; // keep the moment before you start
  else if (Date.now() > partAt && talkLen < RATE * 15) { const t = read(join(talk, talkLen)); partAt = Date.now() + 450; if (t) send({ type: 'partial', text: t }); }
  while (!vad.isEmpty()) { const seg = vad.front(false); vad.pop(); const a = Date.now(), text = read(seg.samples); talk = []; talkLen = 0; send({ type: 'heard', text, ms: Date.now() - a, seconds: seg.samples.length / RATE }); }
}
const queue = []; let speaking = false, gen = 0;
async function next() {
  if (speaking || !queue.length) return; speaking = true; const q = queue.shift(), my = gen;
  try { const a = Date.now(), r = await tts.generateAsync({ text: q.text, sid: q.voice, speed: q.speed, enableExternalBuffer: false, generationConfig: { sid: q.voice, speed: q.speed, numSteps: 5, extra: { lang: 'en' } } }); if (my === gen) send({ type: 'voice', id: q.id, text: q.text, samples: r.samples, rate: r.sampleRate, ms: Date.now() - a }); }
  catch (e) { send({ type: 'novoice', id: q.id, text: q.text, error: String(e.message || e) }); }
  speaking = false; next();
}
port.on('message', ({ data: m }) => {
  if (m.type === 'audio') hear(m.samples); else if (m.type === 'say') { queue.push(m); next(); } else if (m.type === 'hush') { gen++; queue.length = 0; }
});
send({ type: 'ready', voices: tts.numSpeakers });
