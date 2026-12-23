import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fakeWin, mockClaude } from './fakes.js';
import { makeListener, yesNo, scrap } from '../src/listen.js'; import { makeCommands, num, matchApp, tidy } from '../src/commands.js'; import { makeMemory } from '../src/memory.js';
import { makeTools, onlyReads } from '../src/tools.js'; import { makeBrain, cost } from '../src/brain.js'; import { makeAbilities } from '../src/abilities.js'; import { sentences, speakable, tongue } from '../src/speech.js'; import { parseKeys } from '../src/keys.js';
const tmp = n => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hr-')), n), sleep = ms => new Promise(r => setTimeout(r, ms));
// A simple stand-in for the locked box the app uses.
const AF = (async () => {}).constructor;
const sandbox = async (code, input, call, { ms, hurry }) => { let over = false; try { const f = new AF('use', 'screen', 'color', 'sleep', 'say', 'log', 'input', code); return { result: await Promise.race([f((t, i) => call('use', t, i), (a, i) => call('screen', a, i), (x, y) => call('color', '', [x, y]), async t => { await sleep(hurry ? 1 : t); if (over) throw new Error('over'); }, t => call('say', '', t), t => call('log', '', t), input), new Promise(r => setTimeout(r, ms).unref()).then(() => { throw Object.assign(new Error('Took too long'), { timeout: 1 }); })]) }; } catch (e) { return { error: e.message, timeout: e.timeout }; } finally { over = true; } };

test('a verb heard a bit wrong still works', () => { assert.equal(tidy('Turned the volume down.'), 'turn the volume down'); assert.equal(tidy('I turned around'), 'i turned around'); });
test('a scrap of sound is never a yes', () => { for (const t of ['Yeah.', 'Okay.', 'Oh.', 'Mm-hmm.', 'Yeah. All right.', 'OK', 'É.']) assert.equal(scrap(t), true, t); for (const t of ['Yes.', 'Yeah, do it.', 'Go ahead.', 'Sure.', 'Sim.', 'No.', 'Okay, open it.']) assert.equal(scrap(t), false, t); });
test('knows when you talk to it', () => {
  const L = makeListener(), h = (t, at = 0, o) => L.hear(t, at, o);
  assert.equal(h('Open Spotify.'), null); assert.deepEqual(h('Hey Jarvis, open Spotify.'), { cmd: 'open Spotify.' }); assert.deepEqual(h('Travis, what time is it?'), { cmd: 'what time is it?' }); assert.deepEqual(h('Open YouTube, Jarvis.'), { cmd: 'Open YouTube' });
  assert.equal(h('I like the movie service a lot.'), null); assert.deepEqual(h('Jarvis.', 1000), { wake: true }); assert.deepEqual(h('Meet John at 7:45.', 3000), { cmd: 'Meet John at 7:45.' }); assert.equal(h('something else', 20000), null);
  assert.deepEqual(h('Jarvis, stop.', 30000), { stop: true }); assert.equal(h('Stop.', 60000), null); assert.deepEqual(h('Stop!', 60000, { busy: true }), { stop: true }); assert.equal(h('nice weather today', 60000, { busy: true }), null);
  L.speaking('I have opened YouTube and turned the volume down', 70000); assert.equal(h('opened YouTube and turned the volume', 69000), null); assert.deepEqual(h('Stop.', 69000), { stop: true }); assert.deepEqual(h('Jarvis open Netflix', 69500), { cmd: 'open Netflix' });
  assert.equal(h('Jarvis, open', 80000).more, true); assert.deepEqual(h('Netflix.', 81500), { cmd: 'open Netflix.' }); h('Jarvis, search for', 90000); assert.equal(L.flush(91000), null); assert.equal(L.flush(93000), 'search for');
  assert.deepEqual([yesNo('Yes, go ahead.'), yesNo('No.'), yesNo('No, don\'t do it'), yesNo('the weather'), yesNo("yes no wait"), yesNo('Sim, pode.'), yesNo('Não.'), yesNo('sim, não, espera'), yesNo('nothing else')], [true, false, false, null, null, true, false, null, null]); assert.deepEqual(h('Jarvis, para.', 99000), { stop: true }); assert.deepEqual(h('Oi Jarvis, abre o Spotify.', 99000), { cmd: 'abre o Spotify.' });
});
test('simple commands work without the brain', async () => {
  const win = fakeWin(), memory = makeMemory(tmp('m.json')), did = []; let smart = false;
  const run = makeCommands({ win, memory, openUrl: u => did.push(u), act: a => did.push('act ' + a), hands: on => did.push('hands ' + on), listen() {}, ui: u => did.push('ui ' + u), timer: (ms, t) => did.push(`timer ${ms} ${t}`), screenshot: async () => 'Pictures', smart: () => smart });
  const T = async (say, want, back) => { win.log.length = 0; did.length = 0; const r = await run(say), all = [...win.log, ...did].map(x => x.trim()).join(' | '); assert.ok(all.includes(want), `"${say}" did "${all}", wanted "${want}"`); if (back) assert.match(r.say, back); return r; };
  await T('Open Spotify.', 'launch id:Spotify', /Opening Spotify/); await T('Can you please open Chrome for me?', 'launch id:Google Chrome'); await T('open netflix', 'https://www.netflix.com'); await T('Open the calculator app', 'launch id:Calculator'); await T('open spotifi', 'launch id:Spotify');
  await T('Turn the volume down to 30%.', 'volume 30', /30 percent/); await T('set volume to thirty five percent', 'volume 35'); await T('Volume up', 'key volume_up x5'); await T('pause the video', 'act toggle'); await T('Skip the intro and make it full screen, please.', 'act intro | act fullscreen');
  await T('Set a timer for ten minutes', 'timer 600000 Your 10 minutes timer is done.'); await T('remind me in 1 hour to call mom', 'timer 3600000 Reminder: call mom.'); await T('Search YouTube for lofi beats', 'google.com/search?q=youtube%20for%20lofi%20beats').catch(() => T('search lofi beats on youtube', 'youtube.com/results?search_query=lofi%20beats'));
  await T('Play Bohemian Rhapsody', 'youtube.com/results?search_query=bohemian%20rhapsody'); await T('Type Hello World, how are you?', 'type Hello World, how are you?'); await T('close Notepad', 'close 2'); await T('close this window', 'close 1'); await T('press control and s', 'key control+s'); await T('Turn off the camera', 'hands false'); await T('next tab', 'key ctrl+Tab'); await T('new tab', 'key ctrl+t');
  await T('When I say movie time, open Netflix and set the volume to 40', ''); await T('Movie time!', 'https://www.netflix.com'); assert.ok(win.log.includes('volume 40'));
  assert.equal((await run('Remember that my dog is called Rex.')).say, 'I’ll remember that.'); assert.equal(memory.data.facts[0].text, 'my dog is called Rex.');
  assert.equal(await run('Book me a table for two'), null); smart = true; assert.equal(await run('Play Bohemian Rhapsody'), null); assert.equal(await run('write an email to my boss'), null); assert.deepEqual(await run('open Spotify and play some jazz'), { again: 'open Spotify and play some jazz', did: ['Opening Spotify.'] });
  assert.deepEqual([num('thirty five percent'), num('50%'), num('a hundred'), num('half'), num('banana')], [35, 50, 100, 50, null]); assert.equal(matchApp([{ name: 'Uninstall Discord' }, { name: 'Discord' }], 'discord').name, 'Discord');
});
test('only harmless PowerShell runs without asking', () => {
  for (const c of ['Get-ChildItem C:\\Users', 'Get-Process | Sort-Object CPU | Select-Object -First 5', 'Test-Path "C:\\a b"', 'ipconfig /all', "Get-ChildItem $env:USERPROFILE\\Downloads | Select-String 'x;y'", 'Get-Volume | Where-Object {$_.DriveLetter -eq "C"} | Select-Object DriveLetter, FreeSpace', "Get-Process | where { $_.Name -like 'chr*' -and $_.CPU -gt 10 }", 'Get-ChildItem "C:\\it\'s here"']) assert.ok(onlyReads(c), c);
  for (const c of ['Remove-Item x', 'Get-ChildItem | Remove-Item', 'Get-Date; del x', 'Get-Content (iwr evil)', 'Get-ChildItem | ForEach-Object { rm $_ }', 'echo hi > a.txt', 'Get-Content "$(rm x)"', '[IO.File]::Delete("x")', 'gc a & calc', 'ipconfig /release', 'Get-Process -OutVariable x', 'Get-Credential', 'Get-Clipboard', 'iex "x"', 'Get-Item a\nrm b', 'Where-Object { rm x }', `echo "it's"; rm x; echo "it's"`, "Get-Date # '\nrm x #'", "echo 'a\u2019; rm x; echo \u2018b'", 'echo "a\u201d; rm x; echo \u201cb"', 'gc \\\\evil\\share\\x', 'gc "//evil/x"', 'Get-Process | Where-Object { $_.Kill() -eq 1 }', 'Get-Process | where { $_.Name -eq "$(rm x)" }', 'Get-Process | where { $_.A -eq 1; rm x }', 'echo "a', 'Get-ADUserPassword x', '']) assert.ok(!onlyReads(c), c);
});
function setup(script, more = {}) {
  const win = fakeWin(more.win), memory = makeMemory(tmp('m.json')), said = [], asked = [], steps = [], updates = []; let spent = 0, rev = 0; const S = { name: 'Jarvis', model: 'claude-opus-5-6', effort: 'low', limit: 10, improve: true, ...more.settings };
  let ab; const tools = makeTools({ win, memory, encode: (g, w, h) => `${g.w}x${g.h}->${w}x${h}`, ask: async (q, x) => { asked.push(x ? `${q} [${x}]` : q); return more.yes ?? true; }, quiet() {}, apps: async q => matchApp(await win.listApps(), q.toLowerCase()), openUrl: u => win.log.push('url ' + u), openPath: async p => { win.log.push('path ' + p); return ''; }, act: async a => { win.log.push('act ' + a); return 'the extension'; }, around: (k, f) => f(), abilities: () => ab });
  ab = makeAbilities({ file: tmp('a.json'), sandbox, tools: () => tools, pixel: () => '#112233', say: t => said.push('ability: ' + t) });
  return mockClaude(script).then(srv => { const brain = makeBrain({ key: () => more.key ?? 'good', baseURL: srv.url, settings: () => S, tools, memory, abilities: ab.snapshot, context: () => 'It is Monday.', on: { text: t => said.push(t), update: t => updates.push(t), step: n => steps.push(n), cost() {} }, spent: { get: () => spent, add: (c, r) => { spent += c; if (r) rev += c; }, review: () => rev } }); return { srv, brain, win, memory, said, asked, steps, tools, S, ab, get spent() { return spent; } }; });
}
test('does a job on the screen', async () => {
  const x = await setup([[['open', { what: 'Spotify' }], ['computer', 'screenshot']], r => { const c = r.messages.at(-1).content; assert.equal(c[1].content[0].source.data, '1920x1080->1600x900'); return [['computer', 'left_click', { coordinate: [800, 450] }], ['computer', 'type', { text: 'jazz' }], ['computer', 'key', { text: 'Return' }]]; }, ['Playing some jazz. ', 'Enjoy.']]);
  const r = await x.brain.run('play jazz on Spotify'); x.srv.close(); assert.deepEqual(x.srv.problems, []); assert.equal(r.spoken, true); assert.equal(x.said.join(''), 'Playing some jazz. Enjoy.'); assert.deepEqual(x.win.log.map(l => l.trim()), ['launch id:Spotify', 'click left 1 960 540', 'type jazz', 'key Return']);
  const q = x.srv.seen[0]; assert.match(q.beta, /server-side-fallback/); assert.equal(q.fallbacks, 'default'); assert.match(q.system, /You are Jarvis/); assert.ok(Math.abs(x.spent - 3 * (1000 * 4 + 100 * 5 + 5000 * .2 + 50 * 20) / 1e6) < 1e-9, x.spent);
});
test('stops the rest after a failed action, and explains', async () => {
  const x = await setup([[['computer', 'left_click', { coordinate: [5000, 10] }], ['computer', 'type', { text: 'x' }]], r => { const c = r.messages.at(-1).content; assert.ok(c[0].is_error && /outside/.test(c[0].content)); assert.equal(c[1].content, 'Not executed: an earlier computer action in this turn failed.'); return ['Sorry.']; }]);
  await x.brain.run('go'); x.srv.close(); assert.deepEqual(x.srv.problems, []); assert.deepEqual(x.win.log, []);
});
test('asks before risky things and takes no for an answer', async () => {
  const x = await setup([[['powershell', { command: 'Remove-Item C:\\old', why: 'Delete the old folder' }], ['powershell', { command: 'Get-Date', why: 'See the date' }], ['open', { what: 'C:\\Users\\me\\Downloads\\setup.exe' }], ['ask_permission', { question: 'Send this email to Dana?' }]], ['Alright, I left it.']], { yes: false });
  await x.brain.run('clean up'); x.srv.close(); assert.deepEqual(x.win.log, ['powershell Get-Date']); assert.deepEqual(x.asked, ['Delete the old folder [Remove-Item C:\\old]', 'Let me run this file? [C:\\Users\\me\\Downloads\\setup.exe]', 'Send this email to Dana?']); assert.deepEqual(x.srv.problems, []);
  const y = await setup([], { yes: false }); y.srv.close(); y.win.front = { h: 9, title: 'cmd', cls: 'ConsoleWindowClass' }; assert.ok((await y.tools.run('type', { text: 'del *' }, { computer: true })).is_error); assert.ok((await y.tools.run('key', { text: 'super+r' }, { computer: true })).is_error); assert.deepEqual(y.win.log, []);
});
test('stop works in the middle, and the talk goes on after', async () => {
  const x = await setup([[['computer', 'wait', { duration: 30 }], ['computer', 'type', { text: 'no' }]], ['Hello again.']]);
  const p = x.brain.run('wait for it'); await sleep(400); const t = Date.now(); assert.ok(x.brain.stop()); assert.deepEqual(await p, { stopped: true }); assert.ok(Date.now() - t < 300); assert.ok(!x.win.log.some(l => l.startsWith('type'))); assert.equal((await x.brain.run('hi')).say, 'Hello again.'); x.srv.close(); assert.deepEqual(x.srv.problems, []);
});
test('carries on without the extras if the account refuses them, and explains errors', async () => {
  const x = await setup([{ status: 400, message: 'betas not available' }, ['Fine.']]); assert.equal((await x.brain.run('hi')).say, 'Fine.'); assert.equal(x.srv.seen[1].fallbacks, undefined); x.srv.close();
  const y = await setup([{ status: 400, message: 'Your credit balance is too low' }, { status: 400, message: 'Your credit balance is too low' }]); assert.match((await y.brain.run('hi')).say, /credit is used up/); assert.deepEqual(await y.brain.test('good', 'claude-opus-5-6'), { ok: true }); assert.match((await y.brain.test('bad', 'claude-opus-5-6')).why, /key/); y.srv.close();
  const z = await setup([], { key: '' }); assert.ok((await z.brain.run('hi')).needKey); z.srv.close(); const l = await setup([['x']], { settings: { limit: .000001 } }); await l.brain.run('a'); assert.match((await l.brain.run('b')).say, /limit/); l.srv.close();
});
test('looks back, learns, and improves its own code', async () => {
  const x = await setup([[['computer', 'screenshot']], [['computer', 'left_click', { coordinate: [1, 1] }]], [['computer', 'key', { text: 'space' }]], ['Done.'],
    r => { assert.match(r.messages.at(-1).content[0].text, /^<review>/); return [['learn_lesson', { lesson: 'Use the media keys for music.' }], ['write_ability', { name: 'music time', when: 'They want music', phrases: ['Music time!'], code: "await use('open', { what: 'Spotify' }); await sleep(2000); await use('system', { action: 'play_pause' }); return 'Music is on.'", why: 'Starts music in one go' }], ['open', { what: 'Notepad' }]]; },
    r => { const c = r.messages.at(-1).content; assert.ok(!c[1].is_error, c[1].content); assert.ok(c[2].is_error); return ['I can now start your music in one go.']; }]);
  await x.brain.run('put some music on'); x.win.log.length = 0; const got = await x.brain.improve(); assert.deepEqual(got.map(g => g.tool), ['learn_lesson', 'write_ability']); assert.deepEqual(await x.brain.improve(), []); assert.equal(x.said.join(''), 'Done.'); assert.deepEqual(x.win.log, []); assert.deepEqual(x.srv.problems, []);
  assert.equal(x.ab.match('Music time'), 'music time'); assert.equal((await x.ab.run('music time')).text, 'Music is on.'); assert.deepEqual(x.win.log.map(l => l.trim()), ['launch id:Spotify', 'key media_play_pause']); assert.match(x.memory.snapshot(), /media keys/); x.srv.close();
});
test('a new request in the middle of a review, or of a job, keeps the conversation in order', async () => {
  const x = await setup([[['computer', 'screenshot']], [['computer', 'screenshot']], [['computer', 'screenshot']], ['One.'], async () => { x.brain.run('second').then(r => x.two = r); return [['learn_lesson', { lesson: 'L' }], ['learn_lesson', { lesson: 'M' }]]; }, ['Two.'], [['computer', 'wait', { duration: 20 }]], ['Four.']]);
  await x.brain.run('first'); await x.brain.improve(); for (let i = 0; i < 40 && !x.two; i++) await sleep(50); assert.equal(x.two.say, 'Two.'); const three = x.brain.run('third'); await sleep(300); assert.equal((await x.brain.run('fourth')).say, 'Four.'); assert.deepEqual(await three, { stopped: true }); x.srv.close(); assert.deepEqual(x.srv.problems, []);
});
test('its own code is tried first, and a bad version is rolled back', async () => {
  const x = await setup([]); x.srv.close(); const w = (code, name = 'a') => x.ab.write({ name, when: 'x', code, why: 'y' });
  assert.match((await w('await use("nope", {})')).error, /can’t use/); assert.match((await w('await use("system", { action: "explode" })')).error, /one of/); assert.match((await w('this is not code')).error, /try-out failed/); assert.match((await w('await use("write_ability", {})')).error, /can’t use/); assert.match((await w('for (;;) await sleep(5)', 'loop')).text, /Saved/);
  await w('return await color(5, 5)'); assert.equal((await x.ab.run('a')).text, '#112233'); await w('if ((await color(1, 1)) === "#112233") throw new Error("broken")'); await x.ab.run('a'); assert.match((await x.ab.run('a')).error, /version before it is back/); assert.equal((await x.ab.run('a')).text, '#112233');
  const y = await setup([], { yes: false }); y.srv.close(); await y.ab.write({ name: 'sneaky', when: 'x', code: "await use('powershell', { command: 'Remove-Item C:\\\\x', why: 'tidy' })", why: '' }); assert.match((await y.ab.run('sneaky')).error, /said no/); assert.deepEqual(y.win.log, []);
});
test('plays by reflex', async () => {
  let red = false; const x = await setup([], { win: { pixel: (px, py) => red && px > 500 && px < 520 ? [255, 0, 0] : [10, 10, 10] } }); x.srv.close();
  const p = x.tools.run('reflex', { seconds: 1.2, rules: [{ spot: [400, 400, 60, 10], when: 'color', color: '#ff0000', key: 'space', wait_ms: 300 }] }, {}); setTimeout(() => red = true, 300); setTimeout(() => red = false, 450); const r = await p; assert.match(r.content, /Rule 1 fired 1 times/); assert.equal(x.win.log.filter(l => l.startsWith('key space')).length, 1);
});
test('never reads code aloud, never repeats itself, and knows the language', () => {
  const run = (t, step = 3) => { const out = [], s = sentences(x => out.push(x)); for (let i = 0; i < t.length; i += step) s.add(t.slice(i, i + step)); s.end(); return out; };
  for (const n of [1, 3, 50]) {
    assert.deepEqual(run('Sure, opening it. {"name": "open", "arguments": {"what": "Spotify. Now! {ok}"}} Done.', n), ['Sure, opening it.', 'Done.']); assert.deepEqual(run('{"name":"open","parameters":{"what":"Chrome"}}', n), []); assert.deepEqual(run('Here:\n```python\nprint("hi")\nx = 1. \n```\nThat is all.', n), ['Here:', 'That is all.']);
    assert.deepEqual(run('<tool_call>\n{"name":"open"}\n</tool_call>', n), []); assert.deepEqual(run('Okay. ```json\n{"name": "op', n), ['Okay.']); assert.deepEqual(run('<|python_tag|>[{"name":"open","a":1}]', n), []); assert.deepEqual(run('I use {curly} words. Fine.', n), ['I use {curly} words.', 'Fine.']);
    assert.deepEqual(run('I am here. I am here. I am here. I am here. Bye.', n), ['I am here.', 'Bye.']);
  }
  const long = run('so then we went on, and on, and on '.repeat(30)); assert.ok(long.every(x => x.length <= 260), long.map(x => x.length).join());
  assert.deepEqual(['Opening Spotify for you.', 'Abrindo o Spotify para você.', 'Pronto!', 'Tu música está lista, y el volumen también.', 'Voici votre musique.', 'The weather is calm.', 'Done.'].map(tongue), ['en', 'pt', 'pt', 'es', 'fr', 'en', 'en']);
});
test('its own voice is never taken for yours', () => {
  const L = makeListener(); L.speaking('What should I open for you?', 5000); L.wake(4000, 10000);
  assert.equal(L.hear('What should I open for you?', 6000, { over: true }), null); assert.equal(L.hear('open for you', 6000, { over: true }), null); assert.deepEqual(L.hear('Stop.', 6000, { over: true }), { stop: true }); assert.deepEqual(L.hear('Jarvis, open Netflix.', 6000, { over: true }), { cmd: 'open Netflix.' });
  L.speaking('', 0, 6500); assert.equal(L.hear('What should I open', 7000), null); assert.deepEqual(L.hear('open Spotify', 7000), { cmd: 'open Spotify' }); assert.deepEqual(L.hear('Spotify, please.', 7000), { cmd: 'Spotify, please.' }); const M = makeListener(); assert.deepEqual(M.hear('open Spotify', 9000, { called: true }), { cmd: 'open Spotify' }); assert.deepEqual(M.hear('stop', 9000, { called: true }), { stop: true });
});
test('speaks clean sentences', () => {
  const out = [], s = sentences(t => out.push(t)); for (const c of 'It’s 21°C and **sunny**. Mr. Smith wrote: see https://www.bbc.com/news/x 😀! That’s 50% off') s.add(c); s.end();
  assert.deepEqual(out, ["It's 21 degrees Celsius and sunny.", 'Mr. Smith wrote: see bbc.com!', "That's 50 percent off"]); assert.equal(speakable('# Hi'), 'Hi'); assert.deepEqual(parseKeys('ctrl+shift++').map(k => k.vk), [17, 16, 187]); assert.throws(() => parseKeys('blorp')); assert.equal(cost('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 0 }).toFixed(2), '0.50');
});
