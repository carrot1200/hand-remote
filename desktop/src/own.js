// Its own brain: a small neural network that it trains itself, on this computer, from its own notes and from what worked.
// It is asked first. It only answers when it is sure; everything else goes to the bigger model, which is its teacher.
import fs from 'node:fs';
import { dist } from './listen.js';
const N = 4096, H = 48, clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const words = s => String(s).toLowerCase().replace(/[’']s\b/g, '').replace(/[’']/g, '').replace(/[^\p{L}\p{N}%+#.]+/gu, ' ').replace(/\.(?=\s|$)/g, '').trim().split(' ').filter(Boolean);
const SMALL = new Set('a an the to of in on at for and or is are was were be do does did can could would will should you your me my i we it its this that there please just hey ok okay now some any what whats who whos how why when where which tell about know explain give show want like need with up out from by as if so then go get make let lets us not no yes really mean means called thing things way'.split(' '));
const key = w => w.length > 3 ? w.replace(/(ing|ies|es|ed|s)$/, '') : w;
const content = s => words(s).filter(w => !SMALL.has(w)).map(key);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) % N; };
// What the network sees of a sentence: its words, pairs of words, and pieces of words (so a misheard word still counts).
function look(s) { const w = words(s), m = new Map(), add = (k, v) => { const h = hash(k); m.set(h, (m.get(h) || 0) + v); }; w.forEach((x, i) => { const small = SMALL.has(x); add('w' + key(x), small ? .3 : 1); if (i) add(`p${w[i - 1]} ${x}`, .5); if (!small) { const t = `<${x}>`; for (let j = 0; j + 3 <= t.length; j++) add('t' + t.slice(j, j + 3), .3); } }); let n = 0; for (const v of m.values()) n += v * v; n = Math.sqrt(n) || 1; return [...m].map(([k, v]) => [k, v / n]); }
let seed = 1; const rnd = () => { seed = seed * 48271 % 2147483647; return seed / 2147483647; }, breathe = () => new Promise(r => setImmediate(r));
class Net {
  constructor(K) { this.K = K; this.a = new Float32Array(N * H).map(() => (rnd() - .5) * .4); this.b = new Float32Array(K * H); this.c = new Float32Array(K); }
  mid(x) { const h = new Float32Array(H); for (const [i, v] of x) { const o = i * H; for (let j = 0; j < H; j++) h[j] += this.a[o + j] * v; } for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]); return h; }
  // Which of the things it knows is this? → [which, how sure (0-1)]
  ask(x) { const h = this.mid(x), z = new Float32Array(this.K); let top = -1e9; for (let k = 0; k < this.K; k++) { let s = this.c[k]; const o = k * H; for (let j = 0; j < H; j++) s += this.b[o + j] * h[j]; z[k] = s; if (s > top) top = s; } let sum = 0, best = 0; for (let k = 0; k < this.K; k++) { sum += Math.exp(z[k] - top); if (z[k] > z[best]) best = k; } return [best, 1 / sum]; }
  // Learning: for every example, nudge the right answer up and some wrong ones down (backpropagation, with Adagrad steps).
  async learn(X, rounds, stop) {
    const K = this.K, ga = new Float32Array(N * H).fill(1e-3), gb = new Float32Array(K * H).fill(1e-3), gc = new Float32Array(K).fill(1e-3), M = Math.min(K, 40), order = X.map((_, i) => i); let n = 0;
    for (let r = 0; r < rounds; r++) {
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      for (const q of order) {
        const [x, y] = X[q], h = this.mid(x), ks = [y]; if (K <= M) { for (let k = 0; k < K; k++) if (k !== y) ks.push(k); } else while (ks.length < M) { const k = Math.floor(rnd() * K); if (k !== y) ks.push(k); }
        const z = ks.map(k => { let s = this.c[k]; const o = k * H; for (let j = 0; j < H; j++) s += this.b[o + j] * h[j]; return s; }), top = Math.max(...z), e = z.map(v => Math.exp(v - top)), sum = e.reduce((a, b) => a + b, 0), back = new Float32Array(H);
        ks.forEach((k, i) => { const d = e[i] / sum - (i ? 0 : 1), o = k * H; for (let j = 0; j < H; j++) { back[j] += d * this.b[o + j]; const g = d * h[j]; gb[o + j] += g * g; this.b[o + j] -= .1 * g / Math.sqrt(gb[o + j]); } gc[k] += d * d; this.c[k] -= .1 * d / Math.sqrt(gc[k]); });
        for (let j = 0; j < H; j++) back[j] *= 1 - h[j] * h[j]; for (const [i, v] of x) { const o = i * H; for (let j = 0; j < H; j++) { const g = back[j] * v; ga[o + j] += g * g; this.a[o + j] -= .1 * g / Math.sqrt(ga[o + j]); } }
        if (++n % 150 === 0) { await breathe(); if (stop?.()) return false; }
      }
    }
    return true;
  }
}
// Sentences that are none of its business: chat, and things that need real thinking.
const OTHER = ['how are you today', 'tell me a joke', 'write an email to my boss', 'what do you think about this', 'help me with my homework', 'can you fix this', 'look at my screen', 'what is on my screen', 'play a game with me', 'that was funny', 'summarize this page', 'make it better', 'i am bored', 'what should i do', 'find me a cheap flight', 'why did you do that', 'write a story about a dragon', 'compare these two', 'is this a good idea', 'translate this', 'read this to me', 'what happened today', 'reply to that message', 'organize my files', 'what is the weather', 'who won the game last night', 'order a pizza', 'do that again', 'what about the other one', 'and then what', 'clean up my desktop', 'change my wallpaper', 'talk to me', 'i need some advice', 'calculate this for me', 'show me something cool'];
const DAY = 864e5, LASTS = { always: 1e9 * DAY, months: 120 * DAY, days: 2 * DAY }, SAFE = { open: 1, system: 1, player: 1, run_ability: 1, windows: 1 };

export function makeOwn(file, changed = () => {}) {
  let D = { notes: [], moves: [], none: [], studied: [], exam: null, next: 1, week: [] }; try { D = { ...D, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(file, file + '.broken'); } catch {} }
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(D)); fs.renameSync(file + '.tmp', file); }; let net = null, kinds = [], sure = .8, stamp = 0, busy = null, df = new Map();
  const all = () => [...D.notes.map(n => ({ id: 'n' + n.id, say: n.ask, note: n })), ...D.moves.map(m => ({ id: 'm' + m.id, say: m.say, move: m }))];
  const known = (k, s) => { const have = k.have ??= new Set([...k.say.flatMap(content), ...(k.note ? content(k.note.topic) : [])]), w = content(s); return w.length > 0 && w.every(x => have.has(x) || x.length > 4 && [...have].some(h => h.length > 4 && dist(h, x) <= 1)); };
  const fresh = n => Date.now() - n.at < (LASTS[n.lasts] || LASTS.months);
  function tally(own) { const d = Math.floor(Date.now() / DAY); let t = D.week.find(x => x.d === d); if (!t) { D.week.push(t = { d, own: 0, all: 0 }); D.week = D.week.filter(x => d - x.d < 7); } t.all++; if (own) t.own++; save(); }
  // Trains a new network and gives it an exam on questions it was not trained on. How sure it must be before it speaks comes from that exam.
  async function train() {
    if (busy) { busy.again = true; return busy.p; }
    const me = busy = { again: false }; me.p = (async () => {
      do {
        me.again = false; const L = all(), none = [...OTHER, ...D.none.filter(s => !L.some(k => known(k, s)))]; df = new Map(); for (const k of L) for (const w of new Set(k.say.flatMap(content))) df.set(w, (df.get(w) || 0) + 1); if (!L.length) { net = null; kinds = []; D.exam = null; save(); break; }
        const rows = [], test = []; L.forEach((k, i) => k.say.forEach((s, j) => (k.say.length > 2 && j === (k.at || 0) % k.say.length ? test : rows).push([look(s), i, s]))); none.forEach((s, j) => (j % 5 === 4 ? test : rows).push([look(s), L.length, s]));
        const rounds = L.length > 800 ? 8 : 16; seed = 7; let q = new Net(L.length + 1); await q.learn(rows, rounds); let bad = 0; const marks = test.map(([x, y, s]) => { const [k, p] = q.ask(x), ok = k < L.length && known(L[k], s); if (ok && k !== y) bad = Math.max(bad, p); return { y, k, p, ok }; }); const need = Math.min(.97, Math.max(.6, bad + .02)), real = marks.filter(m => m.y < L.length);
        D.exam = { right: real.filter(m => m.ok && m.k === m.y && m.p >= need).length, of: real.length, wrong: marks.filter(m => m.ok && m.k !== m.y && m.p >= need).length, at: Date.now() };
        seed = 7; q = new Net(L.length + 1); await q.learn([...rows, ...test], rounds); net = q; kinds = L; sure = need; stamp++; save(); changed();
      } while (me.again);
    })().finally(() => { busy = null; }); return me.p;
  }
  // Its notes that fit a question, best first (used to help the teacher, too).
  const near = (text, n = 4) => { const w = [...new Set(content(text))]; if (!w.length) return []; return D.notes.filter(fresh).map(x => { const have = new Set([...x.ask.flatMap(content), ...content(x.topic), ...content(x.answer)]); return [w.reduce((s, y) => s + (have.has(y) ? 1 / Math.log(2 + (df.get(y) || 0)) : 0), 0) / w.length, x]; }).filter(x => x[0] > .3).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]); };
  if (D.notes.length || D.moves.length) setTimeout(() => train().catch(e => console.error(e)), 50).unref?.();
  return {
    get data() { return D; }, train, near, tally, get ready() { return !!net; }, get version() { return stamp; },
    // Can it do this one alone? → { note } or { move }, or null
    think(text) { if (!net || words(text).length > 16) return null; const [k, p] = net.ask(look(text)), it = kinds[k]; if (!it || p < sure || !known(it, text)) return null; if (it.note) return D.notes.includes(it.note) && fresh(it.note) ? { id: it.id, note: it.note, p } : null; return D.moves.includes(it.move) ? { id: it.id, move: it.move, p } : null; },
    // → how many of these notes were new
    note(list, topic, from) { let n = 0; for (const x of list) { const ask = [...new Set((x.ask || []).map(a => clip(a, 120)).filter(a => content(a).length))].slice(0, 5), answer = clip(x.answer, 400); if (ask.length < 2 || answer.length < 8) continue; const same = D.notes.find(o => o.ask.some(a => ask.some(b => words(a).join(' ') === words(b).join(' ')))); if (same) { Object.assign(same, { ask: [...new Set([...same.ask, ...ask])].slice(0, 7), answer, from, at: Date.now(), lasts: x.lasts }); continue; } D.notes.push({ id: D.next++, topic: clip(topic, 80), ask, answer, from: clip(from, 300), lasts: LASTS[x.lasts] ? x.lasts : 'months', at: Date.now() }); n++; } if (D.notes.length > 2500) D.notes.splice(0, D.notes.length - 2500); save(); changed(); return n; },
    // The teacher did it in a step or two and it was right: next time it can do that itself.
    learn(text, used) { const t = clip(text, 120); if (words(t).length > 12 || !content(t).length) return false; const ok = used.length && used.length <= 2 && used.every(u => SAFE[u.name] && !(u.name === 'windows' && /list|close/.test(u.input.action)) && !(u.name === 'run_ability' && u.input.input != null && JSON.stringify(u.input.input) !== '{}')); if (!ok) { if (!D.none.includes(t)) D.none = [...D.none, t].slice(-200); save(); return false; } const j = JSON.stringify(used); let m = D.moves.find(x => JSON.stringify(x.do) === j); if (!m) D.moves.push(m = { id: D.next++, say: [], do: used, at: Date.now() }); if (!m.say.includes(t)) m.say = [...m.say, t].slice(-12); D.moves = D.moves.slice(-400); save(); train().catch(() => {}); return true; },
    more(id, say) { const m = D.moves.find(x => x.id === id); if (m) { m.say = [...new Set([...m.say, ...say.map(s => clip(s, 120)).filter(s => content(s).length)])].slice(0, 12); save(); } },
    wrong(id, text) { const n = +id.slice(1); if (id[0] === 'n') D.notes = D.notes.filter(x => x.id !== n); else { const m = D.moves.find(x => x.id === n); if (m) { m.say = m.say.filter(s => s !== text); if (!m.say.length || m.bad) D.moves = D.moves.filter(x => x !== m); m.bad = 1; } } D.none = [...D.none, clip(text, 120)].slice(-200); save(); train().catch(() => {}); },
    forget(topic) { D.notes = D.notes.filter(n => n.topic !== topic); D.studied = D.studied.filter(s => s.topic !== topic); save(); train().catch(() => {}); changed(); },
    studied(topic, n, pages) { D.studied = [...D.studied.filter(s => s.topic.toLowerCase() !== topic.toLowerCase()), { topic: clip(topic, 80), n, pages, at: Date.now() }].slice(-300); save(); changed(); },
    sum() { const w = D.week.reduce((a, t) => ({ own: a.own + t.own, all: a.all + t.all }), { own: 0, all: 0 }), T = new Map(); for (const n of D.notes) T.set(n.topic, [...(T.get(n.topic) || []), { ask: n.ask[0], answer: n.answer, from: n.from }]); return { notes: D.notes.length, moves: D.moves.length, exam: D.exam, week: w, topics: [...T].map(([topic, list]) => ({ topic, list })).reverse().slice(0, 60) }; },
  };
}
