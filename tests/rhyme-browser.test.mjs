import {chromium} from "playwright";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";

const server=spawn("python3",["-m","http.server","8195","--bind","127.0.0.1"],{stdio:"ignore"});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser;
try{
  await delay(500);
  browser=await chromium.launch({headless:true,executablePath:process.env.REIMFLOW_CHROMIUM||undefined,args:["--no-sandbox"]});
  for(const viewport of [{width:1280,height:850},{width:390,height:844}]){
    const context=await browser.newContext({viewport,baseURL:"http://127.0.0.1:8195"});
    const page=await context.newPage(),errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    let tries=0;
    await page.route("**/api/rhymes",async route=>{
      tries++;
      const {query}=route.request().postDataJSON();
      if(query==="Föhn")return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({ok:true,quality_reviewed:true,analysis:{input:query,interpreted_as:query,syllables:1},rhymes:[{word:"schön",category:"Adjektiv",categories:["Adjektiv","Verb"],syllables:1,ipa:"ʃøːn",strength:"stark",scope:"end_word",register:"Standard",german_valid:true,kind:"Perfekter Reim"}]})});
      if(query==="Blue Ferrari"){
        await delay(1100);
        return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({
          ok:true,engine:"ai_phonetic",quality_reviewed:true,
          analysis:{input:query,interpreted_as:query,pronunciation:"",ipa:"",syllables:4,language:"Englisch",correction:null,note:""},
          rhymes:[
            {word:"Auf Safari",category:"Sonstiges",syllables:4,pronunciation:"",ipa:"",score:0,confidence:0,strength:"brauchbar",scope:"phrase_variation",register:"Standard",german_valid:true,kind:"Phrase",explanation:"Deutsche Reimphrase"},
            {word:"Safari",category:"Nomen",syllables:3,pronunciation:"",ipa:"",score:0,confidence:0,strength:"stark",scope:"end_word",register:"Standard",german_valid:true,kind:"Near Rhyme",explanation:"Deutsches Lehnwort"},
            {word:"caper",category:"Nomen",syllables:2,pronunciation:"",ipa:"",score:0,confidence:0,strength:"stark",scope:"end_word",register:"Englisch/Code-Switch",german_valid:false,kind:"Near Rhyme",explanation:"Must be hidden"}
          ]
        })});
      }
      if(query==="Pokerface?"){
        await delay(100);
        return route.fulfill({status:503,contentType:"application/json",
          body:JSON.stringify({error:"AI_UNAVAILABLE",message:"Die Reimsuche ist momentan nicht erreichbar."})});
      }
      if(query==="Pokerface"){
        await delay(400);
        return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({
          ok:true,engine:"ai_phonetic",quality_reviewed:true,
          analysis:{input:query,interpreted_as:query,pronunciation:"PO-ker-feiss",ipa:"/ˈpoːkɐfeɪs/",syllables:3,language:"Englisch",correction:null,note:""},
          rhymes:[]
        })});
      }
      if(query==="Blue paper"){
        return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({
          ok:true,engine:"ai_phonetic",quality_reviewed:true,
          analysis:{input:query,interpreted_as:query,pronunciation:"",ipa:"",syllables:3,language:"Englisch",correction:null,note:""},
          rhymes:[{word:"shaper",category:"Nomen",syllables:2,pronunciation:"",ipa:"",score:0,confidence:0,strength:"stark",scope:"end_word",register:"Standard",kind:"Near Rhyme",explanation:"Unverified English"}]
        })});
      }
      if(tries===1){
        return route.fulfill({status:502,contentType:"application/json",
          body:JSON.stringify({error:"AI_TIMEOUT",message:"Die KI-Reimsuche ist vorübergehend nicht erreichbar."})});
      }
      return route.fulfill({status:200,contentType:"application/json",body:JSON.stringify({
        ok:true,engine:"ai_phonetic",cached:false,
        analysis:{input:query,interpreted_as:query,pronunciation:"",ipa:"",syllables:4,language:"Englisch",correction:null,note:""},
        quality_reviewed:true,rhymes:[{word:"Bann",category:"Nomen",syllables:1,pronunciation:"",ipa:"",score:0,confidence:0,strength:"brauchbar",scope:"end_word",register:"Standard",german_valid:true,kind:"Near Rhyme",explanation:"Geprüfter deutscher Reimanker"}]
      })});
    });
    await page.goto("/",{waitUntil:"domcontentloaded"});
    await page.locator(viewport.width<600?".mobile-nav [data-go='more']":".desktop-nav [data-go='more']").click();
    const nav=".more-tile[data-go='rhymes']";
    await page.locator(nav).click();
    await page.locator("#rhymeQuery").fill("Blue Talisman");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    const message=page.locator(".search-empty.error");
    await message.waitFor({state:"visible",timeout:8500});
    assert.match(await message.innerText(),/nicht geladen werden/i);
    assert.equal(await page.locator(".rhyme-card").count(),0);
    assert.equal(await page.locator(".rhyme-offline-note").count(),0);
    await page.locator("#retrySearch").click();
    await page.locator(".rhyme-card .ai-chip").first().waitFor({timeout:8500});
    assert.deepEqual(await page.locator(".rhyme-card .ai-chip").allTextContents(),["REIM"],
      "AI status chip must render only its label, not JavaScript source fragments");
    assert.equal(await page.locator(".rhyme-card .ai-chip").first().getAttribute("class"),"ai-chip");
    assert.doesNotMatch(await page.locator(".rhyme-card").first().innerText(),/offline\?|\+\(/);
    assert.equal(await message.count(),0);
    assert.equal(await page.locator(".rhyme-card").count(),1);
    assert.equal(await page.locator(".rhyme-learning-status").count(),0,"Public UI must not expose source corpus");
    assert.doesNotMatch(await page.locator("#rhymeResults").innerText(),/Wissensbasis|lizenzierte Titel|Künstlerprofile|KI geprüft/);
    assert.equal(tries,2);

    // German-only hand-curated preview is displayed while review runs.
    await page.locator("#rhymeQuery").fill("Blue Ferrari");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    const preview=page.locator(".rhyme-preview");
    await preview.waitFor({state:"visible",timeout:1000});
    assert.equal(await page.locator("#onlyRhymeAnchor").isVisible(),true);
    assert.match(await page.locator("#onlyRhymeAnchor").innerText(),/Ferrari/);
    assert.match(await preview.innerText(),/Safari|Kalamari/);
    assert.doesNotMatch(await preview.innerText(),/caper|scraper|vapor/);
    await page.locator(".rhyme-group-title").first().waitFor({state:"visible",timeout:6500});
    assert.deepEqual(await page.locator(".rhyme-group-title").allTextContents(),["Reime auf das letzte Wort","Kreative mehrteilige Reime"]);
    assert.equal(await page.locator(".rhyme-card").count(),2,"English result must not render even with a forged API payload");
    assert.equal(await preview.count(),0);
    await page.locator("#rhymeQuery").fill("Föhn");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    await page.locator(".rhyme-card").getByText("schön").waitFor();
    const requestsBeforeFilter=tries;
    await page.locator(".advanced-filters summary").click();
    await page.locator('[data-category="Verb"]').click();
    assert.equal(await page.locator(".rhyme-card").count(),1);
    await page.locator('[data-category="Sonstiges"]').click();
    assert.equal(await page.locator(".rhyme-card").count(),0);
    await page.locator('[data-category="Alle"]').click();
    assert.equal(tries,requestsBeforeFilter);

    // Legacy responses without verified German language labels must fail closed.
    await page.locator("#rhymeQuery").fill("Blue paper");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    await page.locator(".search-empty:not(.error)").waitFor({state:"visible",timeout:6500});
    assert.equal(await page.locator(".rhyme-card").count(),0);
    assert.equal(await page.locator(".rhyme-preview").count(),0);
    // A rare English sound should never be silently declared a perfect rhyme:
    // offer near-sound ideas immediately, and keep them unverified if none pass.
    await page.locator("#rhymeQuery").fill("Pokerface");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    await page.locator(".rhyme-preview").waitFor({state:"visible",timeout:1000});
    assert.match(await page.locator(".rhyme-preview").innerText(),/Eis|Preis/);
    await page.locator(".search-empty:not(.error)").waitFor({state:"visible",timeout:6500});
    assert.equal(await page.locator(".rhyme-card").count(),0);
    assert.match(await page.locator("#resultsCount").innerText(),/^0\s+TREFFER$/i);
    assert.match(await page.locator(".rhyme-preview").innerText(),/Nicht als Reim bestätigt/);
    assert.doesNotMatch(await page.locator("#rhymeResults").innerText(),/Wissensbasis|Kollegah|Bushido/);
    await page.locator("#rhymeQuery").fill("Pokerface?");
    await page.locator("#rhymeSearchForm button[type='submit']").click();
    await page.locator(".search-empty.error").waitFor({state:"visible",timeout:6500});
    assert.equal(await page.locator(".rhyme-card").count(),0);
    assert.match(await page.locator(".rhyme-preview").innerText(),/Ungeprüfte Klangideen/);
    assert.match(await page.locator(".rhyme-preview").innerText(),/Eis|Preis/);
    assert.doesNotMatch(await page.locator("#rhymeResults").innerText(),/Wissensbasis|Kollegah|Bushido/);
    assert.deepEqual(errors,[],JSON.stringify({viewport:viewport.width,errors}));
    console.log(viewport.width+"px German-only rhyme preview, reviewed rhymes and fallback protection: PASSED");
    await context.close();
  }
}finally{
  await browser?.close();
  server.kill("SIGTERM");
}
