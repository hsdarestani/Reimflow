const cache='rf-arena-v1'
self.addEventListener('install',event=>event.waitUntil(caches.open(cache).then(c=>c.addAll(['duel.webp','modes.webp','anton.woff2','body.woff2'].map(n=>'/assets/arena/'+n)))))
self.addEventListener('fetch',event=>{
 const u=new URL(event.request.url)
 if(u.origin!==location.origin||event.request.method!=='GET')return
 if(u.pathname.startsWith('/assets/arena/')&&/\.(webp|woff2|wav|svg)$/.test(u.pathname)){
  event.respondWith(caches.open(cache).then(async c=>{
    const hit=await c.match(event.request)
    if(hit)return hit
    const response=await fetch(event.request)
    if(response.status===200)await c.put(event.request,response.clone())
    return response
  }))
 }else if(event.request.mode==='navigate'&&['/','/arena/','/assets/arena/'].includes(u.pathname)){
  event.respondWith(fetch(event.request).catch(()=>new Response('<body style="background:#101011;color:white;padding:10%;font:24px sans-serif"><h2>ReimFlow</h2>Zum Spielen brauchst du Internet.<p><a style="color:#d0ff17" href="/">Erneut versuchen</a>',{headers:{'Content-Type':'text/html;charset=utf-8'}})))
 }
})
