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
   if(!['judge','report'].includes(a))judge=false
   if(!a||a==='erase'){writing=false;preview=''}
   if(a==='judge'||a==='report')judge=true
   choice=null
   paint()
   let win=a==='submit'||a==='vote'||a==='guess'&&s.quiz.guess===s.quiz.side
   if(a==='practice')cue(sample.match?.count?'reveal':'miss')
   else if(a==='guess')cue(win?'win':'miss')
   else if(a==='submit')cue(s.mode==='artist'?'reveal':'win')
   else if(a==='vote')cue('win')
   else if(a==='timer')cue('bell')
   else if(a!=='erase'&&!init)cue(({battle:'clash',ai:'bot',finish:'flip',hard:'lock',artist:'opening',daily:'bell'})[s.mode])
   if(fx&&win)window.confetti?.({particleCount:62,spread:85,origin:{y:.63},colors:['#d0ff17','#b788ff','#ffffff'],disableForReducedMotion:true})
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
   pool.sort((a,b)=>(b[0]>=1000?b[0]:-b[0])-(a[0]>=1000?a[0]:-a[0]))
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
let muted=false,clock,beatID,writing=false,preview='',lastMode=''
try{muted=localStorage.rfMute==='1'}catch{}
const sounds={}
function cue(name){
 if(muted||!window.Howl||document.hidden)return
 const track=sounds[name]??=new Howl({src:[name+'.wav'],loop:name==='beat',volume:name==='beat'?.34:.46})
 track.stop();track.play()
}
function soundIcon(){
 $('#audio').innerHTML=icon(muted?'speaker-slash':'speaker-high')
 $('#audio').setAttribute('aria-label',muted?'Ton einschalten':'Ton ausschalten')
}
soundIcon()
function stopBeat(){
 clearInterval(beatID);sounds.beat?.stop()
 const b=$('[data-go=beat]')
 if(b){b.innerHTML=icon('play')+' Beat · 96 BPM';b.classList.remove('jam')}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopBeat()})
function pulse(el){
 if(fx&&el&&window.Motion)Motion.animate(el,{scale:[.91,1.04,1],opacity:[.45,1,1]},{duration:.36})
}
function timer(){
 clearInterval(clock)
 if(!$('#seconds'))return
 let end=performance.now()+s.left*1000,last
 function step(){
  const target=$('#seconds')
  if(!target)return clearInterval(clock)
  let left=Math.max(0,Math.ceil((end-performance.now())/1000))
  if(left===last)return
  last=left;target.textContent=left?left+' s':'Zeit um · ohne Bonus weiterspielen'
  target.parentNode.style.setProperty('--remaining',left/30*100+'%')
  if(left<=5){cue(left?'tick':'miss');pulse(target)}
  if(!left)clearInterval(clock)
 }
 clock=setInterval(step,160);step()
}
const lessons={
 artist:['microphone-stage','Versteckter Reim','Reime auf den Begriff. Nach deinem Battle-Beitrag öffnet sich die Antwort.'],
 battle:['sword','Du bist die Jury','Wähle erst den besseren Klang, dann die kreativere Line. Danach bist du dran.'],
 hard:['lock-key-open','Knack das Schloss','Triff zwei Endvokale in 30 Sekunden für +10 Bonus-XP. Du kannst auch ohne Zeitdruck spielen.'],
 finish:['music-notes','Deine zweite Zeile','Starte den Beat und antworte mit einer Zeile, die sich auf das letzte Wort reimt.'],
 ai:['robot','Zwei Lines, eine KI','Wähle deinen Favoriten. Tippe danach auf die KI. Für die richtige Antwort gibt’s 10 XP.'],
 daily:['calendar-blank','Ein Tag, ein Reim','Finde deinen Reim, bevor um 00:00 UTC der nächste Begriff kommt.']}
function lesson(){
 const [pic,title,desc]=lessons[s.mode]
 let seen=false
 try{seen=sessionStorage['seen'+s.mode];sessionStorage['seen'+s.mode]='1'}catch{}
 return '<details class="guide" '+(seen?'':'open')+'><summary>'+icon(pic)+title+icon('question')+'</summary><p>'+desc+'</p></details>'
}
function quality(m){
 const n=m?.count||0
 return '<h3>'+(n>=2?'Starker Mehrfachtreffer!':n?'Ein Endvokal passt!':m?'Noch kein Treffer':'Aussprache unklar')+'</h3><p>'+(n?n+' Vokale stimmen vom Ende her überein.':m?'Das Ende klingt anders. Versuch ein Wort mit dem gleichen letzten Vokal.':'Probiere eine andere Schreibweise.')+'</p>'+(m?'<details><summary>Klang im Detail</summary><small>Vorlage</small>'+matches(m).replace('</div><div class="letters">','</div><small>Dein Reim</small><div class="letters">')+'</details>':'')
}
function submitBox(){
 let finish=s.mode==='finish'
 return '<form id="submission">'+(finish?'<div class="lyrics"><small>01 / Vorlage</small><h3>'+esc(s.prompt)+'</h3><small>02 / Deine Line</small><h3 id="liveLine">'+esc(sample?.answer||preview||'…')+'</h3></div>':'')+
 '<input type="text" aria-label="Dein Reim" required placeholder="'+(finish?'Schreib die zweite Zeile …':'Dein Reim auf '+esc(s.prompt.split(' ').pop())+' …')+'" maxlength="60" minlength="2" autocomplete="off" value="'+esc(sample?.answer||preview)+'">'+
 (sample?'<div class="result"><small>Privates Training · keine XP</small>'+quality(sample.match)+go('again','Noch mal','arrow-counter-clock','plain')+'</div>':'')+
 '<button type="submit" class="primary">'+icon('microphone-stage')+(finish?'Line performen':'Ins Battle')+'</button><button type="submit" id="train" class="plain">'+icon('headphones')+'Privat testen · ohne Speichern</button></form>'
}
function nextButton(pool,done){
 let next=pool.find(x=>x[0]!==s.round&&!done.includes(x[0]))
 return next?go(next[0]+1,'Nächste Runde','arrow-right','primary'):go('rank','Zur Liga','trophy','primary')
}
function roundHTML(){
 const r=s.round,m=s.mode,ai=m==='ai',voted=s.voted.includes(r),pool=s.deck.filter(x=>x[1]===m),done=ai?s.solved:m==='battle'?[...new Set([...s.done,...s.voted])]:s.done
 let h='<div class="tabs">'+pool.map(([id],i)=>go(id+1,'Runde '+(i+1),done.includes(id)?'check':'',id===r?'on':'')).join('')+'</div>'
 h+='<div class="row"><small>'+modes[m][2]+'</small><span class="count">'+pool.filter(([i])=>done.includes(i)).length+' / '+pool.length+'</span></div>'
 if(m!=='finish'||s.answer||judge)h+='<h2>'+esc(s.prompt)+'</h2>'
 if(!s.answer&&!judge&&!voted)h+=lesson()
 if(ai){
  const q=s.quiz
  if(q.guess==null)return h+'<div id="quiz">'+ballot(q.options,'prefer','1 / 2 · Welche Line gefällt dir besser?')+'</div>'
  h+='<div class="result reveal"><small>Auflösung</small><h3>'+(q.guess===q.side?'Richtig! +10 XP':'Knapp daneben')+'</h3><p>'+icon('robot')+' KI · '+esc(q.options[q.side])+'</p><p>'+icon('user')+' '+esc(q.source)+' · '+esc(q.options[1-q.side])+'</p></div>'+nextButton(pool,done)
  if(!writing&&!s.answer)return h+go('write','Eigene Line beisteuern','pencil-line','plain')
 }
 if(!s.answer&&!judge&&(m!=='battle'||writing||voted)){
  if(m==='hard')h+=s.left>0?'<div class="clock"><b id="seconds"></b></div>':go('timer','Sprint starten · 30 s','timer','sprint')
  if(m==='hard')h+='<details><summary>Tipp anzeigen</summary><p>Versuch ein Ende wie „'+esc(s.clue)+'“.</p></details>'
  if(m==='artist')h+='<p class="locked">'+icon('lock-key')+(r>=1000?'SadiQs Antwort':'Beispiel der Redaktion')+' · noch geheim</p><p>'+esc(s.hint)+'</p>'
  if(m==='finish')h+=go('beat','Beat · 96 BPM','play','sprint')
  if(voted&&!writing)h+=verdict()+nextButton(pool,done)
  return h+submitBox()+(!ai&&!voted?go('judge','Nur abstimmen','scales','plain'):'')
 }
 if(s.answer){
  h+='<div class="result reveal"><small>Dein Beitrag · +'+s.points+' XP</small><h3>'+esc(s.answer)+'</h3>'+quality(s.match)+'</div>'
  if(!ai)h+='<div class="unlocked"><small>'+icon('lock-key-open')+(r>=1000&&m==='artist'?'SadiQs Antwort':'Beispiel der Redaktion')+'</small><h3>'+esc(s.example)+'</h3></div>'
  h+='<p class="sub">'+s.feedback[0]+' Duelle · '+s.feedback[1]+' Stimmen für Klang · '+s.feedback[2]+' für Kreativität</p><div class="action">'+go('share','Story teilen','share-network')+go('save','PNG speichern','download-simple')+'</div>'
  if(ai)return h
  if(!voted&&!judge)return h+nextButton(pool,done)+go('judge','Jetzt abstimmen · +5 XP','scales','plain')
 }
 if(voted)return h+verdict()+nextButton(pool,done)
 h+='<small>'+(s.practice?'Übungsduell':s.pair.some(i=>i<0)?'Duell mit Beispiel':'Community-Duell')+'</small><div id="duelVote">'+ballot(s.options,'sound','1 / 2 · Was klingt passender?')+'</div>'
 h+='<div class="row">'+s.pair.map((id,i)=>id>0?go('report'+i,(i?'B':'A')+' melden','flag','plain'):'').join('')+'</div>'
 return h+go('write',s.answer?'Zurück zum Ergebnis':'Selbst schreiben','pencil-line','plain')
}
function verdict(){
 let [sound,creative]=s.verdict||[]
 return '<div class="result reveal"><small class="medal">'+icon('medal')+' Dein Urteil · +5 XP</small><h3>'+esc(sound&&sound===creative?'Dein Sieger: '+sound:'Klang: '+(sound||'–')+' / Kreativität: '+(creative||'–'))+'</h3></div>'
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
 stopBeat()
 const page=path()
 $('#points span').textContent=s.xp+' XP'
 document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('sel',b.dataset.path===(page==='rank'?'rank':'')))
 banner(s.mode)
 article.innerHTML=page==='admin'?admin():['me','rank'].includes(page)?profile(page==='rank'):roundHTML()
 menu();activate();timer()
 if(lastMode!==s.mode){pulse(cover);lastMode=s.mode}
 if(fx&&window.Motion){
  const cards=article.querySelectorAll('.votes button')
  cards.forEach((card,i)=>Motion.animate(card,{x:[i?26:-26,0],rotate:[i?4:-4,0],opacity:[0,1]},{duration:.38}))
  const stage=$('.unlocked')||$('.reveal')||$('.lyrics')||$('.locked')||$('.sprint')
  if(stage)stage.classList.add('animate__animated',({artist:'animate__flipInX',finish:'animate__fadeInLeft',hard:'animate__pulse',ai:'animate__zoomIn',battle:'animate__bounceIn'})[s.mode]||'animate__fadeInUp')
 }
}
function vote(kind){return +($('.votes[data-kind="'+kind+'"] [aria-pressed=true]')?.dataset.idx??-1)}
document.addEventListener('change',e=>{
 const k=e.target.id
 
 if(k==='genre')genre=e.target.value
 if(k==='public'||k==='pro')load({action:'profile',public:$('#public').checked,pro:$('#pro')?.checked??s.pro})
})
document.addEventListener('submit',async e=>{
 e.preventDefault()
 const form=e.target
 if(form.id==='submission'){
  preview=form.querySelector('input').value.trim()
  if(e.submitter?.id==='train')return load({action:'practice',answer:preview})
  $('#entryText').textContent=preview
  $('#reuse').checked=false
  $('#consent').showModal();cue('flip');pulse($('#consent'))
 }else if(form.id==='approval'){
  $('#consent').close()
  load({action:'submit',battle:true,genre:$('#genre').value,reuse:$('#reuse').checked,answer:preview})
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
 if(b.id==='audio'){
   muted=!muted;try{localStorage.rfMute=muted?'1':'0'}catch{}
   if(muted){stopBeat();Object.values(sounds).forEach(t=>t.stop())}else cue('opening')
   soundIcon();return
 }
 if(b.id==='cancelEntry')return $('#consent').close()
 if(b.id==='info')return $('#rules').showModal()
 if(b.id==='close')return $('#rules').close()
 if(b.id==='erase'&&confirm('Alle eigenen Arena-Beiträge und Stimmen löschen?'))return load({action:'erase'})
 if('path' in b.dataset)return nav(b.dataset.path)
 if('idx' in b.dataset){
  for(const el of b.parentNode.children)el.setAttribute('aria-pressed',el===b)
  if(fx&&window.Motion)Motion.animate(b,{scale:[.97,1.04,1]},{duration:.24})
  cue('pick')
  const kind=b.parentNode.dataset.kind
  if(kind==='sound'){
   choice=+b.dataset.idx
   $('#duelVote').innerHTML=ballot(s.options,'creative','2 / 2 · Was ist kreativer?')+go('vote','Urteil abgeben · +5 XP','scales','primary')
   pulse($('#duelVote'));cue('clash')
  }
  if(kind==='prefer'){
   choice=+b.dataset.idx
   $('#quiz').innerHTML=ballot(s.quiz.options,'guess','Welche Antwort stammt von der KI?')+go('guess','Auflösen','robot','primary')
  }
  if(kind==='prefer'){pulse($('#quiz'));cue('bot')}
  return
 }
 const a=b.dataset.go
 if(!a)return
 if(/^\d+$/.test(a))return nav(a)
 if(a==='again'){preview='';sample=null;paint();$('#submission input').focus();cue('flip');return}
 if(a==='write'){judge=false;writing=true;paint();cue('flip');$('#submission input')?.focus();return}
 if(a==='timer'){preview=$('#submission input').value;sample=null;return load({action:'timer'})}
 if(a==='beat'){
   if(b.classList.contains('jam'))return stopBeat()
   if(muted)return error('Schalte oben den Ton ein, um den Beat zu hören.')
   cue('beat');b.innerHTML=icon('pause')+' Beat stoppen';b.classList.add('jam')
   beatID=setInterval(()=>pulse(b),625);return
 }
 if(a==='rank')return nav('rank')
 if(a==='retry')return load({},true)
 if(a==='judge')return load({action:'judge'})
 if(a==='back'){judge=false;paint();return}
 if(a==='guess')return vote('guess')<0?error('Wähle die KI-Antwort.'):load({action:'guess',choice,guess:vote('guess')})
 if(a==='vote'){
  const sound=choice??-1,creative=vote('creative')
  if(Math.min(sound,creative)<0)return error('Bitte beide Fragen beantworten.')
  return load({action:a,pair:s.pair,sound,creative})
 }
 if(a.startsWith('review:')){let [,state,id]=a.split(':');return load({action:'review',state,id})}
 if(a.startsWith('report')&&confirm('Beitrag melden?'))return load({action:'report',index:+a.slice(-1),pair:s.pair})
 if(a==='share'||a==='save')story(a==='share').catch(e=>{if(e.name!=='AbortError')error('Bitte PNG speichern.')})
})
document.addEventListener('input',e=>{
 if(e.target.matches('#submission input')){
  preview=e.target.value
  if($('#liveLine'))$('#liveLine').textContent=preview||'…'
  if(sample){sample=null;$('#submission .result')?.remove()}
 }
})
document.addEventListener('click',e=>{
 if(e.target.closest('summary'))cue('flip')
 if(e.target.closest('#submission button,#info,#points,[data-go],[data-path]'))cue('pick')
},true)
window.onhashchange=()=>{scrollTo(0,0);load()}
if(fx)document.addEventListener('pointerdown',e=>{
 const b=e.target.closest('button:not(.card)')
 if(b&&window.Motion)Motion.animate(b,{scale:[.95,1]},{duration:.21})
})
load({},true)
