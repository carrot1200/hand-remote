// Decides what a heard sentence means for the assistant: is it talking to me, and what does it want?
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}%' ]+/gu, ' ').replace(/\s+/g, ' ').trim();
export function dist(a, b) {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(c[j - 1] + 1, p[j] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = c; }
  return p[b.length];
}
const STOP = /^(please )?(stop|stop it|stop that|stopper|stopped|cancel|cancel that|quiet|be quiet|shut up|enough|never ?mind|abort|wait stop|hold on)( please| now)?$/;
const HEY = new Set(['hey', 'hi', 'ok', 'okay', 'yo', 'hello', 'so', 'and', 'um', 'uh', 'oh', 'alright']);
const DANGLING = new Set(['and', 'the', 'to', 'a', 'an', 'my', 'open', 'then', 'for', 'of', 'in', 'on', 'with', 'or', 'but', 'called', 'play', 'search', 'type']);

export function makeListener({ name = () => 'Jarvis', followUp = 8000 } = {}) {
  let awakeUntil = 0, spoken = '', speakingUntil = 0, held = '', heldAt = 0;
  // A word that sounds like the name: speech recognition doesn't always spell names right.
  const isName = w => { const n = norm(name()); w = w.replace(/'s$/, ''); return w === n || n.length > 3 && w[0] === n[0] && dist(w, n) <= (n.length > 5 ? 2 : 1) || n === 'jarvis' && ['travis', 'charvis', 'garvis', 'jarvus', 'java\'s'].includes(w); };
  return {
    // What the assistant is saying, so its own voice isn't taken for yours.
    speaking(text, until) { spoken = norm(text); speakingUntil = until; },
    wake(now, ms = followUp) { awakeUntil = Math.max(awakeUntil, now + ms); },
    sleep() { awakeUntil = 0; held = ''; },
    awake: now => now < awakeUntil,
    named: text => norm(text).split(' ').slice(0, 4).some(isName),
    // → { stop } | { wake } | { cmd } | { more } (unfinished sentence) | null (not for me)
    hear(text, now, { answering = false, busy = false } = {}) {
      const words = norm(text).split(' ').filter(Boolean); if (!words.length) return null;
      let i = 0; while (i < 2 && HEY.has(words[i])) i++;
      let named = false, rest = words;
      if (isName(words[i] || '')) { named = true; rest = words.slice(i + 1); }
      else if (words.length > 1 && isName(words.at(-1))) { named = true; rest = words.slice(0, -1); }
      const say = rest.join(' '), talking = now < speakingUntil;
      if (STOP.test(say) && (named || busy || talking || now < awakeUntil || answering)) { held = ''; return { stop: true }; }
      if (!named && talking) { const S = new Set(spoken.split(' ')); const same = rest.filter(w => S.has(w)).length / rest.length; if (same > .5 || !answering) return null; }
      if (!named && !answering && now >= awakeUntil) return null;
      // Keep how it was written ("7:45", "John") but drop the name.
      let raw = String(text).trim(); if (named) { const P = raw.split(/\s+/); raw = (isName(norm(P[i] || '')) ? P.slice(i + 1) : isName(norm(P.at(-1))) ? P.slice(0, -1) : P).join(' ').replace(/^[,.!?\s]+|[,\s]+$/g, ''); }
      if (!say) { awakeUntil = now + followUp; return { wake: true }; }
      if (held && now - heldAt < 6000) raw = held + ' ' + raw; held = '';
      if (DANGLING.has(norm(raw).split(' ').at(-1)) && !/[.?!]$/.test(raw.replace(/\.$/, ''))) { held = raw.replace(/[.\s]+$/, ''); heldAt = now; awakeUntil = now + followUp; return { more: true, soFar: held }; }
      return { cmd: raw };
    },
    // The rest of an unfinished sentence never came: use what there is.
    flush(now) { if (held && now - heldAt > 2500) { const c = held; held = ''; return c; } return null; },
  };
}
export const yesNo = text => { const t = norm(text); return /^(yes|yeah|yep|yup|sure|ok|okay|go|go ahead|do it|approve|approved|confirm|confirmed|allow|allow it|please do|of course|affirmative)\b/.test(t) && !/\b(no|don't|not|wait|stop)\b/.test(t) ? true : /^(no|nope|nah|don't|do not|stop|cancel|deny|never ?mind|negative|wait|not)\b/.test(t) ? false : null; };
