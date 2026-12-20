// Service worker: lưu trước toàn bộ ứng dụng (kiểu Squoosh) để chạy hoàn toàn offline.
// Mỗi lần phát hành: tăng "version" trong package.json. Bản mới chờ đến khi người dùng bấm "Cập nhật".
// VERSION và FILES được vite.config.js ghi đè khi build (npm run build); hai dòng dưới chỉ là giá trị mặc định.
const VERSION='dev'; /*VERSION*/
const CACHE='dms-'+VERSION;
const FILES=['./','./index.html']; /*FILES*/
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('dms-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('message',e=>{
  if(e.data==='skip-waiting')self.skipWaiting();
  else if(e.data==='status')caches.open(CACHE).then(c=>c.keys()).then(k=>e.source&&e.source.postMessage({type:'status',version:VERSION,cached:k.length,total:FILES.length}));
});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  if(r.mode==='navigate'){e.respondWith(caches.match(r,{ignoreSearch:true,cacheName:CACHE}).then(x=>x||caches.match('./index.html',{cacheName:CACHE})).then(x=>x||fetch(r)));return}
  e.respondWith(caches.match(r,{ignoreSearch:true,cacheName:CACHE}).then(x=>x||fetch(r)));
});
