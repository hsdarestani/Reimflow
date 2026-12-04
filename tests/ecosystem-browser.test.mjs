import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {chromium} from "playwright";

const live = process.env.REIMFLOW_ACCEPTANCE_URL;
const base = live || "http://127.0.0.1:8186";
const server = live ? null : spawn("python3",["tests/serve_platform.py"],{stdio:"ignore"});
const errors = [];
let browser;
const visible = (page, selector) => page.locator(selector+":visible");
const action = (page,name) => visible(page,'[data-ec="'+name+'"]').first();
const submit = (page,name) => visible(page,'[data-action="'+name+'"] button[type="submit"]').first();
const set = (page,form,field,value) => page.locator('[data-action="'+form+'"] [name="'+field+'"]').fill(value);
const open = async (page,go)=>{
  await visible(page,'nav [data-go="more"]').first().click();
  await page.locator('.more-tile[data-go="'+go+'"]').click();
};

async function register(page,width) {
  await open(page,"academy");
  await action(page,"course").click();
  await action(page,"register").click();
  const id = "journey"+width;
  await page.locator('#registerForm [name="username"]').fill(id);
  await page.locator('#registerForm [name="email"]').fill(id+"@example.invalid");
  await page.locator('#registerForm [name="password"]').fill("Demo-password-3217");
  await page.locator('#registerForm button[type="submit"]').click();
  await page.locator("#authDialog").waitFor({state:"hidden"});
  await visible(page,'[data-ec="course"]:not([data-id="0"])').first().click();
  await action(page,"enroll").click();
  await set(page,"complete","answer","Am grauen Fenster blickt die Stadt hinaus.\nIch steige aus der Bahn und geh nach Haus.");
  await action(page,"lesson-feedback").click();
  await page.getByText("Geschätzte Silben je Zeile").waitFor();
  await submit(page,"complete").click();
  await page.getByText("Abgeschlossen",{exact:true}).waitFor();
  await open(page,"settings");
  await page.locator('[data-theme-option="pro"]').click();
  await page.getByText("Design im Konto gespeichert.").waitFor();
  assert.equal((await (await page.request.get(base+"/api/platform/bootstrap")).json()).theme,"pro");
  await page.evaluate(()=>localStorage.removeItem("reimflow_design"));
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>document.documentElement.dataset.design==="pro");
}

async function chooseDemo(page,role) {
  await open(page,"settings");
  await page.locator('[data-ec="demo"][data-id="'+role+'"]').click();
  await page.locator('#ec-hub:visible h1').waitFor();
  await page.waitForFunction(async role=>(await (await fetch("/api/platform/ec/snapshot")).json()).user?.role===role,role);
}

try {
  for(let tries=0; tries<45; tries++) {
    try { if((await fetch(base+"/api/platform/ec/snapshot")).ok) break; } catch {}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  browser=await chromium.launch({executablePath:process.env.REIMFLOW_CHROMIUM||undefined,
    headless:true,args:["--no-sandbox","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  for (const width of [1366,390]) {
    const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,acceptDownloads:true});
    await context.grantPermissions(["microphone"]);
    if (!live) await context.route("https://fonts.googleapis.com/**", route=>route.abort());
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(error.message));
    page.on("dialog",dialog=>dialog.accept());
    await page.goto(base,{waitUntil:"domcontentloaded"});
    if(!live) await register(page,width);

    await chooseDemo(page,"fan");
    await open(page,"academy");
    const workshop=page.locator(".ec-live-class").filter({hasText:"Live-Workshop: Flow im Takt"});
    await workshop.locator('[data-ec="live-checkout"]').click();
    await page.locator('#ec-dialog [name="accept"]').check();
    await submit(page,"live-book").click();
    await workshop.locator('[data-ec="live-room"]').click();
    await set(page,"live-message","body","Wie setze ich die Pause vor dem Reim?");
    await submit(page,"live-message").click();
    await page.locator(".ec-room-history").getByText("Wie setze ich die Pause vor dem Reim?").waitFor();
    await action(page,"close").click();
    for (const theme of ["studio","pro","original"]) {
      await open(page,"settings");
      const tile=page.locator('[data-theme-option="'+theme+'"]');
      await tile.click();
      assert.equal(await page.locator("html").getAttribute("data-design"),theme);
      assert.equal(await page.locator("[data-theme-option]").count(),3);
      for(const route of ["market","studio","academy","challenges","hub","community","profile","beats","rhymes","flow"]) {
        await open(page,route);
        await page.locator('.page.active[data-page="'+route+'"]').waitFor();
        if(["market","studio","academy","challenges","hub"].includes(route)) await page.locator("#ec-"+route+" h1").waitFor();
        const size=await page.evaluate(()=>({page:document.documentElement.scrollWidth,view:innerWidth}));
        assert.ok(size.page<=size.view+1,theme+" "+route+" overflow "+JSON.stringify(size));
        if (width<500 && route==="flow") {
          await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
          const layout=await page.evaluate(()=>{
            const title=document.querySelector(".flow-page-title h1").getBoundingClientRect();
            const header=document.querySelector(".topbar").getBoundingClientRect();
            return {title:title.top,header:header.bottom,
              label:getComputedStyle(document.querySelector(".flow-shell"),"::before").content,
              account:getComputedStyle(document.querySelector("#accountStatus")).fontSize};
          });
          assert.equal(layout.label,"none");
          assert.ok(layout.title>=layout.header && parseFloat(layout.account)>=11,JSON.stringify(layout));
        }
      }
      if (width<500 && theme==="studio") {
        await visible(page,'nav [data-go="home"]').first().click();
        const art=await page.locator(".hero-copy").evaluate(node=>getComputedStyle(node,"::before").content);
        assert.equal(art,"none");
      }
    }
    await open(page,"market");
    await page.locator('[name="market_search"]').fill("Kopfsteinpflaster");
    const beat=page.locator(".ec-beat").filter({hasText:"Kopfsteinpflaster"});
    assert.equal(await page.locator(".ec-beat").count(),1);
    const player=page.locator("#ec-player audio");
    await beat.locator('[data-ec="play-preview"]').click();
    await page.waitForFunction(()=>document.querySelector("#ec-player audio").currentTime>0);
    const preview=await page.request.get(new URL(await player.getAttribute("src"),base).href,{headers:{Range:"bytes=0-43"}});
    assert.equal(preview.status(),206);
    assert.equal((await preview.body()).subarray(0,4).toString(),"RIFF");
    const previewSource=await player.getAttribute("src");
    for (const route of ["academy","market"]) {
      await open(page,route);
      const state=await player.evaluate(audio=>({
        source:audio.getAttribute("src"), time:audio.currentTime, playing:!audio.paused || audio.ended
      }));
      assert.equal(state.source,previewSource,"Preview source changed during navigation");
      assert.ok(state.time>0 && state.playing,"Navigation interrupted the preview");
    }
    // Keep the five-second demo clip away from its natural end while testing manual pause.
    await player.evaluate(async audio=>{
      audio.currentTime=0;
      if (audio.paused) await audio.play();
    });
    const pause=beat.locator('[data-ec="play-preview"][aria-pressed="true"]');
    await pause.click();
    await page.waitForFunction(()=>{
      const audio=document.querySelector("#ec-player audio");
      return audio.paused && !audio.ended;
    });
    if (width<500) {
      const dock=await page.locator(".mobile-nav").boundingBox();
      const playerBox=await page.locator("#ec-player").boundingBox();
      assert.ok(playerBox.y+playerBox.height<=dock.y,"Player overlaps the navigation dock");
    }
    await page.locator('.ec-filters summary').click();
    await page.locator('[name="market_price"]').selectOption("1500");
    assert.equal(await page.locator(".ec-beat").count(),1,"Free tier is included in the price ceiling");
    const keys=page.locator('[name="market_key"]');
    const unmatched=await keys.locator('option:not([value=""]):not([value="D-Moll"])').first().getAttribute("value");
    await keys.selectOption(unmatched);
    assert.equal(await page.locator(".ec-beat").count(),0);
    await keys.selectOption("");
    await page.locator('[name="market_price"]').selectOption("");
    await beat.locator('[data-ec="beat"]').click();
    await page.locator('#ec-dialog [data-ec="checkout"][data-id="basic"]').click();
    await page.locator('#ec-dialog [name="accept"]').check();
    await submit(page,"purchase").click();
    const downloadLink=page.locator('#ec-market a[href*="/download/"]').first();
    await downloadLink.waitFor();
    const downloadReady=page.waitForEvent("download");
    await downloadLink.click();
    assert.match((await downloadReady).suggestedFilename(),/reimflow-beat-.*\.wav/);
    const purchase=await downloadLink.getAttribute("href");

    await chooseDemo(page,"creator");
    assert.equal((await page.request.get(base+purchase)).status(),404);
    await open(page,"studio");
    await set(page,"project","title","Unter der Laterne");
    await set(page,"project","verse","Im Schatten glitzert Licht.\nDie Straße schreibt Gedicht.");
    await action(page,"project-feedback").click();
    await page.getByText("Geschätzte Silben je Zeile").waitFor();
    await submit(page,"project").click();
    await page.getByRole("button",{name:"Unter der Laterne"}).waitFor();
    await action(page,"record-start").click();
    await page.waitForTimeout(1000);
    await action(page,"record-stop").click();
    await page.waitForFunction(()=>document.querySelector("#ec-recording").src.startsWith("blob:"));
    await action(page,"record-save").click();
    await page.getByText("Private Aufnahme gespeichert.").waitFor();
    if (!live) {
      await page.route("**/api/flow/analyze",route=>route.fulfill({json:{ok:true,
        metrics:{word_onset_grid_percent:75,syllables_est:11,bpm:92},
        transcript:"Im Schatten glitzert Licht."}}));
      await action(page,"record-analyze").click();
      await page.getByText("75 % Einsätze am Raster").waitFor();
    }
    if (!live) await page.route("**/api/rhymes",route=>route.fulfill({json:{rhymes:[{word:"Lizenz"}]}}));
    await set(page,"rhymes","query","Konkurrenz");
    const searched=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/rhymes"
      && response.request().method()==="POST",{timeout:15000});
    await submit(page,"rhymes").click();
    const rhymeResponse=await searched;
    assert.ok(rhymeResponse.ok(),"Rhyme endpoint returned HTTP "+rhymeResponse.status());
    const rhymeNote=page.locator("#ec-rhymes [data-ec=note-seed]").first();
    await rhymeNote.waitFor({timeout:100000});
    await rhymeNote.click();
    assert.ok(await page.locator('[data-action="note"] [name="word"]').inputValue());
    await open(page,"challenges");
    await action(page,"challenge").click();
    await set(page,"submit-work","title","Vier Zeilen bei Nacht");
    await set(page,"submit-work","text","Der Regen bleibt bis morgen da.");
    await page.locator('[data-action="submit-work"] [name="project_id"]').selectOption({label:"Unter der Laterne"});
    await page.locator('[data-action="submit-work"] [name="share_recording"]').check();
    await page.locator('[data-action="submit-work"] [name="consent"]').check();
    await submit(page,"submit-work").click();
    await page.getByText("Vier Zeilen bei Nacht",{exact:true}).waitFor();

    await chooseDemo(page,"producer");
    await page.getByText("Demo-Auszahlungsstatus: deaktiviert",{exact:false}).waitFor();
    await open(page,"market");
    await action(page,"listing-new").click();
    for(const [name,value] of Object.entries({title:"Neuer Originalbeat",bpm:"88",musical_key:"C-Dur",genre:"Boom Bap",mood:"Warm",basic:"1800"}))
      await set(page,"listing",name,value);
    const wave=async (size)=>Buffer.from(await page.evaluate(samples=>{
      const bytes=new Uint8Array(44+samples*2);
      for(const [offset,str] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]])
        for(let i=0;i<str.length;i++) bytes[offset+i]=str.charCodeAt(i);
      const view=new DataView(bytes.buffer);
      for(const [offset,value] of [[4,bytes.length-8],[16,16],[24,16000],[28,32000],[40,samples*2]]) view.setUint32(offset,value,true);
      for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(offset,value,true);
      return Array.from(bytes);
    },size));
    for (const [name,n] of [["master",16000],["preview",7000]])
      await page.locator('[data-action="listing"] [name="'+name+'"]').setInputFiles({name:name+".wav",mimeType:"audio/wav",buffer:await wave(n)});
    await page.locator('[data-action="listing"] [name="rights"]').check();
    await submit(page,"listing").click();
    await page.getByRole("heading",{name:"Neuer Originalbeat"}).waitFor();
    await page.locator(".ec-beat").filter({hasText:"Neuer Originalbeat"}).locator('[data-ec="beat"]').click();
    await action(page,"listing-edit").click();
    await set(page,"listing-edit","title","Neuer Originalbeat v2");
    await submit(page,"listing-edit").click();
    await page.getByRole("heading",{name:"Neuer Originalbeat v2"}).waitFor();

    await chooseDemo(page,"admin");
    await page.locator('#ec-hub [data-go="admin-ecosystem"]').click();
    const workshopAdmin=page.locator("#ec-admin-ecosystem .ec-row").filter({hasText:"Live-Workshop: Flow im Takt"});
    await workshopAdmin.locator('[data-ec="live-room"]').click();
    await page.locator(".ec-room-history").getByText("Wie setze ich die Pause vor dem Reim?").waitFor();
    await action(page,"close").click();
    await action(page,"admin-live-edit").click();
    await set(page,"admin-live-class","title","Live-Feedback: Punchlines");
    await set(page,"admin-live-class","description","Ein gemeinsamer Workshop für starke letzte Zeilen.");
    await submit(page,"admin-live-class").click();
    await page.locator("#ec-admin-ecosystem").getByText("Live-Feedback: Punchlines",{exact:true}).waitFor();
    const pending=page.locator("#ec-admin-ecosystem .ec-row").filter({hasText:"Neuer Originalbeat v2"});
    await pending.locator('[data-ec="admin-beat-publish"]').click();
    await pending.getByText("Veröffentlicht",{exact:true}).waitFor();
    const entry=page.locator("#ec-admin-ecosystem .ec-row").filter({hasText:"Vier Zeilen bei Nacht"});
    await entry.locator('[data-ec="admin-work"]').click();
    await page.locator('[data-action="admin-work"] [name="status"]').selectOption("featured");
    await set(page,"admin-work","feedback","Klarer Einstieg.");
    await submit(page,"admin-work").click();
    await entry.getByText("Featured",{exact:true}).waitFor();
    await context.close();
    console.log(width+"px: mobile layout, live-class booking and chat, sandbox checkout, gated download, project, microphone, challenge, producer and moderation passed");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server?.kill("SIGTERM");
}
