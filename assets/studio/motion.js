// A single controller for the Studio shell and the current same-origin tool.
// UI updates always happen synchronously. Animations never own application state.
window.studioMotion = (() => {
  const key = 'rfStudioMotion'
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const pointer = matchMedia('(hover: hover) and (pointer: fine)')
  const presets = {minimal:0, standard:1, playful:1.38}
  const themes = {
    modern:{fast:145, normal:215, spring:345, stiffness:370, damping:30, intensity:.78, ease:'cubic-bezier(.2,.75,.26,1)'},
    comic:{fast:155, normal:235, spring:410, stiffness:445, damping:21, intensity:1, ease:'cubic-bezier(.17,.82,.28,1)'}
  }
  const holdTime = 760
  const fieldset = document.getElementById('rfMotion')
  let preset = 'standard'
  try {
    const saved = localStorage.getItem(key)
    if (Object.hasOwn(presets,saved)) preset = saved
  } catch {}
  const theme = () => themes[document.documentElement.dataset.studioDesign] || themes.modern
  const amount = () => reduce.matches || document.hidden ? 0 : presets[preset]*theme().intensity
  const controllers = new WeakMap()
  const running = new Set()
  const effects = new WeakMap()
  function reset() {
    for (const a of running) a.cancel()
    running.clear()
    for (const d of [document, document.querySelector('#tools iframe')?.contentDocument])
      controllers.get(d)?.rest()
  }
  function configure(d) {
    const root = d.documentElement
    const localReduce = d.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
    root.dataset.rfMotion = reduce.matches || localReduce || preset==='minimal' ? 'off' : 'full'
    root.style.setProperty('--rf-fast',theme().fast+'ms')
    root.style.setProperty('--rf-ease',theme().ease)
    root.style.setProperty('--rf-hold',holdTime+'ms')
  }
  function refresh() {
    reset()
    for (const d of [document, document.querySelector('#tools iframe')?.contentDocument])
      if (d?.documentElement) configure(d)
    fieldset.querySelector('small').hidden = !reduce.matches
  }
  // Channel replacement keeps rapid taps responsive and releases detached nodes.
  function play(el, frames, time='normal', channel='enter', easing=theme().ease) {
    if (!amount() || !el?.isConnected || !el.animate) return
    if (!effects.has(el)) effects.set(el,new Map())
    const map = effects.get(el)
    map.get(channel)?.cancel()
    const a = el.animate(frames,{duration:typeof time==='number'?time:theme()[time], easing})
    map.set(channel,a)
    running.add(a)
    a.onfinish = a.oncancel = () => {
      running.delete(a)
      if (map.get(channel)===a) map.delete(channel)
    }
    return a
  }
  // Sample the damped response once per token set, not on each animation frame.
  const responses = new Map()
  function spring() {
    const {stiffness,damping,spring:ms} = theme()
    const id = [stiffness,damping,ms].join('/')
    if (!responses.has(id)) {
      const rate = damping/2, w = Math.sqrt(Math.max(.01,stiffness-rate*rate))
      responses.set(id,Array.from({length:21},(_,i)=>{
        const t=i*ms/20000
        return i===20 ? 0 : Math.exp(-rate*t)*(Math.cos(w*t)+rate/w*Math.sin(w*t))
      }))
    }
    return responses.get(id)
  }
  function settle(el,dy,dx=0) {
    play(el,spring().map(v=>({translate:dx*v+'px '+dy*v+'px'})),'spring','position','linear')
  }
  function pop(el,strength=.1) {
    const s=strength*amount()
    play(el,[{scale:'1'},{scale:(1+s*.55)+' '+(1-s),offset:.22},
      {scale:(1-s*.4)+' '+(1+s),offset:.55},{scale:'1'}],'normal','scale')
  }
  function reveal(el, distance=9) {
    play(el,[{opacity:.65,translate:'0 '+distance*amount()+'px'},{opacity:1,translate:'0 0'}])
  }
  function heart(el,on) {
    if (!el || !amount()) return
    const size=on ? .39 : -.17
    pop(el,size)
    if (!on) return
    // Six paint droplets anchored to the newly rendered heart.
    const box=el.getBoundingClientRect(), d=el.ownerDocument
    const layer=el.closest('dialog')||d.body
    for (let i=0;i<6;i++) {
      const dot=d.createElement('i'), angle=i*Math.PI/3
      const r=(i%2?18:23)*amount()
      dot.setAttribute('aria-hidden','true')
      dot.style.cssText='position:fixed;pointer-events:none;z-index:99;width:5px;height:5px;border-radius:50%;background:var(--rf-accent,var(--rf-active));left:'+(box.x+box.width/2-2)+'px;top:'+(box.y+box.height/2-2)+'px'
      layer.append(dot)
      const a=play(dot,[{scale:'.5',opacity:1,translate:'0 0'},
        {scale:'1.1',opacity:1,offset:.38},{scale:'0',opacity:0,translate:Math.cos(angle)*r+'px '+Math.sin(angle)*r+'px'}],'spring')
      if (a) a.finished.then(()=>dot.remove(),()=>dot.remove())
      else dot.remove()
    }
  }
  // FLIP a shared accent between active controls without moving the hit targets.
  function glide(d,from,to) {
    if (!amount() || !from?.width || !to?.isConnected) return
    const end=to.getBoundingClientRect()
    if (!end.width || (Math.abs(from.x-end.x)<1 && Math.abs(from.y-end.y)<1)) return
    const mark=d.createElement('span')
    mark.setAttribute('aria-hidden','true')
    const width=Math.min(end.width*.64,65)
    mark.style.cssText='pointer-events:none;position:fixed;height:3px;border-radius:3px;z-index:1000;background:var(--rf-accent,var(--rf-active));left:'+(end.x+(end.width-width)/2)+'px;top:'+(end.bottom-3)+'px;width:'+width+'px'
    ;(to.closest('dialog')||d.body).append(mark)
    const dx=from.x+from.width/2-end.x-end.width/2
    const a=play(mark,[{translate:dx+'px '+(from.bottom-end.bottom)+'px',scale:'1 1',opacity:1},
      {scale:'1.25 .85',opacity:1,offset:.52},{translate:'0 0',scale:'.82 1',opacity:0}],'normal')
    if (a) a.finished.then(()=>mark.remove(),()=>mark.remove())
    else mark.remove()
  }
  const groups='.rfDesign,.tabs,#pills,#rfMotion,#categoryFilters,[role=tablist],#app nav'
  const selected='[aria-pressed=true],.sel,.active,[aria-selected=true],label:has(:checked)'
  const listSelector='#results,#list,#items,#aiBox,#rhymeResults,#communityFeed,.ec-course-grid,.ec-market-grid'
  function attach(d) {
    if (controllers.has(d)) return
    const host=d===document, w=d.defaultView
    if (!host) {
      const style=d.createElement('style')
      style.textContent=[...document.querySelector('link[href="./motion.css"]').sheet.cssRules].map(r=>r.cssText).join('\n')
      d.head.append(style)
    }
    configure(d)
    let magnet, frame, lastX, lastTime, origin, navBox, pendingLayout
    const batches=new Set(), signatures=new WeakMap()
    function rest() {
      if (frame) w.cancelAnimationFrame(frame)
      if (magnet) {
        magnet.style.removeProperty('translate')
        magnet.style.removeProperty('rotate')
      }
      frame=magnet=lastTime=origin=navBox=pendingLayout=null
      batches.clear()
    }
    controllers.set(d,{rest})
    // Chromium can deliver media changes independently to the embedded document.
    if (!host) {
      const localMedia=w.matchMedia('(prefers-reduced-motion: reduce)')
      const changed=()=>{reset();configure(d)}
      localMedia.addEventListener('change',changed)
      w.addEventListener('pagehide',e=>{if(!e.persisted)localMedia.removeEventListener('change',changed)})
    }
    const fineTargets='.intro .go,.stage,.cards a,#render,#show,.ec-editorial .ec-btn'
    d.addEventListener('pointermove',e=>{
      if (!amount() || !pointer.matches || e.pointerType!=='mouse' || e.buttons) return
      const target=e.target.closest(fineTargets)
      if (target!==magnet) restPointer()
      if (!target || frame) return
      magnet=target
      frame=w.requestAnimationFrame(()=>{
        frame=null
        const rect=target.getBoundingClientRect()
        const vx=lastTime ? (e.clientX-lastX)/Math.max(10,e.timeStamp-lastTime) : 0
        lastTime=e.timeStamp
        lastX=e.clientX
        const clamp=n=>Math.max(-1,Math.min(1,n))
        const x=clamp((e.clientX-rect.x)/rect.width*2-1), y=clamp((e.clientY-rect.y)/rect.height*2-1)
        const k=amount()
        target.style.translate=x*3*k+'px '+y*2*k+'px'
        if (target.matches('.stage,.cards a')) target.style.rotate=clamp(vx*.28+x*.52)*k*2+'deg'
      })
    },{passive:true})
    function restPointer(){
      if (!magnet) return
      w.cancelAnimationFrame(frame)
      const node=magnet
      const {translate,rotate}=node.style
      node.style.removeProperty('translate')
      node.style.removeProperty('rotate')
      if (translate) play(node,[{translate,rotate:rotate||'0deg'},{translate:'0 0',rotate:'0deg'}],'normal','magnet')
      magnet=frame=lastTime=null
    }
    d.addEventListener('pointerout',e=>{if(magnet&&!magnet.contains(e.relatedTarget))restPointer()})
    d.addEventListener('pointerdown',e=>{
      restPointer()
      if (!amount()) return
      const el=e.target.closest('button,a,summary,#rfMotion label')
      if (!el || el.disabled || el.closest('#tapGamePanel,#rapPanel')) return
      const box=el.getBoundingClientRect()
      origin={x:box.x+box.width/2,y:box.y+box.height/2,time:performance.now()}
      if (!el.matches('[data-rf-choice],#holdRF')) pop(el,.057)
      if (el.closest('#rfMotion')) pendingLayout=d.querySelector('#rfMotion label:has(:checked)')?.getBoundingClientRect()
    },true)
    d.addEventListener('click',e=>{
      if (!amount()) return
      const el=e.target.closest('button,a,summary,label')
      if (!el) return
      if (host && el.id==='favSearch') pendingLayout={favorite:el.getBoundingClientRect(),at:performance.now()}
      const group=el.closest(groups)
      const from=group?.querySelector(selected)?.getBoundingClientRect()
      const row=el.closest('.line'), parent=row?.parentElement
      const heartIndex=el.matches('.heart')&&row ? [...parent.children].indexOf(row) : -1
      const word=row?.firstElementChild?.textContent
      const disclosure=el.matches('#rfModes button[aria-expanded]')
      const anchor=disclosure?d.querySelector('#count'):null
      const before=anchor?.getBoundingClientRect()
      if (group?.matches('#app nav')) {
        navBox={from,icons:[...group.querySelectorAll('a')].map(a=>[a,a.getBoundingClientRect()])}
      }
      if (el.matches('a[href^="#"]')) {
        const title=d.querySelector('#heading')
        if (title) pendingLayout={title,box:el.getBoundingClientRect(),at:performance.now()}
      }
      w.requestAnimationFrame(()=>{
        if (!amount()) return
        if (group && !group.matches('#app nav,#rfMotion')) glide(d,from,group.querySelector(selected))
        if (heartIndex>=0) {
          const next=parent.children[heartIndex]
          if (next?.firstElementChild?.textContent===word) {
            const b=next.querySelector('.heart')
            heart(b?.querySelector('svg')||b,b?.getAttribute('aria-pressed')==='true')
          }
        }
        if (el.matches('[aria-pressed],#fav,#favSearch,#rec') && heartIndex<0) pop(el.querySelector('svg')||el,.13)
        if (el.matches('.tabs button')) reveal(d.querySelector('#preview'))
        if (el.matches('.favorite-btn,.ec-save,.ec-preview')) pop(el.firstElementChild||el,.22)
        if (el.matches('summary') && el.parentElement?.open && el.nextElementSibling) showPanel(el.nextElementSibling)
        if (disclosure) {
          const delta=before.y-anchor.getBoundingClientRect().y
          if (delta) for (const node of d.querySelectorAll('#hintRF,#count,#results,#aiBox')) {
            if(!node.hidden) settle(node,delta)
          }
          if (!d.querySelector('#pills').hidden) reveal(d.querySelector('#pills'),-6)
        }
      })
    },true)
    if (host) {
      fieldset.addEventListener('change',e=>{
        const previous=pendingLayout
        preset=e.target.value
        try {localStorage.setItem(key,preset)} catch {}
        refresh()
        glide(d,previous,e.target.parentElement)
        pop(e.target.parentElement)
      })
      w.addEventListener('hashchange',()=>{
        const heading=d.getElementById('heading'), section=d.querySelector('#app section:not([hidden])')
        const start=pendingLayout
        pendingLayout=null
        if (navBox) {
          glide(d,navBox.from,d.querySelector('#app nav a.active'))
          for (const [link,old] of navBox.icons) {
            const icon=link.querySelector(document.documentElement.dataset.studioDesign==='comic'?'svg.rfInk':'svg:not(.rfInk)')
            const box=link.getBoundingClientRect()
            const delta=old.x-box.x
            if (delta) settle(icon,0,delta)
          }
        }
        navBox=null
        if (!amount() || !section) return
        reveal(section,11)
        if (start?.favorite && section.id==='buch' && performance.now()-start.at<600) {
          const favorite=d.getElementById('fav')
          const box=favorite.getBoundingClientRect()
          const {x,y,width,height}=start.favorite
          play(favorite,[{translate:(x+width/2-box.x-box.width/2)+'px '+(y+height/2-box.y-box.height/2)+'px',scale:'.55',opacity:.65},
            {translate:'0 0',scale:'1',opacity:1}],'normal','position')
        }
        if (start?.title===heading && performance.now()-start.at<800) {
          const end=heading.getBoundingClientRect()
          const dx=start.box.x-end.x,dy=start.box.y-end.y
          if(Math.abs(dy)<200) settle(heading,dy,dx)
          else reveal(heading,14)
        } else reveal(heading)
      })
    }
    function showPanel(el) {
      const point=origin
      if (el.matches('dialog') && w.innerWidth<=680) {
        settle(el,Math.min(el.offsetHeight*.43,160)*amount())
        return
      }
      const pos=el.getBoundingClientRect()
      const pivot=point && performance.now()-point.time<1200 ?
        Math.max(0,Math.min(pos.width,point.x-pos.x))+'px '+Math.max(0,Math.min(pos.height,point.y-pos.y))+'px' : '50% 20%'
      play(el,[{scale:1-.07*amount(),opacity:.55,transformOrigin:pivot},{scale:1,opacity:1,transformOrigin:pivot}])
    }
    function queueList(list) {
      if (batches.has(list))return
      batches.add(list)
      w.requestAnimationFrame(()=>{
        if (!batches.delete(list) || !amount() || !list.isConnected) return
        const rows=[...list.querySelectorAll('.line,.rhyme-card,.ec-course,.ec-beat,.post,.emptyKI,.ec-empty')].slice(0,7)
        const sig=rows.length?rows.map(row=>row.firstElementChild?.textContent||row.textContent).join('|'):list.textContent.slice(0,100)
        if (signatures.get(list)===sig) return
        signatures.set(list,sig)
        if (!rows.length) return reveal(list)
        rows.forEach((row,i)=>{
          // No delay, no hidden initial state, and only visible first-page candidates.
          const pos=row.getBoundingClientRect()
          if (!pos.height || pos.top>w.innerHeight || pos.bottom<0) return
          const ms=theme().fast+i*13
          const entry={opacity:.76,translate:'0 '+(4+i*.55)*amount()+'px'}
          play(row,[entry,{...entry,offset:i*10/ms},{opacity:1,translate:'0 0'}],ms)
        })
      })
    }
    const observer = new MutationObserver(records=>{
      // A single list replacement may append dozens of children in the same task.
      const visited=new Set()
      for (const m of records) {
        if (m.type==='childList') {
          if (visited.has(m.target)) continue
          visited.add(m.target)
        }
        const el=m.target
        if (el.id==='rec') el.toggleAttribute('data-recording',el.textContent.includes('Stopp'))
        if (!amount() || el.nodeType!==1) continue
        if (m.type==='attributes') {
          if (m.attributeName==='open' && el.open && el.matches('dialog')) showPanel(el)
          if (m.attributeName==='disabled' && el.matches('#askKI,#sync,#render')) pop(el,.09)
          if (m.attributeName==='aria-busy' && el.id==='tools' && !el.hasAttribute('aria-busy')) reveal(el.querySelector('iframe'))
          if (m.attributeName==='aria-pressed' && el.matches('.ec-save')) heart(el.firstElementChild,el.getAttribute('aria-pressed')==='true')
          if (m.attributeName==='class' && el.matches('.page.active,.community-tab.active')) reveal(el)
          if (m.attributeName==='hidden' && !el.hidden && el.matches('#rapResults,#rapPreview,.theme-menu,[role=menu]')) showPanel(el)
          continue
        }
        if (el.matches(listSelector)) queueList(el)
        else if (el.parentElement?.id==='aiBox') queueList(el.parentElement)
        else if (el.matches('#note,#info,#toast,#loading,#aiMsg,[role=alert]')) {
          const message=el.textContent.trim()
          if (!message || signatures.get(el)===message) continue
          signatures.set(el,message)
          if (el.matches('[role=alert]')||/nicht|fehlt|fehl|voll|fehler/i.test(message))
            play(el,[{translate:'0'},{translate:'-3px'},{translate:'2px'},{translate:'0'}])
          else reveal(el,5)
        } else if (!host && el.matches('[id^=ec-],.ec-list')) {
          const list=el.querySelector('.ec-market-grid,.ec-course-grid,.ec-empty')
          if (list) reveal(list)
        }
      }
    })
    observer.observe(d.body,{subtree:true,childList:true,attributes:true,
      attributeFilter:['aria-busy','disabled','open','hidden','aria-pressed',...(host?[]:['class'])]})
    if (!host) w.addEventListener('pagehide',e=>{
      if (e.persisted) return
      rest()
      observer.disconnect()
      for (const a of running) if (a.effect?.target?.ownerDocument===d) a.cancel()
    },{once:true})
  }
  function grip(dialog) {
    const handle=document.createElement('div')
    handle.className='rfGrip'
    handle.setAttribute('aria-hidden','true')
    dialog.prepend(handle)
    let drag
    handle.onpointerdown=e=>{
      if (!e.isPrimary || e.button!==0) return
      effects.get(dialog)?.get('position')?.cancel()
      handle.setPointerCapture(e.pointerId)
      drag={id:e.pointerId,start:e.clientY,dy:0,at:e.timeStamp}
    }
    handle.onpointermove=e=>{
      if (drag?.id!==e.pointerId) return
      drag.dy=Math.max(0,e.clientY-drag.start)
      if(amount()) dialog.style.translate='0 '+drag.dy+'px'
    }
    function release(e) {
      if (drag?.id!==e.pointerId) return
      const {dy,at}=drag
      drag=null
      dialog.style.removeProperty('translate')
      if (e.type==='pointerup' && (dy>95 || (dy>34 && dy/(e.timeStamp-at)>.55))) dialog.close('cancel')
      else settle(dialog,dy)
    }
    handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=release
    dialog.addEventListener('close',()=>{drag=null;dialog.style.removeProperty('translate')})
  }

  const dialog=document.getElementById('replaceRF')
  const hold=document.getElementById('holdRF')
  // Confirm only on release. A short press arms a second, accessible activation.
  let press, armed=false, expiry, ignoreClick=false
  function disarm(){
    press=null
    armed=false
    clearTimeout(expiry)
    hold.removeAttribute('data-arming')
    hold.textContent='Ersetzen'
  }
  hold.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return
    ignoreClick=false
    press={id:e.pointerId,x:e.clientX,y:e.clientY,start:performance.now()}
    hold.setPointerCapture(e.pointerId)
    hold.setAttribute('data-arming','')
  }
  hold.onpointermove=e=>{
    if (press?.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>16) {
      ignoreClick=true
      disarm()
    }
  }
  hold.onpointercancel=()=>{ignoreClick=true;disarm()}
  hold.onblur=()=>{if(armed || press) {ignoreClick=true;disarm()}}
  hold.onpointerup=e=>{
    if (press?.id!==e.pointerId) return
    const elapsed=performance.now()-press.start
    press=null
    hold.removeAttribute('data-arming')
    if (elapsed>=holdTime) {
      ignoreClick=true
      dialog.close('replace')
    }
  }
  hold.onclick=e=>{
    e.preventDefault()
    if ((e.detail && ignoreClick) || !dialog.open) return
    if (armed) return dialog.close('replace')
    armed=true
    hold.textContent='Jetzt ersetzen'
    expiry=setTimeout(disarm,4500)
  }
  dialog.addEventListener('close',disarm)
  function confirmDraft(){
    if (dialog.open) return false
    dialog.returnValue='cancel'
    dialog.showModal()
    return new Promise(resolve=>dialog.addEventListener('close',()=>{
      resolve(dialog.returnValue==='replace')
    },{once:true}))
  }
  const copy=document.getElementById('copyVerse')
  let timer
  copy.hidden=false
  copy.onclick=async()=>{
    const note=document.getElementById('note')
    const text=['titlebox','verse','hook'].map(id=>document.getElementById(id).value).filter(Boolean).join('\n\n')
    if (!text.trim()) {note.textContent='Bitte zuerst einen Text schreiben.';return}
    try {
      await navigator.clipboard.writeText(text)
      note.textContent='Text kopiert.'
      copy.textContent='Kopiert'
      copy.dataset.done='true'
      pop(copy,.14)
      clearTimeout(timer)
      timer=setTimeout(()=>{copy.textContent='Kopieren';delete copy.dataset.done},1650)
    } catch {note.textContent='Kopieren nicht möglich. Bitte den Text manuell kopieren.'}
  }
  attach(document)
  const initialTool=document.querySelector('#tools iframe')?.contentDocument
  if (initialTool?.documentElement.hasAttribute('data-studio-design')) attach(initialTool)
  fieldset.querySelector('input[value="'+preset+'"]').checked=true
  fieldset.hidden=false
  fieldset.querySelector('small').hidden=!reduce.matches
  document.querySelectorAll('dialog').forEach(grip)
  reduce.addEventListener('change',()=>{
    refresh()
    // Reconcile after child-frame media-query propagation/iframe load scheduling.
    requestAnimationFrame(refresh)
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden){reset();disarm()}})
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-studio-design']})
  if (!document.getElementById('home').hidden) {
    reveal(document.querySelector('.intro'),12)
    settle(document.querySelector('.stage'),15*amount())
  }
  return {attach,reset,confirmDraft}
})()
