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
  } else if (index && threeFolded) name = 'Pointing_Up'; // pointing any way counts as pointing
  return { name, pinch, threeFolded, tip: P(8), size };
}

// The pointer moves like a mouse: by how much your fingertip moves, about a forearm's sweep across the screen.
// Pinching thumb and index together clicks; the pointer holds still while you pinch.
export function makePointer() {
  let on = false, x = .5, y = .5, f = null, ref = null, pinched = false, pinchN = 0, trail = [];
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
    // One frame of pointing. Returns { x, y, click } with x, y from 0 to 1 across the page.
    move(t, ps) {
      if (!on) { on = true; f = null; ref = null; pinched = false; pinchN = 0; trail = []; }
      const p = smooth(t, ps.tip);
      // Pinch with a little give, so a wobble doesn't click twice.
      const isPinch = pinched ? ps.pinch < .45 : ps.pinch < .28;
      pinchN = isPinch ? pinchN + 1 : 0;
      let click = false;
      if (!pinched && pinchN >= 2) {
        pinched = true; click = true;
        // Click where the pointer was just before the fingers closed (closing them moves the fingertip).
        const before = trail.find(q => t - q.t <= 160) || { x, y };
        x = before.x; y = before.y;
      } else if (pinched && !isPinch) { pinched = false; ref = null; }
      if (!pinched) {
        if (ref) {
          x = Math.min(1, Math.max(0, x + (p.x - ref.x) / (3 * ps.size)));
          y = Math.min(1, Math.max(0, y + (p.y - ref.y) / (1.8 * ps.size)));
        }
        ref = { x: p.x, y: p.y };
      }
      trail.push({ t, x, y }); while (trail.length && t - trail[0].t > 400) trail.shift();
      return { x, y, click, pinched };
    },
    stop() { on = false; },
  };
}
