const key='rf-studio-1',files=['./','./index.html','./studio.js','./mix.js','./design.js','./design.css','./motion.js','./motion.css','./words.json','./manifest.webmanifest','./rf180.png','./rf192.png','./rf512.png']
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(files.map(f=>new Request(new URL(f,self.location),{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
 await self.clients.claim()
 await Promise.all((await caches.keys()).filter(k=>k.startsWith('rf-studio-')&&k!==key).map(k=>caches.delete(k)))
})())
self.onfetch=e=>{
 if(e.request.method!=='GET')return
 const u=new URL(e.request.url)
 u.search=u.hash=''
 const file=files.find(f=>new URL(f,self.location).href===u.href)
 if(!file)return
 e.respondWith((async()=>{
 const c=await caches.open(key)
 if(file==='./'||file==='./index.html'){
  try{
   const r=await fetch(e.request,{cache:'no-cache'})
   if(r.ok){await c.put(u.href,r.clone()).catch(()=>{});return r}
   return await c.match(u.href)||r
  }catch(err){const saved=await c.match(u.href);if(saved)return saved;throw err}
 }
 return await c.match(u.href)||fetch(e.request)
 })())
}
