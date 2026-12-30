const C='qr-stamper-v1.5';
const A=['./','index.html','style.css','app.js','manifest.webmanifest','lib/qrcode.js','lib/jszip.min.js','default-template.png','icons/apple-touch-icon.png','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(A.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('qr-stamper-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(u.pathname.endsWith('/version.json')||e.request.method!=='GET'||u.origin!==location.origin)return;
  if(e.request.mode==='navigate'){
    const scopeUrl=new URL('./',self.registration.scope);
    const isRoot=u.pathname===scopeUrl.pathname||u.pathname===scopeUrl.pathname+'index.html';
    if(!isRoot){
      e.respondWith(fetch(e.request).catch(()=>Response.redirect(scopeUrl.href,302)));
      return;
    }
    e.respondWith(caches.open(C).then(c=>c.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)).catch(()=>c.match('./'))));
    return;
  }
  e.respondWith(caches.open(C).then(c=>c.match(e.request).then(r=>r||fetch(e.request))));
});