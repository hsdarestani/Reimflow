import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const host=process.env.ARENA_URL||'http://127.0.0.1:8129'
const b=await chromium.launch()
try{
for(const width of [390,1280]){
 const page=await b.newPage({viewport:{width,height:844},reducedMotion:width===1280?'reduce':'no-preference'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(12000)
 await page.goto(host+(process.env.ARENA_URL?'/':'/assets/arena/'))
 await page.waitForSelector('.hero')
 await page.waitForFunction(()=>document.querySelector('.identity img')?.naturalWidth>0)
 assert.equal(await page.locator('nav > *').count(),5)
 assert.equal(await page.locator("nav").evaluate(el=>getComputedStyle(el).position),width<851?"fixed":"static")
 if(width<851)assert(await page.locator("nav").evaluate(el=>Math.abs(el.getBoundingClientRect().bottom-innerHeight)<2))
 else assert(await page.locator("nav").evaluate(el=>el.getBoundingClientRect().bottom<document.querySelector(".hero").getBoundingClientRect().top))
 await page.waitForFunction(()=>document.querySelector(".duel")?.naturalWidth>0)
 assert.equal(await page.locator(".card").count(),5)
 assert(await page.evaluate(()=>!!window.Motion&&!!window.confetti&&!!window.VanillaTilt&&document.querySelector('.duel').naturalWidth>0))
 await page.evaluate(()=>document.fonts.ready)
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.waitForFunction(()=>window.Howl && window.Howler)
 await page.click('.hero')
 await page.waitForSelector('#submission')
 assert.equal(await page.locator('.steps button').count(),0)
 assert.equal(await page.locator('nav').isVisible(),false)
 await page.fill('input[type=text]','Michelin Pilot')
 await page.click('#train')
 await page.click('#submission summary')
 await page.waitForSelector('.letters')
 assert.equal(await page.locator('.hit').count(),10)
 if(!process.env.ARENA_URL){
   await page.click('#submission .primary')
   await page.click('#approval .primary')
   await page.click('[data-go=judge]')
   await page.waitForSelector('.votes')
   await page.locator('.votes button').nth(0).click()
   await page.locator('[data-kind=creative] button').nth(1).click()
   await page.click('[data-go=vote]')
   await page.waitForSelector('.medal')
   const download=page.waitForEvent('download')
   await page.click('[data-go=save]')
   assert((await download).suggestedFilename().endsWith('.png'))
   await page.reload()
   await page.waitForSelector('.medal')
   await page.click('#info')
   page.once('dialog',d=>d.accept())
   await page.click('#erase')
   await page.waitForSelector('.hero')
   await page.evaluate(()=>location.hash='3')
   await page.getByText('Pirelli Zero',{exact:true}).waitFor()
   await page.fill('#submission input','Michelin Pilot')
   await page.click('#train')
 }
 await page.click('[data-go="2"]')
 await page.getByText('Beton',{exact:true}).waitFor()
 await page.click('#leave')
 await page.waitForSelector('.hero')
 if(!process.env.ARENA_URL){
   await page.click('nav [data-path=arena]')
   await page.waitForSelector('#play h2')
   for(const name of ['Reim Battle','Impossible Rhymes','Finish My Bar','Human vs. AI','Daily Drop','Beat SadiQ']){
     if(name==='Daily Drop'){await page.click('nav [data-path=""]');await page.waitForSelector('.hero')}
     await page.locator(name==='Daily Drop'?'.mission button':'#shelf button').filter({hasText:name}).click()
     await page.waitForFunction(title=>document.querySelector('h1')?.textContent===title,name)
     if(name==='Human vs. AI'){
       await page.click('[data-kind=prefer] button:first-child')
       await page.click('[data-kind=guess] button:last-child')
       await page.click('[data-go=guess]')
       await page.waitForSelector('.reveal')
     }else if(name==='Reim Battle'){
       await page.waitForSelector('[data-kind=sound]')
       await page.click('[data-go=write]')
       await page.waitForSelector('#submission')
     }else if(name==='Impossible Rhymes'){
       await page.click('[data-go=timer]')
       await page.waitForSelector('#seconds')
     }else if(name==='Finish My Bar'){
       await page.click('[data-go=beat]')
       await page.waitForFunction(()=>Howler._howls.some(t=>t.playing()&&t._loop))
       await page.fill('#submission input','Meine zweite Zeile')
       await page.getByText('Meine zweite Zeile',{exact:true}).waitFor()
       await page.click('#audio')
       await page.waitForFunction(()=>Howler._howls.every(t=>!t.playing()))
       await page.click('#audio')
     }else await page.waitForSelector('#submission')
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
     await page.click('#leave')
     await page.waitForSelector('.hero')
   }
   await page.click('#shelf .card:last-child')
   for(let i=0;i<2;i++){
    await page.click('[data-kind=prefer] button:first-child')
    await page.click('[data-kind=guess] button:last-child')
    await page.click('[data-go=guess]')
    await page.click(i?'[data-go=end-ai]':'[data-go="12"]')
   }
   await page.waitForSelector('.final')
   await page.click('[data-path=rank]')
   await page.waitForSelector('#public')
   await page.check('#public')
   await page.waitForSelector('#public:checked')
   await page.click('#points')
   await page.waitForSelector('#pro')
 }
 assert.deepEqual(errors,[])
 console.log('Arena browser OK',host,width)
 await page.close()
}
}finally{await b.close()}


