// Works out which sign a hand is making from its finger joints, and runs the mouse pointer you move by pointing.
// Landmarks: 0 wrist; thumb 1-4; index 5-8; middle 9-12; ring 13-16; pinky 17-20 (knuckle, joint, joint, tip).

// lm: the 21 landmarks; ar: picture width / height; g: the built-in recogniser's guess [name, score];
// hand: 'Left' or 'Right' if known. Returns the sign's name ('' if none), how far apart thumb and index tips
// are for a pinch (in hand sizes; a fist doesn't count), the index tip (mirrored, in picture heights) and the hand's size.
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
  // In a fist the thumb touches the index finger too, but that finger is folded right down.
  const pinch = d(0, 8) > .85 * d(0, 6) ? touch : 9;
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
  return { name, pinch, threeFolded, tip: pts[8], size };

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
