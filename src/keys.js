// Capture shortcut: from a keyboard event to what Windows registers. Pure.
// A shortcut is {modifiers, key, text}: MOD_* flags, virtual key (the same number as keyCode in WebView2) and its name.

export const DEFAULT_SHORTCUT = { modifiers: 6, key: 120, text: 'Ctrl+Shift+F9' };
export const NO_SHORTCUT = { modifiers: 0, key: 0, text: '' };

const NAMES = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 19: 'Pause', 32: 'Space', 33: 'Page Up', 34: 'Page Down', 35: 'End', 36: 'Home',
  37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 44: 'Print Screen', 45: 'Insert', 46: 'Delete',
  106: 'Num *', 107: 'Num +', 109: 'Num -', 110: 'Num .', 111: 'Num /', 145: 'Scroll Lock',
};
const ALONE = (k) => (k >= 112 && k <= 135) || k === 19 || k === 44 || k === 145; // keys nobody types with

function keyName(e) {
  const k = e.keyCode;
  if (NAMES[k]) return NAMES[k];
  if (k >= 112 && k <= 135) return `F${k - 111}`;
  if (k >= 96 && k <= 105) return `Num ${k - 96}`;
  if ((k >= 48 && k <= 57) || (k >= 65 && k <= 90)) return String.fromCharCode(k);
  return k >= 186 && k <= 226 && e.key.length === 1 ? e.key.toUpperCase() : null;
}

/** The shortcut in this event, or null while only modifiers are down or the key cannot be used alone. */
export function shortcutOf(e) {
  const name = keyName(e);
  const held = [[e.ctrlKey, 2, 'Ctrl'], [e.altKey, 1, 'Alt'], [e.shiftKey, 4, 'Shift'], [e.metaKey, 8, 'Win']].filter(([on]) => on);
  // Shift alone still types.
  if (!name || (!ALONE(e.keyCode) && !held.some(([, flag]) => flag !== 4))) return null;
  return { modifiers: held.reduce((sum, [, flag]) => sum + flag, 0), key: e.keyCode, text: [...held.map(([, , n]) => n), name].join('+') };
}
