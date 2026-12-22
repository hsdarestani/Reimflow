const $=q=>document.querySelector(q), article=$('article'), tabs=$('.tabs')
const motion=!matchMedia('(prefers-reduced-motion: reduce)').matches
const icon=n=>'<i data-lucide="'+n+'"></i>'
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const round=()=>Math.max(0,Math.min(2,Number(location.hash.slice(1)) -1 || 0))
let state, busy=false, sample
async function api(data){
 const r=await fetch('/api/arena',data?{method:'POST',headers:{'Content-Type':'application/json','X-Arena':'1'},body:JSON.stringify(data)}:{cache:'no-store'})
 const result=await r.json()
 if(!r.ok)throw Error(result.error||result.message||'Bitte später erneut versuchen.')
 return result
}
async function load(data={},init=false){
 if(busy)return
 busy=true;$('#err').textContent=''
 document.querySelectorAll('main button').forEach(b=>b.disabled=true)
 try{
   let first=init?await api():null
   let r=round()
   let res=first&&r===0?first:await api({round:r,...data})
   sample=null
   if(data.action==='practice')sample=res
   else state=res
   if(data.action==='erase')$('dialog').close()
   paint()
   if(motion&&['submit','vote'].includes(data.action))window.confetti?.({particleCount:58,spread:85,origin:{y:.68},colors:['#c0fd57','#b7a0ff','#ffffff'],disableForReducedMotion:true})
 }catch(e){$('#err').textContent=e.message;if(!state)article.innerHTML='<button data-go="retry">Erneut laden</button>'}
 finally{busy=false;document.querySelectorAll('main button').forEach(b=>b.disabled=false)}
}
const go=(n,l,i='',cls='')=>'<button type="button" class="'+cls+'" data-go="'+n+'">'+(i?icon(i):'')+l+'</button>'
function match(m){
 if(!m)return '<p>Keine verlässliche Aussprache gefunden.</p>'
 const line=s=>'<div class="letters">'+[...s].map((x,i)=>'<b class="'+(i>=s.length-m.count?'hit':'')+'">'+esc(({I:'AI',U:'AU',Y:'OI'})[x]||x.toUpperCase())+'</b>').join('')+'</div>'
 return line(m.target)+line(m.answer)+'<p class="sub">'+m.count+' passende Vokale vom Ende her · geschätzte Aussprache</p>'
}
function paint(){
 const s=state,r=s.round
 tabs.innerHTML=[0,1,2].map(n=>go(n,'Runde 0'+(n+1),s.voted.includes(n)?'check-check':s.done.includes(n)?'check':'',r===n?'active':'')).join('')
 let head='<small>Challenge 0'+(r+1)+' / 03</small><h2>'+esc(s.prompt)+'</h2>'
 if(!s.answer){
   article.innerHTML=head+'<p>'+esc(s.hint)+'</p><form><input type="text" aria-label="Dein Reim" placeholder="Dein Reim …" maxlength="60" minlength="2" required autocomplete="off" value="'+esc(sample?.answer||'')+'">'+
   (sample?'<div class="result"><small>Training · nicht gespeichert</small>'+match(sample.match)+'</div>':'')+
   '<label><input id="battle" type="checkbox">Im Battle mitspielen und meinen eigenen Reim anonym zeigen.</label><label hidden style="display:none" id="license"><input id="reuse" type="checkbox">Auch für die Reimsuche freigeben (optional).</label><button class="primary" type="submit">'+icon('audio-lines')+'Reim testen</button><p class="sub" style="margin-top:12px">Training ohne Speicherung. Im Battle wartet danach die Auflösung.</p></form>'
   $('#battle').onchange=e=>{
    $('#license').hidden=!e.target.checked
    $('#license').style.display=e.target.checked?'flex':'none'
    $('form button').textContent=e.target.checked?'Reim einreichen →':'Reim testen'
   }
   $('form').onsubmit=e=>{e.preventDefault();let b=$('#battle').checked;load({action:b?'submit':'practice',battle:b,reuse:b&&$('#reuse').checked,answer:$('input[type=text]').value})}
 }else{
   let voted=s.voted.includes(r)
   let html=head+'<div class="result"><small>Dein Reim</small><h3>'+esc(s.answer)+'</h3>'+match(s.match)+'</div><small>Auflösung · Beispiel der Redaktion</small><h3>'+esc(s.example)+'</h3>'
   if(!voted){
    html+='<div class="row" style="margin:22px 0 10px"><b>Blindes Voting</b><p class="sub">'+(s.practice?'Übung · Beispiele':s.pair.some(i=>i<0)?'Mit Beispiel':'Community')+'</p></div>'
    for(let k of ['Klang','Kreativität'])html+='<p>'+ (k==='Klang'?'Was klingt passender?':'Was ist kreativer?')+'</p><div class="votes" data-kind="'+k+'">'+s.options.map((o,i)=>'<button data-idx="'+i+'" aria-pressed="false">'+esc(o)+'</button>').join('')+'</div>'
    html+='<div class="row">'+s.pair.map((id,i)=>id>0?go('report'+i,(i?'B':'A')+' melden','flag','plain'):'').join('')+'</div>'+go('vote','Stimme abgeben','check','primary')
   }else{
    html+='<div class="result"><img class="medal" alt="" src="Trophy.png"><h3>Runde geschafft!</h3><p>'+s.voted.length+' von 3 abgeschlossen'+(s.practice?' · Übungsvoting':'')+'</p></div>'
   }
   html+='<div class="buttons">'+go('share','Story-Karte','share-2')+go('save','PNG speichern','download')+'</div>'
   let next=[0,1,2].find(i=>!s.voted.includes(i))
   if(voted)html+=next==null?'<a class="primary" style="display:grid;place-items:center;border-radius:12px" href="/assets/studio/#suche">Im Studio weiterschreiben ↗</a>':go(next,'Weiter zu Runde '+(next+1),'arrow-right','primary')
   article.innerHTML=html
 }
 window.lucide?.createIcons()
 if(motion)window.anime?.({targets:article.children,opacity:[.15,1],translateY:[9,0],delay:window.anime.stagger(22),duration:330,easing:'easeOutQuad'})
}
async function story(share){
 const s=state,c=document.createElement('canvas');c.width=1080;c.height=1920
 const g=c.getContext('2d');await document.fonts.ready
 g.fillStyle='#141318';g.fillRect(0,0,1080,1920)
 const txt=(v,y,size,color='#faf8f3',font='Display')=>{g.fillStyle=color;g.font=size+'px '+font;g.fillText(v,90,y,900)}
 txt('ReimFlow   /   ARENA   •   0'+(s.round+1),200,44,'#c0fd57','Space')
 txt('BEAT',530,280);txt('SadiQ',800,280,'#b7a0ff')
 if($('#mic').naturalWidth)g.drawImage($('#mic'),655,355,380,380)
 txt(s.prompt,1030,100);txt('MEIN REIM',1180,44,'#b7a0ff','Space')
 let lines=s.answer.match(/.{1,23}(?:\s|$)|.{1,23}/gu)||[]
 lines.forEach((v,n)=>txt(v,1290+n*95,84,'#c0fd57'))
 txt('Was reimst du darauf?',1660,58,'#faf8f3','Space')
 txt('sadiq.smarbiz.sbs/#'+(s.round+1),1745,48,'#b7a0ff','Space')
 const blob=await new Promise(ok=>c.toBlob(ok))
 const file=new File([blob],'ReimFlow-Runde-'+(s.round+1)+'.png',{type:'image/png'})
 if(share&&navigator.canShare?.({files:[file]}))return navigator.share({files:[file]})
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 if(share)$('#err').textContent='Story-Karte als PNG gespeichert. Du kannst sie in deiner Story teilen.'
}
$('main').onclick=e=>{
 let b=e.target.closest('button');if(!b||busy)return
 if(b.dataset.idx!=null){for(let el of b.parentNode.children)el.setAttribute('aria-pressed',el===b);return}
 let a=b.dataset.go;if(!a)return
 if(/^\d$/.test(a)){location.hash=String(+a+1);return}
 if(a==='retry')return load({},true)
 if(a==='vote'){
  let idx=[...document.querySelectorAll('.votes [aria-pressed=true]')].map(e=>+e.dataset.idx)
  if(idx.length!==2){$('#err').textContent='Wähle für beide Fragen einen Reim.';return}
  load({action:a,pair:state.pair,sound:idx[0],creative:idx[1]})
 }
 if(a.startsWith('report')&&confirm('Diesen Beitrag zur Prüfung melden?'))load({action:'report',pair:state.pair,index:+a.slice(-1)})
 if(a==='share'||a==='save')story(a==='share').catch(e=>{if(e.name!=='AbortError')$('#err').textContent='Teilen fehlgeschlagen. Bitte PNG speichern.'})
}
$('#info').onclick=$('#privacy').onclick=()=>$('dialog').showModal()
$('#close').onclick=()=>$('dialog').close()
$('#erase').onclick=()=>{if(confirm('Alle eigenen Beiträge und Stimmen aus der Arena löschen?'))load({action:'erase'})}
window.onhashchange=()=>load()
if(motion)window.anime?.({targets:'#mic',rotate:[18,24],translateY:[0,-7],direction:'alternate',loop:true,duration:2600,easing:'easeInOutSine'})
load({},true)
