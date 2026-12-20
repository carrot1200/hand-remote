// Hand shapes the built-in recogniser doesn't know, worked out from the finger joints,
// and the mouse pointer you move by pointing.
// Landmarks: 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; pinky 17-20 (knuckle, joint, joint, tip).

// lm: the 21 landmarks; ar: picture width / height. Returns the sign's name ('' if none of these),
// how far apart thumb and index tips are for a pinch (in hand sizes; a fist doesn't count),
// and the index tip, mirrored and in picture heights.
export function pose(lm, ar) {
  const P = i => ({ x: (1 - lm[i].x) * ar, y: lm[i].y }); // mirrored, so your right is the screen's right
  const d = (a, b) => { const p = P(a), q = P(b); return Math.hypot(p.x - q.x, p.y - q.y); };
  const size = d(0, 9) || 1e-6;
  // A finger is out when its tip is well past its middle joint from the wrist, and folded when it isn't.
  const out = (tip, pip) => d(0, tip) > 1.25 * d(0, pip);
  const folded = (tip, pip) => d(0, tip) < 1.05 * d(0, pip);
  const index = out(8, 6), middle = out(12, 10), ring = out(16, 14), pinky = out(20, 18);
  const threeOut = middle && ring && pinky, threeFolded = folded(12, 10) && folded(16, 14) && folded(20, 18);
  const touch = d(4, 8) / size;
  // In a fist the thumb touches the index finger too, but that finger is folded right down.
  const pinch = d(0, 8) > .85 * d(0, 6) ? touch : 9;
  let name = '';
  if (touch < .3 && threeOut) name = 'OK_Sign';
  else if (threeFolded && folded(8, 6)) {
    // Thumb out to the side, fingers closed (like hitchhiking).
    const a = P(2), b = P(4), vx = b.x - a.x, vy = b.y - a.y;
    if (Math.hypot(vx, vy) > .45 * size && Math.abs(vx) > 1.6 * Math.abs(vy) && d(4, 5) > .55 * size) name = vx > 0 ? 'Thumb_Right' : 'Thumb_Left';
  } else if (index && middle && folded(16, 14) && folded(20, 18)) {
    // Two fingers held together like a finger gun (spread apart, it's the peace sign): the way they point.
    if (d(8, 12) < 1.45 * d(5, 9)) {
      const a = P(5), b = P(9), u = P(8), v = P(12), sx = u.x + v.x - a.x - b.x, sy = u.y + v.y - a.y - b.y;
      if (Math.abs(sx) > 1.3 * Math.abs(sy)) name = sx > 0 ? 'Two_Right' : 'Two_Left';
      else if (Math.abs(sy) > 1.3 * Math.abs(sx)) name = sy < 0 ? 'Two_Up' : 'Two_Down';
    }
  } else if (index && threeFolded) name = 'Pointing_Up'; // pointing any way counts as pointing
  return { name, pinch, threeFolded, tip: P(8), size };
}

// The pointer moves like a mouse: by how much your fingertip moves. Slow moves are fine-grained, quick ones go far.
// Pinching thumb and index together presses; the pointer holds still at first, then a held pinch drags.
export function makePointer() {
  let on = false, x = .5, y = .5, nx = 0, ny = 0, f = null, ref = null, pinched = false, pinchAt = 0, pinchN = 0, trail = [];
  const clamp = v => Math.min(1, Math.max(0, v));
  // Smooths the fingertip: steady when still, quick when moving.
  function smooth(t, p) {
    if (!f) return (f = { t, x: p.x, y: p.y, dx: 0, dy: 0 });
    const dt = Math.max(1, t - f.t) / 1000, a = c => 1 - Math.exp(-2 * Math.PI * c * dt);
    const dx = (p.x - f.x) / dt, dy = (p.y - f.y) / dt, ad = a(4);
    f.dx += ad * (dx - f.dx); f.dy += ad * (dy - f.dy);
    const k = a(1.2 + 12 * Math.hypot(f.dx, f.dy));
    return Object.assign(f, { t, x: f.x + k * (p.x - f.x), y: f.y + k * (p.y - f.y) });
  }
  return {
    get on() { return on; },
    // One frame of pointing. x, y: where the pointer is on the page (0 to 1). dx, dy: how far it moved,
    // in parts of the screen, for the real mouse. click / release: the pinch closed / opened.
    move(t, ps) {
      if (!on) { on = true; f = null; ref = null; pinched = false; pinchN = 0; trail = []; }
      const p = smooth(t, ps.tip), speed = Math.hypot(f.dx, f.dy) / ps.size; // hand sizes a second
      // Pinch with a little give, so a wobble doesn't click twice.
      const isPinch = pinched ? ps.pinch < .45 : ps.pinch < .28;
      pinchN = isPinch ? pinchN + 1 : 0;
      let click = false, release = false, dx = 0, dy = 0;
      if (!pinched && pinchN >= 2) {
        pinched = true; click = true; pinchAt = t; ref = null;
        // Press where the pointer was just before the fingers closed (closing them moves the fingertip).
        const b = trail.find(q => t - q.t <= 160);
        if (b) { dx = b.nx - nx; dy = b.ny - ny; nx = b.nx; ny = b.ny; x = b.x; y = b.y; }
      } else if (pinched && !isPinch) { pinched = false; release = true; ref = null; }
      if (!pinched || t - pinchAt > 300) {
        if (ref) {
          const g = Math.min(1.6, .45 + .3 * speed);
          const mx = (p.x - ref.x) / (3 * ps.size) * g, my = (p.y - ref.y) / (1.8 * ps.size) * g;
          dx += mx; dy += my; nx += mx; ny += my;
          if (!pinched) { x = clamp(x + mx); y = clamp(y + my); } // the in-page pointer doesn't drag
        }
        ref = { x: p.x, y: p.y };
      }
      trail.push({ t, x, y, nx, ny }); while (trail.length && t - trail[0].t > 400) trail.shift();
      return { x, y, dx, dy, click, release, pinched };
    },
    // Stop pointing. down: the pinch was still closed (let the button go). back: undoes the last moment's
    // movement, which is the finger folding away rather than you aiming.
    stop() {
      const down = on && pinched, back = { dx: 0, dy: 0 };
      if (on && !pinched && trail.length) {
        const end = trail[trail.length - 1].t, b = trail.find(q => end - q.t <= 200);
        back.dx = b.nx - nx; back.dy = b.ny - ny; nx = b.nx; ny = b.ny; x = b.x; y = b.y;
      }
      on = false; pinched = false;
      return { down, back };
    },
  };
}
