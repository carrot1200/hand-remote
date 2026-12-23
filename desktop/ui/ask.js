// The card that asks before anything risky.
export function askCard(el, { question, detail }) {
  el.replaceChildren(); const h = document.createElement('h2'); h.textContent = question; el.append(h);
  if (detail) { const p = document.createElement('pre'); p.textContent = detail; el.append(p); }
  const row = document.createElement('div'); row.className = 'row'; const done = y => { el.hidden = true; hr.send('answer', y); };
  for (const [t, y] of [['Yes, do it', true], ['No', false]]) { const b = document.createElement('button'); b.textContent = t; b.className = y ? 'yes' : ''; b.onclick = () => done(y); row.append(b); }
  const n = document.createElement('p'); n.textContent = 'You can also say yes or no, or show 👍 or 👎.'; el.append(row, n); el.hidden = false;
}
