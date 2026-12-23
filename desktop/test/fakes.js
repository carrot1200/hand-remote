// A pretend Windows and a pretend Claude, so everything above them can be tested anywhere.
import http from 'node:http';
import { parseKeys } from '../src/keys.js';
export function fakeWin({ w = 1920, h = 1080, pixel = () => [0, 0, 0] } = {}) {
  const log = []; let front = { h: 1, title: 'YouTube - Google Chrome', pid: 5, cls: 'Chrome_WidgetWin_1' }, cur = { x: 0, y: 0 };
  const L = [front, { h: 2, title: 'Untitled - Notepad', minimized: true, pid: 6 }], add = (...a) => { log.push(a.join(' ')); if (process.env.HR_TEST) console.log('WIN', a.join(' ').trim()); };
  return { log, set front(v) { front = v; }, size: () => ({ w, h }), grab(x = 0, y = 0, W = w, H = h) { const data = Buffer.alloc(W * H * 4); if (W * H < 200000) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const [r, g, b] = pixel(x + i, y + j); data.set([b, g, r, 255], (j * W + i) * 4); } return { data, w: W, h: H }; },
    cursor: () => cur, move(x, y) { cur = { x, y }; add('move', x, y); }, async click(o = {}) { add('click', o.button || 'left', o.count || 1, o.x ?? '', o.y ?? '', o.mods || ''); }, async drag(...a) { add('drag', ...a); }, button(n, d) { add('button', n, d); }, wheel(n, s) { add('wheel', n, s ? 'sideways' : ''); },
    async key(t, o = {}) { parseKeys(t); add('key', t, o.repeat > 1 ? 'x' + o.repeat : '', o.ms ? o.ms + 'ms' : ''); }, async type(t) { add('type', t); }, letGo() { add('letGo'); },
    active: () => front, windows: () => L, findWindow: q => L.find(x => x.title.toLowerCase().includes(String(q).toLowerCase())) || null, async focus(id) { add('focus', id); return true; }, show(id, how) { add(how, id); }, lockScreen() { add('lock'); }, async volume(n) { add('volume', n); }, async brightness(n) { add('brightness', n); return { ok: true }; },
    async powershell(c) { add('powershell', c); return { ok: true, out: 'result', err: '' }; }, async listApps() { return ['Google Chrome', 'Spotify', 'Notepad', 'Calculator', 'File Explorer', 'Visual Studio Code', 'Uninstall Spotify', 'Settings'].map(n => ({ name: n, id: 'id:' + n })); }, launch(id) { add('launch', id); }, chrome(u) { add('chrome', u); return true; } };
}
// script: list of answers, each a list of blocks (text, or [toolname, input], or ['computer', action, input]) or a function of the request.
export async function mockClaude(script) {
  const seen = [], problems = []; let n = 0, prev = null;
  const srv = http.createServer((q, s) => {
    if (q.method === 'GET') { const good = [q.headers['x-api-key'], q.headers.authorization].some(h => /(^| )good$/.test(h || '')); s.writeHead(good ? 200 : 401, { 'content-type': 'application/json' }); return s.end(JSON.stringify(good ? { type: 'model', id: 'claude-opus-5-6' } : { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); }
    let b = ''; q.on('data', d => b += d).on('end', async () => {
      const r = JSON.parse(b); r.beta = q.headers['anthropic-beta']; seen.push(r); const bad = m => problems.push(`request ${seen.length}: ${m}`);
      // The rules the real service enforces.
      const M = r.messages; if (prev && M[0] && JSON.stringify(M[0]) === JSON.stringify(prev.messages[0])) { for (let i = 0; i < Math.min(prev.messages.length, M.length); i++) if (JSON.stringify(M[i]) !== JSON.stringify(prev.messages[i])) bad(`message ${i} was changed`); if (r.system !== prev.system) bad('system changed'); if (JSON.stringify(r.tools) !== JSON.stringify(prev.tools)) bad('tools changed'); }
      prev = r; if (M[0]?.role !== 'user' || M.at(-1).role !== 'user') bad('must start and end with the user');
      M.forEach((m, i) => { if (i && m.role === M[i - 1].role) bad(`two ${m.role} messages in a row at ${i}`); if (m.role !== 'assistant') return; const u = m.content.filter(c => c.type === 'tool_use'), a = (M[i + 1]?.content || []).filter(c => c.type === 'tool_result'); if (u.length !== a.length) bad(`${u.length} tool uses but ${a.length} results`); u.forEach((x, j) => { if (a[j]?.tool_use_id !== x.id) bad('result order'); if (a[j]?.toolset_name !== x.toolset_name) bad('toolset_name missing on a result'); }); });
      if (/"type":"any"/.test(JSON.stringify(r.tools))) bad('bad schema type'); if ('temperature' in r || r.tool_choice) bad('not allowed'); if (r.thinking?.type !== 'adaptive') bad('thinking');
      let a = script[n++]; if (typeof a === 'function') a = await a(r); if (a == null) a = ['(nothing left in the script)'];
      if (a.status) { s.writeHead(a.status, { 'content-type': 'application/json' }); return s.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: a.message || 'no' } })); }
      s.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = (t, d) => s.write(`event: ${t}\ndata: ${JSON.stringify({ type: t, ...d })}\n\n`);
      ev('message_start', { message: { id: 'm' + n, type: 'message', role: 'assistant', model: r.model, content: [], stop_reason: null, usage: { input_tokens: 1000, output_tokens: 1, cache_read_input_tokens: 5000, cache_creation_input_tokens: 100 } } });
      let tool = false; const list = [{ type: 'thinking', thinking: '', signature: 'sig' + n }, ...a.map((x, i) => typeof x === 'string' ? { type: 'text', text: x } : (tool = true, x[0] === 'computer' ? { type: 'tool_use', id: `t${n}_${i}`, name: x[1], toolset_name: 'computer', input: x[2] || {} } : { type: 'tool_use', id: `t${n}_${i}`, name: x[0], input: x[1] }))];
      for (const [i, c] of list.entries()) {
        if (c.type === 'text') { ev('content_block_start', { index: i, content_block: { type: 'text', text: '' } }); for (const p of c.text.match(/.{1,9}/gs) || []) ev('content_block_delta', { index: i, delta: { type: 'text_delta', text: p } }); }
        else if (c.type === 'thinking') { ev('content_block_start', { index: i, content_block: { type: 'thinking', thinking: '', signature: '' } }); ev('content_block_delta', { index: i, delta: { type: 'signature_delta', signature: c.signature } }); }
        else { ev('content_block_start', { index: i, content_block: { ...c, input: {} } }); for (const p of JSON.stringify(c.input).match(/.{1,20}/gs)) ev('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: p } }); }
        ev('content_block_stop', { index: i });
      }
      ev('message_delta', { delta: { stop_reason: a.stop || (tool ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage: { output_tokens: 50 } }); ev('message_stop', {}); s.end();
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, seen, problems, close: () => { srv.closeAllConnections(); srv.close(); } };
}

// A pretend Ollama. script: answers, each a string, a list of [tool, input], or an object (for questions with a fixed shape). A function gets the request.
export async function mockOllama(script, models = [{ name: 'qwen3.5:9b', size: 6.6e9, caps: ['completion', 'tools', 'vision', 'thinking'] }]) {
  const seen = [], problems = [], unloaded = []; let n = 0; const srv = http.createServer((q, s) => { let b = ''; q.on('data', d => b += d).on('end', async () => {
    const r = b ? JSON.parse(b) : {}, send = o => s.end(JSON.stringify(o)); if (q.url === '/api/tags') return send({ models: models.map(m => ({ name: m.name, size: m.size, digest: m.name, remote_host: m.remote })) }); if (q.url === '/api/show') return send({ capabilities: models.find(m => m.name === r.model)?.caps, details: { family: 'x' }, model_info: { 'x.context_length': 262144 } });
    if (q.url === '/api/generate') { if (r.keep_alive === 0) unloaded.push(r.model); return send({ done: true }); } if (q.url === '/api/pull') { for (const c of [10, 60, 100]) { s.write(JSON.stringify({ status: 'pulling', digest: 'd', total: 1e9, completed: c * 1e7 }) + '\n'); await new Promise(r => setTimeout(r, 20)); } models.push({ name: r.model, size: 1e9, caps: ['completion', 'tools'] }); return s.end(JSON.stringify({ status: 'success' }) + '\n'); }
    if (q.url !== '/api/chat') { s.statusCode = 404; return send({ error: 'no' }); }
    seen.push(r); const M = r.messages, bad = m => problems.push(`request ${seen.length}: ${m}`); if (!models.some(m => m.name === r.model)) { s.statusCode = 404; return send({ error: 'model not found' }); } if (!r.format && M[0].role !== 'system') bad('no system message'); if (M.filter(m => m.images).length > 1) bad('more than one picture'); M.forEach((m, i) => { if (m.role === 'tool' && !m.tool_name) bad('tool result without a name'); if (m.tool_calls && M.slice(i + 1, i + 1 + m.tool_calls.length).some(x => x.role !== 'tool')) bad('missing tool result'); }); if (/"any"|"eyes"/.test(JSON.stringify(r.tools || ''))) bad('bad tools');
    let a = script[n++]; if (typeof a === 'function') a = await a(r); if (a == null) a = '(nothing left in the script)'; const L = o => s.write(JSON.stringify(o) + '\n'); if (Array.isArray(a)) L({ message: { role: 'assistant', content: '', tool_calls: a.map(([name, args]) => ({ function: { name, arguments: args } })) } }); else for (const p of (typeof a === 'string' ? a : JSON.stringify(a)).match(/.{1,7}/gs) || []) L({ message: { role: 'assistant', content: p } }); L({ done: true, done_reason: 'stop', prompt_eval_count: 3000, eval_count: 20 }); s.end();
  }); }); await new Promise(r => srv.listen(0, '127.0.0.1', r)); return { url: `http://127.0.0.1:${srv.address().port}`, seen, problems, unloaded, models, close: () => { srv.closeAllConnections(); srv.close(); } };
}
