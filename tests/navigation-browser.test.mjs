import {chromium} from "playwright";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const server=spawn("python3",["-m","http.server","8179","--bind","127.0.0.1"],{stdio:"ignore"});
let browser;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[];
try{
  await delay(600);
  browser=await chromium.launch({headless:true,executablePath:process.env.REIMFLOW_CHROMIUM||undefined,args:["--no-sandbox"]});
  for(const size of [{width:1366,height:850},{width:390,height:844}]){
    const context=await browser.newContext({viewport:size,isMobile:size.width<500,deviceScaleFactor:1});
    const page=await context.newPage();
    page.on("pageerror",e=>{errors.push({viewport:size.width,message:e.message});console.log("PAGEERROR",size.width,e.message,e.stack)});
    page.on("console",m=>{if(m.type()==="error")console.log("CONSOLE ERROR",size.width,m.text())});
    page.on("requestfailed",request=>console.log("REQUEST FAILED",size.width,request.url(),request.failure()?.errorText));
    const response=await page.goto("http://127.0.0.1:8179/",{waitUntil:"domcontentloaded"});
    assert.equal(response.status(),200);
    await page.waitForTimeout(1000);
    console.log("BOOT",size.width,await page.evaluate(()=>({scripts:[...document.scripts].map(s=>s.src.split("/").at(-1)),active:document.querySelector(".page.active")?.dataset.page,appState:typeof state, errors:window.__reimflow_errors||[]})));
    const selector=size.width<500?".mobile-nav [data-go]":".desktop-nav [data-go]";
    // Primary product destinations and the existing features under Entdecken.
    for(const name of ["home","studio","academy","more"]){
      const button=page.locator(selector+'[data-go="'+name+'"]');
      assert.equal(await button.count(),1,"Missing primary tab "+name+" on "+size.width+"px");
      await button.click({timeout:5000});
      await page.waitForTimeout(190);
      const active=await page.locator(".page.active").getAttribute("data-page");
      assert.equal(active,name,"navigation failed on "+size.width+"px for "+name);
    }
    for(const name of ["beats","community","profile","premium","rhymes","flow"]){
      await page.locator(selector+'[data-go="more"]').click({timeout:5000});
      await page.locator('.page[data-page="more"] .more-tile[data-go="'+name+'"]').click({timeout:5000});
      const active=await page.locator(".page.active").getAttribute("data-page");
      assert.equal(active,name,"secondary navigation failed on "+size.width+"px for "+name);
      assert.equal(await page.locator(selector+'[data-go="more"].active').count(),1,"Entdecken should remain selected for "+name);
    }
    await page.locator(selector+'[data-go="more"]').click({timeout:5000});
    await page.locator('.more-tile[data-go="rhymes"]').click({timeout:5000});
    assert.equal(await page.locator(".advanced-filters:not([open])").count(),1);
    await page.locator(".advanced-filters summary").click({timeout:5000});
    assert.equal(await page.locator(".advanced-filters[open] #categoryFilters").count(),1);
    console.log(size.width+"px primary and secondary navigation passed");
    if(size.width<500){
      const geometry=await page.evaluate(()=>{
        const nav=document.querySelector(".mobile-nav"),r=nav.getBoundingClientRect();
        return{left:r.left,right:r.right,viewport:innerWidth,width:r.width};
      });
      assert.ok(geometry.left>=0 && geometry.right<=size.width+1,"navigation exceeds phone width: "+JSON.stringify(geometry));
      // Regression: the legacy dock declared five tracks for four destinations.
      // Trigger the real blank-query toast and assert its painted rectangle never
      // intersects the fixed dock, including at narrow phone widths.
      await page.locator(".mobile-nav [data-go='home']").click();
      await page.locator("#heroSearch button[type='submit']").click();
      await page.locator("#toast.show").waitFor({state:"visible",timeout:1800});
      await page.waitForTimeout(240);
      const layout=await page.evaluate(()=>{
        const dock=document.querySelector(".mobile-nav");
        const toast=document.querySelector("#toast");
        const nav=dock.getBoundingClientRect(),msg=toast.getBoundingClientRect();
        return{
          tracks:getComputedStyle(dock).gridTemplateColumns.split(" ").filter(Boolean).length,
          columns:getComputedStyle(dock).gridTemplateColumns,
          buttons:[...dock.querySelectorAll("button")].map(b=>({name:b.dataset.go,left:b.getBoundingClientRect().left,right:b.getBoundingClientRect().right,width:b.getBoundingClientRect().width})),
          nav:{left:nav.left,right:nav.right,top:nav.top,bottom:nav.bottom},
          toast:{left:msg.left,right:msg.right,top:msg.top,bottom:msg.bottom},
          toastVisible:getComputedStyle(toast).opacity,
          viewport:{width:innerWidth,height:innerHeight}
        };
      });
      assert.equal(layout.tracks,4,"mobile dock must have four equal tracks: "+JSON.stringify(layout));
      assert.ok(layout.toast.bottom<=layout.nav.top-10,"toast must clear the mobile nav: "+JSON.stringify(layout));
      assert.ok(layout.toast.left>=0 && layout.toast.right<=layout.viewport.width+1,"toast clipped horizontally: "+JSON.stringify(layout));
      assert.ok(layout.toast.top>=0 && layout.toastVisible==="1","toast hidden or clipped: "+JSON.stringify(layout));
      console.log(size.width+"px toast clears mobile dock: PASSED");
      // The old decorative label and sticky masthead obscured Beats / Community
      // headings; the empty leaderboard previously collapsed to a 44px column.
      for(const name of ["beats","community"]){
        await page.locator(".mobile-nav [data-go='more']").click();
        await page.locator('.page[data-page="more"] .more-tile[data-go="'+name+'"]').click();
        await page.waitForTimeout(160);
        const pageLayout=await page.evaluate(name=>{
          const shell=document.querySelector('.page[data-page="'+name+'"] .app-shell');
          const heading=shell.querySelector(".page-title h1").getBoundingClientRect();
          const kicker=shell.querySelector(".page-title .kicker").getBoundingClientRect();
          const action=shell.querySelector(".page-title .candy-btn").getBoundingClientRect();
          const header=document.querySelector(".topbar");
          const decorative=getComputedStyle(shell,"::before");
          return {
            headingTop:heading.top, headingBottom:heading.bottom,
            kickerBottom:kicker.bottom, buttonTop:action.top,
            headerBottom:header.getBoundingClientRect().bottom,
            headerPosition:getComputedStyle(header).position,
            artVisibility:decorative.display,
            overflow:document.documentElement.scrollWidth-innerWidth,
            leaderboardHidden:document.querySelector(".leaderboard")?.hidden,
            page:name
          };
        },name);
        assert.ok(pageLayout.headingTop>=pageLayout.kickerBottom-1,"kicker overlaps heading: "+JSON.stringify(pageLayout));
        assert.ok(pageLayout.buttonTop>=pageLayout.headingBottom+8,"button overlaps heading: "+JSON.stringify(pageLayout));
        assert.ok(pageLayout.headingTop>=pageLayout.headerBottom-2,"heading behind header: "+JSON.stringify(pageLayout));
        assert.equal(pageLayout.headerPosition,"relative","phone header must not overlay page content");
        assert.equal(pageLayout.artVisibility,"none","decorative index overlaps mobile title");
        assert.ok(pageLayout.overflow<=1,"horizontal overflow: "+JSON.stringify(pageLayout));
        if(name==="community")assert.equal(pageLayout.leaderboardHidden,true,"do not show placeholder leaderboard before data is available");
        console.log(size.width+"px "+name+" page layout passed");
      }


    }
    await context.close();
  }
  if(errors.length)console.log("Runtime page errors:",JSON.stringify(errors));
  assert.equal(errors.length,0,"runtime JS errors");
  console.log("Navigation browser smoke passed on desktop and mobile.");
}finally{
  await browser?.close();
  server.kill("SIGTERM");
}
