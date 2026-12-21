// Runs on web pages: does what your hand asked on the video you're watching.
(() => {
  // A working copy is already here. A copy left over from before the extension was reloaded is dead: replace it.
  const prev = window.__handRemote;
  if (prev?.alive()) return;
  try { prev?.stop(); } catch {}
  const rt = chrome.runtime;
  let dead = false;
  window.__handRemote = { alive: () => { try { return !!rt.id; } catch { return false; } }, stop: () => { dead = true; host?.remove(); } };

  const S = { bubble: true, toasts: true, enabled: false };
  chrome.storage.local.get(['bubble', 'toasts', 'enabled']).then(s => Object.assign(S, s));
  chrome.storage.onChanged.addListener(c => {
    for (const k in c) S[k] = c[k].newValue;
    if (!S.bubble || !S.enabled) showBubble(false);
  });

  // ---- On-screen bubble and messages (in a shadow root so sites can't restyle them) ----
  let host, bub, bubTxt, bubBar, toast, cur, tt, bt, ct;
  function ui() {
    if (!host) {
      host = document.createElement('div');
      host.style.cssText = 'all:initial;position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:transparent;overflow:visible;pointer-events:none;z-index:2147483647';
      if ('popover' in host) host.popover = 'manual'; // the top layer draws above full-screen players
      const root = host.attachShadow({ mode: 'closed' });
      // Built without innerHTML: YouTube and other sites block it (Trusted Types).
      const css = document.createElement('style');
      css.textContent = `
        *{box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,sans-serif}
        .b{position:fixed;right:20px;bottom:20px;max-width:min(360px,80vw);background:#17121ce6;color:#f6f1f8;border:1px solid #3b2f45;border-radius:14px;padding:10px 14px;font-size:15px;font-weight:600;line-height:1.3;opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s}
        .b.on{opacity:1;transform:none}
        .bar{height:6px;border-radius:3px;background:#3b2f45;margin-top:8px;overflow:hidden}.bar i{display:block;height:100%;width:0;background:#ff6a4d}
        .t{position:fixed;left:50%;top:18%;transform:translate(-50%,-6px);background:#17121ce8;color:#f6f1f8;border:1px solid #3b2f45;border-radius:16px;padding:14px 22px;font-size:24px;font-weight:700;opacity:0;transition:opacity .2s,transform .2s;white-space:nowrap;max-width:90vw;overflow:hidden;text-overflow:ellipsis}
        .t.on{opacity:1;transform:translate(-50%,0)}
        .c{position:fixed;left:0;top:0;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;border:3px solid #ff6a4d;background:#ff6a4d40;box-shadow:0 0 0 2px #17121cb0;opacity:0;transition:opacity .15s,width .1s,height .1s,margin .1s}
        .c.on{opacity:1}.c.down{width:18px;height:18px;margin:-9px 0 0 -9px;background:#ff6a4d}
        @media(prefers-reduced-motion:reduce){.b,.t{transition:none}}
`;
      const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids); return n; };
      bubTxt = el('div', 'bt'); bubBar = el('i'); bub = el('div', 'b', bubTxt, el('div', 'bar', bubBar)); toast = el('div', 't'); cur = el('div', 'c');
      root.append(css, bub, toast, cur);
    }
    if (host.popover) {
      if (!host.isConnected) document.documentElement.append(host);
      if (!host.matches(':popover-open')) host.showPopover();
      return;
    }
    // Older Chrome: in full screen only the full-screen element is drawn, so move inside it.
    const fs = document.fullscreenElement;
    const parent = fs && fs.tagName !== 'VIDEO' ? fs : document.documentElement;
    if (host.parentNode !== parent) parent.append(host);
  }
  // Re-show after entering or leaving full screen so it stays on top.
  document.addEventListener('fullscreenchange', () => { if (dead || !host) return; if (host.popover && host.matches(':popover-open')) host.hidePopover(); ui(); });
  function showBubble(on) { if (bub) bub.classList.toggle('on', on); }
  function say(e, text) {
    if (!S.toasts || !text) return;
    ui(); toast.textContent = (e ? e + '  ' : '') + text; toast.classList.add('on');
    clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('on'), 1300);
  }

  // ---- The hand's mouse pointer ----
  // The element under a point, looking inside shadow roots too.
  function under(x, y) {
    let el = document.elementFromPoint(x, y);
    for (let i = 0; el?.shadowRoot && i < 20; i++) { const e = el.shadowRoot.elementFromPoint(x, y); if (!e || e === el) break; el = e; }
    return el;
  }
  const mouse = (el, type, x, y, Ev = MouseEvent) => el.dispatchEvent(new Ev(type, { bubbles: true, cancelable: true, composed: true, view: window,
    clientX: x, clientY: y, button: 0, buttons: /down/.test(type) ? 1 : 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
  let hover = null, movedAt = 0;
  function pointer(m) {
    if (!m.on || !S.enabled) { cur?.classList.remove('on'); return; }
    ui();
    const x = m.x * innerWidth, y = m.y * innerHeight;
    cur.style.transform = `translate(${x}px,${y}px)`; cur.classList.add('on'); cur.classList.toggle('down', !!m.down);
    clearTimeout(ct); ct = setTimeout(() => cur.classList.remove('on'), 1500);
    const el = under(x, y), now = performance.now();
    if (!el) return;
    // Moving over things, so menus open and video players show their controls.
    if (el !== hover) {
      if (hover) { mouse(hover, 'pointerout', x, y, PointerEvent); mouse(hover, 'mouseout', x, y); }
      mouse(el, 'pointerover', x, y, PointerEvent); mouse(el, 'mouseover', x, y); hover = el;
    }
    if (now - movedAt > 60 || m.click) { movedAt = now; mouse(el, 'pointermove', x, y, PointerEvent); mouse(el, 'mousemove', x, y); }
    if (m.click) {
      mouse(el, 'pointerdown', x, y, PointerEvent); mouse(el, 'mousedown', x, y);
      el.closest?.('a,button,input,select,textarea,[tabindex],[contenteditable]')?.focus?.({ preventScroll: true });
      mouse(el, 'pointerup', x, y, PointerEvent); mouse(el, 'mouseup', x, y); mouse(el, 'click', x, y);
    }
  }

  // ---- Finding the video and the site's buttons (also inside shadow roots) ----
  // Closed shadow roots are only looked for on custom elements (names with a dash), where players keep them.
  // chrome.dom throws on anything that isn't an HTML element, like the SVG icons all over Netflix and YouTube.
  function shadowOf(el) {
    if (el.shadowRoot) return el.shadowRoot;
    if (!el.localName.includes('-') || !(el instanceof HTMLElement) || !chrome.dom?.openOrClosedShadowRoot) return null;
    try { return chrome.dom.openOrClosedShadowRoot(el); } catch { return null; }
  }
  let roots = null; // the page and every shadow root in it, found once per action
  function allRoots() {
    if (roots) return roots;
    roots = [document];
    for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll('*')) { const sr = shadowOf(el); if (sr) roots.push(sr); }
    return roots;
  }
  const deepAll = sel => allRoots().flatMap(r => [...r.querySelectorAll(sel)]);
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(el).visibility !== 'hidden'; };
  // The video you're watching: the one taking up most of the screen, a playing one before a paused one.
  // If none is on screen (you scrolled down to the comments), the biggest.
  function pickVideo() {
    let best = null, most = 0, big = null, area = 0;
    for (const v of deepAll('video')) {
      if (!v.readyState) continue;
      const r = v.getBoundingClientRect(), a = r.width * r.height;
      const seen = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) * (v.paused ? 1 : 2);
      if (seen > most) { best = v; most = seen; }
      if (a > area) { big = v; area = a; }
    }
    return best || big;
  }
  const SKIP_SEL = ['[data-uia="player-skip-intro"]', '[data-uia="player-skip-recap"]', '[data-uia="player-skip-preplay"]',
    '.atvwebplayersdk-skipelement-button', '.skip__button', '[data-testid="skip-intro-button"]', '[data-testid="skip-recap-button"]',
    '.ytp-skip-ad-button', '.ytp-ad-skip-button', '.ytp-ad-skip-button-modern'];
  const SKIP_TXT = /^\s*(skip|pular|saltar|omitir|passer|ignorer|salta)\b|überspringen\s*$/i;
  // "Skip forward 10 seconds" and "Skip to main content" aren't the button you mean.
  const NOT_SKIP = /\d\s*(s|sec|seg|sek)\b|second|segund|sekund|forward|back|ahead|adelante|atrás|avançar|voltar|navigation|conten|conteúdo|inhalt/i;
  const NEXT_SEL = ['[data-uia="next-episode-seamless-button"]', '[data-uia="next-episode-seamless-button-draining"]', '[data-uia="control-next"]',
    '.atvwebplayersdk-nextupcard-button', '[data-testid="up-next-play-button"]', '.ytp-next-button'];
  const NEXT_TXT = /next episode|próximo episódio|siguiente episodio|épisode suivant|nächste folge|prossimo episodio/i;
  // Known buttons first; otherwise a button with the right words that sits on top of the video.
  function findButton(sels, txt, not) {
    for (const s of sels) for (const el of deepAll(s)) if (visible(el)) return el;
    const v = pickVideo(), vr = v?.getBoundingClientRect();
    const onVideo = el => { if (!vr) return false; const r = el.getBoundingClientRect(); return r.left < vr.right && r.right > vr.left && r.top < vr.bottom && r.bottom > vr.top; };
    for (const el of deepAll('button,[role="button"]')) if (visible(el) && onVideo(el)) {
      const names = [el.textContent, el.getAttribute('aria-label') || ''];
      if (names.some(n => txt.test(n)) && !(not && names.some(n => not.test(n)))) return el;
    }
    return null;
  }

  // ---- Full screen for the player, not the Chrome window ----
  const FULL_SEL = ['.ytp-fullscreen-button', '[data-uia="control-fullscreen-enter"]', '.atvwebplayersdk-fullscreen-button',
    '.vjs-fullscreen-control', '.jw-icon-fullscreen', '[data-plyr="fullscreen"]'];
  const FULL_TXT = /full ?screen|tela cheia|pantalla completa|plein écran|vollbild|schermo intero/i, EXIT_TXT = /exit|leave|sair|salir|quitter|beenden|esci/i;
  const up = el => el.parentElement || el.getRootNode().host || null; // through shadow roots too
  // The site's own full screen button, if it has one on the video.
  function fullButton(v) {
    for (const s of FULL_SEL) for (const el of deepAll(s)) if (visible(el)) return el;
    const vr = v.getBoundingClientRect();
    for (const el of deepAll('button,[role="button"]')) {
      const r = el.getBoundingClientRect(), t = [el.getAttribute('aria-label'), el.title, el.textContent].join(' ');
      if (visible(el) && r.left < vr.right && r.right > vr.left && r.top < vr.bottom && r.bottom > vr.top && FULL_TXT.test(t) && !EXIT_TXT.test(t)) return el;
    }
    return null;
  }
  // The box around the video that holds the player's own buttons: the biggest one that's still about the video's size.
  function playerBox(v) {
    const vr = v.getBoundingClientRect(), most = vr.width * vr.height * 1.3 + 1;
    let box = v;
    for (let el = up(v); el && el !== document.body && el !== document.documentElement; el = up(el)) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height > most) break;
      box = el;
    }
    return box;
  }
  const wentFull = () => new Promise(res => {
    const t0 = Date.now(), f = () => document.fullscreenElement ? res(true) : Date.now() - t0 > 500 ? res(false) : setTimeout(f, 50);
    f();
  });
  // Chrome lets a page go full screen only right after a key press or click. NEED asks the background to give one.
  const NEED = { need: true };
  async function full(m) {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => {}); return 'Full screen off'; }
    const v = pickVideo();
    // A player in a frame: make the frame full screen.
    let frame = null;
    if (!v) for (const f of deepAll('iframe')) { const r = f.getBoundingClientRect(); if (visible(f) && r.width * r.height > (frame ? frame.a : 200 * 150)) frame = { f, a: r.width * r.height }; }
    if (!v && !frame) return 'No video on this page';
    if (!m.again && !navigator.userActivation.isActive) return NEED;
    const b = v && fullButton(v);
    if (b) { b.click(); if (await wentFull()) return 'Full screen'; }
    if (!m.again && !navigator.userActivation.isActive) return NEED;
    try { await (v ? playerBox(v) : frame.f).requestFullscreen(); return 'Full screen'; }
    catch (e) { console.warn('Hand Remote:', e); return 'Chrome didn’t allow full screen here'; }
  }

  // ---- Playing and sound (Chrome can block both until you've clicked or pressed a key on the page) ----
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const blocked = m => window === top && !m.again ? NEED : 'Chrome blocked that here. Click the page once, then try again';
  async function play(v, m) {
    const err = await Promise.race([v.play().then(() => null, e => e), wait(1000)]);
    if (err?.name === 'NotAllowedError') return blocked(m);
    return err && v.paused ? 'This video won’t play right now' : 'Playing';
  }
  // Turns the sound on. Returns something only if Chrome stopped the video because of it.
  async function soundOn(v, m) {
    if (!v.muted) return null;
    const playing = !v.paused;
    v.muted = false;
    if (!playing || navigator.userActivation.hasBeenActive) return null;
    await wait(80);
    if (!v.paused) return null;
    v.muted = true; v.play().catch(() => {});
    return blocked(m);
  }

  // ---- Scrolling: the page, or the biggest box on screen that scrolls (mail, chats and Shorts scroll inside one) ----
  function scroll(d) {
    const root = document.scrollingElement || document.documentElement;
    const room = el => d > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
    // The page itself is held still in full screen, or when the site locks it (html's setting counts, else body's).
    const flow = el => el ? getComputedStyle(el).overflowY : 'visible', html = flow(document.documentElement);
    const fixed = document.fullscreenElement || /hidden|clip/.test(html === 'visible' ? flow(document.body) : html);
    let box = null, area = 0;
    for (const [x, y] of [[.5, .5], [.3, .5], [.7, .5], [.5, .25], [.5, .75]])
      for (let el = under(x * innerWidth, y * innerHeight); el && el !== document.body && el !== root; el = up(el)) {
        const a = el.clientWidth * el.clientHeight;
        if (a > area && a > .2 * innerWidth * innerHeight && el.scrollHeight - el.clientHeight > 40 && /auto|scroll|overlay/.test(getComputedStyle(el).overflowY)) { box = el; area = a; }
      }
    const pageScrolls = !fixed && root.scrollHeight - root.clientHeight > 40;
    const el = pageScrolls && (room(root) > 2 || !box || room(box) <= 2) ? root : box;
    if (!el) return 'Nothing to scroll here';
    if (room(el) <= 2) return d > 0 ? 'Already at the bottom' : 'Already at the top';
    el.scrollBy({ top: d * (el === root ? innerHeight : el.clientHeight) * .6, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return d > 0 ? 'Scrolled down' : 'Scrolled up';
  }

  // ---- Jumping (Netflix needs its own player for this) ----
  function netflixSeek(d) {
    return new Promise(res => {
      const id = Math.random();
      const on = e => { if (e.source === window && e.data?.hrReply === id) { removeEventListener('message', on); res(e.data.ok); } };
      addEventListener('message', on); postMessage({ hrCmd: 'seek', d, id }, '*');
      setTimeout(() => { removeEventListener('message', on); res(false); }, 600);
    });
  }
  async function jump(v, d) {
    if (location.hostname.endsWith('netflix.com') && await netflixSeek(d)) return;
    v.currentTime = Math.max(0, Math.min(v.currentTime + d, (v.duration || Infinity) - 1));
  }
  const SPEEDS = [1, 1.25, 1.5, 2, .75];

  // Returns the message to show, or null when this frame has nothing to act on.
  async function act(m) {
    const a = m.act;
    roots = null;
    if (a === 'scrollDown' || a === 'scrollUp') {
      if (window !== top) return null;
      return scroll(a === 'scrollDown' ? 1 : -1);
    }
    if (a === 'fullscreen') return window === top ? full(m) : null;
    if (a === 'intro') { const b = findButton(SKIP_SEL, SKIP_TXT, NOT_SKIP); if (b) { b.click(); return 'Skipped'; } }
    if (a === 'next') { const b = findButton(NEXT_SEL, NEXT_TXT); if (b) { b.click(); return 'Next episode'; } }
    const v = pickVideo();
    if (!v) return null;
    if (a === 'intro') return 'No Skip button on screen right now';
    if (a === 'next') return 'No next episode button right now';
    switch (a) {
      case 'toggle': if (v.paused) return play(v, m); v.pause(); return 'Paused';
      case 'play': return play(v, m);
      case 'pause': v.pause(); return 'Paused';
      case 'mute': if (v.muted) return await soundOn(v, m) || 'Sound on'; v.muted = true; return 'Muted';
      case 'volUp': case 'volDown': {
        const no = await soundOn(v, m); if (no) return no;
        v.volume = Math.max(0, Math.min(1, Math.round(v.volume * 10 + (a === 'volUp' ? 1 : -1)) / 10));
        return `Volume ${Math.round(v.volume * 100)}%`;
      }
      case 'fwd': await jump(v, m.step); return `+${m.step}s`;
      case 'back': await jump(v, -m.step); return `−${m.step}s`;
      case 'speed': { const r = SPEEDS[(SPEEDS.indexOf(v.playbackRate) + 1) % SPEEDS.length]; v.playbackRate = r; return `Speed ${r}×`; }
    }
    return '';
  }

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (document.visibilityState !== 'visible') return;
    if (m.type === 'act') {
      if (m.sub && window === top) return; // the page already tried; now it's the frames' turn
      act(m).catch(err => { console.warn('Hand Remote:', err); return null; }).then(t => {
        if (t === NEED) return reply(NEED);
        if (t) say(m.e, t);
        // Nothing here and no frames that could hold a player: say so.
        else if (window === top && !document.querySelector('iframe')) say(m.e, 'No video on this page');
        reply({ done: !!t, text: t });
      });
      return true;
    }
    else if (m.type === 'toast') say(m.e, m.text);
    else if (m.type === 'pointer') pointer(m);
    else if (m.type === 'status') {
      if (!S.bubble || !S.enabled) return showBubble(false);
      if (!m.hand) { clearTimeout(bt); bt = setTimeout(() => showBubble(false), 1500); return; }
      ui(); clearTimeout(bt);
      bubTxt.textContent = m.text; bubBar.style.width = (m.prog * 100).toFixed(1) + '%'; showBubble(true);
      bt = setTimeout(() => showBubble(false), 2500);
    }
  });
})();
