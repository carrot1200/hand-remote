// Key names (as people and Claude write them) to Windows key codes. ext: keys Windows marks as "extended".
const VK = { return: 13, enter: 13, tab: 9, space: 32, backspace: 8, escape: 27, esc: 27, delete: [46, 1], del: [46, 1], insert: [45, 1], home: [36, 1], end: [35, 1],
  page_up: [33, 1], pageup: [33, 1], prior: [33, 1], page_down: [34, 1], pagedown: [34, 1], next: [34, 1], left: [37, 1], up: [38, 1], right: [39, 1], down: [40, 1],
  ctrl: 17, control: 17, control_l: 17, control_r: [163, 1], shift: 16, shift_l: 160, shift_r: 161, alt: 18, alt_l: 164, alt_r: [165, 1], option: 18,
  super: [91, 1], super_l: [91, 1], win: [91, 1], windows: [91, 1], cmd: [91, 1], meta: [91, 1], menu: [93, 1], apps: [93, 1], caps_lock: 20, capslock: 20, num_lock: [144, 1], scroll_lock: 145, pause: 19, print: [44, 1], printscreen: [44, 1],
  minus: 189, hyphen: 189, equal: 187, plus: 187, comma: 188, period: 190, dot: 190, slash: 191, backslash: 220, semicolon: 186, apostrophe: 222, quote: 222, grave: 192, bracketleft: 219, bracketright: 221,
  '-': 189, '=': 187, ',': 188, '.': 190, '/': 191, '\\': 220, ';': 186, "'": 222, '`': 192, '[': 219, ']': 221,
  kp_enter: [13, 1], kp_add: 107, kp_subtract: 109, kp_multiply: 106, kp_divide: [111, 1], kp_decimal: 110,
  volume_mute: [173, 1], volume_down: [174, 1], volume_up: [175, 1], media_next: [176, 1], media_prev: [177, 1], media_stop: [178, 1], media_play_pause: [179, 1], xf86audiomute: [173, 1], xf86audiolowervolume: [174, 1], xf86audioraisevolume: [175, 1], xf86audionext: [176, 1], xf86audioprev: [177, 1], xf86audioplay: [179, 1] };
for (let i = 1; i <= 24; i++) VK['f' + i] = 111 + i;
for (let i = 0; i <= 9; i++) { VK[i] = 48 + i; VK['kp_' + i] = 96 + i; }
for (let i = 0; i < 26; i++) VK[String.fromCharCode(97 + i)] = 65 + i;

// "ctrl+shift+T" → [{ vk, ext }, ...]. Throws on a name it doesn't know.
export function parseKeys(text) {
  const t = String(text).trim(); if (!t) throw new Error('No key given');
  const parts = t === '+' ? ['plus'] : t.replace(/\+\+$/, '+plus').split('+');
  return parts.map(p => {
    const v = VK[p.trim().toLowerCase().replace(/[ -](?=.)/g, '_')] ?? VK[p.trim().toLowerCase()];
    if (v == null) throw new Error(`Unknown key "${p.trim()}"`);
    return Array.isArray(v) ? { vk: v[0], ext: true } : { vk: v, ext: false };
  });
}
