// Things you can say that work straight away, on the computer itself, without the online brain.
import { dist } from './listen.js';
export const SITES = { youtube: 'https://www.youtube.com', netflix: 'https://www.netflix.com', 'prime video': 'https://www.primevideo.com', prime: 'https://www.primevideo.com', 'amazon prime': 'https://www.primevideo.com', 'disney plus': 'https://www.disneyplus.com', 'disney+': 'https://www.disneyplus.com', disney: 'https://www.disneyplus.com', google: 'https://www.google.com', gmail: 'https://mail.google.com', 'google maps': 'https://maps.google.com', maps: 'https://maps.google.com', 'google drive': 'https://drive.google.com', 'google docs': 'https://docs.google.com', whatsapp: 'https://web.whatsapp.com', instagram: 'https://www.instagram.com', tiktok: 'https://www.tiktok.com', twitter: 'https://x.com', facebook: 'https://www.facebook.com', reddit: 'https://www.reddit.com', amazon: 'https://www.amazon.com', twitch: 'https://www.twitch.tv', github: 'https://github.com', wikipedia: 'https://www.wikipedia.org', claude: 'https://claude.ai', spotify: 'https://open.spotify.com', hulu: 'https://www.hulu.com', max: 'https://www.max.com', crunchyroll: 'https://www.crunchyroll.com', pinterest: 'https://www.pinterest.com', roblox: 'https://www.roblox.com', discord: 'https://discord.com/app' };
const ALIAS = { chrome: 'google chrome', browser: 'google chrome', files: 'file explorer', explorer: 'file explorer', 'my files': 'file explorer', folders: 'file explorer', vscode: 'visual studio code', 'vs code': 'visual studio code', word: 'word', store: 'microsoft store', calc: 'calculator', settings: 'settings', terminal: 'terminal' };
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, half: 50, max: 100, maximum: 100, full: 100 };
export const num = s => { s = String(s).trim().replace(/%|percent/g, '').trim().replace(/^(a|an|one) (?=hundred)/, ''); if (/^\d+(\.\d+)?$/.test(s)) return +s; if (s === 'a' || s === 'an') return 1; let n = 0; for (const w of s.split(/[\s-]+/)) { const o = ONES.indexOf(w); if (o >= 0) n += o; else if (w in TENS) n += TENS[w]; else return null; } return n; };
export const tidy = t => { let s = String(t).toLowerCase().replace(/[“”"]/g, '').replace(/[.,!?;]+(?=\s|$)/g, '').replace(/\s+/g, ' ').trim(), p; do { p = s; s = s.replace(/^(please|can you|could you|would you|will you|i want you to|i need you to|i want to|let's|just|now|okay|ok|and|then|go ahead and)\s+/, '').replace(/\s+(please|for me|now|right now|thanks|thank you)$/, ''); } while (s !== p); return s.replace(/^turned (?=.*\b(up|down|on|off)$)/, 'turn '); }; // “Jarvis, turn it down” is often heard as “Jarvis turned it down”
// The best match for a spoken app name.
export function matchApp(apps, q) {
  q = ALIAS[q] || q; const L = apps.map(a => ({ a, n: a.name.toLowerCase() })).filter(x => !/uninstall|help|readme|website/.test(x.n) || q.includes('help'));
  const by = f => L.filter(f).sort((x, y) => x.n.length - y.n.length)[0]?.a;
  return by(x => x.n === q) || by(x => x.n.startsWith(q + ' ') || x.n.startsWith(q)) || by(x => ` ${x.n} `.includes(` ${q} `)) || by(x => q.length > 4 && x.n.replace(/\W/g, '') === q.replace(/\W/g, '')) || by(x => q.length > 4 && dist(x.n, q) <= (q.length > 7 ? 2 : 1)) || null;
}
const ago = ms => { const m = Math.round(ms / 60000); return ms < 60000 ? `${Math.round(ms / 1000)} seconds` : m === 1 ? '1 minute' : m < 60 ? `${m} minutes` : `${+(m / 60).toFixed(1)} hour${m === 60 ? '' : 's'}`; };
const UNIT = { second: 1e3, sec: 1e3, minute: 6e4, min: 6e4, hour: 36e5 };

// d: { win, openUrl(url), act(name) (a hand-remote action), hands(on), listen(on), ui(what), memory, timer(ms, text), screenshot(), smart() (is the online brain set up?) }
export function makeCommands(d) {
  const { win, memory } = d;
  async function open(q) {
    q = q.replace(/^(the|my|up)\s+/, '').replace(/\s+(app|application|website|site|program|page)$/, '');
    const w = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(q); if (w) { d.openUrl('https://' + q); return { say: `Opening ${q}.` }; }
    const a = matchApp(await win.listApps(), q); if (a) { d.ui('small'); win.launch(a.id); return { say: `Opening ${a.name}.` }; }
    const s = SITES[q] || SITES[Object.keys(SITES).find(k => q.length > 4 && dist(k, q) <= 1)]; if (s) { d.ui('small'); d.openUrl(s); return { say: `Opening ${q}.` }; }
    return null;
  }
  const onWin = async (q, f, done) => { if (!q || /^(this|it|that|the window|this window|window)$/.test(q)) await d.front?.(); const w = !q || /^(this|it|that|the window|this window|window)$/.test(q) ? win.active() : win.findWindow(ALIAS[q] || q); if (!w?.h) return null; await f(w.h); return { say: done }; };
  const act = (a, say) => async () => { await d.act(a); return { say, quiet: true }; };
  const R = [
    // Studying and its own brain.
    [/^stop (?:studying|learning|the studying)$/, () => ({ say: d.study.stop() ? 'I’ll stop there. I keep what I learned.' : 'I’m not studying right now.' })],
    [/^(?:go |go and |start |keep |please )*(?:study(?:ing)?|learn(?:ing)?|research(?:ing)?|train(?:ing)?|practi[cs](?:e|ing)|get(?:ting)? smarter)(?: yourself| something(?: new)?| more| new things| stuff| again| your brain)*$/, () => d.study.go('')],
    [/^(?:improve|upgrade|teach) (?:yourself|your code|your brain|your own (?:code|brain))$/, () => d.study.go('how to become a better AI assistant')],
    [/^(?:go |go and |start |keep )?(?:study(?:ing)?|learn(?:ing)?|research(?:ing)?|read up)(?: more| something)?(?: (?:about|on|up on))? (?!that |this |my |from )(.+)$/, (m, raw) => d.study.go(raw.replace(/^.*?\b(?:study(?:ing)?|learn(?:ing)?|research(?:ing)?|read up)\b(?: more| something)?(?: (?:about|on|up on)\b)?\s*/i, '').replace(/[.!?]+$/, '') || m[1])],
    [/^(?:what (?:did you|have you) (?:learn(?:ed|t)?|studied|study|been (?:studying|learning))(?: (?:today|lately|so far|recently))?|what are you (?:studying|learning)|how(?:'s| is) (?:your (?:own )?brain|the studying)(?: doing| going)?|how smart are you(?: now)?|are you (?:getting )?smarter(?: now)?)$/, () => ({ say: d.study.report() })],
    // Which big brain it uses.
    [/^(?:use|switch to|change to|go back to) (?:the |your |my )?(?:free|local|offline|own computer's)(?: (?:brain|model|ai|one))?$/, () => d.model('')],
    [/^(?:use|switch to|change to) (?:the )?(?:claude|paid|cloud)(?: (opus|sonnet|haiku))?(?: (?:brain|model|ai|one))?$/, m => d.model('claude ' + (m[1] || 'opus'))],
    [/^(?:use|switch to|change to) (?:the )?(.+?) (?:model|brain)$/, m => d.model(m[1])],
    [/^(?:which|what) (?:brain|model|ai)(?: model)? (?:are you using|is this|do you use|are you)$/, () => d.model()],
    [/^(?:open|launch|start|go to|run|bring up|pull up)(?: up)? (.+)$/, m => open(m[1])],
    [/^(?:switch to|focus(?: on)?|show me) (.+)$/, async m => { const w = win.findWindow(ALIAS[m[1]] || m[1]); if (!w) return null; d.ui('small'); await win.focus(w.h); return { say: 'Here it is.' }; }],
    [/^(?:close|quit|exit)(?: the| my)?(?: (.+?))?(?: app| window)?$/, m => onWin(m[1], h => win.show(h, 'close'), 'Closed.')],
    [/^minimi[sz]e(?: (.+))?$/, m => onWin(m[1], h => win.show(h, 'minimize'), 'Done.')],
    [/^maximi[sz]e(?: (.+))?$/, m => onWin(m[1], h => win.show(h, 'maximize'), 'Done.')],
    [/^(?:show (?:the |my )?desktop|minimi[sz]e everything)$/, async () => { d.ui('small'); await win.key('super+d'); return { say: 'Done.', quiet: true }; }],
    [/^(?:set |turn |put )?(?:the )?volume (?:up |down )?(?:to |at )?(.+)$/, async m => { if (/^(up|down)$/.test(m[1])) return null; const n = num(m[1]); if (n == null) return null; await win.volume(n); return { say: `Volume at ${n} percent.` }; }],
    [/^(?:turn (?:it |the volume |the sound )?up|(?:the )?volume up|louder|turn up the volume)$/, async () => { await win.key('volume_up', { repeat: 5 }); return { say: 'Louder.', quiet: true }; }],
    [/^(?:turn (?:it |the volume |the sound )?down|(?:the )?volume down|quieter|turn down the volume|lower)$/, async () => { await win.key('volume_down', { repeat: 5 }); return { say: 'Quieter.', quiet: true }; }],
    [/^(?:mute|unmute)(?: it| the sound| the computer)?$/, act('mute', 'Done.')],
    [/^(?:set |turn |put )?(?:the )?brightness (?:up |down )?(?:to |at )?(.+)$/, async m => { const n = num(m[1]); if (n == null) return null; const r = await win.brightness(n); return { say: r.ok ? `Brightness at ${n} percent.` : 'This screen doesn’t let me change its brightness.' }; }],
    [/^(?:pause|play|resume|play pause|pause (?:it|the video|the music|this)|play (?:it|the video|the music)|continue)$/, act('toggle', 'Done.')],
    [/^skip (?:the )?(?:intro|recap|opening|credits|previously)$/, act('intro', 'Skipping.')],
    [/^(?:next(?: one| song| track| video| episode)?|skip(?: this| song| this song)?)$/, act('next', 'Next one.')],
    [/^(?:previous|last|go back a)(?: one| song| track)$/, async () => { await win.key('media_prev'); return { say: 'Going back.', quiet: true }; }],
    [/^(?:make (?:it|the video|the player) )?(?:full ?screen|bigger)$|^exit full ?screen$/, act('fullscreen', 'Done.')],
    [/^(?:skip|jump|go) (?:ahead|forward)(?: \w+ seconds?)?$|^fast forward$/, act('fwd', 'Done.')], [/^(?:skip|jump|go) back(?: \w+ seconds?)$|^rewind$/, act('back', 'Done.')],
    [/^scroll (down|up)(?: (?:a bit|a little|more))?$/, async m => { win.wheel(m[1] === 'down' ? -5 : 5); return { say: '', quiet: true }; }],
    [/^(next|previous|new|close(?: this| the)?|reopen(?: the)?(?: last| closed)?) tab$/, async m => { await win.key({ n: m[1] === 'new' ? 'ctrl+t' : 'ctrl+Tab', p: 'ctrl+shift+Tab', c: 'ctrl+w', r: 'ctrl+shift+t' }[m[1][0]]); return { say: '', quiet: true }; }],
    [/^go back$/, async () => { await win.key('alt+Left'); return { say: '', quiet: true }; }],
    [/^(?:refresh|reload)(?: the page| this)?$/, async () => { await win.key('F5'); return { say: '', quiet: true }; }],
    [/^(copy|paste|undo|redo|save|select all)(?: that| it| this)?$/, async m => { await win.key({ copy: 'ctrl+c', paste: 'ctrl+v', undo: 'ctrl+z', redo: 'ctrl+y', save: 'ctrl+s', 'select all': 'ctrl+a' }[m[1]]); return { say: '', quiet: true }; }],
    [/^press (.+)$/, async m => { try { await win.key(m[1].replace(/ (?:and|plus) /g, '+').replace(/^(?:the )?(.+?)(?: key| button)?$/, '$1').replace(/\b(up|down|left|right) arrow\b/, '$1')); } catch { return null; } return { say: '', quiet: true }; }],
    [/^(?:type|write)(?: in| out)? (.+)$/, async (m, raw) => { if (d.smart() && /\b(email|essay|letter|message|story|poem|code|about)\b/.test(m[1])) return null; await win.type(raw.replace(/^.*?\b(?:type|write)(?: in| out)?[:,]?\s+/i, '').replace(/\.$/, '')); return { say: '', quiet: true }; }],
    [/^(double |right )?click(?: here| there| it| that)?$/, async m => { await win.click({ button: m[1] === 'right ' ? 'right' : 'left', count: m[1] === 'double ' ? 2 : 1 }); return { say: '', quiet: true }; }],
    [/^(?:search|google|look up)(?: google| the web| online)?(?: for)? (.+?)(?: on (google|youtube|amazon|netflix))?$/, m => { if (d.smart() && !m[2] && !/^(search google|google)/.test(m.input)) return null; const q = encodeURIComponent(m[1]); d.ui('small'); d.openUrl(({ youtube: 'https://www.youtube.com/results?search_query=', amazon: 'https://www.amazon.com/s?k=', netflix: 'https://www.netflix.com/search?q=', google: 0 }[m[2]] || 'https://www.google.com/search?q=') + q); return { say: `Here’s ${m[1]}.` }; }],
    [/^(?:play|put on|find|watch) (.+?)(?: on (youtube|netflix|spotify))?$/, m => { if (d.smart()) return null; const q = encodeURIComponent(m[1]); d.ui('small'); d.openUrl(({ netflix: 'https://www.netflix.com/search?q=', spotify: 'https://open.spotify.com/search/' }[m[2]] || 'https://www.youtube.com/results?search_query=') + q); return { say: `Here’s what I found for ${m[1]}.` }; }],
    [/^(?:take a |take )?screenshot$/, async () => ({ say: `Saved to your ${await d.screenshot()} folder.` })],
    [/^lock (?:the |my )?(?:computer|laptop|pc|screen)$/, () => { win.lockScreen(); return { say: 'Locked.' }; }],
    [/^(?:what's the time|what time is it|what is the time|tell me the time|time)$/, () => ({ say: `It’s ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` })],
    [/^(?:what's (?:the date|today's date|today)|what (?:day|date) is it(?: today)?|what is (?:the date|today's date))$/, () => ({ say: `It’s ${new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}.` })],
    [/^(?:set |start )?(?:a |an )?timer (?:for )?(.+?) (second|sec|minute|min|hour)s?$|^(?:set |start )?(?:a |an )?(.+?) (second|minute|hour)s? timer$/, m => { const n = num(m[1] || m[3]); if (!n) return null; const ms = n * UNIT[m[2] || m[4]]; d.timer(ms, `Your ${ago(ms)} timer is done.`); return { say: `Timer set for ${ago(ms)}.` }; }],
    [/^remind me (?:in (.+?) (second|minute|hour)s? to (.+)|to (.+) in (.+?) (second|minute|hour)s?)$/, m => { const n = num(m[1] || m[5]), what = m[3] || m[4]; if (!n) return null; const ms = n * UNIT[m[2] || m[6]]; d.timer(ms, `Reminder: ${what}.`); return { say: `I’ll remind you in ${ago(ms)}.` }; }],
    [/^when i say (.+?),? (?:then |you |i want you to )?((?:open|launch|start|go to|play|pause|turn|set|mute|close|search|type|press|take|show|lock|do|put|make|say|find|scroll|skip|minimi).*)$/, m => { memory.phrase(m[1], m[2]); return { say: `Got it. When you say ${m[1]}, I’ll ${m[2]}.` }; }],
    [/^forget (?:the phrase|the command) (.+)$/, m => ({ say: memory.phrase(m[1], null) ? 'Forgotten.' : 'I don’t know that one.' })],
    [/^remember(?: that)? (.+)$/, (m, raw) => { memory.remember(raw.replace(/^.*?\bremember(?: that)?[:,]?\s+/i, '')); return { say: 'I’ll remember that.' }; }],
    [/^(?:turn |switch )?(?:the )?(?:hands?|hand control|camera)(?: control)? (on|off)$|^(?:turn|switch) (on|off) (?:the )?(?:hands?|hand control|camera)$/, m => { const on = (m[1] || m[2]) === 'on'; d.hands(on); return { say: on ? 'Hand control is on.' : 'Hand control is off.' }; }],
    [/^(?:hide|hide yourself|go away|minimi[sz]e yourself|go small)$/, () => { d.ui('small'); return { say: '', quiet: true }; }],
    [/^(?:show yourself|come back|come here|open yourself|full view|wake up)$/, () => { d.ui('big'); return { say: 'At your service.' }; }],
    [/^(?:go to sleep|stop listening|goodbye|good night)$/, () => { d.listen(false); return { say: 'I’ll stop listening. Click me or press Control Alt J when you need me.' }; }],
    [/^(?:what can you do|help|what can i say)$/, () => ({ say: d.smart() ? 'I can open and control anything on this computer, search the web, remember things, and learn how you like them done. Just tell me what you need.' : 'I can open apps and sites, control sound and videos, windows and tabs, type, search, set timers, and learn your own phrases. Add a Claude key in settings and I can do almost anything else.' })],
    [/^(?:hello|hi|hey|good (?:morning|evening|afternoon))(?: there)?$/, () => d.smart() ? null : { say: 'Hello. What do you need?' }],
    [/^(?:thank you|thanks|thank you very much|good job|well done|nice)$/, () => ({ say: 'My pleasure.' })],
  ];
  async function one(t, raw) { for (const [re, f] of R) { const m = re.exec(t); if (m) { if (/^(type|write|press|scroll|copy|paste|undo|redo|save|select|refresh|reload|go back|new tab|next tab|previous tab|close tab|reopen|click|double click|right click)\b/.test(t)) await d.front?.(); const r = await f(m, raw); if (r) return r; } } return null; }
  // Could this be done here? (Checks without doing it.) Used before splitting "open Spotify and turn it up".
  const fits = t => R.some(([re]) => re.test(t));
  return async function run(raw, depth = 0) {
    const t = tidy(raw); if (!t) return null;
    const ph = memory.data.phrases[t]; if (ph && depth < 3) { const r = await run(ph, depth + 1); return r || { again: ph }; }
    const learnish = /^(when i say|remember|remind me|type|write)\b/.test(t);
    const whole = await one(t, raw.trim()); if (whole) return whole;
    const parts = learnish ? [] : t.split(/\s*(?:,\s*(?:and )?(?:then )?|\band then\b|\bthen\b|\band\b)\s*/).filter(Boolean);
    if (parts.length < 2 || !parts.every(fits)) return null;
    const says = []; for (const p of parts) { const r = await one(p, p); if (!r) return { again: d.smart() ? raw : parts.slice(parts.indexOf(p)).join(" and "), did: says }; if (r.say && !r.quiet) says.push(r.say); await new Promise(r => setTimeout(r, 250)); }
    return { say: says.join(' ') || 'Done.' };
  };
}
