// Runs inside Netflix's own page: Netflix breaks if a video's time is changed directly,
// so jumps go through Netflix's player instead.
if (!window.__hrSeek) addEventListener('message', window.__hrSeek = (e) => {
  if (e.source !== window || e.data?.hrCmd !== 'seek') return;
  let ok = false;
  try {
    const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
    const ids = vp.getAllPlayerSessionIds();
    const p = vp.getVideoPlayerBySessionId(ids[ids.length - 1]);
    p.seek(Math.max(0, p.getCurrentTime() + e.data.d * 1000));
    ok = true;
  } catch {}
  postMessage({ hrReply: e.data.id, ok }, '*');
});
