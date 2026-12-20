import {settings, save, reset} from './settings.js';
import {audio, play, speak, hasFile, loaded, SOUNDS} from './audio.js';

const $ = id => document.getElementById(id);
const KEYS = ['sens', 'micro', 'fps', 'mir', 'snd', 'vol', 'tts', 'vib'];

function show() {
  for (const k of KEYS) {
    const el = $(k);
    if (el.type === 'checkbox') el.checked = !!settings[k]; else el.value = String(settings[k]);
  }
}
for (const k of KEYS) {
  const el = $(k);
  el.addEventListener('input', () => {
    settings[k] = el.type === 'checkbox' ? el.checked : +el.value;
    save();
  });
}
show();

$('bTest').onclick = async () => {
  audio();
  const k = $('tSel').value;
  await loaded();
  play(k, true);
  if (SOUNDS[k].say && !hasFile(k)) speak(SOUNDS[k].say, true);
};
$('bReset').onclick = () => { reset(); show(); };
