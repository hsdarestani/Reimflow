// Run before first paint. The host owns this choice, including inside legacy tools.
window.studioDesign = (() => {
  const key = 'rfStudioDesign'
  const root = document.documentElement
  const url = new URL(location.href)
  const choices = {modern:'Modern', comic:'Comic'}
  const valid = value => Object.hasOwn(choices, value)
  let current = url.searchParams.get('theme')
  if (valid(current)) {
    try { localStorage.setItem(key, current) } catch {}
    url.searchParams.delete('theme')
    history.replaceState(history.state, '', url)
  } else {
    try { current = localStorage.getItem(key) } catch {}
    if (!valid(current)) current = 'modern'
  }

  function paint(d) {
    const r = d.documentElement
    const comic = current === 'comic'
    if (d !== document) {
      r.classList.toggle("studioEmbedded",!comic)
      r.classList.toggle("studioPrint",comic)
      const attrs = {design:comic?'original':'pro', theme:comic?'sonic-art':'pro'}
      for (const [name,value] of Object.entries(attrs))
        if (r.dataset[name] !== value) r.dataset[name] = value
      if (comic && r.dataset.comicStyle !== 'pop') r.dataset.comicStyle = 'pop'
      if (!comic && r.hasAttribute('data-comic-style')) delete r.dataset.comicStyle
    }
    r.dataset.studioDesign = current
    d.querySelector('meta[name="theme-color"]')?.setAttribute('content',comic?'#ff603d':'#1c1c1c')
    for (const b of d.querySelectorAll('[data-rf-choice]'))
      b.setAttribute('aria-pressed', String(b.dataset.rfChoice === current))
  }
  paint(document)

  function change(value) {
    if (!valid(value) || value === current) return
    window.studioMotion?.reset()
    current = value
    try { localStorage.setItem(key, value) } catch {}
    const frame = document.querySelector('#tools iframe')?.contentDocument
    for (const d of [document,frame]) {
      if (!d?.documentElement) continue
      const active = d.activeElement
      const nodes = [d.scrollingElement, active, ...d.querySelectorAll('#app section,dialog,#chips,#pills')]
      for (let el=active?.parentElement;el;el=el.parentElement) nodes.push(el)
      const offsets = [...new Set(nodes)].filter(Boolean).map(el=>[el,el.scrollLeft,el.scrollTop])
      paint(d)
      for (const [el,x,y] of offsets) el.scrollTo({left:x,top:y,behavior:'instant'})
    }
  }

  function picker(d=document) {
    const group = d.createElement('div')
    group.className = 'rfDesign'
    group.setAttribute('role','group')
    group.setAttribute('aria-label','Design wählen')
    for (const [name,label] of Object.entries(choices)) {
      const b = d.createElement('button')
      b.type = 'button'
      b.textContent = label
      b.dataset.rfChoice = name
      b.setAttribute('aria-pressed',String(current===name))
      // Keep input focus and the software keyboard on pointer activation.
      b.onpointerdown = b.onmousedown = event => event.preventDefault()
      b.onclick = () => change(name)
      group.append(b)
    }
    return group
  }
  function mount() {
    const marks = [
      'M16 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M14 15l6 7 2-3-6-5 M6 11V9m3 4V7m3 4V9',
      'M4 17L16 3l5 4L9 20l-7 2z M4 17l5 3 M13 7l5 4 M13 21h8',
      'M2 5l9 2v15l-9-3z M11 7l10-3v15l-10 3 M6 3l5 1 6-2 M5 10l3 1 M5 14l3 1',
      'M2 5h20v15H2z M5 9h14v5H5z M8 11v1m8-1v1 M6 20l2-3h8l2 3',
      'M2 4l20-2-1 15-8 1-7 5 1-6H3z M7 10h.5m4.5 0h.5m4.5 0h.5'
    ]
    document.querySelectorAll('#app nav a').forEach((link,i)=>{
      if (!marks[i]) return
      const svg = link.querySelector('svg').cloneNode(true)
      svg.classList.add('rfInk')
      svg.querySelector('path').setAttribute('d',marks[i])
      link.prepend(svg)
    })
    for (const file of document.querySelectorAll("#mix input[type=file]")) {
      const label = file.parentElement
      const title = document.createElement("span"), name = document.createElement("small")
      title.textContent = label.textContent.trim() + " wählen"
      label.className = "rfFile"
      label.firstChild.replaceWith(title,name)
      const update = () => name.textContent = file.files[0]?.name || "Keine Datei ausgewählt"
      file.addEventListener("change",update)
      update()
    }
    for (const el of document.querySelectorAll('header,#bar')) el.insertBefore(picker(),el.lastElementChild)
    document.querySelector('#tools>div').append(picker())
    document.querySelector('#mehr h2').after(picker())
    for (const el of document.querySelectorAll('dialog')) el.prepend(picker())
    const viewport = window.visualViewport
    if (viewport) {
      const resize = () => {
        if (viewport.scale !== 1) return
        root.style.setProperty('--rf-height',viewport.height+'px')
        root.style.setProperty('--rf-top',viewport.offsetTop+'px')
      }
      viewport.addEventListener('resize',resize)
      viewport.addEventListener('scroll',resize)
      resize()
    }
  }
  function embed(d) {
    const r = d.documentElement
    r.classList.add('studioEmbedded')
    const style = d.createElement('style')
    style.textContent = [...document.querySelector('link[href="./design.css"]').sheet.cssRules]
      .map(rule=>rule.cssText).join('\n')
    d.head.append(style)
    d.querySelector('.ec-themes')?.replaceWith(picker(d))
    paint(d)
    window.studioMotion?.attach(d)
    // Account hydration may reapply the standalone design asynchronously.
    new MutationObserver(()=>paint(d)).observe(r,{attributes:true,attributeFilter:['data-design','data-theme','data-comic-style']})
  }
  return {mount,embed}
})()
