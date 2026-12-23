// Turns the brain's streamed text into sentences for the voice, cleaned up so they sound right.
export const speakable = t => t.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/(www\.)?([\w.-]+)\S*/g, '$2').replace(/[*_#`>|~]+/g, '').replace(/(\d)\s?%/g, '$1 percent').replace(/&/g, ' and ').replace(/°\s?([CF])\b/g, (_, u) => ` degrees ${u === 'C' ? 'Celsius' : 'Fahrenheit'}`).replace(/°/g, ' degrees').replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').replace(/ ([.,!?;:])/g, '$1').trim();
// Where a {…} that starts at i ends, or -1 if it isn't finished.
export function closes(t, i) { let d = 0, q = false; for (let k = i; k < t.length; k++) { const c = t[k]; if (q) { if (c === '\\') k++; else if (c === '"') q = false; } else if (c === '"') q = true; else if (c === '{') d++; else if (c === '}' && !--d) return k + 1; } return -1; }
// Code and commands some models write in their answer are not for the ears. → [text to say, where something unfinished starts]
function noCode(t) {
  let o = '', i = 0; for (;;) {
    const m = /```|<(tool_call|think|function)[^>]*>|<\|[^|]*\|>|\{\s*"|\[\s*\{\s*"/.exec(t.slice(i)); if (!m) return [o + t.slice(i), -1]; const a = i + m.index; o += t.slice(i, a); let e;
    if (m[0] === '```') { e = t.indexOf('```', a + 3); if (e >= 0) e += 3; } else if (m[1]) { e = t.indexOf(`</${m[1]}>`, a); if (e >= 0) e += m[1].length + 3; } else if (m[0][1] === '|') e = a + m[0].length; else { e = closes(t, t.indexOf('{', a)); if (e >= 0 && m[0][0] === '[' && t[e] === ']') e++; }
    if (e < 0) return [o, a, t.slice(a)]; o += ' '; i = e;
  }
}
// Which language a sentence is in, so it isn't read out with English sounds.
const WORDS = Object.fromEntries(Object.entries({ en: "the is are and you your to it of in on that this for with have has i i'm i'll it's was not what all my can", pt: 'o os um uma você voce não nao é está estou que para com seu sua isso mais em eu do da dos das aqui pode foi abrindo pronto obrigado olá tudo', es: 'el los las una usted no es está estoy que para con tu su eso más en yo del aquí puede fue abriendo listo gracias hola y todo', fr: "le les un une vous ne pas est suis que pour avec votre ce cela plus dans je du des ici peut voici merci bonjour et c'est" }).map(([k, w]) => [k, new Set(w.split(' '))]));
let lastTongue = 'en';
export function tongue(t) {
  const w = t.toLowerCase().normalize('NFC').replace(/’/g, "'").split(/[^\p{L}']+/u), n = Object.entries(WORDS).map(([k, S]) => [k, w.filter(x => S.has(x)).length + (k === 'pt' && /[ãõ]/i.test(t) || k === 'es' && /[ñ¿¡]/i.test(t) || k === 'fr' && /[èêœ]/i.test(t) ? 2 : 0)]).sort((x, y) => y[1] - x[1]);
  return n[0][1] > n[1][1] ? lastTongue = n[0][0] : lastTongue;
}
export function sentences(emit) {
  let b = '', past = [];
  // The same sentence again and again (small models do that sometimes) is said once.
  const one = t => { const s = speakable(t), k = s.toLowerCase(); if (!/[\p{L}\p{N}]/u.test(s) || past.includes(k)) return; past = [...past, k].slice(-6); emit(s); };
  const say = t => { while (t.length > 260) { const c = t.slice(0, 240), i = Math.max(c.lastIndexOf(', '), c.lastIndexOf('; '), c.lastIndexOf(': ')), j = i > 80 ? i + 1 : c.lastIndexOf(' ') > 80 ? c.lastIndexOf(' ') : 240; one(t.slice(0, j)); t = t.slice(j); } one(t); };
  function cut(all) {
    const [clean, , open = ''] = noCode(b); b = clean; const end = /[.!?…]["')\]]?(?=\s)|\n/g; let from = 0, m;
    while ((m = end.exec(b))) { const i = m.index + m[0].length; if (/\b(?:Mr|Mrs|Ms|Dr|St|vs|No|e\.g|i\.e)\.$/.test(b.slice(from, i))) continue; say(b.slice(from, i)); from = i; }
    b = b.slice(from); if (all) { say(b); b = ''; past = []; } else b += open;
  }
  return { add(t) { b += t; cut(false); }, end() { cut(true); }, clear() { b = ''; past = []; } };
}
