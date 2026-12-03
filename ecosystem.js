(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const money = cents => Intl.NumberFormat("de-DE", {style:"currency",currency:"EUR"}).format(cents/100);
  const api = "/api/platform/ec/";
  const roles = {fan:"Fan",creator:"Creator",producer:"Producer",admin:"Demo-Admin"};
  const levels = {anfänger:"Einstieg",mittelstufe:"Mittelstufe",fortgeschritten:"Fortgeschritten"};
  const access = {free:"Offen",premium:"Premium",exclusive:"Exklusiv"};
  const statusLabel = {pending:"In Prüfung",published:"Veröffentlicht",rejected:"Abgelehnt",featured:"Featured",withdrawn:"Zurückgezogen",refunded:"Erstattet",active:"Aktiv",disputed:"In Klärung",resolved:"Erledigt",open:"Offen"};
  const pages = ["academy","studio","market","challenges","hub","admin-ecosystem","community","settings"];
  const dialog = $("#ec-dialog");
  let page = "home", data = null, loadId = 0, selectedCourse = 0, selectedLesson = 0;
  let marketKey = "", marketGenre = "", marketMood = "", marketBpm = "", marketFavorites = false, beatFocus = 0;
  let draft = emptyProject(), rec = null, recording = null, recordingUrl = "", loading = null;
  let rhymeSequence = 0, roomGeneration = 0, roomTimer = 0;
  const liveDates = new Intl.DateTimeFormat("de-DE",{weekday:"short",day:"numeric",month:"short",
    hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
  const liveState = {scheduled:"Geplant",open:"Raum geöffnet",cancelled:"Abgesagt",ended:"Beendet"};
  const text = value => esc(value).replace(/\n/g,"<br>");
  const list = (items, renderer, empty) => items.length ? items.map(renderer).join("") : '<p class="ec-muted">'+esc(empty)+'</p>';
  const heading = (title, description = "", tools = "") => '<header class="ec-heading"><div><h1>'+esc(title)+'</h1>'+(description?'<p>'+esc(description)+'</p>':'')+'</div>'+tools+'</header>';
  const btn = (label, action, id = "", primary = false) => '<button class="ec-btn'+(primary?' ec-primary':'')+'" type="button" data-ec="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
  const nav = (label, route) => '<button type="button" class="ec-btn" data-go="'+route+'">'+esc(label)+'</button>';
  const file = (route,id) => api+route+"/"+Number(id);
  const audio = (route,id,label) => '<audio controls preload="none" aria-label="'+esc(label)+'" src="'+file(route,id)+'"></audio>';
  const option = (values, selected) => Object.entries(values).map(([v,n])=>'<option value="'+esc(v)+'"'+(String(v)===String(selected)?" selected":"")+'>'+esc(n)+'</option>').join("");
  const field = (label,name,value="",attrs="") => '<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" '+attrs+'></label>';
  const area = (label,name,value="",attrs="") => '<label>'+esc(label)+'<textarea name="'+name+'" '+attrs+'>'+esc(value)+'</textarea></label>';
  const select = (label,name,opts,selected) => '<label>'+esc(label)+'<select name="'+name+'">'+option(opts,selected)+'</select></label>';
  const check = (label,name) => '<label class="ec-check"><input type="checkbox" name="'+name+'">'+esc(label)+'</label>';
  const submit = label => '<button class="ec-btn ec-primary" type="submit">'+esc(label)+'</button>';
  const stateTag = status => '<small class="ec-state">'+esc(statusLabel[status] || status)+'</small>';
  const form = (action,html,attrs="") => '<form class="ec-form" data-action="'+action+'" '+attrs+'>'+html+'<output class="ec-form-message" aria-live="polite"></output></form>';
  const noAccount = () => '<div class="ec-note">Melde dich an, um deine Arbeit zu speichern. <div class="ec-actions">'+btn("Anmelden","auth")+btn("Konto erstellen","register")+'</div></div>';

  function emptyProject(values={}) {
    return {id:null,title:"",verse:"",hook:"",bpm:92,beat_id:null,...values};
  }
  function message(value) {
    const node = $("#toast");
    node.textContent = value;
    node.classList.add("show");
    clearTimeout(window.ecToast);
    window.ecToast = setTimeout(()=>node.classList.remove("show"),4000);
  }
  function stopRoom() {
    clearInterval(roomTimer);
    roomGeneration++;
  }
  dialog.addEventListener("close",stopRoom);

  function viewDialog(title, body) {
    stopRoom();
    dialog.innerHTML = '<header class="ec-dialog-header"><h2>'+esc(title)+'</h2>'+btn("Schließen","close")+'</header>'+body;
    if (!dialog.open) dialog.showModal();
  }
  function failure(error, target) {
    const value = error?.message || "Etwas ist schiefgelaufen.";
    if (target) target.textContent = value;
    else message(value);
  }
  function request(route, values) {
    return window.ReimflowPlatform.request("ec/"+route, values);
  }
  async function load() {
    const sequence = ++loadId;
    const run = fetch(api+"snapshot", {cache:"no-store",credentials:"same-origin"})
      .then(async response => {
        if (!response.ok) throw Error("Der Bereich ist vorübergehend nicht verfügbar.");
        const snapshot = await response.json();
        if (sequence !== loadId) return;
        if (!data || data.demo !== snapshot.demo || data.user?.id !== snapshot.user?.id) {
          stopRecording(false);
          draft = emptyProject();
          forgetRecording();
          selectedCourse = selectedLesson = beatFocus = 0;
          marketKey = marketGenre = marketMood = marketBpm = "";
          marketFavorites = false;
        }
        data = snapshot;
        render();
      });
    loading = run;
    try { await run; }
    finally { if (loading === run) loading = null; }
  }

  function renderBanner() {
    const banner = $("#ec-demo-banner");
    banner.hidden = !data.demo;
    const account = $("#accountStatus");
    if (data.demo) {
      account.textContent = "Demo-Profil";
      account.dataset.go = "hub";
    } else if (account.dataset.go === "hub") {
      account.dataset.go = "profile";
      account.textContent = data.user ? "@"+data.user.username : "Anmelden";
    }
    if (data.demo) banner.innerHTML = '<div><strong>Präsentationsmodus</strong> <span>· '+esc(data.user.display_name)+'</span></div><div class="ec-actions">'+nav("Creator Hub","hub")+nav("Rolle wechseln","settings")+btn("Beenden","demo-exit")+'</div>';
    $("#ec-demo-settings").innerHTML = '<section class="ec-panel"><h2>Präsentationsmodus</h2><p>Vier Demo-Profile in einem eigenen Arbeitsbereich. Käufe, Erlöse und Moderation in der Demo betreffen ausschließlich diese Sitzung.</p><div class="ec-actions">'+Object.entries(roles).map(([id,label])=>btn(label,"demo",id,data.demo&&data.user.role===id)).join("")+'</div></section>';
  }
  function render() {
    if (!data) return;
    renderBanner();
    const target = $("#ec-"+page);
    if (!target) return;
    const renderers = {academy,studio,market,challenges,hub,community,"admin-ecosystem":admin};
    if (renderers[page]) target.innerHTML = renderers[page]();
    if (page === "studio") restoreRecording();
  }
  function academy() {
    const course = data.courses.find(item=>item.id===selectedCourse);
    if (!course) return heading("Rap Academy","Lerne Rap-Technik im eigenen Tempo oder trainiere in einem Live-Kurs.",nav("Zum Creator Hub","hub"))+
      liveSection()+
      '<h2 class="ec-section-heading">Kurse zum Selbstlernen</h2>'+
      '<div class="ec-metrics"><span><strong>'+data.completed+'</strong> Lektionen</span><span><strong>'+data.xp+'</strong> XP</span><span><strong>'+data.level+'</strong> Level</span></div>'+
      '<div class="ec-course-list">'+list(data.courses,c=>'<article class="ec-course"><small>'+esc(levels[c.level])+' · '+esc(access[c.access])+'</small><h2>'+esc(c.title)+'</h2><p>'+esc(c.description)+'</p><progress max="'+Math.max(1,c.lessons.length)+'" value="'+c.lessons.filter(x=>x.completed).length+'"></progress><p>'+c.lessons.length+' Lektionen</p>'+btn(c.locked?"Kurs ansehen":"Kurs öffnen","course",c.id,true)+'</article>',"Aktuell keine Kurse.")+'</div>';
    const lesson = course.lessons.find(item=>item.id===selectedLesson) || course.lessons[0];
    const enroll = data.user ? btn("Einschreiben","enroll",course.id,true) : noAccount();
    return heading(course.title,course.description,btn("Alle Kurse","course",0))+
      '<div class="ec-workspace"><aside class="ec-panel ec-list"><h2>Lektionen</h2>'+
      list(course.lessons,l=>btn((l.completed?"✓ ":"")+l.title,"lesson",l.id,l.id===lesson?.id),"Lektionen folgen.")+'</aside>'+
      '<article class="ec-panel">'+(course.locked?'<h2>'+esc(access[course.access])+'</h2><p>Diese Lektionen stehen für freigeschaltete Mitglieder bereit.</p>'+nav("Vorteile ansehen","hub"):
        (!course.enrolled ? enroll : "")+
        (lesson?'<h2>'+esc(lesson.title)+'</h2><p>'+text(lesson.content)+'</p><h3>Deine Übung</h3><p>'+text(lesson.exercise)+'</p>'+
        (course.enrolled?form("complete",'<input type="hidden" name="course_id" value="'+course.id+'"><input type="hidden" name="lesson_id" value="'+lesson.id+'">'+
          area("Deine Zeilen","answer","","required maxlength=6000")+ '<div class="ec-actions">'+btn("Feedback zur Übung","lesson-feedback")+
          (lesson.completed?stateTag("Abgeschlossen"):submit("Lektion abschließen"))+'</div><div class="ec-analysis" aria-live="polite"></div>'):""):""))+'</article></div>';
  }
  function getLiveClass(id) {
    return (data.live_classes||[]).find(item=>item.id===Number(id));
  }
  function timeTag(item) {
    const date=new Date(item.starts*1000);
    return '<time datetime="'+date.toISOString()+'">'+esc(liveDates.format(date))+'</time>';
  }
  function liveSection() {
    return '<section class="ec-live-section" aria-labelledby="ec-live-title"><h2 id="ec-live-title">Live-Kurse</h2>'+
      '<div class="ec-course-list">'+list(data.live_classes||[],item=>{
        const booked=item.booked_cents!==null;
        const canBook=["scheduled","open"].includes(item.state) && item.booked_seats<item.seats;
        const available=Math.max(0,item.seats-item.booked_seats);
        const price=item.cents>0?"Demo · "+money(item.cents):"Kostenlos";
        return '<article class="ec-live-class"><header>'+timeTag(item)+stateTag(liveState[item.state])+'</header>'+
          '<h3>'+esc(item.title)+'</h3><p>'+text(item.description)+'</p><p class="ec-muted">'+item.duration+' Min. · '+available+' freie Plätze</p>'+
          '<div class="ec-actions"><strong>'+esc(price)+'</strong>'+
          (booked?('<span class="ec-state">Platz gebucht</span>'+
            (["cancelled","ended"].includes(item.state)?"":btn("Klassenraum öffnen","live-room",item.id,true))):
            (canBook?btn(item.cents?"Demo-Platz buchen":"Kostenlos anmelden","live-checkout",item.id,true):""))+
          '</div></article>';
      },"Aktuell sind keine Live-Termine ausgeschrieben.")+'</div></section>';
  }
  function liveCheckout(item) {
    if (!auth() || !item) return;
    const details = '<p><strong>'+esc(item.title)+'</strong><br>'+timeTag(item)+' · '+item.duration+' Min.</p>';
    viewDialog(item.cents?"Demo-Platz buchen":"Kostenlos anmelden",details+
      (item.cents?'<p>Gesamtbetrag in der Sandbox: <strong>'+money(item.cents)+'</strong>. Es wird kein Geld eingezogen.</p>':'<p>Der Termin ist kostenlos.</p>')+
      form("live-book",'<input type="hidden" name="id" value="'+item.id+'"><input type="hidden" name="cents" value="'+item.cents+'">'+
        '<label class="ec-check"><input type="checkbox" name="accept" required>Ich möchte an diesem Termin teilnehmen.</label>'+
        submit(item.cents?"Demo-Buchung bestätigen":"Platz bestätigen")));
  }
  async function getLive(route) {
    const response=await fetch(api+route,{credentials:"same-origin",cache:"no-store"});
    const payload=await response.json();
    if (!response.ok) throw Error(payload.message||"Live-Kurs vorübergehend nicht verfügbar.");
    return payload;
  }
  async function enterRoom(id) {
    if (!auth()) return;
    const attempt=roomGeneration;
    const item=await getLive("classroom/"+Number(id));
    if (roomGeneration!==attempt) return;
    const conference=item.join_url?
      '<a class="ec-btn ec-primary" href="'+esc(item.join_url)+'" target="_blank" rel="noopener noreferrer">Video-Klasse öffnen</a>':
      '<p class="ec-muted">Demo-Klassenraum. Wechsle zur Demo-Rolle Admin, um auf eine Frage zu antworten.</p>';
    viewDialog(item.title,conference+'<h3 class="ec-section-heading">Kurschat</h3>'+
      '<ol class="ec-room-history" aria-label="Kurschat"></ol><p id="ec-room-status" role="status"></p>'+
      form("live-message",'<input type="hidden" name="id" value="'+Number(id)+'">'+
        field("Frage oder Nachricht","body","","required maxlength=600")+submit("Senden")));
    const generation=roomGeneration;
    showChat(item.messages);
    const refresh=async()=>{
      if (!dialog.open || roomGeneration!==generation || document.hidden) return;
      try {
        const updated=await getLive("classroom/"+Number(id));
        if (roomGeneration===generation && dialog.open) showChat(updated.messages);
      } catch(error) {
        if (roomGeneration===generation) {
          stopRoom();
          $("#ec-room-status").textContent=error.message;
          const chatForm=$('[data-action="live-message"]',dialog);
          chatForm?.querySelector("button[type=submit]")?.setAttribute("disabled","");
          $('a[target="_blank"]',dialog)?.remove();
        }
      }
    };
    roomTimer=setInterval(refresh,6000);
  }
  function showChat(entries) {
    const history=$(".ec-room-history",dialog);
    if (!history) return;
    const last=String(entries.at(-1)?.id||0);
    if (history.dataset.last===last && history.children.length===(entries.length||1)) return;
    const nearEnd=history.scrollHeight-history.scrollTop-history.clientHeight<48;
    history.innerHTML=entries.length?entries.map(msg=>'<li><strong>'+esc(msg.name)+'</strong><p>'+text(msg.body)+'</p></li>').join(""):
      '<li class="ec-muted">Noch keine Nachrichten.</li>';
    history.dataset.last=last;
    if (nearEnd) history.scrollTop=history.scrollHeight;
  }
  async function editLiveClass(id) {
    const item=id? (await getLive("admin-class/"+Number(id))).class : null;
    const start=item?new Date(item.starts*1000):new Date(Date.now()+3600*1000);
    const local=new Date(start.getTime()-start.getTimezoneOffset()*60000).toISOString().slice(0,16);
    viewDialog(item?"Live-Termin bearbeiten":"Live-Termin erstellen",form("admin-live-class",
      '<input type="hidden" name="id" value="'+(item?.id||"")+'">'+
      field("Titel","title",item?.title,"required maxlength=100")+area("Beschreibung","description",item?.description,"required maxlength=1500")+
      field("Beginn (deine lokale Zeit)","local_start",local,'type="datetime-local" required')+
      '<div class="ec-form-grid">'+field("Dauer in Minuten","duration",item?.duration??45,'type="number" min="10" max="240" required')+
      field("Plätze","seats",item?.seats??20,'type="number" min="1" max="500" required')+'</div>'+
      field("Demo-Preis in € (0 = kostenlos)","price",item?item.cents/100:0,'type="number" min="0" max="2000" step="0.01" required')+
      field("Teilnahmelink","join_url",item?.join_url,'type="url" maxlength=1000'+(data.demo?"":" required"))+
      '<p class="ec-muted">Aktiviere einen Warteraum oder beschränke den Zutritt beim Videoanbieter auf eingeladene Personen. Verwende den Link für Teilnehmende.</p>'+
      submit("Termin speichern")));
  }
  function beatOptions(selected) {
    const available = data.beats.filter(b=>!b.locked && (b.status==="published"||b.owner===data.user?.id));
    const mapping = {0:"Ohne Beat",...Object.fromEntries(available.map(b=>[b.id,b.title+" · "+b.bpm+" BPM"]))};
    if (selected && !mapping[selected]) mapping[selected]="Beat derzeit nicht verfügbar";
    return option(mapping,selected || 0);
  }
  function studio() {
    const beat = data.beats.find(b=>b.id===Number(draft.beat_id) && !b.locked);
    return heading("Creative Studio","Schreiben, Reime finden und deinen Flow aufnehmen.",nav("Zum Flow-Training","flow"))+
      (!data.user?noAccount():"")+'<div class="ec-studio-layout">'+
      '<aside class="ec-panel ec-projects"><h2>Projekte</h2>'+btn("Neues Projekt","project-new","",true)+
      '<div class="ec-list">'+list(data.projects,x=>btn(x.title,"project-open",x.id,draft.id===x.id),"Keine gespeicherten Projekte.")+'</div></aside>'+
      '<div class="ec-panel">'+form("project",
        field("Projekttitel","title",draft.title,"required maxlength=100")+area("Verse","verse",draft.verse,"maxlength=8000 rows=8")+
        area("Hook","hook",draft.hook,"maxlength=4000 rows=4")+
        '<div class="ec-form-grid">'+field("BPM","bpm",draft.bpm,'type="number" min="40" max="240" required')+
        '<label>Beat<select name="beat_id">'+beatOptions(draft.beat_id)+'</select></label></div>'+
        (beat?audio("preview",beat.id,"Hörprobe für "+beat.title):"")+
        '<div class="ec-actions">'+submit("Speichern")+btn("TXT exportieren","project-export")+
        (draft.id?btn("Projekt löschen","project-delete",draft.id):"")+'</div>','id="ec-project-form"')+
        '<div class="ec-divider"><h3>Aufnahme</h3><p>Bis zu 35 Sekunden. Die Aufnahme bleibt privat, bis du sie ausdrücklich einreichst.</p>'+
        '<div class="ec-actions">'+btn("Aufnehmen","record-start")+btn("Stopp","record-stop")+btn("Aufnahme speichern","record-save")+btn("Performance analysieren","record-analyze")+'</div>'+
        '<audio id="ec-recording" preload="none" controls aria-label="Deine Aufnahme"'+(draft.has_recording?' src="'+file("recording",draft.id)+'"':'')+'></audio><div id="ec-flow-feedback" class="ec-analysis" aria-live="polite"></div>'+
        '<div class="ec-actions">'+btn("Performance einreichen","project-share")+nav("Challenges ansehen","challenges")+'</div></div>'+
        '</div><aside class="ec-panel ec-tools"><h2>Reime &amp; Flow</h2>'+
        form("rhymes",field("Wort oder Phrase","query","","required maxlength=120")+submit("Reime finden"))+
        '<div id="ec-rhymes" class="ec-analysis" aria-live="polite"></div>'+
        btn("Silben und Reime prüfen","project-feedback")+'<div id="ec-text-feedback" class="ec-analysis" aria-live="polite"></div>'+
        '<h3>Reimheft</h3>'+form("note",field("Reim","word","","required maxlength=90")+field("Notiz","note","","maxlength=500")+submit("Merken"))+
        list(data.notes,n=>'<div class="ec-row"><div><strong>'+esc(n.word)+'</strong><br><span>'+esc(n.note)+'</span></div>'+btn("Entfernen","note-remove",n.word)+'</div>',"Noch keine Notizen.")+
        '</aside></div>';
  }
  function beatCard(beat) {
    const producer = beat.producer?.display_name || "Reimflow";
    const prices = beat.licenses.map(x=>x.cents);
    const cover = beat.has_cover&&!beat.locked?'<img loading="lazy" src="'+file("cover",beat.id)+'" alt="">':'<span aria-hidden="true">♫</span>';
    return '<article class="ec-beat"><div class="ec-beat-cover" data-art="'+(beat.id%3)+'">'+cover+'</div>'+
      '<div class="ec-beat-body"><small>'+esc(beat.genre)+' · '+esc(beat.mood)+'</small><h2>'+esc(beat.title)+'</h2>'+
      '<p>'+esc(producer)+(beat.verified?' · verifiziert':'')+' · '+beat.bpm+' BPM · '+esc(beat.musical_key)+'</p>'+
      (beat.locked?'<p>Exklusiver Zugang</p>':audio("preview",beat.id,"Hörprobe "+beat.title))+
      '<div class="ec-actions">'+btn("Details und Lizenzen","beat",beat.id,true)+
      btn(beat.favorite?"Favorit entfernen":"Merken","bookmark",beat.id)+'</div>'+
      '<small>'+(beat.sold?"Exklusiv vergeben":prices.length?"Demo ab "+money(Math.min(...prices)):"Keine Lizenz verfügbar")+
      (beat.status!=="published"?" · "+esc(statusLabel[beat.status]):"")+'</small></div></article>';
  }
  function marketResults() {
    const q = marketKey.trim().toLowerCase();
    return data.beats.filter(b =>
      (b.status==="published"||b.owner===data.user?.id) &&
      (!marketFavorites||b.favorite) && (!marketGenre||b.genre===marketGenre) &&
      (!marketMood||b.mood===marketMood) && (!marketBpm||Math.abs(b.bpm-Number(marketBpm))<=10) &&
      (!q||[b.title,b.genre,b.mood,b.musical_key,b.producer?.display_name].some(v=>String(v||"").toLowerCase().includes(q))));
  }
  function market() {
    const genres = Object.fromEntries([...new Set(data.beats.map(b=>b.genre))].sort().map(v=>[v,v]));
    const moods = Object.fromEntries([...new Set(data.beats.map(b=>b.mood))].sort().map(v=>[v,v]));
    return heading("Beat Marketplace","Hörproben, Producer und Demo-Lizenzen. Es wird kein Geld eingezogen.",
      '<div class="ec-actions">'+(data.user?.persona==="producer"?btn("Beat einstellen","listing-new","",true):"")+nav("Beats & Samples","beats")+'</div>')+
      '<div class="ec-market-tools">'+field("Suche","market_search",marketKey,'type="search" placeholder="Beat oder Producer"')+
      select("Genre","market_genre",{"":"Alle Genres",...genres},marketGenre)+select("Mood","market_mood",{"":"Alle Stimmungen",...moods},marketMood)+
      select("Tempo","market_bpm",{"":"Alle Tempi",80:"70–90 BPM",100:"90–110 BPM",120:"110–130 BPM",140:"130–150 BPM",160:"150–170 BPM"},marketBpm)+
      btn(marketFavorites?"Alle anzeigen":"Meine Favoriten","market-favorites")+'</div>'+
      '<div class="ec-market-grid" id="ec-market-results">'+list(marketResults(),beatCard,"Keine passenden Beats gefunden.")+'</div>'+
      '<section class="ec-panel"><h2>Deine Bibliothek</h2>'+purchases()+'</section>';
  }
  function purchases() {
    return list(data.orders.filter(o=>o.buyer===data.user?.id),o=>'<div class="ec-row"><div><strong>'+esc(o.title)+'</strong><br>'+esc(data.licenses[o.tier].title)+' · Demo '+money(o.cents)+' · '+esc(statusLabel[o.status])+'<br><small>'+esc(o.terms)+'</small>'+(o.dispute?'<p>'+text(o.dispute)+'</p>':'')+'</div>'+
      (o.status==="refunded"?"":'<div class="ec-actions"><a class="ec-btn" href="'+file("download",o.id)+'">Download</a>'+(o.status==="active"?btn("Problem melden","dispute",o.id):"")+'</div>')+
      '</div>',"Deine Demo-Lizenzen erscheinen hier.");
  }
  function beatDetail(beat) {
    beatFocus = beat.id;
    if (beat.locked) {
      viewDialog(beat.title,'<p>Dieser Beat gehört zum exklusiven Zugang.</p>'+nav("Vorteile ansehen","hub"));
      return;
    }
    const producer = beat.producer || {};
    const edit = beat.owner===data.user?.id;
    const terms = beat.licenses.map(t=>{
      const license = data.licenses[t.tier];
      return '<div class="ec-row"><div><strong>'+esc(license.title)+'</strong><br><span>'+esc(license.terms)+'</span></div>'+
        (!edit&&beat.status==="published"&&!beat.sold?btn("Demo · "+money(t.cents),"checkout",t.tier):'<span>'+money(t.cents)+'</span>')+'</div>';
    }).join("");
    viewDialog(beat.title,'<p>'+esc(beat.genre)+' · '+esc(beat.mood)+' · '+beat.bpm+' BPM · '+esc(beat.musical_key)+'</p>'+
      '<p>'+text(beat.description)+'</p>'+audio("preview",beat.id,"Hörprobe "+beat.title)+
      '<section class="ec-divider"><h3>Producer</h3><strong>'+esc(producer.display_name || "")+'</strong><p>'+esc(producer.bio || "")+'</p>'+
      '<div class="ec-actions">'+btn("Beats dieses Producers","producer",producer.display_name || "")+
        btn("Im Studio verwenden","beat-studio",beat.id)+'</div></section>'+
      '<h3>Demo-Lizenzen</h3>'+terms+(beat.sold?'<p>Die exklusive Demo-Lizenz wurde bereits vergeben.</p>':'')+
      '<div class="ec-actions">'+(edit?btn("Angebot bearbeiten","listing-edit",beat.id)+btn("Angebot zurückziehen","listing-withdraw",beat.id):btn("Urheberrecht melden","copyright",beat.id))+'</div>');
  }
  function listingForm(beat) {
    const existing = beat?.id;
    const tiers = Object.entries(data.licenses).map(([id,license])=>field(license.title+" · Cent",id,
      beat?.licenses?.find(t=>t.tier===id)?.cents ?? "",'type="number" min="0" max="200000" placeholder="Nicht anbieten"')).join("");
    const media = existing?"":'<div class="ec-form-grid">'+
      '<label>Master (max. 12 MB)<input type="file" name="master" accept="audio/*,.flac,.m4a" required></label>'+
      '<label>Separate Hörprobe (max. 2 MB)<input type="file" name="preview" accept="audio/*,.flac,.m4a" required></label></div>'+
      '<label>Cover (JPG/PNG, max. 512 KB)<input type="file" name="cover" accept="image/png,image/jpeg"></label>'+
      check("Ich habe die nötigen Rechte an diesem Beat und Cover.","rights");
    viewDialog(existing?"Beat bearbeiten":"Beat einstellen",form(existing?"listing-edit":"listing",
      (existing?'<input type="hidden" name="id" value="'+existing+'">':"")+field("Titel","title",beat?.title,"required maxlength=80")+
      '<div class="ec-form-grid">'+field("BPM","bpm",beat?.bpm||92,'type="number" min="40" max="240" required')+
      field("Tonart","musical_key",beat?.musical_key,"required maxlength=24")+
      field("Genre","genre",beat?.genre,"required maxlength=48")+field("Stimmung","mood",beat?.mood,"required maxlength=48")+'</div>'+
      area("Beschreibung","description",beat?.description,"maxlength=700")+select("Zugang","access",access,beat?.access||"free")+
      '<h3>Demo-Preise</h3><div class="ec-form-grid">'+tiers+'</div>'+media+submit("Zur Prüfung einreichen")));
  }
  function performance(item) {
    return '<article class="ec-performance"><div class="ec-row"><div><h3>'+esc(item.title)+'</h3><span>'+esc(item.author?.display_name || "")+'</span></div>'+stateTag(item.status)+'</div>'+
      (item.text?'<p>'+text(item.text)+'</p>':"")+
      (item.has_recording?audio("performance",item.id,"Performance "+item.title):"")+
      (item.author?.username&&["published","featured"].includes(item.status)?btn("Creator-Profil","creator-profile",item.owner):"")+
      (item.feedback?'<p><strong>Feedback:</strong> '+text(item.feedback)+'</p>':"")+
      (item.owner===data.user?.id?btn("Einreichung zurückziehen","work-withdraw",item.id):"")+'</article>';
  }
  function challenges() {
    const currentWeek = data.challenges[0]?.week;
    const entries = data.work.filter(w=>w.challenge_id);
    return heading("Challenges","Schreib, nimm auf und reiche einen eigenen Part ein.",nav("Zum Flow-Spiel","flow"))+
      '<div class="ec-course-list">'+list(data.challenges,c=>'<article class="ec-course"><small>'+(c.event_type==="competition"?"Community-Wettbewerb · Woche ab ":"Wochen-Challenge · Woche ab ")+
        new Date(c.week*86400000).toLocaleDateString("de-DE",{timeZone:"UTC"})+'</small><h2>'+esc(c.title)+'</h2><p>'+text(c.brief)+'</p>'+
        (c.week===currentWeek?btn("Eigenen Part einreichen","challenge",c.id,true):"")+'</article>',"Aktuell keine Challenges.")+'</div>'+
      '<section class="ec-panel"><h2>Challenge-Performances</h2>'+list(entries,performance,"Hier erscheinen freigegebene Beiträge und deine eigenen Einreichungen.")+'</section>';
  }
  function community() {
    return heading("Performances","Entdecke Parts aus der Reimflow-Community.",btn("Original einreichen","challenge",0))+
      '<div class="ec-course-list">'+list(data.work,performance,"Noch keine freigegebenen Performances.")+'</div>';
  }
  function submitWork(challenge, project) {
    const projects = Object.fromEntries(data.projects.filter(p=>p.has_recording).map(p=>[p.id,p.title]));
    const relevant = project ? [project.verse,project.hook].filter(Boolean).join("\n\n") : "";
    viewDialog(challenge?"Challenge-Einreichung":"Original einreichen",
      form("submit-work",'<input type="hidden" name="challenge_id" value="'+Number(challenge||0)+'">'+
      field("Titel","title",project?.title,"required maxlength=100")+area("Originaler Text","text",relevant,"maxlength=9000 rows=5")+
      select("Aufnahme aus einem Projekt","project_id",{0:"Ohne Aufnahme",...projects},project?.has_recording?project.id:0)+
      check("Ausgewählte Aufnahme zusammen mit dem Beitrag freigeben.","share_recording")+
      check("Der Beitrag ist mein Original. Reimflow darf ihn nach Prüfung in der Community präsentieren.","consent")+
      submit("Zur Prüfung einreichen")));
  }
  function hub() {
    const own = data.user;
    const sales = own ? data.orders.filter(o=>o.owner===own.id) : [];
    const amount = sales.filter(o=>o.status==="active").reduce((sum,o)=>sum+o.cents-o.commission,0);
    const achievements = [data.completed>0?"Erste Lektion":null,data.completed>=4?"Vier Lektionen":null,
      data.projects.length?"Erste Session":null,data.work.some(w=>w.owner===own?.id&&w.status==="featured")?"Featured Talent":null].filter(Boolean);
    return heading("Creator Hub",own?"Willkommen, "+own.display_name+".":"Deine Lernfortschritte, Projekte und Chancen.",
      '<div class="ec-actions">'+(own?.role==="admin"?nav("Verwaltung","admin-ecosystem"):"")+nav("Einstellungen","settings")+'</div>')+
      (!own?noAccount():"")+'<div class="ec-metrics"><span><strong>'+data.xp+'</strong> XP</span><span><strong>'+data.level+'</strong> Level</span><span><strong>'+data.projects.length+'</strong> Projekte</span>'+
      '<span><strong>'+money(amount)+'</strong> Demo-Erlöse</span></div>'+
      '<div class="ec-hub-grid"><section class="ec-panel"><h2>Dein Fortschritt</h2><p>'+data.completed+' Lektionen abgeschlossen</p>'+
      '<p>'+esc(achievements.join(" · ") || "Schließe eine Lektion ab, um dein erstes Abzeichen zu erhalten.")+'</p>'+nav("Academy öffnen","academy")+'</section>'+
      '<section class="ec-panel"><h2>Deine Projekte</h2>'+ list(data.projects,p=>'<p>'+esc(p.title)+'</p>',"Noch keine Projekte.")+nav("Studio öffnen","studio")+'</section>'+
      '<section class="ec-panel"><h2>Fan-Vorteile</h2><p>Dein Zugang: <strong>'+esc(access[data.membership.access])+'</strong></p><p>'+esc(data.settings.benefit)+'</p>'+
      (data.settings.mentorship?'<p>Für ausgewählte Beiträge bietet die Redaktion individuelles Feedback an. Reiche deine Performance über die Community ein.</p>':"")+
      '<div class="ec-actions">'+nav("Challenges","challenges")+nav("Masterclass","academy")+'</div></section>'+
      '<section class="ec-panel"><h2>Talent entdecken</h2>'+list(data.leaders,l=>'<div class="ec-row"><span>'+esc(l.author?.display_name || "")+'</span><strong>'+l.xp+' XP</strong>'+btn("Creator-Profil","creator-profile",l.owner)+'</div>',"Die Rangliste füllt sich mit den ersten abgeschlossenen Lektionen.")+
      nav("Community ansehen","community")+'</section>'+
      '<section class="ec-panel"><h2>Lizenzbibliothek</h2>'+purchases()+'</section>'+
      '<section class="ec-panel"><h2>Producer-Aktivität</h2><p>Demo-Auszahlungsstatus: deaktiviert · '+data.settings.commission+' % Plattformanteil im Sandbox-Checkout.</p>'+
      list(sales,o=>'<div class="ec-row"><div>'+esc(o.title)+'<br><small>'+esc(statusLabel[o.status])+'</small></div><strong>Demo '+money(o.cents-o.commission)+'</strong></div>',"Noch keine Demo-Verkäufe.")+
      '<div class="ec-actions">'+nav("Zum Marktplatz","market")+(!data.demo?nav("Producer-Profil","profile"):"")+'</div></section></div>';
  }
  function admin() {
    if (data.user?.role!=="admin") return heading("Verwaltung","Dieser Bereich ist für Administratoren reserviert.");
    const mod = data.moderation;
    const adminBlock = (title, body) => '<section class="ec-panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
    return heading("Creator-Verwaltung",data.demo?"Moderation in dieser Präsentationssitzung.":"Academy, Marktplatz und Performances verwalten.")+
      '<div class="ec-hub-grid">'+
      adminBlock("Academy",btn("Kurs erstellen","admin-course")+
        list(data.courses,c=>'<div class="ec-row"><span>'+esc(c.title)+'</span><div class="ec-actions">'+
        btn("Bearbeiten","admin-course",c.id)+btn("Lektion hinzufügen","admin-lesson",c.id)+'</div></div>'+
        (c.lessons.length?'<div class="ec-list">'+c.lessons.map(l=>btn(l.title,"admin-edit-lesson",l.id)).join("")+'</div>':""),"Keine Kurse."))+
      adminBlock("Live-Kurse",btn("Live-Termin erstellen","admin-live-edit")+
        list(data.live_classes||[],item=>'<div class="ec-row"><div><strong>'+esc(item.title)+'</strong><br>'+timeTag(item)+'<br>'+item.booked_seats+'/'+item.seats+' gebucht</div>'+
          '<div class="ec-actions">'+stateTag(liveState[item.state])+
          (["cancelled","ended"].includes(item.state)?"":
            btn("Bearbeiten","admin-live-edit",item.id)+btn("Raum öffnen","live-room",item.id)+btn("Absagen","admin-live-cancel",item.id))+'</div></div>',"Keine Live-Termine."))+
      adminBlock("Wochen-Challenge",form("admin-challenge",field("Titel","title","","required maxlength=100")+
        area("Aufgabe","brief","","required maxlength=1300")+select("Format","event_type",{weekly:"Wochen-Challenge",competition:"Community-Wettbewerb"},"weekly")+submit("Veröffentlichen")))+
      adminBlock("Beat-Moderation",list(mod.beats,b=>'<div class="ec-row"><div><strong>'+esc(b.title)+'</strong><br>'+stateTag(b.status)+'</div>'+
        '<div class="ec-actions">'+btn("Hörprobe","admin-preview",b.id)+btn("Freigeben","admin-beat-publish",b.id)+btn("Ausblenden","admin-beat-hide",b.id)+'</div></div>',"Keine Angebote."))+
      adminBlock("Performances",list(mod.work,w=>'<div class="ec-row"><div>'+esc(w.title)+'<br>'+stateTag(w.status)+'</div>'+btn("Prüfen","admin-work",w.id)+'</div>',"Keine Einreichungen."))+
      adminBlock("Urheberrechtsmeldungen",list(mod.reports,r=>'<div class="ec-row"><div>'+text(r.reason)+'<br><small>Beat '+r.beat_id+' · '+esc(statusLabel[r.status])+'</small></div>'+
        (r.status==="open"?btn("Abschließen","admin-report",r.id):"")+'</div>',"Keine Meldungen."))+
      adminBlock("Demo-Transaktionen",list(data.orders,o=>'<div class="ec-row"><div>'+esc(o.title)+'<br>Demo '+money(o.cents)+' · '+esc(statusLabel[o.status])+(o.dispute?'<p>'+text(o.dispute)+'</p>':'')+'</div>'+
        (o.status==="refunded"?"":'<div class="ec-actions">'+btn("Demo erstatten","admin-refund",o.id)+(o.status==="disputed"?btn("Klärung abschließen","admin-resolution",o.id):"")+'</div>')+'</div>',"Keine Transaktionen."))+
      adminBlock("Zugang und Producer-Verifizierung",form("admin-member",select("Profil","id",Object.fromEntries(mod.members.map(m=>[m.id,m.display_name])))+
        select("Zugang","access",access,"free")+check("Producer verifiziert","verified")+submit("Zugang speichern")))+
      adminBlock("Vorteile und Plattformanteil",form("admin-settings",field("Demo-Provision in %","commission",data.settings.commission,'type="number" min="0" max="50" required')+
        area("Mitgliedsvorteile","benefit",data.settings.benefit,"maxlength=500 required")+
        check("Optionales Mentoring durch die Redaktion","mentorship").replace('name="mentorship"', 'name="mentorship"'+(data.settings.mentorship?" checked":""))+
        submit("Einstellungen speichern")))+'</div>';
  }
  function editCourse(id) {
    const c = data.courses.find(x=>x.id===id);
    viewDialog(c?"Kurs bearbeiten":"Kurs erstellen",form("admin-course",
      '<input type="hidden" name="id" value="'+(c?.id||"")+'">'+field("Titel","title",c?.title,"required maxlength=100")+
      select("Niveau","level",levels,c?.level)+select("Zugang","access",access,c?.access)+
      area("Beschreibung","description",c?.description,"required maxlength=1000")+submit("Kurs speichern")));
  }
  function editLesson(cid,lid) {
    const c = data.courses.find(x=>lid?x.lessons.some(l=>l.id===lid):x.id===cid);
    const l = c?.lessons.find(x=>x.id===lid);
    if (!c) return;
    viewDialog(l?"Lektion bearbeiten":"Lektion hinzufügen",form("admin-lesson",
      '<input type="hidden" name="id" value="'+(l?.id||"")+'"><input type="hidden" name="course_id" value="'+c.id+'">'+
      field("Titel","title",l?.title,"required maxlength=100")+
      area("Inhalt","content",l?.content,"required maxlength=8000")+area("Übung","exercise",l?.exercise,"required maxlength=2000")+
      submit("Lektion speichern")));
  }
  function auth() {
    if (data.user) return true;
    if (dialog.open) dialog.close();
    window.ReimflowPlatform.openAuth();
    return false;
  }
  function captureProject() {
    const f = $("#ec-project-form");
    if (f) {
      const current = Object.fromEntries(new FormData(f));
      draft = {...draft,...current,bpm:Number(current.bpm),beat_id:Number(current.beat_id)||null};
    }
    return draft;
  }
  function newProject(project) {
    stopRecording(false);
    forgetRecording();
    draft = emptyProject(project);
    render();
  }
  function exportProject() {
    const p = captureProject();
    const url = URL.createObjectURL(new Blob([p.title+"\n"+p.bpm+" BPM\n\nVerse\n"+p.verse+"\n\nHook\n"+p.hook+"\n"],{type:"text/plain;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = url; a.download="reimflow-projekt.txt"; a.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function restoreRecording() {
    const node = $("#ec-recording");
    if (node && recordingUrl) node.src = recordingUrl;
  }
  function forgetRecording() {
    if(recordingUrl) URL.revokeObjectURL(recordingUrl);
    recordingUrl = "";
    recording = null;
  }
  function stopRecording(keep) {
    if (!rec) return;
    const item = rec;
    rec = null;
    item.keep = keep;
    clearTimeout(item.timer);
    if(item.recorder.state!=="inactive") item.recorder.stop();
    item.stream.getTracks().forEach(track=>track.stop());
  }
  async function startRecording() {
    if (rec) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw Error("Dieses Gerät unterstützt keine Mikrofonaufnahme.");
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    if (page!=="studio") {
      stream.getTracks().forEach(track=>track.stop());
      return;
    }
    let recorder;
    try { recorder = new MediaRecorder(stream); }
    catch (error) { stream.getTracks().forEach(track=>track.stop()); throw error; }
    const parts = [];
    const item = {recorder,stream,keep:true,timer:setTimeout(()=>stopRecording(true),34000)};
    rec = item;
    recorder.addEventListener("dataavailable",e=>{ if(e.data.size) parts.push(e.data); });
    recorder.addEventListener("stop",async ()=>{
      try {
        if (!item.keep || !parts.length) return;
        const wav = await window.ReimflowRapAudio.normalize(new Blob(parts,{type:recorder.mimeType}));
        if (!item.keep || page!=="studio") return;
        forgetRecording();
        recording = wav.blob;
        recordingUrl = URL.createObjectURL(recording);
        restoreRecording();
        message("Aufnahme bereit.");
      } catch { message("Die Aufnahme konnte nicht gelesen werden."); }
    },{once:true});
    recorder.start();
    message("Aufnahme läuft.");
  }
  async function getRecording() {
    if(recording) return recording;
    if(!draft.has_recording) throw Error("Nimm zuerst eine Performance auf.");
    const response = await fetch(file("recording",draft.id),{cache:"no-store"});
    if(!response.ok) throw Error("Aufnahme nicht verfügbar.");
    return response.blob();
  }
  async function analyzeRecording() {
    const output = $("#ec-flow-feedback");
    const bpm = captureProject().bpm;
    if (!Number.isInteger(bpm)||bpm<40||bpm>240) throw Error("Wähle ein Tempo zwischen 40 und 240 BPM.");
    if (!confirm("Darf Reimflow diese Aufnahme zur Transkription und Analyse verarbeiten?")) return;
    output.textContent = "Aufnahme wird analysiert …";
    try {
      const wav = await getRecording();
      const f = new FormData();
      f.set("audio",wav,"reimflow-take.wav"); f.set("bpm",bpm); f.set("bars","4"); f.set("beat_offset","0");
      const response = await fetch("/api/flow/analyze",{method:"POST",body:f,signal:AbortSignal.timeout(90000)});
      const value = await response.json();
      if (response.ok && value.status==="no_speech") {
        output.textContent="Keine Sprache erkannt. Nimm einen Part mit gut hörbarer Stimme auf.";
        return;
      }
      if(!response.ok||!value.metrics) throw Error(value.message||"Analyse vorübergehend nicht verfügbar.");
      const m = value.metrics;
      output.innerHTML = '<strong>'+esc(m.word_onset_grid_percent)+' % Einsätze am Raster</strong><p>'+esc(m.syllables_est)+' geschätzte Silben · '+esc(m.bpm)+' BPM</p>'+(value.transcript?'<p>'+text(value.transcript)+'</p>':"");
    } catch (error) { failure(error,output); }
  }
  async function feedback(lines, output) {
    output.textContent = "Analysiere …";
    try {
      const value = await request("feedback",{text:lines});
      output.innerHTML = '<strong>Geschätzte Silben je Zeile</strong><p>'+value.syllables.map(esc).join(" · ")+'</p>'+
        list(value.pairs,p=>'<p>'+p.lines.map(esc).join(" / ")+' · '+(p.verified_match?"Phonetisch passendes Paar":"Weitere Reimideen: "+(p.suggestions.map(esc).join(", ")||"keine gefunden"))+'</p>',"Ergänze mindestens zwei Zeilen für Reimideen.");
    } catch (error) { failure(error,output); }
  }
  async function rhymes(query) {
    const target = $("#ec-rhymes");
    const sequence = ++rhymeSequence;
    target.textContent = "Suche nach Reimen …";
    function results(value) {
      const candidates = value?.rhymes || [];
      target.innerHTML = list(candidates.slice(0,18),r=>'<div class="ec-row"><div>'+esc(r.word)+'</div>'+
        btn("Ins Reimheft","note-seed",r.word)+'</div>',"Keine geeigneten Reime gefunden.");
    }
    try {
      let response = await fetch("/api/rhymes",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({query,category:"Alle",syllables:"Alle"}),signal:AbortSignal.timeout(45000)});
      let responseData = await response.json();
      if (response.status===202) {
        if(responseData.partial?.rhymes?.length && sequence===rhymeSequence) results(responseData.partial);
        const job = encodeURIComponent(responseData.job_id);
        for(let i=0;i<100 && response.status===202;i++) {
          await new Promise(resolve=>setTimeout(resolve,900));
          if(sequence!==rhymeSequence || page!=="studio") return;
          response=await fetch("/api/rhymes/jobs/"+job,{cache:"no-store",signal:AbortSignal.timeout(12000)});
          responseData=await response.json();
        }
      }
      if (!response.ok||response.status===202) throw Error(responseData.message||"Reimsuche vorübergehend nicht verfügbar.");
      if(sequence===rhymeSequence) results(responseData);
    } catch(error) { if(sequence===rhymeSequence) failure(error,target); }
  }
  const quickChanges = {
    enroll:["enroll","course_id"],"note-remove":["note","word",{remove:true}],
    "work-withdraw":["work-withdraw","id",{},"Einreichung zurückziehen?"],
    "listing-withdraw":["listing-withdraw","id",{},"Dieses Angebot zurückziehen?"],
    "admin-beat-publish":["admin-beat","id",{status:"published"}],"admin-beat-hide":["admin-beat","id",{status:"withdrawn"}],
    "admin-report":["admin-report","id",{status:"resolved"}],
    "admin-live-cancel":["admin-live-cancel","id",{},"Diesen Live-Termin absagen?"],
    "admin-refund":["admin-order","id",{status:"refunded"},"Demo-Transaktion erstatten?"],
    "admin-resolution":["admin-order","id",{status:"active"}]
  };
  const handlers = {
    auth:()=>window.ReimflowPlatform.openAuth(), register:()=>window.ReimflowPlatform.openAuth(true),
    close:()=>dialog.close(),
    demo:async id=>{ await request("demo",{role:id}); window.go("hub"); },
    "demo-exit":async()=>{ await request("demo-exit",{}); window.go("settings"); },
    course:id=>{selectedCourse=Number(id);selectedLesson=0;render();},
    lesson:id=>{selectedLesson=Number(id);render();},
    "lesson-feedback":(_,b)=>{
      const f=b.closest("form");
      return feedback(f.elements.answer.value,$(".ec-analysis",f));
    },
    "project-feedback":()=>{const p=captureProject();return feedback([p.verse,p.hook].filter(Boolean).join("\n"),$("#ec-text-feedback"));},
    "project-open":id=>newProject(data.projects.find(p=>p.id===Number(id))),
    "project-new":()=>newProject(),
    "project-export":exportProject,
    "project-delete":async id=>{
      if(!confirm("Projekt und private Aufnahme löschen?")) return;
      await request("project-delete",{id});
      newProject(); await load();
      message("Projekt gelöscht.");
    },
    "project-share":()=>{if(auth()) submitWork(0,captureProject());},
    "record-start":startRecording,
    "record-stop":()=>stopRecording(true),
    "record-save":async()=>{
      if(!auth()) return;
      const p=captureProject();
      if(!recording) throw Error("Nimm zuerst eine Performance auf.");
      if(!p.id) throw Error("Speichere zuerst dein Projekt.");
      const f=new FormData();
      f.set("id",p.id); f.set("recording",recording,"take.wav");
      const id = draft.id;
      await request("recording",f);
      const project = data.projects.find(item=>item.id===id);
      if (project) project.has_recording=true;
      if (draft.id===id) draft.has_recording=true;
      message("Private Aufnahme gespeichert.");
    },
    "record-analyze":analyzeRecording,
    "note-seed":id=>{
      const f=$('[data-action="note"]');
      f.elements.word.value=id; f.elements.note.focus();
    },
    "market-favorites":()=>{marketFavorites=!marketFavorites;render();},
    beat:id=>beatDetail(data.beats.find(b=>b.id===Number(id))),
    "beat-studio":id=>{
      const beat=data.beats.find(b=>b.id===Number(id));
      draft={...draft,beat_id:beat.id,bpm:beat.bpm}; dialog.close(); window.go("studio");
    },
    producer:id=>{marketKey=id;dialog.close();window.go("market");},
    "creator-profile":id=>{
      const who = Number(id);
      const posts = data.work.filter(item=>item.owner===who && ["published","featured"].includes(item.status));
      const author = posts[0]?.author || data.leaders.find(l=>l.owner===who)?.author;
      if (!author) return;
      viewDialog(author.display_name,'<p>@'+esc(author.username)+'</p><p>'+text(author.bio || "")+'</p><h3>Veröffentlichte Beiträge</h3>'+
        list(posts,item=>'<div class="ec-row"><strong>'+esc(item.title)+'</strong>'+stateTag(item.status)+'</div>',"Noch keine veröffentlichten Beiträge."));
    },
    "listing-new":()=>{if(auth()) listingForm();},
    "listing-edit":id=>listingForm(data.beats.find(b=>b.id===Number(id))),
    bookmark:async id=>{
      if(!auth()) return;
      const beat=data.beats.find(b=>b.id===Number(id));
      await request("bookmark",{id,remove:Boolean(beat.favorite)}); await load();
    },
    checkout:id=>{
      if(!auth()) return;
      const beat=data.beats.find(b=>b.id===beatFocus);
      const tier=beat.licenses.find(t=>t.tier===id);
      viewDialog("Sandbox-Checkout",'<p><strong>'+esc(beat.title)+'</strong> · '+esc(data.licenses[id].title)+' · Demo '+money(tier.cents)+'</p>'+
        '<p>'+esc(data.licenses[id].terms)+' Der Vorgang simuliert einen Kauf und räumt keine realen Veröffentlichungsrechte ein. Es wird kein Geld eingezogen.</p>'+
        form("purchase",'<input type="hidden" name="id" value="'+beat.id+'"><input type="hidden" name="tier" value="'+esc(tier.tier)+'">'+
          '<input type="hidden" name="cents" value="'+tier.cents+'">'+check("Ich akzeptiere die Demo-Lizenz.","accept")+submit("Demo-Kauf bestätigen")));
    },
    dispute:id=>{
      if(auth()) viewDialog("Demo-Lizenz klären",form("dispute",'<input type="hidden" name="id" value="'+Number(id)+'">'+
        area("Was ist passiert?","reason","","required maxlength=500")+submit("Zur Prüfung senden")));
    },
    copyright:id=>{
      if(auth()) viewDialog("Urheberrecht melden",form("copyright",'<input type="hidden" name="id" value="'+Number(id)+'">'+
        area("Warum meldest du diesen Beat?","reason","","required maxlength=500")+submit("Meldung senden")));
    },
    challenge:id=>{if(auth())submitWork(Number(id));},
    "live-checkout":id=>liveCheckout(getLiveClass(id)),
    "live-room":enterRoom,
    "admin-live-edit":editLiveClass,
    "admin-course":id=>editCourse(Number(id)),
    "admin-lesson":id=>editLesson(Number(id)),
    "admin-edit-lesson":id=>editLesson(0,Number(id)),
    "admin-preview":id=>viewDialog("Hörprobe",audio("preview",id,"Demo-Hörprobe")),
    "admin-work":id=>{
      const item=data.moderation.work.find(w=>w.id===Number(id));
      viewDialog(item.title,'<p>'+text(item.text)+'</p>'+(item.has_recording?audio("performance",item.id,"Eingereichte Aufnahme"):"")+
        form("admin-work",'<input type="hidden" name="id" value="'+item.id+'">'+
        select("Status","status",{pending:"In Prüfung",published:"Veröffentlichen",featured:"Als Talent hervorheben",rejected:"Ablehnen"},item.status)+
        area("Privates Feedback","feedback",item.feedback,"maxlength=1000")+submit("Prüfung speichern")));
    }
  };
  document.addEventListener("click", async event=>{
    const button=event.target.closest("[data-ec]");
    if (!button||!data) return;
    if (page==="studio") captureProject();
    const action=button.dataset.ec, id=button.dataset.id;
    button.disabled=true;
    try {
      if(handlers[action]) await handlers[action](id,button);
      else if(quickChanges[action]) {
        const [route,key,values,question]=quickChanges[action];
        if(!auth() || (question&&!confirm(question))) return;
        await request(route,{...values,[key]:id});
        if(dialog.open) dialog.close();
        await load();
        message("Gespeichert.");
      }
    } catch (error) { failure(error); }
    finally {button.disabled=false;}
  });
  document.addEventListener("submit",async event=>{
    const f=event.target.closest("form[data-action]");
    if(!f) return;
    event.preventDefault();
    const action=f.dataset.action;
    if(action!=="rhymes" && !auth()) return;
    const values=Object.fromEntries(new FormData(f));
    f.querySelectorAll('input[type="checkbox"]').forEach(node=>{values[node.name]=node.checked;});
    const button=f.querySelector('button[type="submit"]');
    button.disabled=true;
    try {
      if(action==="rhymes") {await rhymes(values.query);return;}
      if(page==="studio") captureProject();
      let payload=values;
      if(action==="listing") {
        payload=new FormData(f);payload.set("rights",values.rights?"yes":"no");
      }
      if(action==="project") payload=draft;
      if(action==="admin-live-class") {
        payload={...values,starts:Math.floor(new Date(values.local_start).getTime()/1000),cents:Math.round(Number(values.price)*100)};
        if (!Number.isFinite(payload.starts)) throw Error("Wähle ein gültiges Datum.");
      }
      if(action==="live-message") {
        await request(action,payload);
        f.elements.body.value="";
        showChat((await getLive("classroom/"+Number(values.id))).messages);
        return;
      }
      const result=await request(action,payload);
      if(action==="project") draft.id=result.id;
      if(dialog.open) dialog.close();
      await load();
      message(action==="purchase"?"Demo-Lizenz in deiner Bibliothek gespeichert.":
        action==="live-book"?"Dein Platz ist bestätigt.":"Gespeichert.");
    } catch(error) { failure(error,$(".ec-form-message",f)); }
    finally {button.disabled=false;}
  });
  document.addEventListener("input",event=>{
    const node=event.target;
    if(node.closest("#ec-project-form") && node.name!=="beat_id") captureProject();
    if(node.name==="market_search") {
      marketKey=node.value;
      $("#ec-market-results").innerHTML=list(marketResults(),beatCard,"Keine passenden Beats gefunden.");
    }
  });
  document.addEventListener("change",event=>{
    const node=event.target;
    if(node.name==="beat_id" && node.closest("#ec-project-form")) {
      captureProject();
      const beat=data.beats.find(b=>b.id===Number(node.value));
      if (beat) draft.bpm=beat.bpm;
      render();
    }
    if(["market_genre","market_mood","market_bpm"].includes(node.name)) {
      if(node.name==="market_genre") marketGenre=node.value;
      if(node.name==="market_mood") marketMood=node.value;
      if(node.name==="market_bpm") marketBpm=node.value;
      $("#ec-market-results").innerHTML=list(marketResults(),beatCard,"Keine passenden Beats gefunden.");
    }
  });
  document.addEventListener("play",event=>{
    if(event.target instanceof HTMLAudioElement && event.target.closest(".ec, #ec-dialog"))
      document.querySelectorAll(".ec audio,#ec-dialog audio").forEach(player=>{if(player!==event.target) player.pause();});
  },true);
  function openPage(destination) {
    if(dialog.open) dialog.close();
    if(page==="studio" && destination!=="studio") {
      captureProject();
      stopRecording(false);
      rhymeSequence++;
    }
    document.querySelectorAll(".ec audio").forEach(player=>player.pause());
    page=destination;
    if (!pages.includes(page)) return;
    const target = $("#ec-"+page);
    if (target) target.innerHTML = '<p class="ec-muted" role="status">Wird geladen …</p>';
    void load().catch(error=>{
      if (page!==destination) return;
      if (data) render();
      failure(error);
    });
  }
  window.addEventListener("reimflow:page",event=>openPage(event.detail));
  window.addEventListener("reimflow:account",()=>{
    if(!loading) void load().catch(error=>{if(pages.includes(page))failure(error);});
  });
  window.addEventListener("pagehide",()=>{stopRecording(false);forgetRecording();});
  window.addEventListener("load",()=>{
    const route=new URL(location.href).searchParams.get("view");
    if (pages.includes(route) && route!=="admin-ecosystem") window.go(route);
    else if (!loading) void load().catch(()=>{});
  },{once:true});
})();
