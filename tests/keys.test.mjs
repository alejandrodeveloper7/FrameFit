import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHORTCUT, shortcutOf } from '../src/keys.js';

const press = (keyCode, key, held = '') => shortcutOf({ keyCode, key, ctrlKey: held.includes('c'), altKey: held.includes('a'), shiftKey: held.includes('s'), metaKey: held.includes('w') });

test('shortcuts with modifiers', () => {
  assert.deepEqual(press(120, 'F9', 'cs'), DEFAULT_SHORTCUT);
  assert.deepEqual(press(83, 's', 'ca'), { modifiers: 3, key: 83, text: 'Ctrl+Alt+S' });
  assert.deepEqual(press(192, 'ñ', 'cw'), { modifiers: 10, key: 192, text: 'Ctrl+Win+Ñ' });
  assert.equal(press(100, '4', 'c').text, 'Ctrl+Num 4');
});

test('function keys and Print Screen work alone, typing keys do not', () => {
  assert.equal(press(119, 'F8').text, 'F8');
  assert.equal(press(44, 'PrintScreen').text, 'Print Screen');
  assert.equal(press(65, 'a'), null);
  assert.equal(press(65, 'A', 's'), null);
  assert.equal(press(17, 'Control', 'c'), null);
  assert.equal(press(16, 'Shift', 'cs'), null);
});
