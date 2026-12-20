// Cài đặt người dùng: lưu trong localStorage, dùng chung cho trang giám sát và trang cài đặt.
const KEY = 'dms-settings';
export const DEFAULTS = {sens: 1, micro: 1500, fps: 15, mir: true, snd: true, vol: 1, tts: true, vib: true};
export const settings = {...DEFAULTS};
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  for (const k of Object.keys(DEFAULTS)) if (typeof saved[k] === typeof DEFAULTS[k]) settings[k] = saved[k];
} catch (e) {}
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) {}
}
export function reset() {
  Object.assign(settings, DEFAULTS);
  save();
}
