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
  let page = "home", data = null, snapshotText = "", loadId = 0, selectedCourse = 0, selectedLesson = 0;
  let marketKey = "", marketGenre = "", marketMood = "", marketBpm = "", marketFavorites = false, beatFocus = 0;
  let marketMusicalKey = "", marketPrice = "", marketFiltersOpen = false;
  const previewDock = $("#ec-player");
  const previewAudio = $("audio",previewDock);
  let previewBeat = null, previewPeaks = [], previewGeneration = 0, waveformRequest;
  let draft = emptyProject(), rec = null, recording = null, recordingUrl = "", loading = null;
  let rhymeSequence = 0, roomGeneration = 0, roomTimer = 0, liveClock = 0;
  const direct = new URL(location.href).searchParams;
  let directDetail = direct.get("view")==="academy" ? {page:"academy",id:Number(direct.get("course"))} :
    direct.get("view")==="market" ? {page:"market",id:Number(direct.get("beat"))} : null;
  let detailLink = "";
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
  dialog.addEventListener("close",()=>{
    stopRoom();
    dialog.querySelectorAll("audio,video").forEach(player=>player.pause());
    if (!dialog.open && detailLink==="beat") setDetailLink("",0);
  });

  function setDetailLink(key, id) {
    const url = new URL(location.href);
    if (detailLink) {
      url.searchParams.delete(detailLink);
      url.searchParams.delete("view");
    }
    detailLink=key;
    if (key) {
      url.searchParams.set("view",key==="beat"?"market":"academy");
      url.searchParams.set(key,id);
    }
    history.replaceState(history.state,"",url);
  }
  function viewDialog(title, body) {
    stopRoom();
    dialog.innerHTML = '<header class="ec-dialog-header"><h2 id="ec-dialog-title" tabindex="-1">'+esc(title)+'</h2>'+btn("Schließen","close")+'</header>'+body;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    $("#ec-dialog-title").focus({preventScroll:true});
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
        const payload = await response.text();
        if (sequence !== loadId || (payload===snapshotText && directDetail?.page!==page)) return;
        const snapshot = JSON.parse(payload);
        snapshotText=payload;
        if (!data || data.demo !== snapshot.demo || data.user?.id !== snapshot.user?.id) {
          stopRecording(false);
          draft = emptyProject();
          forgetRecording();
          selectedCourse = selectedLesson = beatFocus = 0;
          marketKey = marketGenre = marketMood = marketBpm = "";
          marketFavorites = false;
          marketMusicalKey = marketPrice = "";
          if (data) {
            stopPreview();
            if (detailLink) setDetailLink("",0);
          }
        }
        data = snapshot;
        if (directDetail?.page===page) {
          const {id} = directDetail;
          directDetail=null;
          if (page==="academy" && snapshot.courses.some(course=>course.id===id)) {
            selectedCourse=id;
            setDetailLink("course",id);
          }
          render();
          if (page==="market" && id) beatDetail(snapshot.beats.find(beat=>beat.id===id));
          return;
        }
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
    if (page === "market") refreshMarketControls();
    clearInterval(liveClock);
    if (page === "academy" && !selectedCourse && $("[data-live-start]")) {
      liveClock=setInterval(()=>{
        const now = Date.now()/1000;
        const countdowns = document.querySelectorAll("[data-live-start]");
        for (const node of countdowns) {
          const starts = Number(node.dataset.liveStart);
          node.textContent=countdown({starts});
          if (starts-600<=now && !loading && !dialog.open) {
            clearInterval(liveClock);
            void load().catch(error=>failure(error));
            break;
          }
        }
      },15000);
    }
  }
  function editorialHero(section, title, copy, actions) {
    return '<header class="ec-editorial ec-editorial-'+section+'"><div class="ec-editorial-copy">'+
      '<span class="ec-kicker">'+esc(title)+'</span><h1>'+esc(copy[0])+'</h1><p>'+esc(copy[1])+'</p>'+
      '<div class="ec-actions">'+actions+'</div></div></header>';
  }
  function sectionHeading(title, caption = "") {
    return '<header class="ec-section-heading"><h2>'+esc(title)+'</h2>'+
      (caption?'<p>'+esc(caption)+'</p>':'')+'</header>';
  }
  function emptyState(title, copy, actions = "") {
    return '<div class="ec-empty"><strong>'+esc(title)+'</strong><p>'+esc(copy)+'</p>'+
      (actions?'<div class="ec-actions">'+actions+'</div>':'')+'</div>';
  }
  function jump(label, target, primary = false) {
    return btn(label,"jump",target,primary);
  }
  function courseVisual(course, featured = false) {
    const cover = course.cover_url;
    return '<div class="ec-course-visual" data-art="'+esc(course.level)+'" aria-hidden="true">'+
      (cover?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(cover)+'" alt="">':'')+
      (featured?'<span>IM FOKUS</span>':'')+'</div>';
  }
  function courseProgress(course) {
    const count = course.lessons.filter(lesson=>lesson.completed).length;
    return '<progress max="'+Math.max(1,course.lessons.length)+'" value="'+count+'" aria-label="Kursfortschritt"></progress>'+
      '<small>'+count+' von '+course.lessons.length+' Lektionen abgeschlossen</small>';
  }
  function courseCard(course, index) {
    return '<article class="ec-course">'+courseVisual(course,index===0)+'<div class="ec-course-copy">'+
      '<small class="ec-kicker">'+esc(levels[course.level])+' · '+course.lessons.length+' Lektionen</small>'+
      '<h3>'+esc(course.title)+'</h3><p>'+esc(course.description)+'</p>'+
      (course.enrolled?courseProgress(course):'<small>'+esc(course.access==="free"?"Kostenlos":access[course.access])+'</small>')+
      '<div class="ec-actions">'+btn(course.enrolled?"Weiterlernen":"Kurs ansehen","course",course.id,true)+'</div></div></article>';
  }
  function academy() {
    const course = data.courses.find(item=>item.id===selectedCourse);
    if (course) return coursePage(course);
    const enrolled = data.courses.filter(course=>course.enrolled);
    const instructors = [...new Map(data.courses.filter(course=>course.instructor_name)
      .map(course=>[course.instructor_name,course])).values()];
    return editorialHero("academy","Rap Academy",["Schreib, was hängen bleibt.","Finde deinen Flow. Lerne Songwriting, Reimtechnik und Performance mit Übungen für deine eigenen Tracks."],
      jump("Kurse entdecken","ec-curriculum",true)+jump("Live-Termine","ec-live-title")+
      (data.user?jump("Meine Academy","ec-student"):''))+
      '<section id="ec-curriculum" class="ec-editorial-section" tabindex="-1">'+sectionHeading("Kurse","Eigene Parts schreiben, üben und aufnehmen.")+
      (data.courses.length?'<div class="ec-course-list ec-catalog">'+data.courses.map(courseCard).join("")+'</div>':
        emptyState("Der Kurskatalog öffnet bald.","Sobald Kurse veröffentlicht sind, findest du sie hier."))+'</section>'+
      (instructors.length?'<section class="ec-editorial-section">'+sectionHeading("Dozent:innen")+
        '<div class="ec-credits">'+instructors.map(course=>btn(course.instructor_name,"instructor",course.id)).join("")+'</div></section>':"")+
      liveSection()+
      (data.user?'<section id="ec-student" class="ec-editorial-section" tabindex="-1">'+sectionHeading("Meine Academy")+
        (enrolled.length?'<div class="ec-student-list">'+enrolled.map(c=>'<div class="ec-row"><div><strong>'+esc(c.title)+'</strong>'+
          '<div class="ec-progress">'+courseProgress(c)+'</div></div>'+btn("Weiterlernen","course",c.id)+'</div>').join("")+'</div>':
          emptyState("Dein Lernbereich wartet.","Schreib dich in einen Kurs ein. Hier findest du danach deine Lektionen und deinen Fortschritt.",jump("Zum Kurskatalog","ec-curriculum")))+
        '</section>':"");
  }
  function coursePage(course) {
    const next = course.lessons.find(item=>!item.completed) || course.lessons[0];
    const lesson = course.lessons.find(item=>item.id===selectedLesson) || next;
    const actions = course.locked?nav("Mitgliedsvorteile ansehen","hub"):course.enrolled?
      jump("Zur Lektion","ec-current-lesson",true):data.user?btn("Einschreiben","enroll",course.id,true):
      btn("Konto erstellen","register","",true)+btn("Anmelden","auth");
    const lessonTitle = course.enrolled?"Deine Lektion":"Lektionsvorschau";
    const outcomes = course.outcomes || course.lessons.map(item=>item.exercise).filter(Boolean).join("\n");
    return '<div class="ec-subnav">'+btn("← Alle Kurse","course",0)+'</div>'+
      '<header class="ec-course-intro"><div><span class="ec-kicker">'+esc(levels[course.level])+' · '+course.lessons.length+
      ' Lektionen · '+esc(course.access==="free"?"Kostenlos":access[course.access])+'</span><h1 tabindex="-1">'+esc(course.title)+'</h1><p>'+
      esc(course.description)+'</p><div class="ec-actions">'+actions+
      (course.trailer_url?btn("Trailer ansehen","trailer",course.id):"")+
      (course.instructor_name?btn(course.instructor_name,"instructor",course.id):"")+'</div></div>'+courseVisual(course)+'</header>'+
      (outcomes?'<section class="ec-editorial-section">'+sectionHeading("Das lernst du")+
        '<ul class="ec-outcomes">'+outcomes.split("\n").filter(value=>value.trim()).map(value=>'<li>'+esc(value)+'</li>').join("")+'</ul></section>':"")+
      '<div class="ec-workspace ec-learning"><aside class="ec-panel ec-list"><h2>Lehrplan</h2>'+
      (course.enrolled?'<div class="ec-progress">'+courseProgress(course)+'</div>':'')+
      list(course.lessons,l=>btn((l.completed?"✓ ":"")+l.title,"lesson",l.id,l.id===lesson?.id),"Lektionen folgen.")+'</aside>'+
      '<article id="ec-current-lesson" class="ec-panel" tabindex="-1">'+(course.locked?
        '<h2>'+esc(access[course.access])+'</h2><p>Diese Lektionen stehen für freigeschaltete Mitglieder bereit.</p>'+nav("Vorteile ansehen","hub"):
        (lesson?'<small class="ec-kicker">'+lessonTitle+'</small><h2>'+esc(lesson.title)+'</h2>'+
          (lesson.recording_url?mediaLink(lesson.recording_url,"Aufzeichnung ansehen"):"")+
          '<p>'+text(lesson.content)+'</p><h3>Deine Übung</h3><p>'+text(lesson.exercise)+'</p>'+
          (course.enrolled?form("complete",'<input type="hidden" name="course_id" value="'+course.id+'"><input type="hidden" name="lesson_id" value="'+lesson.id+'">'+
            area("Deine Zeilen","answer","","required maxlength=6000")+ '<div class="ec-actions">'+btn("Feedback zur Übung","lesson-feedback")+
            (lesson.completed?stateTag("Abgeschlossen"):submit("Lektion abschließen"))+'</div><div class="ec-analysis" aria-live="polite"></div>'):actions):""))+
      '</article></div>';
  }
  function mediaLink(url, label) {
    return '<a class="ec-btn" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>';
  }
  function getLiveClass(id) {
    return (data.live_classes||[]).find(item=>item.id===Number(id));
  }
  function timeTag(item) {
    const date=new Date(item.starts*1000);
    return '<time datetime="'+date.toISOString()+'">'+esc(liveDates.format(date))+'</time>';
  }
  function countdown(item) {
    const seconds = Math.max(0, Math.ceil(item.starts-Date.now()/1000));
    if (!seconds) return "";
    const days = Math.floor(seconds/86400);
    const hours = Math.floor(seconds%86400/3600);
    const minutes = Math.ceil(seconds/60);
    if (days) return "In "+days+" T. "+hours+" Std.";
    if (hours) return "In "+hours+" Std. "+Math.floor(seconds%3600/60)+" Min.";
    return "In "+minutes+" Min.";
  }
  function liveSection() {
    const classes = data.live_classes || [];
    return '<section id="ec-live-title" class="ec-editorial-section ec-live-section" tabindex="-1">'+
      sectionHeading("Live-Kurse","Du siehst alle Termine in deiner lokalen Zeitzone.")+
      (classes.length?'<div class="ec-live-list">'+classes.map(item=>{
        const booked=item.booked_cents!==null;
        const canBook=["scheduled","open"].includes(item.state) && item.booked_seats<item.seats;
        const price=item.cents>0?"Demo · "+money(item.cents):"Kostenlos";
        const scheduled = item.state==="scheduled";
        return '<article class="ec-live-class"><header>'+timeTag(item)+stateTag(liveState[item.state])+
          (scheduled?'<span class="ec-countdown" data-live-start="'+item.starts+'">'+esc(countdown(item))+'</span>':"")+'</header>'+
          '<div><h3>'+esc(item.title)+'</h3><p>'+text(item.description)+'</p><small>'+item.duration+' Min. · '+
          Math.max(0,item.seats-item.booked_seats)+' freie Plätze</small></div><div class="ec-live-action"><strong>'+esc(price)+'</strong>'+
          (booked?('<span class="ec-state">Platz gebucht</span>'+
            (scheduled?'<small>Der Raum öffnet 10 Min. vor Beginn.</small>':item.state==="open"?btn("Klassenraum öffnen","live-room",item.id,true):"")):
            (canBook?btn(item.cents?"Demo-Platz buchen":"Kostenlos anmelden","live-checkout",item.id,true):""))+
          (["scheduled","open"].includes(item.state)?btn("Zum Kalender","live-calendar",item.id):"")+
          '</div></article>';
      }).join("")+'</div>':emptyState("Noch keine Live-Termine","Sobald ein neuer Termin feststeht, kannst du hier einen Platz reservieren."))+'</section>';
  }
  function saveCalendar(item) {
    const escapeCal = value=>String(value).replace(/[\\,;]/g,"\\$&").replace(/\r?\n/g,"\\n");
    const format = seconds=>new Date(seconds*1000).toISOString().replace(/[-:]|\.\d{3}/g,"");
    const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Reimflow//Rap Academy//DE","BEGIN:VEVENT",
      "UID:reimflow-class-"+item.id+"@"+location.hostname,"DTSTAMP:"+format(Date.now()/1000),
      "DTSTART:"+format(item.starts),"DTEND:"+format(item.starts+item.duration*60),
      "SUMMARY:"+escapeCal(item.title),"DESCRIPTION:"+escapeCal(item.description),"END:VEVENT","END:VCALENDAR"];
    const url = URL.createObjectURL(new Blob([lines.join("\r\n")+"\r\n"],{type:"text/calendar;charset=utf-8"}));
    const a = document.createElement("a");
    a.href=url;
    a.download="reimflow-live.ics";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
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
  function playControl(beat) {
    return '<button class="ec-btn ec-play" type="button" data-ec="play-preview" data-id="'+beat.id+
      '" aria-label="Hörprobe abspielen: '+esc(beat.title)+'" aria-pressed="false"><span aria-hidden="true">▶</span></button>';
  }
  function beatArtwork(beat) {
    const cover = beat.has_cover&&!beat.locked?'<img loading="lazy" src="'+file("cover",beat.id)+'" alt="">':'';
    return '<div class="ec-beat-cover" data-art="'+(beat.id%3)+'" aria-hidden="true">'+cover+'</div>';
  }
  function beatPrice(beat) {
    if (beat.sold) return "Exklusiv vergeben";
    if (beat.locked) return access[beat.access];
    const prices=beat.licenses.map(item=>item.cents);
    return prices.length?"Demo ab "+money(Math.min(...prices)):"Keine Demo-Lizenz";
  }
  function beatCard(beat) {
    const producer = beat.producer?.display_name || "Reimflow";
    return '<article class="ec-beat"><div class="ec-beat-visual">'+beatArtwork(beat)+
      (beat.locked?"":playControl(beat))+'</div><div class="ec-track-title"><h3>'+
      btn(beat.title,"beat",beat.id)+'</h3>'+
      btn(producer,"producer-profile",beat.owner)+(beat.verified?'<small>Verifiziert</small>':'')+'</div>'+
      '<div class="ec-track-meta"><span>'+esc(beat.genre)+' · '+esc(beat.mood)+'</span><small>'+beat.bpm+
      ' BPM · '+esc(beat.musical_key)+'</small>'+(beat.status==="published"?"":stateTag(beat.status))+'</div><div class="ec-beat-actions"><span>'+esc(beatPrice(beat))+'</span>'+
      '<button class="ec-btn ec-save" type="button" data-ec="bookmark" data-id="'+beat.id+'" aria-pressed="'+Boolean(beat.favorite)+
      '" aria-label="'+(beat.favorite?"Favorit entfernen":"Als Favorit merken")+'"><span aria-hidden="true">'+(beat.favorite?"♥":"♡")+'</span></button></div></article>';
  }
  function marketResults() {
    const q = marketKey.trim().toLocaleLowerCase("de");
    return data.beats.filter(b=>
      (b.status==="published"||b.owner===data.user?.id) &&
      (!marketFavorites||b.favorite) && (!marketGenre||b.genre===marketGenre) &&
      (!marketMood||b.mood===marketMood) && (!marketBpm||Math.abs(b.bpm-Number(marketBpm))<=10) &&
      (!marketMusicalKey||b.musical_key===marketMusicalKey) &&
      (!marketPrice||(!b.locked&&!b.sold&&b.licenses.some(license=>license.cents<=Number(marketPrice)))) &&
      (!q||[b.title,b.genre,b.mood,b.musical_key,b.producer?.display_name].some(v=>String(v||"").toLocaleLowerCase("de").includes(q))));
  }
  function marketList() {
    const beats = marketResults();
    return beats.length?beats.map(beatCard).join(""):marketFavorites?
      emptyState("Deine Sammlung ist leer","Tippe auf das Herz neben einem Beat, um ihn hier zu speichern.",btn("Alle Beats","market-favorites")):
      emptyState("Keine passenden Beats","Ändere deine Suche oder setze die Filter zurück.",btn("Filter zurücksetzen","market-reset"));
  }
  function market() {
    const options = key=>Object.fromEntries([...new Set(data.beats.map(beat=>beat[key]).filter(Boolean))].sort().map(v=>[v,v]));
    const published = data.beats.filter(beat=>!beat.locked&&beat.status==="published");
    const featured = published.find(beat=>beat.has_cover) || published[0];
    const trending = published.filter(beat=>beat.favorite_count>=3)
      .sort((a,b)=>b.favorite_count-a.favorite_count||b.id-a.id).slice(0,4);
    const producers = [...new Map(published.filter(beat=>beat.producer?.display_name).map(beat=>[beat.owner,beat])).values()];
    return editorialHero("market","Beat Marketplace",["Beats für deinen nächsten Track.","Entdecke Produktionen, hör rein und finde das Tempo, das zu deinem Part passt."],
      jump("Beats entdecken","ec-discover",true)+(data.user?jump("Meine Sammlung","ec-library"):nav("Beats & Samples","beats")))+
      (featured?'<section class="ec-editorial-section">'+sectionHeading("Im Fokus")+'<div class="ec-featured-track">'+
        beatArtwork(featured)+'<div><span class="ec-kicker">'+esc(featured.genre)+' · '+featured.bpm+' BPM</span><h2>'+esc(featured.title)+'</h2>'+
        '<p>'+esc(featured.producer?.display_name || "Reimflow")+'</p><div class="ec-actions">'+playControl(featured)+
        btn("Beat ansehen","beat",featured.id)+'</div></div></div></section>':"")+
      (trending.length?'<section class="ec-editorial-section">'+sectionHeading("Gerade beliebt")+
        '<div class="ec-market-grid">'+trending.map(beatCard).join("")+'</div></section>':"")+
      '<section id="ec-discover" class="ec-editorial-section" tabindex="-1">'+sectionHeading("Beat-Katalog","Preise und Lizenzen im Marktplatz sind Teil der Demo.")+
      (data.user?.persona==="producer"?'<div class="ec-section-action">'+btn("Beat einstellen","listing-new","",true)+'</div>':"")+
      (data.beats.length?'<div class="ec-market-tools"><div class="ec-market-search">'+
      field("Suche","market_search",marketKey,'type="search" placeholder="Beat oder Producer"')+
      '<button class="ec-btn" type="button" data-ec="market-favorites" aria-pressed="'+marketFavorites+'">Favoriten</button></div>'+
      '<details class="ec-filters"'+(marketFiltersOpen?' open':'')+'><summary>Filter <span class="ec-filter-count"></span></summary>'+
      '<div class="ec-filter-fields">'+select("Genre","market_genre",{"":"Alle Genres",...options("genre")},marketGenre)+
      select("Mood","market_mood",{"":"Alle Stimmungen",...options("mood")},marketMood)+
      select("Tempo","market_bpm",{"":"Alle Tempi",80:"70–90 BPM",100:"90–110 BPM",120:"110–130 BPM",140:"130–150 BPM",160:"150–170 BPM"},marketBpm)+
      select("Tonart","market_key",{"":"Alle Tonarten",...options("musical_key")},marketMusicalKey)+
      select("Preis","market_price",{"":"Jeder Preis",1500:"Bis 15 €",3000:"Bis 30 €",5000:"Bis 50 €",10000:"Bis 100 €"},marketPrice)+
      '</div></details><p class="ec-result-count" role="status">'+marketResults().length+' Beats</p></div>'+
      '<div class="ec-market-grid" id="ec-market-results">'+marketList()+'</div>':
        emptyState("Hier erscheinen veröffentlichte Beats","Entdecke in der Zwischenzeit die Uploads der Community.",
          nav("Beats & Samples","beats")+(!data.demo?btn("Marktplatz-Demo öffnen","demo-market"):"")))+
      '</section>'+
      (producers.length?'<section class="ec-editorial-section">'+sectionHeading("Producer")+
        '<div class="ec-credits">'+producers.map(beat=>btn(beat.producer.display_name,"producer-profile",beat.owner)).join("")+'</div></section>':"")+
      (data.user?'<section id="ec-library" class="ec-editorial-section" tabindex="-1">'+sectionHeading("Meine Sammlung")+
        (data.beats.length?'<div class="ec-actions">'+btn("Favoriten anzeigen","market-collection")+'</div>':"")+
        '<h3 class="ec-library-title">Demo-Lizenzen</h3>'+purchases()+'</section>':"");
  }
  function drawPreview() {
    const canvas = $("#ec-waveform");
    const ctx = canvas.getContext("2d");
    const peaks = previewPeaks;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    canvas.hidden = !peaks.length;
    if (!peaks.length) return;
    const step = canvas.width/peaks.length;
    const duration = previewAudio.duration;
    const progress = Number.isFinite(duration)&&duration>0?previewAudio.currentTime/duration:0;
    for (const [index,peak] of peaks.entries()) {
      ctx.fillStyle = index/peaks.length < progress ? "#f5ab89" : "#8994ab";
      const height = Math.max(2,peak*canvas.height*.9);
      ctx.fillRect(index*step,(canvas.height-height)/2,Math.max(1,step-2),height);
    }
  }
  function updatePreviewControls() {
    const playing = !previewAudio.paused && !previewAudio.ended;
    document.querySelectorAll('[data-ec="play-preview"]').forEach(button=>{
      const active = Number(button.dataset.id)===previewBeat?.id && playing;
      button.setAttribute("aria-pressed",String(active));
      const title=data?.beats.find(beat=>beat.id===Number(button.dataset.id))?.title || "";
      button.setAttribute("aria-label",(active?"Hörprobe pausieren: ":"Hörprobe abspielen: ")+title);
      button.firstElementChild.textContent=active?"Ⅱ":"▶";
    });
    drawPreview();
  }
  function stopPreview() {
    previewGeneration++;
    waveformRequest?.abort();
    previewAudio.pause();
    previewAudio.removeAttribute("src");
    previewAudio.load();
    previewBeat=null;
    previewPeaks=[];
    previewDock.hidden=true;
    document.body.classList.remove("ec-playing");
    updatePreviewControls();
  }
  async function loadWaveform(url, generation) {
    if (!window.AudioContext) return;
    waveformRequest?.abort();
    const controller = waveformRequest = new AbortController();
    try {
      const response = await fetch(url,{signal:controller.signal});
      const length = Number(response.headers.get("Content-Length"));
      if (!response.ok || !length || length>6*1024*1024 || generation!==previewGeneration) {
        controller.abort();
        return;
      }
      const bytes=await response.arrayBuffer();
      const context = new AudioContext();
      let buffer;
      try { buffer = await context.decodeAudioData(bytes); }
      finally { await context.close(); }
      if (generation!==previewGeneration) return;
      const samples = buffer.getChannelData(0);
      previewPeaks = Array.from({length:80},(_,index)=>{
        const from = Math.floor(index*samples.length/80);
        const to = Math.floor((index+1)*samples.length/80);
        let peak = 0;
        for (let position = from; position < to; position+=8) peak = Math.max(peak,Math.abs(samples[position]));
        return peak;
      });
      const largest=Math.max(...previewPeaks,.08);
      previewPeaks=previewPeaks.map(peak=>peak/largest);
      drawPreview();
    } catch { /* Playback remains available when the browser cannot decode a waveform. */ }
  }
  async function playPreview(id) {
    const beat = data.beats.find(item=>item.id===Number(id) && !item.locked);
    if (!beat) return;
    if (beat.id===previewBeat?.id && !previewAudio.paused) {
      previewAudio.pause();
      return;
    }
    const changed = beat.id!==previewBeat?.id;
    if (changed) {
      stopPreview();
      previewBeat=beat;
      previewAudio.src=file("preview",beat.id);
      previewAudio.setAttribute("aria-label","Hörprobe "+beat.title);
      $("#ec-player-title").textContent=beat.title;
      $("#ec-player-artist").textContent=beat.producer?.display_name || "Reimflow";
      previewDock.hidden=false;
      document.body.classList.add("ec-playing");
    }
    const generation=previewGeneration;
    try { await previewAudio.play(); }
    catch (error) {
      if (generation!==previewGeneration || error.name==="AbortError") return;
      throw Error("Diese Hörprobe konnte nicht abgespielt werden.");
    }
    if (changed && generation===previewGeneration) void loadWaveform(previewAudio.src,generation);
  }
  function producerProfile(id) {
    const catalog=data.beats.filter(beat=>beat.owner===Number(id) && beat.status==="published");
    const producer=(catalog[0] || data.beats.find(beat=>beat.owner===Number(id)))?.producer;
    if (!producer?.display_name) return;
    viewDialog(producer.display_name,'<div class="ec-identity"><span class="ec-monogram" aria-hidden="true">'+
      esc(producer.display_name.slice(0,2).toLocaleUpperCase("de"))+'</span><div><span class="ec-kicker">Producer'+
      (catalog.some(beat=>beat.verified)?" · Verifiziert":"")+'</span><p>@'+esc(producer.username)+'</p></div></div>'+
      (producer.bio?'<p>'+text(producer.bio)+'</p>':"")+
      '<h3>Veröffentlichte Beats</h3><div class="ec-market-grid">'+list(catalog,beatCard,"Noch keine freigegebenen Beats.")+'</div>');
    updatePreviewControls();
  }
  function purchases() {
    return list(data.orders.filter(o=>o.buyer===data.user?.id),o=>'<div class="ec-row"><div><strong>'+esc(o.title)+'</strong><br>'+esc(data.licenses[o.tier].title)+' · Demo '+money(o.cents)+' · '+esc(statusLabel[o.status])+'<br><small>'+esc(o.terms)+'</small>'+(o.dispute?'<p>'+text(o.dispute)+'</p>':'')+'</div>'+
      (o.status==="refunded"?"":'<div class="ec-actions"><a class="ec-btn" href="'+file("download",o.id)+'">Download</a>'+(o.status==="active"?btn("Problem melden","dispute",o.id):"")+'</div>')+
      '</div>',"Deine Demo-Lizenzen erscheinen hier.");
  }
  function beatDetail(beat) {
    if (!beat) return;
    beatFocus = beat.id;
    setDetailLink("beat",beat.id);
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
      '<div class="ec-detail-track">'+beatArtwork(beat)+'<div><p>'+text(beat.description)+'</p>'+playControl(beat)+'</div></div>'+
      '<section class="ec-divider"><h3>Producer</h3><strong>'+esc(producer.display_name || "")+'</strong><p>'+esc(producer.bio || "")+'</p>'+
      '<div class="ec-actions">'+btn("Producer-Profil","producer-profile",beat.owner)+
        btn("Im Studio verwenden","beat-studio",beat.id)+'</div></section>'+
      '<h3>Demo-Lizenzen</h3>'+terms+(beat.sold?'<p>Die exklusive Demo-Lizenz wurde bereits vergeben.</p>':'')+
      '<div class="ec-actions">'+(edit?btn("Angebot bearbeiten","listing-edit",beat.id)+btn("Angebot zurückziehen","listing-withdraw",beat.id):btn("Urheberrecht melden","copyright",beat.id))+'</div>');
    updatePreviewControls();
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
    const brief = (c,index)=>'<article class="ec-challenge-brief'+(index===0?' ec-current-brief':'')+'"><small class="ec-kicker">'+
        (c.event_type==="competition"?"Community-Wettbewerb":"Wochen-Challenge")+' · '+new Date(c.week*86400000).toLocaleDateString("de-DE",{timeZone:"UTC"})+
        '</small><h2>'+esc(c.title)+'</h2><p>'+text(c.brief)+'</p>'+
        (c.week===currentWeek?btn("Eigenen Part einreichen","challenge",c.id,true):"")+'</article>';
    return heading("Challenges","Schreib, nimm auf und reiche einen eigenen Part ein.",nav("Zum Flow-Spiel","flow"))+
      '<div class="ec-challenge-list">'+(data.challenges.length?data.challenges.map(brief).join(""):
        emptyState("Aktuell keine Challenges","Sobald ein neuer Schreibimpuls online ist, findest du ihn hier."))+'</div>'+
      '<section class="ec-editorial-section">'+sectionHeading("Challenge-Performances")+
      (entries.length?'<div class="ec-performance-list">'+entries.map(performance).join("")+'</div>':
        emptyState("Hier ist Platz für deinen Part","Freigegebene Performances und deine eigenen Einreichungen erscheinen hier."))+'</section>';
  }
  function community() {
    return '<section class="ec-editorial-section">'+sectionHeading("Performances","Entdecke Parts und Originale aus der Community.")+
      '<div class="ec-section-action">'+btn("Original einreichen","challenge",0)+'</div>'+
      (data.work.length?'<div class="ec-performance-list">'+data.work.map(performance).join("")+'</div>':
        emptyState("Noch keine freigegebenen Performances","Teile einen eigenen Text oder eine Aufnahme."))+'</section>';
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
    const producer = own?.persona==="producer" || own?.role==="producer";
    const fan = own?.role==="fan" || own?.persona==="fan";
    const sales = own ? data.orders.filter(o=>o.owner===own.id) : [];
    const amount = sales.filter(o=>o.status==="active").reduce((sum,o)=>sum+o.cents-o.commission,0);
    const actions = (own?.role==="admin"?nav("Verwaltung","admin-ecosystem"):"")+nav("Einstellungen","settings");
    const courses = data.courses.filter(course=>course.enrolled);
    const work=data.work.filter(entry=>entry.owner===own?.id);
    const achievements = [
      data.completed>0 && "Erste Lektion",
      data.completed>=4 && "Vier Lektionen",
      data.projects.length>0 && "Erste Session",
      work.some(entry=>entry.status==="featured") && "Featured Talent"
    ].filter(Boolean);
    const projects='<section class="ec-dashboard-section">'+sectionHeading("Deine Projekte")+
      list(data.projects,p=>'<div class="ec-row"><strong>'+esc(p.title)+'</strong><span>'+p.bpm+' BPM</span></div>',"Noch keine Projekte.")+
      '<div class="ec-actions">'+nav("Studio öffnen","studio")+'</div></section>';
    const learning='<section class="ec-dashboard-section">'+sectionHeading("Weiterlernen")+
      (courses.length?courses.map(course=>'<div class="ec-row"><div><strong>'+esc(course.title)+'</strong>'+
        '<div class="ec-progress">'+courseProgress(course)+'</div></div></div>').join(""):
        '<p class="ec-muted">Hier findest du deine eingeschriebenen Kurse.</p>')+
      '<p><small>'+data.xp+' XP · Level '+data.level+'</small></p>'+
      (achievements.length?'<p>'+esc(achievements.join(" · "))+'</p>':"")+
      '<div class="ec-actions">'+nav("Meine Academy","academy")+'</div></section>';
    const activity='<section class="ec-dashboard-section">'+sectionHeading("Deine Performances")+
      list(work,item=>'<div class="ec-row"><strong>'+esc(item.title)+'</strong>'+stateTag(item.status)+'</div>',"Noch keine Einreichungen.")+
      '<div class="ec-actions">'+nav("Challenges ansehen","challenges")+'</div></section>';
    const earnings='<section class="ec-dashboard-section">'+sectionHeading("Producer-Aktivität")+
      '<strong class="ec-earnings">'+money(amount)+'</strong><p>Demo-Auszahlungsstatus: deaktiviert · '+data.settings.commission+
      ' % Plattformanteil im Sandbox-Checkout.</p>'+
      list(sales,o=>'<div class="ec-row"><div>'+esc(o.title)+'<br><small>'+esc(statusLabel[o.status])+'</small></div><strong>Demo '+money(o.cents-o.commission)+'</strong></div>',"Noch keine Demo-Verkäufe.")+
      '<div class="ec-actions">'+nav("Zum Marktplatz","market")+(!data.demo?nav("Producer-Profil","profile"):"")+'</div></section>';
    const membership='<section class="ec-dashboard-section">'+sectionHeading("Fan-Vorteile")+
      '<p>Dein Zugang: <strong>'+esc(access[data.membership.access])+'</strong></p><p>'+esc(data.settings.benefit)+'</p>'+
      (data.settings.mentorship?'<p>Für ausgewählte Beiträge bietet die Redaktion individuelles Feedback an. Reiche deine Performance über die Community ein.</p>':"")+
      '<div class="ec-actions">'+nav("Community","community")+nav("Mitgliedschaft","premium")+'</div></section>';
    const library='<section class="ec-dashboard-section">'+sectionHeading("Lizenzbibliothek")+purchases()+'</section>';
    const talent=data.leaders.length?'<section class="ec-dashboard-section">'+sectionHeading("Talent entdecken")+
      data.leaders.map(leader=>'<div class="ec-row ec-dashboard-leader">'+
        btn(leader.author?.display_name || "Creator","creator-profile",leader.owner)+'<strong>'+leader.xp+' XP</strong></div>').join("")+'</section>':"";
    return '<header class="ec-dashboard-hero"><div><span class="ec-kicker">'+(producer?"Producer · ":fan?"Fan · ":"")+
      'Reimflow</span><h1>Creator Hub</h1><p>'+esc(own?"Willkommen, "+own.display_name+".":"Deine Kurse, Projekte und Community-Beiträge.")+
      '</p></div><div class="ec-actions">'+actions+'</div></header>'+
      (own?'<div class="ec-dashboard-grid"><div>'+
        (producer?earnings+projects+activity:fan?learning+library+activity:projects+learning+activity)+'</div><aside>'+
        membership+(fan?"":library)+(producer?learning:"")+talent+'</aside></div>':
        emptyState("Dein persönlicher Bereich","Melde dich an, um auf Kurse, Projekte und deine Sammlung zuzugreifen.",
          btn("Anmelden","auth","",true)+btn("Konto erstellen","register")));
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
      area("Beschreibung","description",c?.description,"required maxlength=1000")+
      field("Dozent:in","instructor_name",c?.instructor_name,"maxlength=100")+
      area("Über die Lehrperson","instructor_bio",c?.instructor_bio,"maxlength=1000")+
      area("Lernziele, je Zeile ein Ziel","outcomes",c?.outcomes,"maxlength=1200")+
      field("Kursbild (HTTPS)","cover_url",c?.cover_url,'type="url" maxlength=1000')+
      field("Öffentlicher Trailer (HTTPS)","trailer_url",c?.trailer_url,'type="url" maxlength=1000')+submit("Kurs speichern")));
  }
  function editLesson(cid,lid) {
    const c = data.courses.find(x=>lid?x.lessons.some(l=>l.id===lid):x.id===cid);
    const l = c?.lessons.find(x=>x.id===lid);
    if (!c) return;
    viewDialog(l?"Lektion bearbeiten":"Lektion hinzufügen",form("admin-lesson",
      '<input type="hidden" name="id" value="'+(l?.id||"")+'"><input type="hidden" name="course_id" value="'+c.id+'">'+
      field("Titel","title",l?.title,"required maxlength=100")+
      area("Inhalt","content",l?.content,"required maxlength=8000")+area("Übung","exercise",l?.exercise,"required maxlength=2000")+
      field("Aufzeichnungslink für Teilnehmende (HTTPS)","recording_url",l?.recording_url,'type="url" maxlength=1000')+
      '<p class="ec-muted">Beschränke auch beim Videoanbieter den Zugriff auf Teilnehmende.</p>'+submit("Lektion speichern")));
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
    course:id=>{
      selectedCourse=Number(id);
      selectedLesson=0;
      setDetailLink(selectedCourse?"course":"",selectedCourse);
      render();
      if (selectedCourse) {
        window.scrollTo({top:0,behavior:"instant"});
        $(".ec-course-intro h1")?.focus({preventScroll:true});
      } else {
        $("#ec-curriculum")?.scrollIntoView();
        $("#ec-curriculum")?.focus({preventScroll:true});
      }
    },
    lesson:id=>{selectedLesson=Number(id);render();handlers.jump("ec-current-lesson");},
    jump:id=>{
      const target=document.getElementById(id);
      target?.scrollIntoView({block:"start"});
      target?.focus({preventScroll:true});
    },
    trailer:id=>{
      const course=data.courses.find(item=>item.id===Number(id));
      if (!course?.trailer_url) return;
      const url = new URL(course.trailer_url);
      viewDialog("Trailer · "+course.title,/\.(mp4|webm)$/i.test(url.pathname)?
        '<video class="ec-video" controls playsinline preload="metadata" src="'+esc(url.href)+'"></video>':
        mediaLink(url.href,"Trailer öffnen"));
    },
    instructor:id=>{
      const course=data.courses.find(item=>item.id===Number(id));
      if (!course?.instructor_name) return;
      const courses=data.courses.filter(item=>item.instructor_name===course.instructor_name);
      viewDialog(course.instructor_name,'<span class="ec-kicker">Rap Academy</span>'+
        (course.instructor_bio?'<p>'+text(course.instructor_bio)+'</p>':"")+
        '<div class="ec-list">'+courses.map(item=>btn(item.title,"instructor-course",item.id)).join("")+'</div>');
    },
    "instructor-course":id=>{dialog.close();handlers.course(id);},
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
    "market-favorites":()=>{
      marketFavorites=!marketFavorites;
      const filter=$('[data-ec="market-favorites"]');
      if (filter) filter.setAttribute("aria-pressed",String(marketFavorites));
      refreshMarketList();
    },
    "market-collection":()=>{
      marketFavorites=true;
      refreshMarketList();
      $('[data-ec="market-favorites"]')?.setAttribute("aria-pressed","true");
      handlers.jump("ec-discover");
    },
    "market-reset":()=>{
      marketKey=marketGenre=marketMood=marketBpm=marketMusicalKey=marketPrice="";
      render();
      $('[name="market_search"]')?.focus();
    },
    "demo-market":async()=>{await request("demo",{role:"fan"});await load();},
    "play-preview":playPreview,
    "player-close":stopPreview,
    beat:id=>beatDetail(data.beats.find(b=>b.id===Number(id))),
    "beat-studio":id=>{
      const beat=data.beats.find(b=>b.id===Number(id));
      draft={...draft,beat_id:beat.id,bpm:beat.bpm}; dialog.close(); window.go("studio");
    },
    "producer-profile":producerProfile,
    "creator-profile":id=>{
      const who = Number(id);
      const posts = data.work.filter(item=>item.owner===who && ["published","featured"].includes(item.status));
      const author = posts[0]?.author || data.leaders.find(l=>l.owner===who)?.author;
      if (!author) return;
      viewDialog(author.display_name,'<div class="ec-identity"><span class="ec-monogram" aria-hidden="true">'+
        esc(author.display_name.slice(0,2).toLocaleUpperCase("de"))+'</span><div><span class="ec-kicker">Creator</span><p>@'+esc(author.username)+
        '</p></div></div>'+(author.bio?'<p>'+text(author.bio)+'</p>':"")+'<h3>Veröffentlichte Performances</h3>'+
        list(posts,performance,"Noch keine veröffentlichten Performances."));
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
        '<p>'+esc(data.licenses[id].terms)+'</p><p class="ec-note">Demo-Kauf. Es wird kein Geld eingezogen und du erhältst keine Veröffentlichungsrechte.</p>'+
        form("purchase",'<input type="hidden" name="id" value="'+beat.id+'"><input type="hidden" name="tier" value="'+esc(tier.tier)+'">'+
          '<input type="hidden" name="cents" value="'+tier.cents+'">'+check("Ich akzeptiere die Demo-Lizenz.","accept").replace('name="accept"','name="accept" required')+submit("Demo-Kauf bestätigen")));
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
    "live-calendar":id=>{const item=getLiveClass(id);if(item) saveCalendar(item);},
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
    if (!button) return;
    if (button.dataset.ec==="retry") {openPage(page);return;}
    if (!data) return;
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
      if(action==="complete") selectedLesson=Number(values.lesson_id);
      if(dialog.open) dialog.close();
      await load();
      message(action==="purchase"?"Demo-Lizenz in deiner Bibliothek gespeichert.":
        action==="live-book"?(Number(values.cents)?"Dein Demo-Platz ist bestätigt.":"Dein Platz ist bestätigt."):"Gespeichert.");
    } catch(error) { failure(error,$(".ec-form-message",f)); }
    finally {button.disabled=false;}
  });
  function refreshMarketControls() {
    const count = [marketGenre,marketMood,marketBpm,marketMusicalKey,marketPrice].filter(Boolean).length;
    const label = $(".ec-filter-count");
    if (label) label.textContent=count?"("+count+")":"";
    updatePreviewControls();
  }
  function refreshMarketList() {
    const target = $("#ec-market-results");
    if (!target) return;
    target.innerHTML=marketList();
    const count=marketResults().length;
    $(".ec-result-count").textContent=count+" "+(count===1?"Beat":"Beats");
    refreshMarketControls();
  }
  document.addEventListener("input",event=>{
    const node=event.target;
    if(node.closest("#ec-project-form") && node.name!=="beat_id") captureProject();
    if(node.name==="market_search") {
      marketKey=node.value;
      refreshMarketList();
    }
  });
  document.addEventListener("toggle",event=>{
    if (event.target.matches?.(".ec-filters")) marketFiltersOpen=event.target.open;
  },true);
  document.addEventListener("change",event=>{
    const node=event.target;
    if(node.name==="beat_id" && node.closest("#ec-project-form")) {
      captureProject();
      const beat=data.beats.find(b=>b.id===Number(node.value));
      if (beat) draft.bpm=beat.bpm;
      render();
    }
    const updates={
      market_genre:()=>{marketGenre=node.value;},
      market_mood:()=>{marketMood=node.value;},
      market_bpm:()=>{marketBpm=node.value;},
      market_key:()=>{marketMusicalKey=node.value;},
      market_price:()=>{marketPrice=node.value;}
    };
    if (updates[node.name]) {
      updates[node.name]();
      refreshMarketList();
    }
  });
  for (const type of ["play","pause","ended","loadedmetadata","seeked"])
    previewAudio.addEventListener(type,updatePreviewControls);
  previewAudio.addEventListener("timeupdate",drawPreview);
  function pauseOtherMedia(active) {
    document.querySelectorAll("audio,video").forEach(player=>{if(player!==active) player.pause();});
    window.dispatchEvent(new CustomEvent("reimflow:media-play",{detail:active}));
  }
  document.addEventListener("play",event=>{
    if (event.target instanceof HTMLMediaElement) pauseOtherMedia(event.target);
  },true);
  window.addEventListener("reimflow:community-audio",()=>pauseOtherMedia(null));
  function openPage(destination) {
    if (destination!==page && detailLink) setDetailLink("",0);
    if(dialog.open) dialog.close();
    if(page==="studio" && destination!=="studio") {
      captureProject();
      stopRecording(false);
      rhymeSequence++;
    }
    clearInterval(liveClock);
    document.querySelectorAll(".ec audio,.ec-dialog video").forEach(player=>player.pause());
    if (["flow","studio"].includes(destination)) previewAudio.pause();
    page=destination;
    if (page==="academy" && selectedCourse && !directDetail?.id) setDetailLink("course",selectedCourse);
    if (!pages.includes(page)) return;
    const target = $("#ec-"+page);
    if (target && !data) target.innerHTML='<div class="ec-skeleton" role="status"><span class="sr-only">Wird geladen …</span></div>';
    if (data) render();
    void load().catch(error=>{
      if (page!==destination) return;
      if (!data && target) target.innerHTML=emptyState("Bereich nicht verfügbar",error.message,btn("Erneut versuchen","retry"));
      else failure(error);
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
