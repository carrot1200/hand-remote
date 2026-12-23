// Listening, all on this computer: one small model waits for the name all the time, another turns what you say into words.
import fs from 'node:fs'; import path from 'node:path'; import { like, scrap, STOP } from './listen.js';
const RATE = 16000, E = '-epoch-12-avg-2-chunk-16-left-64.int8.onnx', BACK = RATE * .9, KEEP = RATE * 2.5;
const join = L => { const o = new Float32Array(L.reduce((n, c) => n + c.length, 0)); let i = 0; for (const c of L) { o.set(c, i); i += c.length; } return o; };
const loud = a => { let s = 0; for (const x of a) s += x * x; return Math.sqrt(s / (a.length || 1)); };
// The name, cut into the pieces the wake model knows, plus ways it's often heard.
export function spell(name, pieces) {
  const w = String(name).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z' ]/g, '').trim(); if (w.replace(/[^A-Z]/g, '').length < 4) return []; // a very short name would go off all the time
  const cut = x => { const o = []; for (let r = '▁' + x; r;) { let n = r.length; while (n && !pieces.has(r.slice(0, n))) n--; if (!n) return null; o.push(r.slice(0, n)); r = r.slice(n); } return o; };
  const L = [w, ...(w === 'JARVIS' ? ['GARVIS', 'CHARVIS', 'DARVIS', 'JERVIS', 'JARVICE'] : [])].map(x => x.split(/\s+/).map(cut)); return [...new Set(L.filter(x => x.every(Boolean)).map(x => x.flat().join(' ')))];
}
// You interrupted it: words it was saying itself can stick to the start of yours. They go.
export function notOwn(text, own) { const f = s => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim(), o = ` ${f(own)} `, w = text.split(/\s+/); let n = 0; for (let k = 2; k <= w.length; k++) if (o.includes(` ${f(w.slice(0, k).join(' '))} `)) n = k; return w.slice(n).join(' '); }
export function makeEars({ so, dir, tmp, send, threads = 2 }) {
  const H = path.join(dir, 'hear') + path.sep, W = path.join(dir, 'wake') + path.sep, feat = { sampleRate: RATE, featureDim: 80 };
  const vad = new so.Vad({ sileroVad: { model: path.join(dir, 'silero_vad.onnx'), threshold: .35, minSpeechDuration: .1, minSilenceDuration: .55, maxSpeechDuration: 25, windowSize: 512 }, sampleRate: RATE, numThreads: 1, provider: 'cpu' }, 60);
  const rec = new so.OfflineRecognizer({ featConfig: feat, modelConfig: { transducer: { encoder: H + 'encoder.int8.onnx', decoder: H + 'decoder.int8.onnx', joiner: H + 'joiner.int8.onnx' }, tokens: H + 'tokens.txt', modelType: 'nemo_transducer', numThreads: threads, provider: 'cpu' } });
  const read = samples => { if (samples.length < RATE * .15) return ''; const s = rec.createStream(); s.acceptWaveform({ samples, sampleRate: RATE }); rec.decode(s); return rec.getResult(s).text.trim(); };
  let name = '', wake = null, st = null, fed = 0;
  let rest = new Float32Array(0), talk = [], talkLen = 0, on = false, partAt = 0, now = 0, onAt = 0, ownEnd = -1e9, fedVad = 0;
  let own = false, ownText = '', named = null; // own: it's talking itself. named: you just said the name, and this is what follows.
  function clear(keep = 0) { vad.reset(); fedVad = 0; while (!vad.isEmpty()) vad.pop(); const a = join(talk); talk = []; talkLen = 0; rest = new Float32Array(0); if (on) { on = false; send({ type: 'talking', on }); } return keep ? a.slice(-keep) : a.slice(0, 0); }
  // Someone said the name: forget what came before it, and listen to what follows.
  function called(before, tail = 0) { if (named && now - named.at < RATE * 1.2) return; const a = clear(before); named = { at: now, cut: Math.max(0, a.length - tail), spoke: false, told: false, own: own ? ownText : '' }; send({ type: 'name' }); eat(a); }
  // Only what comes after the name. → null if the name isn't in there
  function after(text, any) { const w = text.split(/\s+/), i = w.findLastIndex((x, k) => (any || k < 8) && like(x, name)); return i >= 0 ? w.slice(i + 1).join(' ') : null; }
  function eat(chunk) {
    const all = join([rest, chunk]); let i = 0; for (; i + 512 <= all.length; i += 512) vad.acceptWaveform(all.slice(i, i + 512)); rest = all.slice(i); fedVad += i; talk.push(chunk); talkLen += chunk.length;
    const is = vad.isDetected(); if (is !== on) { on = is; send({ type: 'talking', on }); partAt = now + RATE * .5; if (is) onAt = now; }
    if (on && now > partAt) {
      const a = performance.now(), t = read(join(talk).slice(own ? -KEEP : -RATE * 12)); partAt = now + RATE * Math.max(.45, (performance.now() - a) / 1000 * 2.5); // slower computers look less often
      const w = t.split(/\s+/);
      if (own && !named) { if (w.some(x => like(x, name))) { called(KEEP); named.any = true; } else if (STOP.test(w.slice(-1)[0].toLowerCase().replace(/\W/g, '')) && !/\b(stop|cancel|quiet|enough)/i.test(ownText)) { clear(); send({ type: 'stop' }); } }
      else if (t) { if (named) named.part = t; send({ type: 'partial', text: t, named: !!named }); }
    }
    if (named) { if (on && now - named.at > RATE * .35) named.spoke = true; if (!named.spoke && !named.told && now - named.at > RATE * .7) { named.told = true; send({ type: 'waiting' }); } if (!on && now - named.at > RATE * 8) named = null; }
    // The detector starts a bit late and ends a bit early. With the half second around it, short words like “yes” and “stop” are heard much better.
    const got = !vad.isEmpty(), buf = got && join(talk), from = got && fedVad + rest.length - buf.length;
    while (!vad.isEmpty()) {
      const seg = vad.front(false), n = named, late = !own && onAt - ownEnd < RATE * .9, end = seg.start + seg.samples.length; vad.pop();
      const part = at => read(buf.slice(Math.max(0, at - from), Math.max(0, end + RATE * .6 - from))); let text = part(seg.start - RATE * .5);
      if (n) { // Read it with the name in it, then take the name off. Sound that is cut in the middle is heard badly.
        const cut = n.any ? 0 : n.cut, t = after(text, n.any); text = t ?? (cut <= seg.start ? text : end - cut < RATE * .3 ? '' : part(cut)); if ((!text || scrap(text)) && n.part) text = after(n.part, n.any) || text; if (n.own) text = notOwn(text, n.own) || (t ? text : ''); // “Jarvis, open Spotify” counts, also right after it offered to open Spotify
        if (seg.samples.length < RATE * .6 && scrap(text)) text = ''; if (!/[\p{L}\p{N}]/u.test(text)) { if (!n.told) { n.told = true; send({ type: 'waiting' }); } n.cut = end; n.any = n.spoke = false; continue; } named = null; // only a bit of sound after the name? Then the command is still to come
      }
      // Your name for it came through, but its own voice covers the rest. Be quiet and listen, rather than guess.
      if (own && !n && text.split(/\s+/).some(x => like(x, name))) { called(RATE * .1); return; }
      send({ type: 'heard', text, named: !!n, over: own && !n, late: late && !n, seconds: seg.samples.length / RATE, loud: loud(seg.samples) });
    }
    if (!on) while (talkLen > RATE * (got ? .6 : 2) && talk.length > 1) talkLen -= talk.shift().length; // keep the moment before you start
  }
  return {
    audio(chunk) {
      now += chunk.length; let hit = null;
      if (wake) { if (!st) { st = wake.createStream(); fed = 0; } st.acceptWaveform({ samples: chunk, sampleRate: RATE }); fed += chunk.length; while (!hit && wake.isReady(st)) { wake.decode(st); const r = wake.getResult(st); if (r.keyword) hit = r; } if (hit || fed > RATE * 60 && !on) { const ago = hit ? fed / RATE - hit.timestamps.at(-1) - .2 : 0, a = ago > .05 && ago < .9 ? ago : .35; st = null; if (hit) { eat(chunk); return called(Math.round(a * RATE + BACK), Math.round(a * RATE)); } } }
      eat(chunk);
    },
    // What it's called. → does the wake model know this name
    name(n) {
      name = n; st = wake = null; if (!fs.existsSync(W + 'tokens.txt')) return false; const L = spell(n, new Set(fs.readFileSync(W + 'tokens.txt', 'utf8').split('\n').map(l => l.split(' ')[0]).filter(Boolean))); if (!L.length) return false;
      const f = path.join(tmp, 'name.txt'); fs.writeFileSync(f, L.map(x => `${x} :3.5 #0.01 @name`).join('\n') + '\n');
      wake = new so.KeywordSpotter({ featConfig: feat, modelConfig: { transducer: { encoder: W + 'encoder' + E, decoder: W + 'decoder' + E, joiner: W + 'joiner' + E }, tokens: W + 'tokens.txt', numThreads: 1, provider: 'cpu' }, keywordsFile: f, maxActivePaths: 4, numTrailingBlanks: 1 }); return true;
    },
    // It starts or stops talking. When it stops, what came in from its own voice is thrown away.
    own(is, text = '') { ownText = is ? text : ''; if (own === is) return; own = is; if (!is) ownEnd = now; if (!is && !named) { const a = clear(RATE * .2); eat(a); } },
  };
}
