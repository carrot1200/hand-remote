// Settings, the Claude key (locked with Windows' own encryption) and what was spent this month.
import fs from 'node:fs'; import path from 'node:path';
import { DEFAULTS as HANDS } from '../ui/hands/shared.js';
const DEF = { name: 'Jarvis', callMe: '', voice: 9, speed: 1.05, speak: true, listen: true, mic: '', micName: '', camera: '', cameraName: '', handsOn: true, locked: false, map: HANDS.map, step: 10, hold: 350, swipe: 18, model: '', study: true, offered: '', effort: 'low', limit: 10, improve: true, orb: true, boot: false, ready: false, spent: { month: '', usd: 0, review: 0 } };
const CHECK = { voice: v => Number.isInteger(v) && v >= 0 && v < 10, speed: v => v >= .7 && v <= 1.5, step: v => v >= 1 && v <= 120, hold: v => v >= 200 && v <= 1500, limit: v => v >= 0 && v <= 10000, model: v => v === '' || /^claude-[\w-]+$/.test(v) || /^local:[\w.\/:-]{1,120}$/.test(v), name: v => /^[\p{L}][\p{L} '-]{1,19}$/u.test(v), callMe: v => v.length <= 30, effort: v => ['low', 'medium', 'high'].includes(v) };
export async function makeStore(dir, safe) {
  const file = path.join(dir, 'settings.json'), kf = path.join(dir, 'key.bin'); let S = structuredClone(DEF), key = '';
  try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); S = { ...S, ...o, map: { ...S.map, ...o.map } }; } catch {}
  try { key = (await safe.decryptStringAsync(fs.readFileSync(kf))).result; } catch {}
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(S, null, 1)); fs.renameSync(file + '.tmp', file); }, month = () => new Date().toISOString().slice(0, 7);
  const roll = () => { if (S.spent.month !== month()) S.spent = { month: month(), usd: 0, review: 0 }; return S.spent; };
  return {
    get S() { return S; },
    set(p) { for (const k in p) { if (!(k in DEF) || k === 'spent') continue; const v = p[k]; if (typeof v !== typeof DEF[k] || CHECK[k] && !CHECK[k](v)) continue; S[k] = k === 'map' ? { ...S.map, ...v } : v; } save(); return S; },
    key: () => key, async setKey(k) { k = String(k || '').trim(); if (!k) { key = ''; fs.rmSync(kf, { force: true }); return true; } if (!await safe.isAsyncEncryptionAvailable()) return false; fs.writeFileSync(kf, await safe.encryptStringAsync(k)); key = k; return true; },
    spent: { get: () => roll().usd, review: () => roll().review, add(c, r) { roll().usd += c; if (r) S.spent.review += c; save(); } },
  };
}
