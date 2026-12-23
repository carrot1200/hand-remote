// Works out which sign a hand is making from its finger joints, and runs the mouse pointer you move by pointing.
// Landmarks: 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; pinky 17-20 (knuckle, joint, joint, tip).

// lm: the 21 landmarks; ar: picture width / height; g: the built-in recogniser's guess [name, score];
// hand: 'Left' or 'Right' if known. Returns the sign's name ('' if none), how far apart thumb and index tips
// are (touch; pinch is the same but 9 for a fist, which doesn't count), how far out the index finger is, the index tip and
// the middle of the palm (mirrored, in picture heights) and the hand's size.
export function pose(lm, ar, g = null, hand = '') {
  const pts = lm.map(q => ({ x: (1 - q.x) * ar, y: q.y })); // mirrored, so your right is the screen's right
  const d = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
  // The palm seen at an angle looks shorter one way, so take its biggest measure.
  const size = Math.max(d(0, 5), d(0, 9), d(0, 17), 1.3 * d(5, 17), 1e-6);
  // Each finger: 1 out (tip well past its middle joint, seen from the wrist), -1 folded, 0 in between.
  const reach = [[8, 6], [12, 10], [16, 14], [20, 18]].map(([tip, pip]) => d(0, tip) / (d(0, pip) || 1e-6));
  const [index, middle, ring, pinky] = reach.map(r => r > 1.17 ? 1 : r < 1.05 ? -1 : 0);
  const threeFolded = middle < 0 && ring < 0 && pinky < 0, fist = index < 0 && threeFolded;
  const touch = d(4, 8) / size;
  // In a fist the thumb touches the index finger too, but there that fingertip is by its knuckle (under .28 on photos,
  // over .43 for pinches) or folded back towards the wrist (reach under .81, over .86 for pinches).
  const pinch = d(5, 8) > .35 * size && reach[0] > .83 ? touch : 9;
  // Which way a line points: 'Up', 'Down', 'Left', 'Right', or '' when it's too close to a diagonal.
  const way = (x, y) => Math.abs(x) > 1.2 * Math.abs(y) ? (x > 0 ? 'Right' : 'Left') : Math.abs(y) > 1.2 * Math.abs(x) ? (y > 0 ? 'Down' : 'Up') : '';
  // The thumb sticks out when its tip is away from every other finger (on photos: under .28 for fists, over .4 for thumbs).
  const thumbOut = Math.min(...[5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(i => d(4, i))) > .34 * size;
  const upright = pts[0].y - pts[9].y > .6 * d(0, 9); // fingers point up, give or take 50 degrees
  let name = '';
  if (touch < .3 && middle > 0 && ring > 0 && pinky > 0 && d(5, 8) < .8 * d(9, 12)) name = 'OK_Sign';
  else if (fist && thumbOut) { const w = way(pts[4].x - pts[2].x, pts[4].y - pts[2].y); if (w) name = 'Thumb_' + w; }
  else if (fist) { if (upright && Math.max(...reach) < .98) name = 'Closed_Fist'; } // tighter than folded: a claw isn't a fist
  else if (index > 0 && middle > 0 && ring < 0 && pinky < 0) {
    // Two fingers held together are the finger gun, spread apart they're the peace sign.
    const gap = d(8, 12) / d(5, 9);
    if (gap < 1.4) { const w = way(pts[8].x + pts[12].x - pts[5].x - pts[9].x, pts[8].y + pts[12].y - pts[5].y - pts[9].y); if (w) name = 'Two_' + w; }
    else if (gap > 1.5 && upright) name = 'Victory';
  } else if (index > 0 && pinky > 0 && middle < 0 && ring < 0) name = 'ILoveYou';
  else if (index > 0 && threeFolded) name = 'Pointing_Up'; // pointing any way counts as pointing
  else if (index > 0 && middle > 0 && ring > 0 && pinky > 0 && upright && d(4, 13) > .5 * size && palmFacing()) name = 'Open_Palm';
  // Otherwise trust the built-in recogniser when it's sure and the fingers don't say it's wrong.
  if (!name && g && g[1] >= .65 && fits(g[0])) name = g[0];
  const palm = { x: 0, y: 0 }; for (const i of [0, 5, 9, 13, 17]) { palm.x += pts[i].x / 5; palm.y += pts[i].y / 5; }
  const shape = [d(5, 8) / size, (d(9, 12) + d(13, 16) + d(17, 20)) / size / 3]; // how open the index and the other fingers are
  return { name, touch, pinch, shape, reach: reach[0], tip: pts[8], palm, size };

  // The palm, not the back of the hand, faces the camera (the thumb's side tells which).
  function palmFacing() {
    if (!hand) return true;
    const w = lm[0], c = (lm[5].x - w.x) * (lm[17].y - w.y) - (lm[5].y - w.y) * (lm[17].x - w.x);
    return hand === 'Right' ? c < 0 : c > 0;
  }
  function fits(n) {
    switch (n) {
      case 'Open_Palm': return Math.min(index, middle, ring, pinky) >= 0;
      case 'Closed_Fist': return Math.max(index, middle, ring, pinky) <= 0 && !thumbOut;
      case 'Thumb_Up': case 'Thumb_Down': return Math.max(index, middle, ring, pinky) <= 0 && thumbOut;
      case 'Victory': return index >= 0 && middle >= 0 && ring <= 0 && pinky <= 0 && d(8, 12) > 1.5 * d(5, 9);
      case 'Pointing_Up': return index >= 0 && Math.max(middle, ring, pinky) <= 0;
      case 'ILoveYou': return index >= 0 && pinky >= 0 && Math.max(middle, ring) <= 0;
    }
    return false;
  }
}

// The pointer moves like a mouse: by how much your fingertip moves. Slow moves are fine-grained, quick ones go far.
// It stays where you leave it, even with your hand down. Pinching thumb and index together presses there, whether you're
// still pointing or not; keep the pinch closed and move to drag.
export function makePointer() {
  const clamp = v => Math.min(1, Math.max(0, v));
  let x = .5, y = .5, placed = false; // where the pointer is, 0 to 1 across the page or the screen
  let mode = '', f = null, ref = null, trail = [], settled = null, stillAt = 0;
  let pinched = false, closed = 0, closedAt = 0, pressAt = -1e9, freeAt = 0, usedAt = -1e9, pointAt = -1e9, press = null;
  // Smooths the fingertip: steady when still, quick when moving.
  function smooth(t, p) {
    if (!f || t - f.t > 250) { ref = null; return (f = { t, x: p.x, y: p.y, dx: 0, dy: 0 }); }
    const dt = Math.max(1, t - f.t) / 1000, a = c => 1 - Math.exp(-2 * Math.PI * c * dt);
    const dx = (p.x - f.x) / dt, dy = (p.y - f.y) / dt, ad = a(4);
    f.dx += ad * (dx - f.dx); f.dy += ad * (dy - f.dy);
    const k = a(1.1 + 12 * Math.hypot(f.dx, f.dy));
    return Object.assign(f, { t, x: f.x + k * (p.x - f.x), y: f.y + k * (p.y - f.y) });
  }
  function go(q, o) { o.dx += q.x - x; o.dy += q.y - y; x = q.x; y = q.y; }
  // The last frame before a finger started to close or fold: that's where you were aiming.
  function before(key, max) {
    const now = trail[trail.length - 1].t, L = trail.filter(q => now - q.t <= 600), v = q => Math.min(max, q[key]);
    const peak = Math.max(...L.map(v));
    let i = L.length - 1; while (i > 0 && v(L[i]) < .87 * peak) i--;
    return i < L.length - 1 ? L[Math.max(0, i - 1)] : null;
  }
  // Pointing has stopped: leave the pointer where you were aiming, not where the hand went while folding or dropping.
  function rest(t, o, lost) {
    mode = ''; ref = null;
    const q = settled && t - settled.t < (lost ? 1600 : 900) && settled.moved ? settled : lost ? null : before('reach', 9);
    if (q) go(q, o);
    trail = []; settled = null;
    return o;
  }
  const out = (o, more) => ({ x, y, click: false, release: false, pinched, rest: !mode && !pinched, ...o, ...more });
  return {
    get placed() { return placed; }, get x() { return x; }, get y() { return y; },
    get pinched() { return pinched; }, get usedAt() { return usedAt; }, get pressAt() { return pressAt; },
    // One frame with a hand in it. pointing: the hand shows the sign that moves the pointer. Returns null when the pointer
    // has nothing to do, otherwise where it is, how far it moved (dx, dy) and
    // click / release: the pinch closed / opened. rest: the pointer was just left where it is.
    step(t, ps, pointing) {
      const o = { dx: 0, dy: 0 }, p = smooth(t, ps.tip), speed = Math.hypot(f.dx, f.dy) / ps.size; // hand sizes a second
      const last = trail[trail.length - 1];
      if (last && t - last.t > 400) trail = [];
      trail.push({ t, x, y, touch: ps.touch, shape: ps.shape, reach: ps.reach, px: ps.palm.x, py: ps.palm.y });
      while (t - trail[0].t > 700) trail.shift();

      // ---- Pinching ----
      if (pinched) {
        usedAt = t;
        if (ps.pinch >= .45) { pinched = false; closed = 0; freeAt = t + 200; ref = null; return out(o, { release: true }); }
        // The pointer holds still at first, so a click lands where you aimed. After that a held pinch drags.
        if (t - pressAt > 300) { if (ref) shift(o, p, ps, speed); ref = { x: p.x, y: p.y }; }
        return out(o);
      }
      if (ps.pinch < .28) { if (!closed++) closedAt = t; } else closed = 0;
      if (closed >= 2) {
        const fresh = mode === 'point' || t - pointAt < 800;
        // With the hand resting, only a real pinch counts: fingers apart, then closed, with the hand and the other fingers
        // held still (closing your hand into a fist brings thumb and finger together for a moment too).
        const open = trail.find(q => q.touch > .5), here = trail[trail.length - 1], prev = trail.findLast(q => t - q.t >= 60) || trail[0];
        const calm = here.shape.every((v, i) => Math.abs(v - prev.shape[i]) < .12);
        const real = placed && open && ps.name !== 'OK_Sign' && t - closedAt >= 60 && calm && Math.hypot(here.px - open.px, here.py - open.py) < .6 * ps.size;
        if (fresh || real) {
          if (mode === 'point') { const q = before('touch', .8); if (q) go(q, o); }
          // The second pinch of a double click lands exactly on the first.
          if (press && t - pressAt < 700 && Math.abs(x - press.x) < .03 && Math.abs(y - press.y) < .03) go(press, o);
          press = { x, y }; pinched = true; placed = true; pressAt = usedAt = t; ref = null; settled = null;
          return out(o, { click: true });
        }
      }

      // ---- Pointing ----
      if (!pointing) {
        // A short wobble doesn't end it, but the pointer waits meanwhile.
        if (mode === 'point') { ref = null; if (t - pointAt > 120 && !closed) return out(rest(t, o, false)); return out(o); }
        return null;
      }
      if (mode !== 'point') { mode = 'point'; ref = null; settled = null; stillAt = t; }
      pointAt = usedAt = t; placed = true;
      if (ref && t > freeAt) shift(o, p, ps, speed);
      ref = { x: p.x, y: p.y };
      // Remember where the pointer last came to a stop. moved: it has left there since.
      if (speed > .7) { stillAt = t; if (settled) settled.moved = true; } else if (t - stillAt >= 150) settled = { t, x, y, moved: false };
      return out(o);
    },
    // No hand in the picture. Returns what step returns.
    lost(t) {
      if (t - usedAt < 200 || !mode && !pinched) return null;
      const o = { dx: 0, dy: 0 }, was = pinched;
      if (was) { pinched = false; closed = 0; }
      if (mode) rest(t, o, true);
      return out(o, { release: was });
    },
    // Let go of everything (locked, switched off, camera gone).
    stop() { const was = pinched; pinched = false; mode = ''; ref = f = settled = press = null; trail = []; closed = 0; return out({ dx: 0, dy: 0 }, { release: was, rest: true }); },
    // Forget where the pointer was: a pinch does nothing until you point again.
    clear() { placed = false; },
  };
  function shift(o, p, ps, speed) {
    // As thumb and finger get close the pointer slows down, so closing them doesn't push it off what you aimed at.
    const calm = pinched ? 1 : clamp((ps.touch - .3) / .2), g = Math.min(1.8, .35 + .32 * speed) * calm;
    go({ x: clamp(x + (p.x - ref.x) / (3 * ps.size) * g), y: clamp(y + (p.y - ref.y) / (1.8 * ps.size) * g) }, o);
  }
}
