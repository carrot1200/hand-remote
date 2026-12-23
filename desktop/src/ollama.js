// The free brain: an AI model that runs on this computer's own graphics card, through Ollama (ollama.com).
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const NAME = /^[\w.-]+(\/[\w.-]+){0,2}(:[\w.-]+)?$/;
// Best first. vram: how much graphics memory it wants, in GB. A newer copy of this list is fetched from the project page now and then.
export const pick = (list, vram) => list.find(m => m.vram <= vram) || list.at(-1);
export const goodList = j => Array.isArray(j?.models) && j.models.length && j.models.every(m => NAME.test(m.name) && !/cloud/i.test(m.name) && m.gb > 0 && m.vram >= 0 && typeof m.label === 'string');
export function makeOllama({ slow = 3000, url = 'http://127.0.0.1:11434', list, vram = 0, changed = () => {} }) {
  let on = false, models = [], child = null, pulling = null, api = list, hot = '', busy = 0, usedAt = 0;
  const post = async (p, body, signal) => { const r = await fetch(url + p, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal }); if (!r.ok) { const e = new Error((await r.text().catch(() => '')).slice(0, 300) || `Ollama answered ${r.status}`); e.status = r.status; throw e; } return r; };
  async function* lines(r) { let b = ''; const d = new TextDecoder(); for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (l) { const o = JSON.parse(l); if (o.error) throw new Error(o.error); yield o; } } } if (b.trim()) yield JSON.parse(b); }
  const exe = () => [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'Ollama', 'ollama.exe'), process.env.ProgramFiles && path.join(process.env.ProgramFiles, 'Ollama', 'ollama.exe')].filter(Boolean).find(p => fs.existsSync(p));
  async function refresh() {
    try {
      const L = (await (await fetch(url + '/api/tags', { signal: AbortSignal.timeout(slow) })).json()).models || [];
      // Not the ones that secretly run on someone else's computer: those aren't private, and not always free.
      models = (await Promise.all(L.filter(m => !m.remote_host && !/cloud$/i.test(m.name)).map(async m => { const old = models.find(x => x.name === m.name && x.digest === m.digest); if (old) return old; try { const s = await (await post('/api/show', { model: m.name }, AbortSignal.timeout(slow + 2000))).json(), c = s.capabilities || [], n = Object.entries(s.model_info || {}).find(([k]) => k.endsWith('.context_length')); return { name: m.name, digest: m.digest, gb: +(m.size / 1e9).toFixed(1), tools: c.includes('tools'), vision: c.includes('vision'), thinking: c.includes('thinking'), chat: c.includes('completion'), family: s.details?.family || '', ctx: n?.[1] || 8192 }; } catch { return null; } }))).filter(m => m?.chat);
      on = true;
    } catch (e) { if (!(on && (busy || e.name === 'TimeoutError'))) on = false; } // slow to answer because it's working hard isn't gone
    changed(); return on;
  }
  return {
    get on() { return on; }, get models() { return models; }, get list() { return api; }, get pulling() { return pulling; }, set list(l) { api = l; }, vram: () => vram, set gpu(g) { vram = g; },
    installed: () => on || !!exe(), refresh, best: () => !vram && api.find(l => models.some(m => m.name === l.name && m.tools)) || pick(api, vram), // an unknown graphics card: what's here already is fine
    // Ollama is there but asleep: wake it (and put it back to sleep when we quit).
    async start() { if (await refresh()) return true; const p = exe(); if (!p) return false; child ??= spawn(p, ['serve'], { windowsHide: true, stdio: 'ignore' }).on('exit', () => { child = null; }).on('error', () => { child = null; }); for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 500)); if (await refresh()) return true; } return false; },
    // Which model "automatic" means: the best one on the list that's here, else the biggest that fits and can use tools.
    auto() { const can = models.filter(m => m.tools); for (const l of api) { const m = can.find(x => x.name === l.name); if (m && (l.vram <= vram || !vram)) return m; } const fit = can.filter(m => m.gb <= Math.max(4, vram * 1.05)).sort((a, b) => b.gb - a.gb); return fit[0] || can.sort((a, b) => a.gb - b.gb)[0] || null; },
    find: n => models.find(m => m.name === n) || null,
    // Gives the graphics memory back, for games.
    cool(after = 60000) { if (!hot || busy || Date.now() - usedAt < after) return false; const model = hot; hot = ''; post('/api/generate', { model, keep_alive: 0 }, AbortSignal.timeout(10000)).then(r => r.text()).catch(() => {}); return true; },
    warm(name, ctx) { hot = name; usedAt = Date.now(); post('/api/generate', { model: name, keep_alive: '15m', options: { num_ctx: ctx } }, AbortSignal.timeout(120000)).then(r => r.text()).catch(() => {}); },
    async pull(name) {
      if (pulling || !NAME.test(name)) return false; const stop = new AbortController(); pulling = { name, part: 0, text: 'Starting', stop: () => stop.abort() }; changed(); let at = 0; const sizes = new Map();
      try { for await (const o of lines(await post('/api/pull', { model: name, stream: true }, stop.signal))) { if (o.total) sizes.set(o.digest, [o.completed || 0, o.total]); let a = 0, b = 0; for (const [x, y] of sizes.values()) { a += x; b += y; } pulling.part = b ? a / b : 0; pulling.text = o.total ? `${(a / 1e9).toFixed(1)} of ${(b / 1e9).toFixed(1)} GB` : /verif/.test(o.status) ? 'Checking it' : 'Almost ready'; if (Date.now() - at > 400) { at = Date.now(); changed(); } } pulling = null; await refresh(); return !!models.find(m => m.name === name || m.name === name + ':latest'); }
      catch (e) { pulling = null; changed(); if (stop.signal.aborted) return false; throw e; }
    },
    // One answer. onText gets the words as they come. → { text, calls, done, tokens }
    async chat({ model, messages, tools, format, ctx, think, signal, onText }) {
      const q = { model, messages, ...(tools ? { tools } : {}), ...(format ? { format } : {}), stream: true, keep_alive: '15m', options: { num_ctx: ctx, num_predict: 4000, temperature: .3 } }; if (think !== undefined) q.think = think;
      let text = '', calls = [], done = '', used = 0, hide = false, tail = '', secs = 0;
      const say = t => { tail += t; for (;;) { const i = tail.indexOf(hide ? '</think>' : '<think>'); if (i < 0) break; if (!hide) out(tail.slice(0, i)); tail = tail.slice(i + (hide ? 8 : 7)); hide = !hide; } const j = tail.lastIndexOf('<'), keep = j >= 0 && j >= tail.length - 8 ? tail.length - j : 0; if (!hide) out(tail.slice(0, tail.length - keep)); tail = keep ? tail.slice(-keep) : ''; }, out = t => { if (t) { text += t; onText?.(t); } };
      hot = model; busy++; try { for await (const o of lines(await post('/api/chat', q, signal))) { if (o.message?.content) say(o.message.content); for (const c of o.message?.tool_calls || []) calls.push({ name: c.function?.name || '', input: c.function?.arguments ?? {} }); if (o.done) { done = o.done_reason || 'stop'; used = (o.prompt_eval_count || 0) + (o.eval_count || 0); secs = (o.total_duration || 0) / 1e9; } } } finally { busy--; usedAt = Date.now(); }
      if (!hide) out(tail); return { text: text.trim(), calls, done, tokens: used, secs };
    },
    close() { child?.kill(); child = null; },
  };
}
