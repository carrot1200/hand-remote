// Things the background, the camera page and the settings page all use.
export const GESTURES = [
  { id: 'Open_Palm', e: '✋', name: 'Open hand', how: 'Flat hand facing the camera, held still', def: 'toggle' },
  { id: 'Victory', e: '✌️', name: 'Peace sign', how: 'Index and middle finger up', def: 'intro' },
  { id: 'Pointing_Up', e: '☝️', name: 'Point up', how: 'Only your index finger up', def: 'next' },
  { id: 'Closed_Fist', e: '✊', name: 'Fist', how: 'Close your hand', def: 'mute' },
  { id: 'Thumb_Up', e: '👍', name: 'Thumb up', how: 'Keep holding to keep turning it up', def: 'volUp' },
  { id: 'Thumb_Down', e: '👎', name: 'Thumb down', how: 'Keep holding to keep turning it down', def: 'volDown' },
  { id: 'Swipe_Right', e: '👉', name: 'Flick right', how: 'Quick sweep to your right from a still hand', def: 'fwd' },
  { id: 'Swipe_Left', e: '👈', name: 'Flick left', how: 'Quick sweep to your left from a still hand', def: 'back' },
  { id: 'Swipe_Up', e: '👆', name: 'Flick up', how: 'Like swiping a phone screen up', def: 'scrollDown' },
  { id: 'Swipe_Down', e: '👇', name: 'Flick down', how: 'Like swiping a phone screen down', def: 'scrollUp' },
  { id: 'ILoveYou', e: '🤟', name: 'Rock-on sign', how: 'Thumb, index and pinky out. Hold 1 second', def: 'lock' },
];

export const ACTS = {
  none: () => 'Nothing',
  toggle: () => 'Play / pause',
  play: () => 'Play',
  pause: () => 'Pause',
  intro: () => 'Skip intro / recap',
  next: () => 'Next episode',
  fwd: S => `Jump ahead ${S.step}s`,
  back: S => `Jump back ${S.step}s`,
  mute: () => 'Mute / unmute',
  volUp: () => 'Volume up',
  volDown: () => 'Volume down',
  speed: () => 'Change speed',
  scrollDown: () => 'Scroll down',
  scrollUp: () => 'Scroll up',
  lock: () => 'Lock / unlock remote',
};
export const label = (a, S) => (ACTS[a] || ACTS.none)(S);
export const REPEAT = new Set(['volUp', 'volDown', 'fwd', 'back']);

export const DEFAULTS = {
  map: Object.fromEntries(GESTURES.map(g => [g.id, g.def])),
  step: 10, hold: 350, swipe: 18,
  enabled: false, locked: false, bubble: true, toasts: true, camera: '',
};

export async function getSettings() {
  const s = await chrome.storage.local.get(null);
  const S = { ...DEFAULTS, ...s, map: { ...DEFAULTS.map, ...(s.map || {}) } };
  for (const k in S.map) if (!(S.map[k] in ACTS)) S.map[k] = 'none';
  return S;
}
