import { makeCore } from './core.js'; import { askCard } from './ask.js';
const $ = id => document.getElementById(id), core = makeCore($('orb'), { points: 1500, detail: false }); let S = {}, capT = null, toastT = null, ringT = null;
// The ring glides between camera frames so it looks smooth.
let goal = null, at = null, raf = 0; function glide() { raf = 0; if (!goal) return; at ||= { ...goal }; at.x += (goal.x - at.x) * .55; at.y += (goal.y - at.y) * .55; $('ring').style.transform = `translate(${at.x * innerWidth}px,${at.y * innerHeight}px)`; if (Math.hypot((goal.x - at.x) * innerWidth, (goal.y - at.y) * innerHeight) > .3) raf = requestAnimationFrame(glide); }
const ring = on => $('ring').classList.toggle('on', on);
function cap(small, text, keep) { clearTimeout(capT); const c = $('cap'); c.replaceChildren(); if (small) { const s = document.createElement('small'); s.textContent = small; c.append(s); } c.append(text); c.classList.add('on'); show(); if (!keep) capT = setTimeout(() => { c.classList.remove('on'); show(); }, 5000); }
function toast(t, ms = 1400, prog) { clearTimeout(toastT); const e = $('toast'); e.textContent = t; if (prog != null) { const i = document.createElement('i'); i.style.width = prog * 100 + '%'; e.append(i); } e.classList.add('on'); toastT = setTimeout(() => e.classList.remove('on'), ms); }
// The small core only shows while the big screen is closed, and rests out of sight when you hide it.
function show() { const busy = !['off', 'listening'].includes(S.mode), on = !S.big && (S.orb || busy || $('cap').classList.contains('on')); $('dock').classList.toggle('gone', !on); on ? core.go() : core.stop(); document.documentElement.dataset.mode = S.mode; }
const ON = {
  state(s) { S = s; core.mode(s.mode); if (!s.hands) ring(false); else if (goal) ring(true); show(); },
  ring(r) { goal = r; const e = $('ring'); e.classList.toggle('down', !!r.down); e.classList.toggle('rest', !!r.rest); ring(true); raf ||= requestAnimationFrame(glide); },
  tap({ x, y }) { document.elementFromPoint(x * innerWidth, y * innerHeight)?.closest('button')?.click(); },
  level(l) { core.level(S.mode === 'speaking' ? l.out : S.mode === 'hearing' || S.mode === 'awake' ? l.mic : l.out); },
  heard(h) { if (!h.ignored) cap('You', h.text, h.partial); }, speaking(d) { cap(S.name, d.text); }, step(d) { cap('Working', d.text, true); }, said(d) { if (S.mode !== 'speaking') cap(S.name, d.text); },
  hold(h) { if (h.name && h.name !== 'hand' && h.prog > .15 && !S.big) toast(h.text, 400, h.prog); }, toast(t) { toast(`${t.e || ''} ${t.text}`.trim(), t.long ? 8000 : 1400); },
  improved(L) { cap('Improved itself', L[0]); }, ask(q) { askCard($('ask'), q); }, asked() { $('ask').hidden = true; }, stopped() { cap('', 'Stopped'); },
};
$('ask').onmouseenter = () => hr.send('hover', true); $('ask').onmouseleave = () => hr.send('hover', false);
hr.on((c, d) => ON[c]?.(d));
