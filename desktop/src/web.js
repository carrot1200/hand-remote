// Looking things up without any account: a web search, or the text of a page.
import dns from 'node:dns/promises'; import net from 'node:net';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const inside = ip => /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^(::1?$|f[cd]|fe80|::ffff:)/i.test(ip);
// Only the public internet: never this computer or things on the home network.
async function safe(u) { const x = new URL(u); if (!/^https?:$/.test(x.protocol) || x.username) throw new Error('Only normal web pages'); const h = x.hostname.replace(/^\[|\]$/g, ''), L = net.isIP(h) ? [{ address: h }] : await dns.lookup(h, { all: true }); if (!L.length || L.some(a => inside(a.address))) throw new Error('That address isn’t on the public internet'); return x; }
async function get(u, stop) { for (let i = 0; i < 5; i++) { const x = await safe(u), sig = AbortSignal.any([AbortSignal.timeout(12000), ...(stop ? [stop] : [])]), r = await fetch(x, { redirect: 'manual', signal: sig, headers: { 'user-agent': UA, 'accept-language': 'en' } }); const to = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (to) { u = new URL(to, x).href; continue; } if (!r.ok) throw new Error(`The page answered ${r.status}`); if (!/text|json|xml/.test(r.headers.get('content-type') || 'text')) throw new Error('That isn’t a page of text'); return (await r.text()).slice(0, 3e6); } throw new Error('Too many redirects'); }
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }, un = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e] ?? m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
export const textOf = h => un(h.replace(/<(script|style|noscript|svg|nav|footer|head)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\r\f\v]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
export function results(h) { const out = []; for (const m of h.matchAll(/<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]*class="result__a"|$)/g)) { let u = un(m[1]); try { const x = new URL(u, 'https://duckduckgo.com'); u = x.searchParams.get('uddg') || x.href; } catch {} if (/duckduckgo\.com\/y\.js/.test(u)) continue; const s = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/.exec(m[3]); out.push({ title: textOf(m[2]), url: u, text: s ? textOf(s[1]) : '' }); } return out; }
export const search = async (q, stop) => results(await get('https://html.duckduckgo.com/html/?q=' + encodeURIComponent(q), stop));
// The part of a page worth reading: its main part if it has one, without menus (long runs of short lines).
export function article(h) {
  let t = ''; for (const tag of ['article', 'main', '']) { const i = tag ? h.search(new RegExp(`<${tag}\\b`, 'i')) : 0, j = tag ? h.toLowerCase().lastIndexOf(`</${tag}>`) : h.length; if (i >= 0 && j > i) t = textOf(h.slice(i, j).replace(/<(header|aside|form|button|select)\b[\s\S]*?<\/\1>/gi, ' ')); if (t.length > 700) break; }
  if (t.length < 200) t = textOf(h); const L = t.split('\n'), out = [];
  for (let i = 0; i < L.length;) { let j = i; while (j < L.length && L[j].length < 32 && !/\d|[.!?:]$/.test(L[j])) j++; if (j - i < 6) out.push(...L.slice(i, Math.max(j, i + 1))); i = Math.max(j, i + 1); } return out.join('\n');
}
export const read = async (url, stop, n = 6000) => article(await get(/^https?:/i.test(url) ? url : 'https://' + url, stop)).slice(0, n);
export async function look({ search: q, url }, stop) {
  if (url) return await read(url, stop) || 'The page has no readable text';
  const L = (await search(q, stop)).slice(0, 6); if (!L.length) throw new Error('The search gave nothing back. Open the search in the browser for them instead.');
  return L.map(r => `${r.title}\n${r.url}\n${r.text}`).join('\n\n');
}
