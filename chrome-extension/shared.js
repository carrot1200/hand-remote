// Things the background, the camera page and the settings page all use.
export const GESTURES = [
  { id: 'Open_Palm', e: '✋', name: 'Open hand', how: 'Flat hand facing the camera, held still', def: 'toggle' },
  { id: 'Victory', e: '✌️', name: 'Peace sign', how: 'Index and middle finger up, spread apart in a V', def: 'intro' },
  { id: 'Pointing_Up', e: '☝️', name: 'Point', how: 'Only your index finger out. Move your hand to move the pointer; pinch thumb and finger to click', def: 'pointer' },
  { id: 'Closed_Fist', e: '✊', name: 'Fist', how: 'Close your hand', def: 'mute' },
  { id: 'Thumb_Up', e: '👍', name: 'Thumb up', how: 'Keep holding to keep turning it up', def: 'volUp' },
  { id: 'Thumb_Down', e: '👎', name: 'Thumb down', how: 'Keep holding to keep turning it down', def: 'volDown' },
  { id: 'Thumb_Right', e: '👍', name: 'Thumb to the right', how: 'Fist with the thumb out to your right, like hitchhiking', def: 'nextTab' },
  { id: 'Thumb_Left', e: '👍', name: 'Thumb to the left', how: 'Fist with the thumb out to your left', def: 'prevTab' },
  { id: 'OK_Sign', e: '👌', name: 'OK sign', how: 'Thumb and index tips touching, other fingers up', def: 'fullscreen' },
  { id: 'Two_Up', e: '👆', name: 'Finger gun up', how: 'Index and middle finger out and together, like a finger gun, pointing up. Keep holding to keep going', def: 'scrollUp' },
  { id: 'Two_Down', e: '👇', name: 'Finger gun down', how: 'Finger gun pointing down. Keep holding to keep going', def: 'scrollDown' },
  { id: 'Two_Left', e: '👈', name: 'Finger gun left', how: 'Finger gun pointing to your left. Keep holding to keep going', def: 'back' },
  { id: 'Two_Right', e: '👉', name: 'Finger gun right', how: 'Finger gun pointing to your right. Keep holding to keep going', def: 'fwd' },
  { id: 'Swipe_Right', e: '➡️', name: 'Flick right', how: 'Quick sweep to your right from a still hand', def: 'fwd' },
  { id: 'Swipe_Left', e: '⬅️', name: 'Flick left', how: 'Quick sweep to your left from a still hand', def: 'back' },
  { id: 'Swipe_Up', e: '⬆️', name: 'Flick up', how: 'Like swiping a phone screen up', def: 'scrollDown' },
  { id: 'Swipe_Down', e: '⬇️', name: 'Flick down', how: 'Like swiping a phone screen down', def: 'scrollUp' },
  { id: 'ILoveYou', e: '🤟', name: 'Rock-on sign', how: 'Index and pinky out, thumb in or out. Hold 1 second', def: 'lock' },
];

export const ACTS = {
  none: () => 'Nothing',
  toggle: () => 'Play / pause',
  play: () => 'Play',
  pause: () => 'Pause',
  intro: () => 'Skip intro / recap',
  next: () => 'Next episode',
  pointer: () => 'Mouse pointer (pinch to click)',
  nextTab: () => 'Next tab',
  prevTab: () => 'Previous tab',
  fullscreen: () => 'Full screen on / off',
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
export const REPEAT = new Set(['volUp', 'volDown', 'fwd', 'back', 'scrollDown', 'scrollUp']);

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
