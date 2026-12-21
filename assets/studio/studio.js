const $=id=>document.getElementById(id),lower=w=>w.toLowerCase(),topics={
'Stadt & Straße':'Stadt Straße Bahnhof Gleis Bahn Zug Haus Häuser Licht Nacht Asphalt Berlin Brücke Ecke Straße Viertel Ampel Wagen Taxi Park Tunnel Gasse Beton Block Dach Fenster Tür Mauer Platz Bordstein Auto Hafen Ufer',
'Liebe & Gefühle':'Liebe Herz Schmerz Sehnsucht Glück Angst Mut Wut Freude Trauer Hass Träne Tränen Hoffnung Traum Vertrauen Zweifel Kuss Blick Nähe Gefühl Seele Stolz Einsamkeit Zorn Lust Liebe Glück Wärme Feuer küssen lieben vermissen',
'Musik & Bühne':'Musik Takt Beat Bühne Klang Ton Lied Stimme Reim Zeile Text Wort Bass Rap Flow Mikrofon Gitarre Melodie Rhythmus Tanz Applaus Chor Band Konzert Studio Platte Aufnahme Lärm Stille singen tanzen hören',
'Natur & Wetter':'Sonne Mond Stern Sterne Himmel Meer Wind Regen Sturm Schnee Wasser Fluss Wald Baum Blume Berg Tal Licht Schatten Wolke Wolken Sand Stein Welle Blitz Donner Nebel Eis Luft Erde Strand Rose Gras See Wald Nacht',
'Zeit & Wege':'Zeit Uhr Tag Nacht Morgen Abend Stunde Minute Jahr Weg Reise Ziel Anfang Ende Zukunft Vergangenheit Augenblick Sekunde Leben Tod Welt Ewigkeit gestern heute morgen später warten gehen fahren laufen bleiben',
'Erfolg & Geld':'Geld Erfolg Gold Macht Preis Arbeit Traum Plan Chance Sieg Spiel König Krone Kampf Ruhm Freiheit Kraft Mut Gewinn Verlust Glück Bank Euro Silber gewinnen kämpfen schaffen fallen steigen'
}
let words=[],index=new Map(),groups=new Map(),favorites=new Set(JSON.parse(localStorage.rfHearts||'[]')),only=false,doc=JSON.parse(localStorage.rfDraft||'{"bpm":92,"beat_id":null}'),projectUser=null
for(let k in topics){topic.add(new Option(k,k));topics[k]=new Set(lower(topics[k]).split(' '))}
for(let n=1;n<=10;n++)sy.add(new Option(n+' Silben',n))
function syll(w){return index.get(lower(w))?.[2]||Math.max(1,(w.match(/au|ei|eu|äu|ie|[aeiouyäöü]+/gi)||[]).length)}
function matches(w){const input=lower(w.trim());let k=index.has(input)?input:lower(w.trim().match(/[\p{L}]+(?=[^\p{L}]*$)/u)?.[0]||'');const source=index.get(k);return (groups.get(source?.[1])||[]).filter(r=>lower(r[0])!==k).map(r=>source?.[3]?Object.assign([...r],{approx:true}):r)}
function button(t,fn){let b=document.createElement('button');b.textContent=t;b.onclick=fn;return b}
function rows(out,arr,insert=false,start=0){
 if(!start)out.textContent=arr.length?'':'Keine Treffer.'
 for(let r of arr.slice(start,start+40)){let w=r[0],d=document.createElement('div');d.className='line'
 let heart=button(favorites.has(w)?'♥':'♡',()=>{favorites.has(w)?favorites.delete(w):favorites.add(w);localStorage.rfHearts=JSON.stringify([...favorites]);draw();if(sheet.open)suggest()});heart.className='heart';heart.title='Favorit'
 d.append(button(w,()=>{if(insert)put(w);else{query.value=w;location.hash='suche';draw();scrollTo(0,0)}}),(r[3]?'≈ ':'')+r[2]+' Silb.',heart,button('＋',()=>put(w)));out.append(d)}
 if(arr.length>start+40){let b=button('Weitere anzeigen',()=>{b.remove();rows(out,arr,insert,start+40)});out.append(b)}
}
function draw(){if(!suche.hidden){let a=matches(query.value);count.textContent=a.length+' Klangtreffer · ＋ in den Text';rows(results,a)}
if(!buch.hidden){let cat=topics[topic.value],s=lower(filter.value);let pool=only?[...favorites].map(w=>index.get(lower(w))||[w,null,syll(w)]):words;rows(list,pool.filter(([w,k,n])=>(!only||favorites.has(w))&&(!sy.value||n==sy.value)&&(!cat||cat.has(lower(w)))&&lower(w).includes(s)))}}
function route(){let id=location.hash.slice(1);if(!['suche','text','buch','mix','mehr'].includes(id))id='';home.hidden=!!id;app.hidden=!id;enter.hidden=!!id;document.querySelectorAll('main section').forEach(e=>e.hidden=e.id!==id);document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash===location.hash));draw();scrollTo(0,0)}
onhashchange=route;route();for(let x of [query,filter,sy,topic])x.oninput=draw
fav.onclick=()=>{only=!only;fav.textContent=(only?'♥':'♡')+' Favoriten';draw()}
function put(w){sheet.close();location.hash='text';let p=verse.selectionStart;verse.setRangeText((p&&!/\s/.test(verse.value[p-1])?' ':'')+w,p,verse.selectionEnd,'end');verse.focus();save()}
function suggest(){let lines=verse.value.slice(0,verse.selectionStart).split('\n'),l=lines.at(-1),key=l.trim()||lines.at(-2)||query.value
meter.textContent='Zeile '+lines.length+' · ca. '+(l.match(/\p{L}+/gu)||[]).reduce((a,w)=>a+syll(w),0)+' Silben'
let a=matches(key);chips.replaceChildren(...a.slice(0,8).map(([w])=>button(w,()=>put(w))));if(sheet.open){caption.textContent='Reime auf '+key.trim().split(/\s/).pop();rows(items,a,true)}}
show.onclick=()=>{sheet.showModal();suggest()}
function save(){Object.assign(doc,{title:titlebox.value,verse:verse.value,hook:hook.value});try{localStorage.rfDraft=JSON.stringify(doc);note.textContent='Lokal gespeichert'}catch{note.textContent='Speicher voll. Bitte TXT exportieren'}suggest()}
function fill(){titlebox.value=doc.title||'';verse.value=doc.verse||'';hook.value=doc.hook||'';suggest()}
fill();verse.onkeyup=verse.onclick=suggest;verse.oninput=titlebox.oninput=hook.oninput=save
async function replaceDraft(d){
 if(verse.value||hook.value||titlebox.value){
  const confirmed=window.studioMotion ? await studioMotion.confirmDraft() : confirm('Lokalen Entwurf ersetzen? Ungesicherte Änderungen gehen verloren.')
  if(!confirmed)return
 }
 doc=d;fill();save();sheet.close()
}
newdoc.onclick=()=>replaceDraft({bpm:92,beat_id:null})
txt.onclick=()=>{let a=document.createElement('a');a.download='Song.txt';a.href='data:text/plain;charset=utf-8,'+encodeURIComponent([doc.title,doc.verse,doc.hook].join('\n\n'));a.click()}
async function account(){let r=await fetch('/api/platform/ec/snapshot',{cache:'no-store'}),s=await r.json();if(!s.user||s.demo)throw Error();return s}
$('open').onclick=async()=>{try{let s=await account();caption.textContent='Meine Projekte';items.textContent=s.projects.length?'':'Noch keine Projekte';for(let p of s.projects)items.append(button(p.title,()=>replaceDraft({...p,owner:s.user.id})));sheet.showModal()}catch{note.textContent='Bitte unter Mehr im Konto anmelden.'}}
sync.onclick=async()=>{sync.disabled=true;try{let s=await account();if(!doc.title?.trim()||!doc.verse?.trim())return note.textContent='Titel und Verse ergänzen.';let {title,verse,hook,bpm,beat_id}=doc,id=doc.owner===s.user.id?doc.id:null
let r=await fetch('/api/platform/ec/project',{method:'POST',headers:{'X-Reimflow-Client':'1','Content-Type':'application/json'},body:JSON.stringify({id,title,verse,hook,bpm,beat_id})}),v=await r.json();if(!r.ok||!v.id)throw Error();doc.id=v.id;doc.owner=s.user.id;save();note.textContent='Im Konto gespeichert'}catch{note.textContent='Nicht synchronisiert. Anmeldung und Verbindung prüfen.'}finally{sync.disabled=false}}
fetch('words.json').then(r=>r.json()).then(data=>{for(let r of data){let k=lower(r[0]);if(index.has(k))continue;index.set(k,r);words.push(r);if(!groups.has(r[1]))groups.set(r[1],[]);groups.get(r[1]).push(r)}
$('status').textContent=words.length.toLocaleString('de')+' Wörter · lokale Suche';draw();suggest()
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(()=>$('status').textContent+=' · offline bereit').catch(()=>{})}).catch(()=>$('status').textContent='Wörterbuch fehlt. Bitte online neu laden.')
