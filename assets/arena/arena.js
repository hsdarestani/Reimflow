const $=q=>document.querySelector(q),article=$('#play'),cover=$('#cover'),shelf=$('#shelf')
const fx=!matchMedia('(prefers-reduced-motion: reduce)').matches
const icon=n=>'<i aria-hidden="true" class="ph-bold ph-'+n+'"></i>'
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const modes={
 artist:['Beat SadiQ','microphone-stage','Artist Challenge'],
 battle:['Reim Battle','sword','1 gegen 1'],
 hard:['Impossible Rhymes','lock-key-open','Schwer zu reimen'],
 finish:['Finish My Bar','pencil-line','Zeile beenden'],
 ai:['Human vs. AI','robot','Mensch oder Maschine?'],
 daily:['Daily Drop','calendar-blank','Täglich neu']}
let s,sample,busy=false,judge=false,genre='Offen',adminView,choice
const go=(a,l,i='',cls='')=>'<button type="button" class="'+cls+'" data-go="'+esc(a)+'">'+(i?icon(i):'')+esc(l)+'</button>'
const path=()=>location.hash.slice(1)
const num=()=>/^\d+$/.test(path())?Math.max(0,+path()-1):0
const post=async data=>{
 const res=await fetch(path()==='admin'?'/api/platform/arena':'/api/arena',data?{method:'POST',headers:{'Content-Type':'application/json','X-Arena':'1','X-Reimflow-Client':'1'},body:JSON.stringify(data)}:{cache:'no-store'})
 const value=await res.json()
 if(!res.ok)throw Error(value.message||value.error||'Bitte später erneut versuchen.')
 return value
}
function error(msg){$('#err').textContent=msg;if(msg)$('#err').scrollIntoView({block:'nearest'})}
function nav(x){if(String(x)===path())load();else location.hash=x}
async function load(data={},init=false){
 if(busy)return
 busy=true;error('');const prev=path()
 document.querySelectorAll('button').forEach(b=>b.disabled=true)
 try{
   if(init||path()==='admin'&&!s?.admin)s=await post()
   let a=data.action
   if(a==='erase'){$('#rules').close();history.replaceState(null,'','/');s=await post(data);judge=false;adminView=null}
   else if(path()==='admin'&&s.admin){adminView=await post({action:'manage',...data})}
   else if(a==='practice')sample=await post({...data,round:num()})
   else if(!init||num())s=await post({round:num(),...data})
   if(a!=='practice')sample=null
   if(a!=='judge'&&a!=='report')judge=false
   if(a==='judge')judge=true
   choice=null
   paint()
   if(fx&&['submit','vote','guess'].includes(a))window.confetti?.({particleCount:62,spread:85,origin:{y:.63},colors:['#d0ff17','#b788ff','#ffffff'],disableForReducedMotion:true})
 }catch(e){error(e.message);if(!s)article.innerHTML=go('retry','Erneut laden')}
 finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);if(prev!==path())load()}
}
function activate(){
 if(!fx||!window.Motion)return
 const {animate,stagger}=window.Motion
 animate([...article.children],{opacity:[.2,1],y:[12,0]},{delay:stagger(.024),duration:.24})
 const hits=article.querySelectorAll('.hit')
 if(hits.length)animate([...hits].reverse(),{scale:[.65,1.12,1]},{delay:stagger(.035),duration:.34})
 const cards=shelf.querySelectorAll('.card')
 if(window.VanillaTilt&&matchMedia('(pointer:fine)').matches&&cards.length)VanillaTilt.init([...cards],{max:9,speed:360,glare:true,'max-glare':.16,gyroscope:false})
}
function art(mode){
 return mode==='battle'||mode==='daily'?'<img class="duel" src="duel.webp" alt="">':'<div class="art '+mode+'"></div>'
}
function banner(m,title){
 let text=title||modes[m][0]
 cover.innerHTML=(m==='artist'?art('battle'):art(m))+'<div class="shade"></div><span class="tag">RF / SEASON 01</span><div class="covercopy"><small>'+modes[m][2]+'</small><h1>'+esc(text).replace('SadiQ','<em>SadiQ</em>')+'</h1></div>'
}
function menu(){
 const prev=$('.rail')?.scrollLeft||0
 document.querySelectorAll('.card').forEach(e=>e.vanillaTilt?.destroy())
 shelf.innerHTML='<div class="row"><h3>Spielmodi</h3>'+go(100001+s.day,'Daily Drop','calendar-blank','daily')+'</div><div class="rail">'+Object.keys(modes).slice(0,5).map(k=>{
   const pool=s.deck.filter(x=>x[1]===k).sort((a,b)=>b[0]-a[0])
   const task=pool.find(x=>!s.voted.includes(x[0])&&(k!=='ai'||!s.done.includes(x[0])))||pool[0]
   return '<button data-go="'+(task[0]+1)+'" class="card '+(k===s.mode&&!['me','rank','admin'].includes(path())?'chosen':'')+'">'+art(k)+'<div class="shade"></div>'+icon(modes[k][1])+'<span>'+modes[k][0]+'</span></button>'
 }).join('')+'</div>'
 $('.rail').scrollLeft=prev
}
function matches(m){
 if(!m?.target||!m?.answer)return '<p>Keine verlässliche Aussprache gefunden.</p>'
 const line=x=>'<div class="letters">'+[...x].map((v,i)=>'<b class="'+(i>=x.length-m.count?'hit':'')+'">'+esc(({I:'AI',U:'AU',Y:'OI'})[v]||v.toUpperCase())+'</b>').join('')+'</div>'
 return line(m.target)+line(m.answer)+'<p class="sub">'+m.count+' passende Vokale vom Ende her · geschätzte Aussprache</p>'
}
function ballot(options,kind,q){
 return '<p>'+q+'</p><div class="votes" data-kind="'+kind+'">'+options.map((v,i)=>'<button data-idx="'+i+'" aria-pressed="false"><b>'+(i?'B':'A')+'</b>'+esc(v)+'</button>').join('')+'</div>'
}
function submitBox(){
 return '<form id="submission"><input type="text" aria-label="Dein Reim" required placeholder="'+(s.mode==='finish'?'Deine nächste Zeile …':'Dein Reim …')+'" maxlength="60" minlength="2" autocomplete="off" value="'+esc(sample?.answer)+'">'+
 (sample?'<div class="result"><small>Training · nicht gespeichert</small>'+matches(sample.match)+'</div>':'')+
 '<label><input id="battle" type="checkbox">Im Battle mitspielen und meinen eigenen Text anonym zeigen.</label><div id="license" hidden><label><input id="reuse" type="checkbox">Auch für die öffentliche Reimsuche freigeben (optional).</label><select aria-label="Rapstil" id="genre">'+['Offen','Drill','Trap','Battle','Boom Bap'].map(x=>'<option>'+x+'</option>').join('')+'</select></div><button type="submit" class="primary">'+icon('waveform')+'Reim testen</button></form>'
}
function roundHTML(){
 const r=s.round,ai=s.mode==='ai',voted=s.voted.includes(r)
 const pool=s.deck.filter(x=>x[1]===s.mode&&(s.mode!=='daily'||x[0]===r))
 let h='<div class="tabs">'+pool.map(([id],i)=>go(id+1,'Runde '+(i+1),s.voted.includes(id)?'checks':s.done.includes(id)?'check':'',id===r?'on':'')).join('')+'</div>'
 h+='<div class="row"><small>'+modes[s.mode][2]+'</small><span class="count">'+(s.done.filter(x=>pool.some(t=>t[0]===x)).length)+' / '+pool.length+'</span></div><h2>'+esc(s.prompt)+'</h2>'
 if(!s.answer&&!judge){
   if(voted)h+='<p class="medal">Stimme gezählt · +5 XP</p>'
   if(ai&&s.quiz&&s.quiz.guess==null)return h+aiHTML()
   h+='<p>'+esc(s.hint)+'</p>'
   if(ai)h+=s.quiz?aiHTML():'<p class="sub">Noch kein fremder Beitrag. Gib den ersten Reim ab oder probiere eine andere Runde.</p>'
   h+=submitBox()+'<div class="row"><span class="sub">Training ohne Speicherung</span>'+(!ai&&!voted?go('judge','Nur abstimmen','scales','plain'):'')+'</div>'
   return h
 }
 if(s.answer){
  h+='<div class="result"><div class="row"><small>Dein Beitrag</small><span class="count">'+(10+2*Math.min(s.match?.count||0,5))+' XP</span></div><h3>'+esc(s.answer)+'</h3>'+matches(s.match)+'</div>'
  if(!ai)h+='<small>'+(r>=1000&&s.mode==='artist'?'Gastbeitrag von SadiQ':'Beispiel der Redaktion')+'</small><h3>'+esc(s.example)+'</h3>'
  if(s.feedback[0])h+='<p class="sub">'+s.feedback[0]+' Duelle · '+s.feedback[1]+' Stimmen für Klang · '+s.feedback[2]+' für Kreativität</p>'
 }
 if(ai)h+=s.quiz?aiHTML():'<p>Dein Beitrag ist im Spiel. Das Duell startet, sobald eine andere Person mitmacht.</p>'
 else if(!voted){
   h+='<div class="row" style="margin-top:22px"><h3>Blindes Voting</h3><span class="sub">'+(s.practice?'Übung':s.pair.some(i=>i<0)?'Mit Beispiel':'Community')+'</span></div>'
   h+=ballot(s.options,'sound','Was klingt passender?')+ballot(s.options,'creative','Was ist kreativer?')
   h+='<div class="row">'+s.pair.map((id,i)=>id>0?go('report'+i,(i?'B':'A')+' melden','flag','plain'):'').join('')+'</div>'+go('vote','Abstimmen · +5 XP','check','primary')
   if(judge)h+=go('back','Selbst schreiben','','plain')
 }else h+='<div class="result row"><h3>Stimme gezählt · +5 XP</h3><span class="medal animate__animated animate__tada">'+icon('medal')+'</span></div>'
 if(s.answer)h+='<div class="action">'+go('share','Story teilen','share-network')+go('save','PNG speichern','download-simple')+'</div>'
 if(voted||ai){
  let next=pool.find(x=>x[0]!==r&&!(ai?s.done:s.voted).includes(x[0]))
  h+=next?go(next[0]+1,'Nächste Runde','arrow-right','primary'):go('rank','Zur Liga','trophy','primary')
 }
 return h
}
function aiHTML(){
 let q=s.quiz
 if(q.guess!=null)return '<div class="result"><h3>'+(q.guess===q.side?'Richtig · +10 XP':'Aufgelöst')+'</h3><p>KI · '+esc(q.options[q.side])+'</p><p>Community · '+esc(q.options[1-q.side])+'</p></div>'
 return '<div id="quiz">'+ballot(q.options,'prefer','Welcher Reim gefällt dir besser?')+'<p class="sub">Erst entscheiden, dann die KI erraten.</p></div>'
}
function profile(rank){
 const level=Math.floor(s.xp/100)+1
 return '<small>'+esc(s.name)+'</small><h2>'+(rank?'Arena Liga':'Dein Profil')+'</h2><div class="stats">'+[[s.xp,'XP'],[level,'Level'],[s.done.length,'Beiträge']].map(([n,k])=>'<div class="stat"><strong>'+n+'</strong><span>'+k+'</span></div>').join('')+'</div><div class="track"><span style="width:'+s.xp%100+'%"></span></div><p class="sub">'+(100-s.xp%100)+' XP bis Level '+(level+1)+'</p>'+
 '<label><input id="public" type="checkbox" '+(s.public?'checked':'')+'>Mein Kürzel und meine XP in der Liga anzeigen</label>'+
 (rank?'<h3 style="margin-top:20px">Top 20 · Gesamtwertung</h3>'+(s.leaders.map(([name,x],i)=>'<div class="row place"><b>'+(i+1)+'</b><strong>'+esc(name)+'</strong><span class="count">'+x+' XP</span></div>').join('')||'<p>Noch keine öffentlichen Profile.</p>'):
 '<div class="panel"><h3>Studio Pro · Preisidee</h3><p>Erweiterte Filter und Projektversionen für 5,99 € im Monat. Unverbindlich, kein Abo.</p><label><input id="pro" type="checkbox" '+(s.pro?'checked':'')+'>Daran hätte ich Interesse.</label></div>')+go(1,'Zur Arena','arrow-left','primary')
}
function admin(){
 if(!s.admin)return '<small>Regie</small><h2>Redaktion</h2><p>Nur für bestehende Administratorkonten.</p><form id="login"><input name="identity" aria-label="Konto" autocomplete="username" required placeholder="Benutzername"><input type="password" name="password" autocomplete="current-password" required placeholder="Passwort"><button class="primary">Anmelden</button></form>'
 if(!adminView)return 'Lädt …'
 const [entries,uses,pro]=adminView.stats
 return '<small>Regie</small><h2>Aufgaben</h2><p>'+entries+' Beiträge · '+uses+' Übernahmen · '+pro+' Pro-Interessenten</p><form id="create"><select name="mode"><option value="battle">Battle</option><option value="finish">Finish My Bar</option><option value="artist">Beat SadiQ</option></select>'+
 ['prompt','example','alt','hint'].map((k,i)=>'<input name="'+k+'" minlength="2" maxlength="110" required placeholder="'+['Aufgabe','Auflösung','Zweites Beispiel','Hinweis'][i]+'">').join('')+'<label><input name="confirmed" type="checkbox">Gastantwort und Veröffentlichung durch SadiQ bestätigt</label><button class="primary">Aufgabe veröffentlichen</button></form><h3 style="margin-top:24px">Prüfung</h3>'+
 adminView.queue.map(e=>'<div class="panel"><small>'+esc(e.prompt)+' / '+esc(e.genre)+'</small><h3>'+esc(e.answer)+'</h3><p>'+e.votes[0]+' Urteile · Klang '+e.votes[1]+' · Kreativ '+e.votes[2]+'</p>'+matches(JSON.parse(e.chain||'null'))+'<div class="row wrap">'+go('review:blocked:'+e.id,'Sperren')+(e.state==='review'?go('review:game:'+e.id,'Meldung aufheben'):e.reuse&&e.votes[0]>=5?go('review:approved:'+e.id,'Ins Studio'):'')+'</div></div>').join('')
}
function paint(){
 const page=path()
 $('#points span').textContent=s.xp+' XP'
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('sel',b.dataset.path===(page==='rank'?'rank':'')))
 banner(s.mode)
 article.innerHTML=page==='admin'?admin():['me','rank'].includes(page)?profile(page==='rank'):roundHTML()
 menu();activate()
}
function vote(kind){return +($('.votes[data-kind="'+kind+'"] [aria-pressed=true]')?.dataset.idx??-1)}
document.addEventListener('change',e=>{
 const k=e.target.id
 if(k==='battle'){$('#license').hidden=!e.target.checked;$('#submission button').textContent=e.target.checked?'Ins Battle →':'Reim testen'}
 if(k==='genre')genre=e.target.value
 if(k==='public'||k==='pro')load({action:'profile',public:$('#public').checked,pro:$('#pro')?.checked??s.pro})
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const form=e.target
 if(form.id==='submission'){
  const battle=$('#battle').checked
  load({action:battle?'submit':'practice',battle,genre:$('#genre').value,reuse:battle&&$('#reuse').checked,answer:$('#submission input').value})
 }else if(form.id==='create'){
  if(confirm('Aufgabe jetzt veröffentlichen?'))load({...Object.fromEntries(new FormData(form)),confirmed:form.elements.confirmed.checked,action:'create'})
 }else if(form.id==='login'){
  try{
   const r=await fetch('/api/platform/login',{method:'POST',headers:{'Content-Type':'application/json','X-Reimflow-Client':'1'},body:JSON.stringify(Object.fromEntries(new FormData(form)))})
   form.reset()
   if(!r.ok)throw Error()
   s=await post()
   if(!s.admin)throw Error()
   await load()
  }catch{error('Anmeldung als Admin nicht möglich.')}
 }
})
async function story(share){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920
 const g=canvas.getContext('2d'),pic=new Image()
 pic.src='duel.webp';await pic.decode();await document.fonts.ready
 g.fillStyle='#101011';g.fillRect(0,0,1080,1920);g.drawImage(pic,0,0,1080,540)
 function line(text,y,size,c='#faf8f3',f='Poster'){g.fillStyle=c;g.font=size+'px '+f;g.fillText(text,70,y,940)}
 line('REIMFLOW    /    '+modes[s.mode][0].toUpperCase(),660,54,'#d0ff17')
 line(s.prompt,890,136);line('MEIN REIM',1040,50,'#c5a1ff','Space')
 const lines=s.answer.match(/.{1,21}(?:\s|$)|.{1,21}/gu)||[]
 lines.forEach((v,i)=>line(v,1190+i*126,105,'#d0ff17'))
 line('Was reimst du darauf?',1660,56,'white','Space');line('sadiq.smarbiz.sbs/#'+(s.round+1),1750,44,'#c5a1ff','Space')
 const blob=await new Promise(ok=>canvas.toBlob(ok))
 const file=new File([blob],'ReimFlow-'+(s.round+1)+'.png',{type:'image/png'})
 if(share&&navigator.canShare?.({files:[file]}))return navigator.share({files:[file]})
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 if(share)error('PNG gespeichert. Teile es jetzt in deiner Story.')
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button')
 if(!b||busy)return
 if(b.id==='info')return $('#rules').showModal()
 if(b.id==='close')return $('#rules').close()
 if(b.id==='erase'&&confirm('Alle eigenen Arena-Beiträge und Stimmen löschen?'))return load({action:'erase'})
 if('path' in b.dataset)return nav(b.dataset.path)
 if('idx' in b.dataset){
  for(const el of b.parentNode.children)el.setAttribute('aria-pressed',el===b)
  if(fx&&window.Motion)Motion.animate(b,{scale:[.97,1.04,1]},{duration:.24})
  if(b.parentNode.dataset.kind==='prefer'){
   choice=+b.dataset.idx
   $('#quiz').innerHTML=ballot(s.quiz.options,'guess','Welche Antwort stammt von der KI?')+go('guess','Auflösen','robot','primary')
  }
  return
 }
 const a=b.dataset.go
 if(!a)return
 if(/^\d+$/.test(a))return nav(a)
 if(a==='rank')return nav('rank')
 if(a==='retry')return load({},true)
 if(a==='judge')return load({action:'judge'})
 if(a==='back'){judge=false;paint();return}
 if(a==='guess')return vote('guess')<0?error('Wähle die KI-Antwort.'):load({action:'guess',choice,guess:vote('guess')})
 if(a==='vote'){
  const sound=vote('sound'),creative=vote('creative')
  if(Math.min(sound,creative)<0)return error('Bitte beide Fragen beantworten.')
  return load({action:a,pair:s.pair,sound,creative})
 }
 if(a.startsWith('review:')){let [,state,id]=a.split(':');return load({action:'review',state,id})}
 if(a.startsWith('report')&&confirm('Beitrag melden?'))return load({action:'report',index:+a.slice(-1),pair:s.pair})
 if(a==='share'||a==='save')story(a==='share').catch(e=>{if(e.name!=='AbortError')error('Bitte PNG speichern.')})
})
window.onhashchange=()=>{scrollTo(0,0);load()}
if(fx)document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('button:not(.card)')
 if(b&&window.Motion)Motion.animate(b,{scale:[.95,1]},{duration:.21})
})
load({},true)
