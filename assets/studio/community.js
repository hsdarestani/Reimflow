;(()=>{
 const el=document.createElement('details')
 el.id='community'
 el.innerHTML='<summary><i class="ph-bold ph-users-three"></i> Community-Reime</summary><p>Nur den Suchbegriff senden. Beim Einfügen zählen wir die Nutzung des Vorschlags anonym pro Browser.</p><button type="button">Freigegebene Reime suchen</button><div aria-live="polite"></div>'
 document.getElementById('searchtools').after(el)
 const q=document.getElementById('query'), out=el.lastElementChild
 const api=async data=>{
  const res=await fetch('/api/arena',data?{method:'POST',headers:{'Content-Type':'application/json','X-Arena':'1'},body:JSON.stringify(data)}:{cache:'no-store'})
  if(!res.ok)throw Error()
  return res.json()
 }
 q.addEventListener('input',()=>out.replaceChildren())
 el.querySelector('button').onclick=async()=>{
  const text=q.value.trim()
  if(!text)return q.focus()
  out.textContent='Suche …'
  try{
   await api()
   const {items}=await api({action:'search',query:text})
   if(q.value.trim()!==text)return
   out.textContent=items.length?'':'Noch keine geprüften Vorschläge.'
   for(const [id,word,style] of items){
    const btn=document.createElement('button')
    btn.textContent=word+' · '+style+' +'
    btn.onclick=()=>{put(word);api({action:'use',id}).catch(()=>{})}
    out.append(btn)
   }
  }catch{out.textContent='Suche gerade nicht verfügbar.'}
 }
 el.ontoggle=()=>{
  if(el.open&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   el.classList.add('animate__animated','animate__fadeInUp')
   el.addEventListener('animationend',()=>el.classList.remove('animate__fadeInUp'),{once:true})
  }
 }
 const css=document.createElement('style')
 css.textContent='#community{margin:12px 0;font-size:14px;--animate-duration:.25s}#community summary{cursor:pointer;padding:7px 0}#community i{vertical-align:middle;font-size:18px}#community button{margin:4px}'
 document.head.append(css)
})()
