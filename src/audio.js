// Âm thanh cảnh báo (Web Audio), rung và giọng nói. Đọc cài đặt từ settings.js.
import {settings} from './settings.js';

let ac = null, master = null, lastSpeak = 0;

// Tệp âm thanh cảnh báo (public/audio/<khoá>.mp3). Tải sớm, giải mã khi đã có AudioContext; thiếu tệp thì dùng âm tổng hợp bên dưới.
const FILES = ["microsleep", "drowsy", "distracted", "noface", "impaired", "camlost"];
const raw = {}, buf = {}, pending = [];
for (const k of FILES) {
  raw[k] = fetch(new URL("audio/" + k + ".mp3", document.baseURI).href).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
}
function decodeAll() {
  if (!ac) return;
  for (const k of FILES) if (!buf[k] && raw[k]) {
    const p = raw[k]; raw[k] = null;
    pending.push(p.then(b => b && new Promise((ok, no) => ac.decodeAudioData(b, ok, no))).then(d => { if (d) buf[k] = d; }).catch(() => {}));
  }
}
// Có tệp âm thanh đã giải mã cho khoá này chưa (khi có, bỏ đọc giọng nói tổng hợp để không chồng tiếng).
export const loaded = () => Promise.all(pending);
export const hasFile = k => !!buf[k];
// Thời lượng tệp (ms), 0 nếu chưa có: dùng để không phát chồng lên chính nó.
export const fileMs = k => buf[k] ? buf[k].duration * 1000 : 0;

export function audio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
  try { if ('speechSynthesis' in window && !audio.done) { audio.done = 1; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); decodeAll(); } catch (e) {}
}

// Âm thanh: mỗi trạng thái một kiểu âm riêng. note = [tần số Hz, thời lượng s, dạng sóng, tần số kết thúc]
export const SOUNDS = {
  microsleep:{every:1300,vib:[500,120,500],say:'Cảnh báo! Bạn đang ngủ gật. Dừng xe ngay.',sayEvery:8000,notes:[[1600,.38,'sawtooth',700],[1600,.38,'sawtooth',700],[1600,.38,'sawtooth',700]]},
  drowsy:{every:5000,vib:[250,100,250],say:'Bạn có dấu hiệu buồn ngủ. Hãy tìm chỗ dừng nghỉ.',sayEvery:20000,notes:[[1046,.2],[784,.2],[523,.4]]},
  distracted:{every:2500,vib:[150,80,150],say:'Hãy tập trung nhìn đường.',sayEvery:12000,notes:[[1900,.09],[1900,.09],[1900,.09],[1900,.09]]},
  noface:{every:4000,vib:[300],say:'Không thấy tài xế. Hãy chỉnh lại camera.',sayEvery:20000,notes:[[440,.32,'square',380],[440,.32,'square',380]]},
  impaired:{every:7000,vib:[300,150,300],say:'Phát hiện dấu hiệu bất thường. Hãy kiểm tra tình trạng tài xế.',sayEvery:30000,notes:[[660,.25],[880,.25],[660,.25],[880,.25]]},
  camlost:{every:3000,vib:[600],say:'Mất tín hiệu camera.',sayEvery:15000,notes:[[300,.7,'sawtooth',250]]},
  event:{notes:[[1320,.12,'sine'],[1760,.2,'sine']]}
};

function out() {
  if (!ac) return null;
  if (!master) { const c = ac.createDynamicsCompressor(); c.threshold.value = -18; c.ratio.value = 6; master = ac.createGain(); master.connect(c).connect(ac.destination); }
  master.gain.value = +settings.vol * 1.6;
  return master;
}

// Một kênh phát duy nhất: tại một thời điểm chỉ có MỘT cảnh báo kêu.
// Khi nhiều điều kiện cùng xảy ra, cảnh báo nghiêm trọng hơn được phát và chặn/ngắt cảnh báo nhẹ hơn.
const PRIORITY = {microsleep: 6, camlost: 5, drowsy: 4, impaired: 3, noface: 2, distracted: 1, event: 0};
let cur = null; // {key, pri, until (ms, performance.now), stop()}
const active = () => cur && performance.now() < cur.until ? cur : null;
// Có cảnh báo nặng hơn (hoặc bằng, đang kêu) khoá này không?
export const blocked = key => { const c = active(); return !!c && c.key !== key && c.pri >= (PRIORITY[key] || 0); };
export function silence() { if (cur) { try { cur.stop(); } catch (e) {} cur = null; } try { speechSynthesis.cancel(); } catch (e) {} }

export function play(key, force) {
  const S_ = SOUNDS[key]; if (!S_) return false; const m = out(), pri = PRIORITY[key] || 0;
  const c = active();
  if (c && !force) { if (c.pri >= pri) return false; silence(); }   // đang có tiếng nặng hơn/bằng → bỏ qua; nhẹ hơn → ngắt
  else if (c && force) silence();
  if ((settings.snd || force) && m && buf[key]) {
    const s = ac.createBufferSource(); s.buffer = buf[key]; s.connect(m); s.start();
    cur = {key, pri, until: performance.now() + buf[key].duration * 1000, stop: () => s.stop()};
  } else if ((settings.snd || force) && m) {
    let t = ac.currentTime + .02; const oscs = [];
    for (const [f, d, type = 'square', f2] of S_.notes) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.linearRampToValueAtTime(f2, t + d); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.9, t + .015); g.gain.setValueAtTime(.9, t + d - .03); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(m); o.start(t); o.stop(t + d + .02); oscs.push(o); t += d + .06; }
    cur = {key, pri, until: performance.now() + (t - ac.currentTime) * 1000, stop: () => oscs.forEach(o => o.stop())};
  }
  if (settings.vib && S_.vib && navigator.vibrate) try { navigator.vibrate(S_.vib); } catch (e) {}
  return true;
}

export function speak(t, force) {
  if (!settings.tts || !('speechSynthesis' in window)) return;
  const n = performance.now(); if (!force && n - lastSpeak < 6000) return; lastSpeak = n;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'vi-VN'; u.volume = 1; u.rate = 1.05; const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith('vi')); if (v) u.voice = v; speechSynthesis.speak(u); } catch (e) {}
}
