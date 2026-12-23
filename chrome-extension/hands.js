// From the hand tracker's landmarks to moves: the pointer, signs and flicks. Used by the extension and the desktop app.
import { makeDetector } from './detector.js';
import { pose, makePointer } from './poses.js';

// settings(): current settings. fire(id): a sign or flick happened. hold(name, progress): what the hand is doing.
// pointer(p): the pointer moved, was left, or was pressed. repeat: actions that repeat while a sign is held.
export function makeHands({ settings, fire, hold, pointer, repeat }) {
  const det = makeDetector({ settings, fire, hold, repeat }), ptr = makePointer();
  let pend = { dx: 0, dy: 0 }, sentAt = 0, busy = false;
  function send(t, r) {
    pend.dx += r.dx; pend.dy += r.dy;
    if (r.click || r.release || r.rest || t - sentAt >= 15) { sentAt = t; pointer({ ...r, ...pend }); pend = { dx: 0, dy: 0 }; }
    busy = true;
  }
  return {
    ptr,
    // One frame. lm: 21 landmarks or nothing; ar: picture width / height; g: the built-in recogniser's [name, score].
    frame(t, lm, ar, g, hand) {
      const S = settings();
      if (!lm) { const r = ptr.lost(t); if (r) send(t, r); return det.lost(t); }
      const ps = pose(lm, ar, g, hand); let name = ps.name || 'None';
      const on = !S.locked && Object.values(S.map).includes('pointer');
      if (!on) { if (ptr.pinched) send(t, ptr.stop()); } else {
        const r = ptr.step(t, ps, S.map[name] === 'pointer');
        if (r) send(t, r);
        if (r && !r.rest) return;
        if (t - ptr.usedAt < 300) return; // the fingers are still changing shape
        // Opening your fingers after a pinch isn't the open hand sign.
        if (name === 'Open_Palm' && t - ptr.pressAt < 1500) name = 'None';
      }
      if (busy) { busy = false; det.reset(t); }
      det.step(t, name, { x: ps.palm.x, y: ps.palm.y, s: ps.size });
    },
    stop() { if (ptr.pinched) pointer({ ...ptr.stop() }); else ptr.stop(); det.reset(); },
  };
}
