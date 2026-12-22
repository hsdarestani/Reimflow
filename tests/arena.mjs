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
 await page.waitForSelector('form')
 await page.waitForFunction(()=>document.querySelector(".duel")?.naturalWidth>0)
 assert.equal(await page.locator(".card").count(),5)
 assert(await page.evaluate(()=>!!window.Motion&&!!window.confetti&&!!window.VanillaTilt&&document.querySelector('.duel').naturalWidth>0))
 await page.evaluate(()=>document.fonts.ready)
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 await page.fill('input[type=text]','Michelin Pilot')
 await page.click('form button')
 await page.waitForSelector('.letters')
 assert.equal(await page.locator('.hit').count(),10)
 if(!process.env.ARENA_URL){
   await page.check('#battle')
   await page.click('form button')
   await page.waitForSelector('.votes')
   await page.locator('.votes button').nth(0).click()
   await page.locator('.votes button').nth(3).click()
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
   await page.waitForSelector('form')
 }
 await page.click('.tabs button:nth-child(2)')
 await page.getByText('Beton',{exact:true}).waitFor()
 if(!process.env.ARENA_URL){
   for(const name of ['Reim Battle','Impossible Rhymes','Finish My Bar','Human vs. AI','Daily Drop','Beat SadiQ']){
     await page.locator('#shelf button').filter({hasText:name}).click()
     await page.waitForFunction(title=>document.querySelector('h1')?.textContent===title,name)
     await page.waitForSelector('#submission')
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
   }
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

