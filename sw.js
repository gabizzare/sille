// Increment with every release that changes shell files. Never cache personal exports or sensor results.
const CACHE='bebesuivi-shell-v1.3.0';
const SHELL=['./','./index.html','./styles.css','./src/app.js','./src/domain.js','./src/storage.js','./src/sensors.js','./src/accounts.js','./src/feedback.js','./src/feedback-voice.js','./src/journal-data.js','./src/journal-sync.js','./manifest.webmanifest','./icons/icon.svg','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png','./icons/apple-touch-icon.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)));});
// A new worker waits for all app tabs to close, avoiding mixed-version sessions during an activity.
self.addEventListener('activate',event=>{event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('bebesuivi-shell-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()]));});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin)return;
  const base=new URL('./',self.location.href);
  if(url.pathname.startsWith(new URL('./api/',base).pathname))return;
  if(req.mode==='navigate'&&url.pathname.startsWith(base.pathname)){
    event.respondWith(caches.open(CACHE).then(async cache=>{const cached=await cache.match(new URL('./index.html',base));return cached??fetch(req);}));return;
  }
  const allowed=SHELL.some(path=>new URL(path,base).pathname===url.pathname);if(!allowed)return;
  event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(req,{ignoreSearch:true}))??fetch(req)));
});
