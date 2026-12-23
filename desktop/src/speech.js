// Turns the brain's streamed text into sentences for the voice, cleaned up so they sound right.
export const speakable = t => t.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/https?:\/\/(www\.)?([\w.-]+)\S*/g, '$2').replace(/[*_#`>|~]+/g, '').replace(/(\d)\s?%/g, '$1 percent').replace(/&/g, ' and ').replace(/°\s?([CF])\b/g, (_, u) => ` degrees ${u === 'C' ? 'Celsius' : 'Fahrenheit'}`).replace(/°/g, ' degrees').replace(/\p{Extended_Pictographic}|\u200d|\ufe0f/gu, '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').replace(/ ([.,!?;:])/g, '$1').trim();
export function sentences(emit) {
  let b = '';
  const say = t => { const s = speakable(t); if (/[\p{L}\p{N}]/u.test(s)) emit(s); };
  function cut(all) {
    const end = /[.!?…]["')\]]?(?=\s)|\n/g; let from = 0, m;
    while ((m = end.exec(b))) { const i = m.index + m[0].length; if (/\b(?:Mr|Mrs|Ms|Dr|St|vs|No|e\.g|i\.e)\.$/.test(b.slice(from, i))) continue; say(b.slice(from, i)); from = i; }
    b = b.slice(from); if (all) { say(b); b = ''; }
  }
  return { add(t) { b += t; cut(false); }, end() { cut(true); }, clear() { b = ''; } };
}
