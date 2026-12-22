// Run against a packaged Studio (including words.json and the generated icons).
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const host = process.env.REIMFLOW_ACCEPTANCE_URL || 'http://127.0.0.1:8126'
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {})
try {
  const context = await browser.newContext({viewport:{width:390,height:844},hasTouch:true})
  const page = await context.newPage()
  const choose = theme => page.locator('#bar [data-rf-choice='+theme+']').tap()
  await page.goto(host+'/assets/studio/?theme=modern#suche')
  await page.waitForFunction(()=>words.length >= 400000)
  console.log('Studio words',await page.evaluate(()=>words.length))
  assert.deepEqual(await page.locator(".rf-dedication-name").allTextContents(),["SadiQ","SadiQ"])
  assert(await page.evaluate(()=>index.get("sadiq")[0]==="SadiQ" && matches("SadiQ").length===matches("sadiq").length))
  assert(await page.evaluate(()=>{
    const a=matches("Pirelli Zero"),b=matches("Michellin Pilot")
    return index.get("pirelli zero")[5]==="ieiio" && index.get("michelin pilot")[5]==="ieiio" &&
      a.slice(0,10).some(r=>r[0]==="Michelin Pilot"&&r.approx) &&
      b.slice(0,10).some(r=>r[0]==="Pirelli Zero"&&r.approx)
  }),"Ordered five-vowel rap assonance missing")
  const editorialCoverage = ['Sadiq','Karim','Ronaldo','Jude Bellingham','Haaland','Digga','Brudi','Wallah','Inshallah','flexen','Disstrack','Straßenrap','Dior','BMW','SSIO','Bushido','Kollegah','MoTrip','Shindy','Eko Fresh','Haftbefehl','Miami Yacine','Punchline','Doubletime','Gucci','Lamborghini','iPhone','Habibi','Kylian Mbappé','Lamine Yamal','TikTok','Deutschrap']
  assert.deepEqual(await page.evaluate(terms=>terms.filter(w=>!index.has(w.toLowerCase())),editorialCoverage),[])
  for(const word of ['Sadiq','Karim','Ronaldo','Jude Bellingham','Haaland','Benzema']) {
    await page.fill('#query',word)
    assert(await page.evaluate(w=>matches(w).length>0,word),'Missing local rhyme suggestions for '+word)
  }
  console.log('Studio editorial vocabulary and direct local lookup passed')
  await page.fill('#query','Karim')
  assert.match(await page.innerText('#results'),/Team/)
  await page.click('#multiRF')
  await page.click('#rfModes button:first-child')
  await page.click('#pills button:nth-child(3)')
  let finish
  const response = new Promise(resolve=>{finish=resolve})
  await page.route('**/api/rhymes',async route=>{
    await response
    await route.fulfill({json:{rhymes:[{word:'Testwort',syllables:2},{word:'Test',syllables:1}]}})
  })
  await page.click('#askKI')
  await choose('comic')
  assert(await page.isDisabled('#askKI'))
  finish()
  await page.waitForSelector('#aiBox .line')
  assert.equal(await page.locator('#aiBox .line').count(),1)
  assert.equal(await page.getAttribute('#multiRF','aria-pressed'),'true')
  await page.click('nav a[href="#text"]')
  await page.fill('#verse','In der Nacht')
  await page.evaluate(()=>verse.setSelectionRange(2,6))
  await choose('modern')
  assert(await page.evaluate(()=>document.activeElement===verse && verse.selectionStart===2 && verse.selectionEnd===6))
  await page.evaluate(()=>location.hash='settings')
  await page.waitForSelector('iframe:visible')
  const frame = page.frames().find(f=>f.parentFrame()===page.mainFrame())
  await page.tap('#tools [data-rf-choice=comic]')
  assert.equal(await frame.getAttribute('html','data-theme'),'sonic-art')
  assert.equal(await page.evaluate(()=>localStorage.getItem('reimflow_design')),null)
  await page.evaluate(()=>location.hash='text')
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
  await context.setOffline(true)
  await page.reload()
  await page.waitForFunction(()=>words.length >= 400000)
  assert.equal(await page.getAttribute('html','data-studio-design'),'comic')
  assert.equal(await page.inputValue('#verse'),'In der Nacht')
  await page.click('nav [href="#suche"]')
  await page.fill('#query','Sadiq')
  assert(await page.evaluate(()=>matches('Sadiq').length>0),'Sadiq requires online access')
  console.log('Studio design, filters, editor, embedding and offline checks passed')
} finally {
  await browser.close()
}
