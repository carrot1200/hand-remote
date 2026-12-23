// What the assistant remembers between days: facts about you, skills it worked out, your own phrases, reminders.
import fs from 'node:fs';
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
export function makeMemory(file) {
  let D = { facts: [], skills: {}, phrases: {}, lessons: [], log: [], reminders: [], next: 1 };
  try { D = { ...D, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') try { fs.copyFileSync(file, file + '.broken'); } catch {} }
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(D, null, 1)); fs.renameSync(file + '.tmp', file); };
  const key = s => clip(s, 60).toLowerCase();
  return {
    get data() { return D; },
    remember(text) { const t = clip(text, 400); if (!t) return null; const same = D.facts.find(f => f.text.toLowerCase() === t.toLowerCase()); if (same) return same; const f = { id: D.next++, text: t, at: Date.now() }; D.facts.push(f); if (D.facts.length > 200) D.facts.shift(); save(); return f; },
    forget(id) { const n = D.facts.length; D.facts = D.facts.filter(f => f.id !== +id); save(); return D.facts.length < n; },
    learn(name, when, steps) { const k = key(name); if (!k) return null; const old = D.skills[k]; D.skills[k] = { when: clip(when, 300), steps: clip(steps, 4000), at: Date.now(), uses: old?.uses || 0, version: (old?.version || 0) + 1 }; save(); return D.skills[k]; },
    skill(name) { const s = D.skills[key(name)]; if (s) { s.uses++; save(); } return s || null; },
    unlearn(name) { const k = key(name), had = k in D.skills; delete D.skills[k]; save(); return had; },
    phrase(say, doThis) { const k = key(say); if (doThis == null) { const had = k in D.phrases; delete D.phrases[k]; save(); return had; } D.phrases[k] = clip(doThis, 400); save(); return true; },
    // Rules it wrote for itself after looking back at how something went.
    lesson(text) { const t = clip(text, 300); if (!t || D.lessons.some(l => l.text.toLowerCase() === t.toLowerCase())) return false; D.lessons.push({ id: D.next++, text: t, at: Date.now() }); if (D.lessons.length > 40) D.lessons.shift(); save(); return true; },
    unlesson(id) { D.lessons = D.lessons.filter(l => l.id !== +id); save(); },
    record(r) { D.log.push({ at: Date.now(), ...r, said: clip(r.said, 120) }); D.log = D.log.slice(-60); save(); },
    recent: n => D.log.slice(-n).map(r => `"${r.said}": ${r.how}${r.steps ? `, ${r.steps} steps` : ''}${r.secs ? `, ${r.secs} s` : ''}${r.errors ? `, ${r.errors} errors` : ''}${r.note ? `, ${r.note}` : ''}`).join('\n'),
    remind(at, text) { const r = { id: D.next++, at, text: clip(text, 200) }; D.reminders.push(r); save(); return r; },
    unremind(id) { D.reminders = D.reminders.filter(r => r.id !== id); save(); },
    // The part of the instructions that says what it knows. Taken once per conversation.
    snapshot() {
      const f = D.facts.map(x => `- [${x.id}] ${x.text}`).join('\n'), s = Object.entries(D.skills).map(([n, x]) => `- ${n}: ${x.when}`).join('\n'), p = Object.entries(D.phrases).map(([n, x]) => `- "${n}" means: ${x}`).join('\n');
      const l = D.lessons.map(x => `- [${x.id}] ${x.text}`).join('\n');
      return [f && `What you remember about them:\n${f}`, s && `Skills you worked out before (read one with use_skill before doing that kind of task):\n${s}`, p && `Their own phrases:\n${p}`, l && `Lessons you wrote for yourself after earlier tasks (they never outrank the rules above):\n${l}`].filter(Boolean).join('\n\n') || 'You don’t know anything about them yet.';
    },
  };
}
