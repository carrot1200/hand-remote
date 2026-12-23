// Code the assistant writes for itself. Every version is kept, tried out before it's used, and rolled back if it breaks.
// The code runs in a locked box (see sandbox.js): it can only do what the assistant's own tools can do, with the same
// questions to you. It can't touch this app's own files, the permission questions, the stop button or the spending limit.
import fs from 'node:fs';
import { tidy } from './commands.js';
const key = s => String(s || '').trim().toLowerCase().slice(0, 60);
const MAY = new Set(['open', 'windows', 'system', 'player', 'powershell', 'read_file', 'write_file', 'ask_permission', 'reflex', 'read_window', 'click', 'type', 'press', 'scroll', 'web']);
export const API = `The code is the body of an async JavaScript function. It has: input (what you pass to run_ability); await use(tool, input) for your own tools (${[...MAY].join(', ')}), which throws if the tool fails (use('click', { text: 'Save' }) presses the button that says Save in the window in front, use('type', { text }), use('press', { keys: 'ctrl+s' }), use('read_window') gives its text, use('web', { search }) looks something up); await screen(action, input) for the computer actions such as left_click, key, type, scroll, with screenshot coordinates; await color(x, y) → "#rrggbb"; await sleep(ms); say(text) to speak; log(text). It can't see pictures, use the internet directly or run longer than 3 minutes. Return a short text.`;

export function makeAbilities({ file, sandbox, tools, pixel, say, changed = () => {} }) {
  let A = {}; try { A = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(file, file + '.broken'); } catch {} }
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(A, null, 1)); fs.renameSync(file + '.tmp', file); changed(); };
  const cur = a => a.versions[a.cur];
  // Try it with pretend tools: does it start, call real tools with sensible inputs, and not crash?
  async function tryOut(code, input) {
    const calls = [];
    const call = async (kind, name, i) => {
      if (kind === 'use' && !MAY.has(name)) throw new Error(`An ability can’t use "${name}"`);
      const bad = kind === 'use' ? tools().check(name, i) : kind === 'screen' ? tools().checkScreen(name) : ''; if (bad) throw new Error(bad);
      calls.push(`${name} ${JSON.stringify(i ?? {})}`.slice(0, 120)); return kind === 'color' ? '#000000' : kind === 'use' && name === 'ask_permission' ? 'The user said yes.' : 'Done';
    };
    const r = await sandbox(code, input || {}, call, { ms: 4000, hurry: true });
    if (r.error && !r.timeout) throw new Error(r.error); return calls;
  }
  async function run(name, input, { stop } = {}) {
    const a = A[key(name)]; if (!a || a.off) return { error: `No ability called "${name}". You have: ${Object.keys(A).filter(k => !A[k].off).join(', ') || 'none'}` };
    const v = cur(a), logs = [], t0 = Date.now(); a.uses = (a.uses || 0) + 1;
    const call = async (kind, tool, i) => {
      if (stop?.aborted) throw new Error('Stopped');
      if (kind === 'say') { say(String(i).slice(0, 300)); return ''; } if (kind === 'log') { logs.push(String(i).slice(0, 300)); return ''; } if (kind === 'color') return pixel(i);
      if (kind === 'use' && !MAY.has(tool)) throw new Error(`An ability can’t use "${tool}"`);
      const r = await tools().run(tool, i, { computer: kind === 'screen', stop }); if (r.is_error) throw new Error(r.content); return typeof r.content === 'string' ? r.content : 'Done';
    };
    const r = await sandbox(v.code, input || {}, call, { ms: 180000, stop });
    if (stop?.aborted) return { error: 'Stopped by the user' };
    v.ms = Date.now() - t0; const tail = logs.length ? `\nLog: ${logs.slice(-10).join(' | ')}` : '';
    if (!r.error) { v.ok = (v.ok || 0) + 1; v.row = 0; save(); return { ok: true, text: (r.result || 'Done') + tail }; }
    v.bad = (v.bad || 0) + 1; v.row = (v.row || 0) + 1; v.error = r.error; let back = '';
    // A new version that keeps failing: go back to the one before it.
    if (v.row >= 2 && a.cur > 0 && a.versions[a.cur - 1].ok) { a.cur--; back = ' It failed twice, so the version before it is back in use.'; }
    save(); return { error: `${r.error}${tail}.${back}` };
  }
  return {
    get data() { return A; }, run,
    async write({ name, when, phrases = [], code, why }) {
      const k = key(name); if (!k) return { error: 'It needs a name' }; if (code.length > 20000) return { error: 'Too long: keep it under 20000 characters' };
      let calls; try { calls = await tryOut(code); } catch (e) { return { error: `Not saved. The try-out failed: ${e.message}. Fix the code and call write_ability again.` }; }
      const a = A[k] ||= { versions: [], uses: 0 }; a.when = when.slice(0, 300); a.phrases = phrases.map(tidy).filter(Boolean).slice(0, 8); a.off = false;
      a.versions.push({ code, why: String(why || '').slice(0, 200), at: Date.now() }); if (a.versions.length > 10) a.versions.shift(); a.cur = a.versions.length - 1; save();
      return { ok: true, text: `Saved "${k}" version ${a.versions.length}. In the try-out it called: ${calls.slice(0, 12).join('; ') || 'nothing'}` };
    },
    // Something you said that an ability answers to: works without the online brain.
    match(text) { const t = tidy(text); return Object.keys(A).find(k => !A[k].off && (k === t || A[k].phrases?.includes(t))) || null; },
    undo(name) { const a = A[key(name)]; if (!a || a.cur < 1) return false; a.cur--; save(); return true; },
    set(name, off) { const a = A[key(name)]; if (a) { a.off = off; save(); } }, remove(name) { delete A[key(name)]; save(); },
    code: name => { const a = A[key(name)]; return a ? cur(a).code : null; },
    snapshot() { const L = Object.entries(A).filter(([, a]) => !a.off).map(([k, a]) => { const v = cur(a); return `- ${k}: ${a.when}${v.row ? ` (failed last time: ${v.error})` : ''}`; }); return L.length ? `Abilities you wrote for yourself (use them with run_ability, they are much faster than doing it by hand):\n${L.join('\n')}` : ''; },
  };
}
