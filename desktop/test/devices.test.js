import test from 'node:test'; import assert from 'node:assert/strict'; import { camOrder, camWhy, clean, makePlugs, micChoice } from '../ui/devices.js';
const D = L => L.map(l => ({ deviceId: l, label: l })), ids = L => L.map(d => d.deviceId);
test('looks at cameras in the right order', () => {
  const L = D(['Integrated Webcam (0bda:5634)', 'Integrated IR Camera', 'OBS Virtual Camera', 'Iriun Webcam', 'Camo']);
  assert.deepEqual(ids(camOrder(L)), ['Iriun Webcam', 'Camo', 'Integrated Webcam (0bda:5634)', 'OBS Virtual Camera']); assert.equal(camOrder(L, 'Camo')[0].label, 'Camo'); assert.equal(camOrder(L, 'an old id', 'Integrated Webcam')[0].deviceId, 'Integrated Webcam (0bda:5634)'); assert.equal(camOrder(L, 'Integrated IR Camera')[0].label, 'Integrated IR Camera');
  assert.match(camWhy({ name: 'NotReadableError', failed: [{ name: 'Iriun Webcam' }, { name: 'Camo' }] }), /“Iriun Webcam” and “Camo” give no picture/); assert.match(camWhy({ name: 'NotReadableError', failed: [{ name: 'Integrated Webcam' }] }), /busy/);
});
test('uses the right microphone, and the one you plug in', () => {
  const mic = (d, L) => [{ deviceId: 'default', label: `Default - ${d}` }, { deviceId: 'communications', label: `Communications - ${d}` }, ...D(L)], both = ['Microphone Array (Realtek)', 'Microphone (Camo)', 'Microphone (USB Mic) (046d:0ab7)'];
  assert.equal(micChoice(mic(both[0], both)).label, both[0]); assert.equal(micChoice(mic(both[1], both)).label, both[0]); assert.equal(micChoice(mic(both[0], both), '', both[2]).label, both[2]); assert.equal(micChoice(mic(both[0], both), both[2]).label, both[2]); assert.equal(micChoice(mic(both[0], both), 'old id', '', 'Microphone (USB Mic)').label, both[2]); assert.equal(micChoice(mic(both[0], both.slice(0, 2)), both[2], '', both[2]).label, both[0]); assert.equal(micChoice(mic(both[1], [both[1]])).label, both[1]); assert.equal(micChoice([]), null);
  let t = 0; const p = makePlugs(() => t), two = D(both.slice(0, 2)), three = D(both); assert.equal(p(two), ''); assert.equal(p(three), both[2]); t = 1000; assert.equal(p(two), ''); t = 2500; assert.equal(p(three), '', 'a headset that blinks while it changes mode is not a new one'); t = 5000; p(two); t = 20000; assert.equal(p(three), both[2], 'plugged in again'); assert.equal(p([...three, ...D(['Iriun Webcam Audio'])]), '');
  assert.equal(clean('Default - Microphone (USB) (046d:0ab7)'), 'Microphone (USB)');
});
