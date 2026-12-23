// Finds a camera that really gives a picture, and the microphone you're most likely talking into.
const PHONE = /camo|iriun|epoccam|droidcam|ivcam|iphone|phone/i, LAST = /obs|virtual|snap camera|ndi|manycam|xsplit|unity/i, NEVER = /infrared|\bir\b|windows hello/i;
const FAKE = /camo|iriun|epoccam|droidcam|ivcam|virtual|vb-?audio|cable|voicemeeter|voicemod|stereo mix|mixagem|what u hear|steam streaming|obs|ndi/i;
const sleep = ms => new Promise(r => setTimeout(r, ms)), md = () => navigator.mediaDevices;
export const clean = s => String(s || '').replace(/^(Default|Communications|Padrão|Comunicações) - /i, '').replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '').trim();
// Your choice first, then phone cameras, then the laptop's, then the virtual ones of other programs.
export function camOrder(L, want = '', name = '') { const mine = L.find(d => want && d.deviceId === want) || L.find(d => name && clean(d.label) === clean(name)), rank = d => d === mine ? 0 : PHONE.test(d.label) ? 1 : LAST.test(d.label) ? 3 : 2; return L.filter(d => d === mine || !NEVER.test(d.label)).map((d, i) => [d, rank(d), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]); }
// Your choice, else the one just plugged in, else what Windows uses. The silent ones phone camera apps bring along are only used if there's nothing else.
export function micChoice(L, want = '', fresh = '', name = '') {
  const real = L.filter(d => !['default', 'communications'].includes(d.deviceId)), mine = real.find(d => want && d.deviceId === want) || real.find(d => want && name && clean(d.label) === clean(name)) || real.find(d => fresh && d.deviceId === fresh); if (mine) return mine;
  const main = L.find(d => d.deviceId === 'default'), is = main && real.find(d => clean(d.label) === clean(main.label)); if (main && !FAKE.test(main.label)) return is || main; return real.find(d => !FAKE.test(d.label)) || is || main || real[0] || null;
}
// Watches which microphones come and go. → the id of one that was really just plugged in, or ''
export function makePlugs(now = () => Date.now()) { let known = null; const gone = new Map(); return L => { const ids = L.filter(d => !['default', 'communications'].includes(d.deviceId)).map(d => d.deviceId); if (!known) { known = new Set(ids); return ''; } for (const id of known) if (!ids.includes(id) && !gone.has(id)) gone.set(id, now()); let fresh = ''; for (const d of L) if (ids.includes(d.deviceId)) { const back = gone.has(d.deviceId) && now() - gone.get(d.deviceId) > 4000; if ((!known.has(d.deviceId) || back) && !FAKE.test(d.label)) fresh = d.deviceId; known.add(d.deviceId); gone.delete(d.deviceId); } return fresh; }; }
export const list = async kind => (await md().enumerateDevices()).filter(d => d.kind === kind && d.deviceId);
async function get(video) { let late = false; const p = md().getUserMedia({ video }); p.then(s => { if (late) s.getTracks().forEach(t => t.stop()); }, () => {}); return Promise.race([p, sleep(9000).then(() => { late = true; throw Object.assign(new Error('It took too long'), { name: 'TimeoutError' }); })]); }
// Does the picture move? Real cameras always do a little. A phone app that isn't connected shows one still picture, or black.
export async function moving(stream, ms = 2500) {
  const track = stream.getVideoTracks()[0].clone(), rd = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }).readable.getReader(), c = new OffscreenCanvas(48, 36), x = c.getContext('2d', { willReadFrequently: true }), end = performance.now() + ms; let first = null, n = 0;
  try { while (performance.now() < end) { const r = await Promise.race([rd.read(), sleep(end - performance.now()).then(() => null)]); if (!r || r.done) break; x.drawImage(r.value, 0, 0, 48, 36); r.value.close(); n++; const d = x.getImageData(0, 0, 48, 36).data; if (!first) { first = d; continue; } let diff = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i + 1] - first[i + 1]) > 1) diff++; if (diff > 20) return 'live'; } } catch {} finally { rd.cancel().catch(() => {}); track.stop(); }
  return n ? 'still' : 'nothing';
}
const SIZES = [{}, { width: { ideal: 1280 }, height: { ideal: 720 } }, { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }];
export async function openOne(d, alive = () => true) {
  let err = null; for (const [i, size] of SIZES.entries()) { if (!alive()) return null; if (i) await sleep(350); let s = null; try { s = await get({ deviceId: { exact: d.deviceId }, ...size }); const how = await moving(s); if (how !== 'nothing') return { stream: s, name: clean(d.label), id: d.deviceId, how }; s.getTracks().forEach(t => t.stop()); err = Object.assign(new Error('No picture'), { name: 'NoPicture' }); } catch (e) { s?.getTracks().forEach(t => t.stop()); err = e; if (e.name === 'NotAllowedError') throw e; if (/NotFound|Timeout/.test(e.name)) break; } }
  throw err;
}
export const isPhone = n => PHONE.test(n);
// → { stream, name, id, how: live|still, best: is it the one we want most, failed: [names] }, or throws with every reason
export async function openCamera(want, name, alive = () => true) {
  const L = camOrder(await list('videoinput'), want, name), failed = []; let still = null; if (!L.length) throw Object.assign(new Error('No camera'), { name: 'NotFoundError', failed });
  for (const [i, d] of L.entries()) {
    if (!alive()) { still?.stream.getTracks().forEach(t => t.stop()); return null; }
    try { const r = await openOne(d, alive); if (!r) continue; r.best = !i; r.failed = failed; if (r.how === 'live') { still?.stream.getTracks().forEach(t => t.stop()); if (still) r.waiting = still.name; return r; } if (still) r.stream.getTracks().forEach(t => t.stop()); else still = r; } catch (e) { if (e.name === 'NotAllowedError') throw e; console.warn('camera', clean(d.label), e.name, e.message); failed.push({ name: clean(d.label), why: e.name }); }
  }
  if (still) return still; throw Object.assign(new Error('No camera works'), { name: 'NotReadableError', failed });
}
// What to tell the person.
export function camWhy(e) {
  if (e.name === 'NotFoundError') return 'No camera found. Using your phone? Open its camera app on the laptop and on the phone.'; if (e.name === 'NotAllowedError') return 'Windows is blocking the camera. Turn it on in Settings, Privacy, Camera, and let desktop apps use it.';
  const F = e.failed || [], phone = F.filter(f => isPhone(f.name)).map(f => f.name); if (phone.length) return `${phone.map(n => `“${n}”`).join(' and ')} ${phone.length > 1 ? 'give' : 'gives'} no picture yet. Open ${phone.length > 1 ? 'one of them' : 'it'} on the laptop and on your phone. It starts here by itself.`;
  return F.length ? `“${F[0].name}” is busy. Close other apps that use it. I keep trying.` : 'The camera didn’t start. I keep trying.';
}
