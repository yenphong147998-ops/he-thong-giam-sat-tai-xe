// Service worker: lưu trước toàn bộ ứng dụng (kiểu Squoosh) để chạy hoàn toàn offline.
// Mỗi lần phát hành: tăng "version" trong package.json. Bản mới chờ đến khi người dùng bấm "Cập nhật".
// VERSION và FILES được vite.config.js ghi đè khi build (npm run build); hai dòng dưới chỉ là giá trị mặc định.
const VERSION='dev'; /*VERSION*/
const CACHE='dms-'+VERSION;
const FILES=['./','./index.html']; /*FILES*/
// Netlify (pretty URLs) chuyển /settings.html -> /settings. Phản hồi "redirected" không dùng được để trả lời một lần điều hướng trang,
// nên khi lưu vào cache phải bỏ cờ này bằng cách tạo lại Response.
const store=async(c,f)=>{const res=await fetch(new Request(f,{cache:'reload'}));if(!res.ok)throw new Error(f+' '+res.status);await c.put(f,res.redirected?new Response(res.body,{status:res.status,statusText:res.statusText,headers:res.headers}):res)};
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.all(FILES.map(f=>store(c,f)))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('dms-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('message',e=>{
  if(e.data==='skip-waiting')self.skipWaiting();
  else if(e.data==='status')caches.open(CACHE).then(c=>c.keys()).then(k=>e.source&&e.source.postMessage({type:'status',version:VERSION,cached:k.length,total:FILES.length}));
});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  if(r.mode==='navigate'){
    // Netlify "pretty URLs" đổi /settings.html thành /settings: thử cả bản có đuôi .html trước khi quay về trang chủ.
    const u=new URL(r.url),p=u.pathname.replace(/\/$/,''),opt={ignoreSearch:true,cacheName:CACHE};
    e.respondWith(caches.match(r,opt).then(x=>x||(p&&!p.endsWith('.html')?caches.match(u.origin+p+'.html',opt):0)).then(x=>x||caches.match('./index.html',{cacheName:CACHE})).then(x=>x||fetch(r)));return}
  e.respondWith(caches.match(r,{ignoreSearch:true,cacheName:CACHE}).then(x=>x||fetch(r)));
});
