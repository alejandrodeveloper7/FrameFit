// The only file that knows about Tauri. One function per Rust command.
const T = window.__TAURI__;
const call = (name, args) => T.core.invoke(name, args);

export const desktopInfo = () => call('desktop_info');
export const setArea = (area) => call('set_area', { area });
export const showFrame = (on) => call('show_frame', { on });
export const listWindows = () => call('list_windows');
export const placeWindow = (id, area, inside) => call('place_window', { id, area, inside });
export const setHotkey = ({ modifiers, key }) => call('set_hotkey', { modifiers, key });
export const captureFrame = (options) => call('capture_frame', options);
export const preview = () => call('preview');
export const reveal = (path) => call('reveal', { path });
export const setAccent = (color) => call('set_accent', { color });
/** Version of the running app, or '' when unknown. */
export const appVersion = () => T.app.getVersion().catch(() => '');
/** Open a page in the browser. main.rs only accepts pages of this repository. */
export const openUrl = (url) => call('open_url', { url });
export const pickFolder = (defaultPath, title) => T.dialog.open({ directory: true, defaultPath, title });
export const onFrameMoved = (f) => T.event.listen('frame-moved', (e) => f(e.payload));
export const onHotkey = (f) => T.event.listen('capture-hotkey', () => f());
