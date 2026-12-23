// The glowing core: a sphere of light that moves with the voice, inside turning rings. Drawn fresh every frame.
const LOOK = { off: ['#38525f', .15, .04, .35], listening: ['#4cc4ea', .3, .05, .75], awake: ['#c3f5ff', .7, .1, 1], hearing: ['#c3f5ff', .8, .14, 1], thinking: ['#ffb648', 2.2, .2, 1], acting: ['#ffb648', 1.5, .13, 1], speaking: ['#74e9ff', .8, .1, 1], asking: ['#ff8548', .5, .08, 1] };
const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
const VS = `attribute vec3 p;uniform float t,l,s,r,px;varying float d;varying float e;
void main(){float a=t*.35;vec3 q=vec3(p.x*cos(a)+p.z*sin(a),p.y,p.z*cos(a)-p.x*sin(a));
float n=sin(q.x*3.1+t*1.3)*sin(q.y*2.7-t)*sin(q.z*3.3+t*.7)+.5*sin(q.y*7.+t*2.1)*sin(q.x*6.-t*1.7);
q*=1.+n*(s+l*.55);e=abs(n);float z=1.8/(2.6-q.z);d=(q.z+1.2)/2.2;gl_Position=vec4(q.xy*z*r,0.,1.);gl_PointSize=px*z*(1.+l*1.2+e*.8);}`;
const FS = `precision mediump float;varying float d;varying float e;uniform vec3 c;uniform float o;void main(){vec2 u=gl_PointCoord-.5;float a=smoothstep(.5,.0,length(u));a*=(.2+.95*d*d)*o;vec3 k=mix(c,vec3(1.),e*.35*d);gl_FragColor=vec4(k*a,a*.8);}`;
export function makeCore(box, { points = 5200, detail = true } = {}) {
  const gc = document.createElement('canvas'), rc = document.createElement('canvas'); box.append(gc, rc); for (const c of [gc, rc]) c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const gl = gc.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }), x = rc.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? .25 : 1;
  let U = {}; if (gl) {
    const pr = gl.createProgram(); for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); } gl.linkProgram(pr); gl.useProgram(pr);
    const P = new Float32Array(points * 3); for (let i = 0; i < points; i++) { const y = 1 - 2 * (i + .5) / points, r = Math.sqrt(1 - y * y), a = i * 2.399963, k = i % 5 ? 1 : .55 + (i * 7 % 40) / 100; P.set([Math.cos(a) * r * k, y * k, Math.sin(a) * r * k], i * 3); }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); const a = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (const u of 'tlsrpxco'.match(/px|./g)) U[u] = gl.getUniformLocation(pr, u);
  }
  let m = 'off', level = 0, L = 0, col = rgb(LOOK.off[0]), sp = .15, wob = .04, br = 0, t = 0, was = performance.now(), born = was, hist = new Float32Array(64), run = true, kick = 0;
  function draw(now) {
    if (!run) return; requestAnimationFrame(draw); const dt = Math.min(.05, (now - was) / 1000); was = now; const w = box.clientWidth, h = box.clientHeight, D = Math.min(2, devicePixelRatio); if (!w || !h) return;
    if (rc.width !== Math.round(w * D) || rc.height !== Math.round(h * D)) for (const c of [gc, rc]) { c.width = Math.round(w * D); c.height = Math.round(h * D); }
    const [c, s, wb, b] = LOOK[m] || LOOK.off, T = rgb(c), k = 1 - Math.exp(-dt * 5); col = col.map((v, i) => v + (T[i] - v) * k); sp += (s - sp) * k; wob += (wb - wob) * k; br += (b - br) * k; L += (level - L) * (1 - Math.exp(-dt * 18)); kick *= Math.exp(-dt * 4); t += dt * sp * calm * 2 + kick * dt * 3;
    const R = Math.min(w, h) / 2, boot = detail ? Math.min(1, (now - born) / 1600) : 1, ease = 1 - (1 - boot) ** 3;
    if (gl) { gl.viewport(0, 0, gc.width, gc.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); const a = Math.min(w, h); gl.viewport((gc.width - a * D) / 2, (gc.height - a * D) / 2, a * D, a * D); gl.uniform1f(U.t, t + now / 6000 * calm); gl.uniform1f(U.l, L); gl.uniform1f(U.s, wob); gl.uniform1f(U.r, .5 * ease * (1 + kick * .15)); gl.uniform1f(U.px, Math.max(1.6, R / 84) * D); gl.uniform3fv(U.c, col); gl.uniform1f(U.o, br * ease); gl.drawArrays(gl.POINTS, 0, points); }
    x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, w, h); x.translate(w / 2, h / 2); const C = (a, mix = 0) => `rgba(${col.map(v => Math.round((v + (1 - v) * mix) * 255)).join()},${a * (.35 + .65 * br)})`;
    const arc = (r, a, b, lw, st) => { x.beginPath(); x.arc(0, 0, r, a, b); x.lineWidth = lw; x.strokeStyle = st; x.stroke(); }, TAU = Math.PI * 2, spin = t * .22, lw = Math.max(1, R / 220);
    // The glow at the heart of it
    const g0 = x.createRadialGradient(0, 0, 0, 0, 0, R * (.5 + L * .25)); g0.addColorStop(0, C(.5 + L * .5, .75)); g0.addColorStop(.16, C(.3 + L * .3, .25)); g0.addColorStop(.5, C(.1 + L * .12)); g0.addColorStop(1, C(0)); x.fillStyle = g0; x.fillRect(-R, -R, R * 2, R * 2);
    // Voice bars around the sphere
    hist.copyWithin(1, 0); hist[0] = L; const n = detail ? 128 : 48, r0 = R * .6;
    x.lineWidth = Math.max(1.5, R / 130); x.lineCap = 'round'; for (let i = 0; i < n; i++) { const a = i / n * TAU - Math.PI / 2, v = hist[Math.min(63, Math.round(Math.abs(i / n - .5) * 2 * 40))], len = R * (.012 + v * .13); x.strokeStyle = C(.25 + v * .75, v * .4); x.beginPath(); x.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); x.lineTo(Math.cos(a) * (r0 + len), Math.sin(a) * (r0 + len)); x.stroke(); }
    x.lineCap = 'butt';
    // Turning rings
    for (let i = 0; i < 3; i++) arc(R * .775, spin + i * TAU / 3, spin + i * TAU / 3 + TAU * .24 * ease, R * .022, C(.5)); for (let i = 0; i < 3; i++) arc(R * .775, spin + i * TAU / 3 + TAU * .255, spin + i * TAU / 3 + TAU * .32, lw, C(.6));
    if (!detail) return; arc(R * .83, 0, TAU * ease, lw, C(.18)); for (let i = 0; i < 2; i++) arc(R * .83, -spin * 1.7 + i * Math.PI, -spin * 1.7 + i * Math.PI + .5, lw * 3, C(.8, .3));
    const ticks = 180; for (let i = 0; i < ticks * ease; i++) { const a = i / ticks * TAU - spin * .5, big = i % 15 === 0, r1 = R * .875, r2 = r1 + R * (big ? .035 : .014); x.strokeStyle = C(big ? .75 : .28); x.lineWidth = big ? lw * 1.6 : lw; x.beginPath(); x.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); x.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); x.stroke(); }
    arc(R * .945, spin * .8, spin * .8 + TAU * .62 * ease, lw, C(.35)); arc(R * .945, spin * .8 + TAU * .66, spin * .8 + TAU * .72, lw * 4, C(.55)); for (const a of [0, 1, 2, 3]) { const q = a * Math.PI / 2 + Math.PI / 4; arc(R * .985, q - .09, q + .09, lw * 1.5, C(.5)); }
  }
  requestAnimationFrame(draw);
  return { mode(v) { if (v !== m) { m = v; kick = 1; } }, level(v) { level = Math.min(1, v * 1.3); }, stop() { run = false; }, go() { if (!run) { run = true; was = performance.now(); requestAnimationFrame(draw); } } };
}
