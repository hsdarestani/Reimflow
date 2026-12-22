import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const host=process.env.ARENA_URL
const browser=await chromium.launch()
try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},hasTouch:true})
  page.setDefaultTimeout(18000)
  await page.goto(host+'/#arena')
  await page.waitForSelector('#shelf .card')
  await page.click('nav a[href*="studio"]')
  await page.waitForSelector('#rfReturn')
  assert.equal(await page.getAttribute('#rfReturn','href'),'/#arena')
  assert.equal(await page.locator('#rfDock > *').count(),5)
  await page.click('#app nav [href="#text"]')
  await page.fill('#verse','Mein Testvers bleibt lokal')
  await page.click('#app nav [href="#buch"]')
  await page.waitForSelector('#buch')
  await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))))
  assert(await page.evaluate(()=>{
    const box=q=>document.querySelector(q).getBoundingClientRect()
    return box('#rfReturn').bottom<=box('#app nav').top+1&&box('#app nav').bottom<=box('#buch').top+1&&Math.abs(box('#rfDock').bottom-innerHeight)<2&&document.documentElement.scrollWidth<=innerWidth
  }))
  await page.click('#rfReturn')
  await page.waitForSelector('#shelf .card')
  assert.equal(new URL(page.url()).hash,'#arena')
  await page.click('nav a[href*="studio"]')
  await page.click('#app nav [href="#text"]')
  await page.waitForSelector('#verse')
  assert.equal(await page.inputValue('#verse'),'Mein Testvers bleibt lokal')
  await page.click('#rfDock a[href="/#rank"]')
  await page.waitForSelector('#public')
  await page.click('nav a[href*="studio"]')
  await page.waitForSelector('#rfReturn')
  assert.equal(await page.getAttribute('#rfReturn','href'),'/#rank')
  await page.click('#rfReturn')
  await page.waitForSelector('#public')
  console.log('Studio return and draft OK',width)
  await page.close()
 }
}finally{await browser.close()}
