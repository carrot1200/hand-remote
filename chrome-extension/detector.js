// Turns hand positions into moves: signs you hold, and flicks.
// Positions are in units of the camera picture's height (x is scaled by width / height),
// so a flick is the same size whichever way it goes.
const OPP = { Swipe_Up: 'Swipe_Down', Swipe_Down: 'Swipe_Up', Swipe_Left: 'Swipe_Right', Swipe_Right: 'Swipe_Left' };
const DIRS = [['Swipe_Right', 'x', 1], ['Swipe_Left', 'x', -1], ['Swipe_Down', 'y', 1], ['Swipe_Up', 'y', -1]];
const WINDOW = 500, STRAIGHT = 1.5, CHAIN = 1500, GRACE = 300;

// settings() gives the current settings; fire(id) runs a move; hold(name, progress) shows what's happening.
export function makeDetector({ settings, fire, hold, repeat }) {
  const D = { names: [], stable: 'None', cur: null, since: 0, fired: false, rep: 0, cool: 0, scool: 0, hist: [], pend: null,
    still: null, restAt: null, last: null, seen: null, sp: null, size: 0, v: 0, dt: 33, block: null, lostAt: null, movedAt: 0, other: -1e9 };

  // How far a flick must go: about one hand length, so it works close to the camera and from the couch.
  // The "Flick length" setting is the most it will ask for.
  const needed = S => Math.min(S.swipe / 100, Math.max(.07, 1.1 * D.size));
  // Still means slower than about a hand length a second.
  const slow = () => Math.max(.08, 1.2 * D.size);

  // The best stroke in the last half second, measured from the hand's farthest point the other way,
  // so a small wind-up before a flick, or the hand coming back from the last one, doesn't eat into it.
  function stroke(p) {
    let best = null;
    for (const [id, ax, sg] of DIRS) {
      const cx = ax === 'x' ? 'y' : 'x';
      let ext = p;
      for (const q of D.hist) if ((q[ax] - ext[ax]) * sg < 0) ext = q;
      const along = (p[ax] - ext[ax]) * sg;
      if (!best || along > best.along) best = { id, ax, sg, along, cross: Math.abs(p[cx] - ext[cx]), ext };
    }
    return best;
  }

  // Returns true when a flick was recognised (fired, or ignored as the hand coming back).
  function tryFlick(t, p, S, frac = 1) {
    // Quick: at its fastest the hand would cover the flick's length in a sixth of a second.
    // Slow cameras see less of the fastest part, so they ask a bit less.
    const need = needed(S), quick = 6 - 1.5 * Math.min(1, Math.max(0, (D.dt - 50) / 70));
    if (D.hist.length < 2 || D.v < quick * need) return false;
    const s = stroke(p);
    if (s.along < need * frac || s.along < STRAIGHT * s.cross) return false;
    // A flick starts from a hand that was still right where the sweep began (a small wind-up is fine).
    // Soon after a flick, flicks along the same line need no rest, so you can scroll again and again.
    const rested = D.restAt != null && D.restAt >= s.ext.t - 150 && t - D.restAt <= 800;
    const chain = D.last && t - D.last.t < CHAIN && (D.last.id === s.id || OPP[D.last.id] === s.id);
    if (!rested && !chain) return false;
    // Right after a sign, a sweep doesn't count, but its way back shouldn't count either.
    if (t < D.scool) { D.seen = { id: s.id, t }; return false; }
    const back = (D.last && OPP[s.id] === D.last.id && t - D.last.t < 1200) || (D.seen && OPP[s.id] === D.seen.id && t - D.seen.t < 1200);
    // The same flick again only after the hand went back a bit or rested (not twice in one long sweep).
    if (D.last && D.last.id === s.id && !(D.restAt > D.last.t) && (D.last.at[s.ax] - s.ext[s.ax]) * s.sg < .3 * need) return false;
    D.hist = [{ t, x: p.x, y: p.y }]; D.restAt = null; D.still = null; D.cur = null; D.cool = t + 600;
    D.block = { flick: true };
    if (!back) {
      D.last = { id: s.id, t, at: { x: p.x, y: p.y } };
      if (s.id === 'Swipe_Down') D.pend = { id: s.id, t }; // fires only if the hand is still in view a moment later
      else fire(s.id);
    }
    return true;
  }

  function step(t, raw, p) {
    const S = settings(), size = p.s;
    if (D.sp) D.dt += .1 * (Math.min(250, t - D.sp.t) - D.dt); // time between frames
    D.lostAt = null;
    // The sign must win 4 of the last 6 frames, or 3 of 4 on a slow camera.
    const [win, of] = D.dt > 60 ? [3, 4] : [4, 6];
    D.names.push({ n: raw, t }); while (D.names.length > of) D.names.shift();
    const n = {}; for (const x of D.names) n[x.n] = (n[x.n] || 0) + 1;
    for (const k in n) if (n[k] >= win) D.stable = k;
    // Smooth the palm position (less on slow cameras), and the hand size.
    const k = D.sp ? 1 - Math.exp(-(t - D.sp.t) / 40) : 1;
    p = D.sp = D.sp ? { x: D.sp.x + k * (p.x - D.sp.x), y: D.sp.y + k * (p.y - D.sp.y), t } : { x: p.x, y: p.y, t };
    D.size = D.size ? D.size + .2 * (size - D.size) : size;
    const h = D.hist; h.push({ t, x: p.x, y: p.y }); while (h.length > 3 && t - h[0].t > WINDOW || t - h[0].t > 800) h.shift();
    let b = h[0]; for (let i = h.length - 2; i >= 0; i--) if (t - h[i].t >= 100) { b = h[i]; break; }
    D.v = h.length > 1 ? Math.hypot(p.x - b.x, p.y - b.y) / Math.max(t - b.t, 1) * 1000 : 0;
    // A flick down fires once the hand stops in view (a hand being put away keeps going, out of the picture).
    if (D.pend && t - D.pend.t >= 150 && (D.v < 2 * needed(S) || t - D.pend.t >= 450)) { fire(D.pend.id); D.pend = null; }
    const moving = D.v > slow();
    if (moving) { D.still = null; D.movedAt = t; } else { D.still ??= t; if (t - D.still >= 150) D.restAt = t; }
    if (tryFlick(t, p, S)) return hold('hand');
    // Signs: the same sign held still for the hold time; it can't fire again until it's been gone 0.4 s.
    const name = D.stable;
    if (D.block?.flick && name !== 'None' && t >= D.cool) D.block = { id: name, gone: null };
    if (D.block && !D.block.flick) { if (name === D.block.id) D.block.gone = null; else { D.block.gone ??= t; if (t - D.block.gone >= 400) D.block = null; } }
    const blocked = D.block?.flick || D.block?.id === name;
    // The hold counts from the first frame that showed the sign with the hand still, not from when the vote was won.
    // Not for an open hand: that's also how a flick starts, so it keeps the extra moment.
    if (name !== D.cur) { D.cur = name; D.fired = false; D.since = name === 'Open_Palm' ? t : Math.max(D.names.find(x => x.n === name)?.t ?? t, D.movedAt); }
    if (moving && !D.fired) D.since = t;
    if (name === 'None') return hold('hand');
    const act = S.map[name] || 'none';
    if (act === 'none' || S.locked && act !== 'lock' || blocked && !D.fired) return hold(name, 0);
    // A thumb, a finger gun or a point turns into a fist when you relax your hand, so a fist right after one waits longer.
    if (name !== 'Closed_Fist' && name !== 'Open_Palm') D.other = t;
    const need = name === 'Closed_Fist' && D.since - D.other < 1000 ? 2.5 * S.hold : act === 'lock' ? 2 * S.hold : S.hold;
    const prog = Math.min(1, (t - D.since) / need);
    hold(name, t < D.cool ? 0 : prog);
    if (t < D.cool) { D.since = t; return; }
    // Fire only once the hand has settled: one that's starting to move may be starting a flick.
    if (!D.fired && prog >= 1 && D.v < .4 * slow()) { D.fired = true; D.rep = t; D.scool = Math.max(D.scool, t + 250); D.block = { id: name, gone: null }; fire(name); }
    else if (D.fired && repeat.has(act) && t - D.rep >= 600) { D.rep = t; fire(name); }
  }

  function lost(t) {
    if (D.lostAt == null) {
      D.lostAt = t;
      // The hand left the picture while flicking up or sideways (fast hands also blur): still count it,
      // if it got most of the way and was still moving fast. Not downwards: that's how you put a hand away.
      if (D.sp) {
        const s = stroke(D.sp);
        if (s.id !== 'Swipe_Down') tryFlick(t, D.sp, settings(), .6);
      }
    }
    if (t - D.lostAt >= GRACE) reset();
  }
  // Forget the hand (it left, or the camera stopped). pointed: when it last moved the pointer, because a pointing or
  // pinching hand also turns into a fist when you relax it.
  function reset(pointed) {
    if (pointed) D.other = pointed;
    Object.assign(D, { names: [], stable: 'None', cur: null, hist: [], pend: null, still: null, restAt: null, sp: null, size: 0, v: 0, block: null, last: null, seen: null, lostAt: null });
    hold(null);
  }

  return { step, lost, reset };
}
