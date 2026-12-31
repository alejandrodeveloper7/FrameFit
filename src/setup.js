// The common base with the data of this app. Everything that shows a text imports `t` from here.
import { createBase } from './common/base.js';
import { TEXTS } from './i18n.js';
import { appVersion, openUrl } from './host.js';

export const REPO = 'alejandrodeveloper7/FrameFit';
/** Variables of styles.css that follow the background color. */
const GREYS = 'bg panel panel2 line line2 dim faint field hover hover-line on pop thumb'.split(' ');
let changed = () => {};
/** `fn(name)` runs when the person changes the language or a color. */
export const onBaseChange = (fn) => { changed = fn; };
export const base = createBase({ app: 'FrameFit', repo: REPO, texts: TEXTS, greys: GREYS, version: await appVersion(), openUrl, onChange: (name) => changed(name) });
export const t = base.t;
/** Message of something that failed. Rust answers "id" or "id detail" (see `err.` in i18n.js); any other text is shown as it is. */
export function failText(e) {
  const [, id, detail] = /^([a-zA-Z]+)(?: (.+))?$/s.exec(String(e)) || [];
  return id && `err.${id}` in TEXTS.en ? t(`err.${id}`, detail) : String(e);
}
