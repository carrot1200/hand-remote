// Runs one piece of the assistant's own code. This page has no files, no network and no Node: only the calls below.
const { call, job, done } = window.box;
(async () => {
  const { code, input, hurry } = await job(), ask = async (k, n, i) => { const r = await call(k, n, i); if (r.error) throw new Error(r.error); return r.value; };
  try {
    const F = (async () => {}).constructor, f = new F('use', 'screen', 'color', 'sleep', 'say', 'log', 'input', code);
    const r = await f((t, i) => ask('use', t, i), (a, i) => ask('screen', a, i), (x, y) => ask('color', '', [x, y]), ms => new Promise(r => setTimeout(r, hurry ? 1 : ms)), t => ask('say', '', String(t)), t => ask('log', '', typeof t === 'string' ? t : JSON.stringify(t)), input);
    done({ result: r == null ? '' : typeof r === 'string' ? r.slice(0, 4000) : JSON.stringify(r).slice(0, 4000) });
  } catch (e) { done({ error: String(e?.message || e).slice(0, 500) }); }
})();
