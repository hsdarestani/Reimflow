const key='rf-studio-1',files=['./','./index.html','./studio.js','./mix.js','./words.json']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{if(files.some(f=>new URL(f,self.location).href===e.request.url.split("#")[0]))e.respondWith(caches.open(key).then(async c=>(await c.match(e.request.url.split("#")[0]))||fetch(e.request)))}
