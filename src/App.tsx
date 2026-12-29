import { useEffect, useRef, useState } from 'react'
import { BUILD_TYPES, CURRENTLY_INTO, OPPORTUNITIES, PROFILE, STACK } from './content'
import { CAMERA_START_Y, CAMERA_TRAVEL, CHAPTERS, MAX_DEPTH } from './dive'
import type { OceanAPI } from './ocean'
import './App.css'
import './island.css'

function Icon({ name, size = 24 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    down: <path d="M12 4v16m-6-6 6 6 6-6" />,
    cube: <><path d="m12 3 9 5v9l-9 5-9-5V8l9-5Zm0 10 9-5M12 13 3 8m9 5v9M7.5 5.5l9 5" /></>,
    swords: <><path d="m4 3 5 2 11 13-3 3L5 8 4 3Zm16 0-5 2-3 4M4 18l4-4m8 0 4 4M3 21l3-3m12 0 3 3" /></>,
    code: <><path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16" /></>,
    chip: <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M10 10h4v4h-4z" /></>,
    layers: <><path d="m12 3 10 6-10 6L2 9l10-6Zm-10 11 10 6 10-6M2 19l10 6 10-6" transform="translate(0 -2) scale(1 .92)" /></>,
    wave: <><path d="M2 9c3-6 7 6 10 0s7 6 10 0M2 15c3-6 7 6 10 0s7 6 10 0" /></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.code}</svg>
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const apiRef = useRef<OceanAPI | null>(null)
  const progressRef = useRef(0)
  const [ready, setReady] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [motion, setMotion] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const motionRef = useRef(motion)
  const [depth, setDepth] = useState(0)
  const [zone, setZone] = useState(0)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [navHidden, setNavHidden] = useState(false)

  useEffect(() => {
    let cancelled = false
    let scrollFrame = 0
    let idleTimer: ReturnType<typeof setTimeout> | undefined
    let lastScrollY = scrollY
    const canvas = canvasRef.current!
    const updateScroll = () => {
      scrollFrame = 0
      // One native scroll source, with piecewise chapter anchors. Long mobile
      // sections retain their correct zone instead of distorting depth mapping.
      const anchors = CHAPTERS.map(c => document.getElementById(c.id)!.offsetTop)
      const bottom = Math.max(1, document.documentElement.scrollHeight - innerHeight)
      const y = Math.min(scrollY, bottom)
      const stops = [...anchors, bottom]
      const meters = [-CAMERA_START_Y, ...CHAPTERS.slice(1).map(c => c.meters), MAX_DEPTH]
      let index = 0
      while (index < stops.length - 2 && y >= stops[index + 1]) index++
      const local = Math.max(0, Math.min(1, (y - stops[index]) / Math.max(1, stops[index + 1] - stops[index])))
      progressRef.current = (CAMERA_START_Y + meters[index] + (meters[index + 1] - meters[index]) * local) / CAMERA_TRAVEL
      apiRef.current?.update(0, progressRef.current)
      if (!apiRef.current) setDepth(Math.round(Math.max(0,progressRef.current * CAMERA_TRAVEL-CAMERA_START_Y)))
      setZone(index)
    }
    const onScroll = () => {
      if (scrollY !== lastScrollY) {
        lastScrollY = scrollY
        setNavHidden(true)
        clearTimeout(idleTimer)
        idleTimer = setTimeout(() => setNavHidden(false), 850)
      }
      if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll)
    }
    const onResize = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScroll) }
    const lost = (event: Event) => { event.preventDefault(); setFallback(true); apiRef.current?.setMotion(false) }
    const restored = () => { setFallback(false); apiRef.current?.setMotion(motionRef.current) }
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('resize', onResize)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    updateScroll()
    import('./ocean').then(({ createOceanScene }) => {
      if (cancelled) return
      try {
        let lastDepth = -1
        let lastRealm = ''
        apiRef.current = createOceanScene(canvas, (_t, _dt, p) => {
          const cameraY=CAMERA_START_Y-p*CAMERA_TRAVEL
          const next = Math.round(Math.max(0,-cameraY))
          if (next !== lastDepth) { lastDepth = next; setDepth(next) }
          const realm=cameraY>.45?'air':cameraY<-.45?'sea':'waterline'
          if(canvas.parentElement){
            if(realm!==lastRealm){canvas.parentElement.dataset.realm=realm;lastRealm=realm}
            canvas.parentElement.style.setProperty('--submerge',String(1-Math.max(0,Math.min(1,(cameraY+.45)/.9))))
          }
        })
        apiRef.current.update(0, progressRef.current)
        setReady(true)
      } catch (error) {
        console.warn('FIHH9: WebGL unavailable; readable portfolio remains active.', error)
        setFallback(true)
        setReady(true)
      }
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(scrollFrame)
      clearTimeout(idleTimer)
      removeEventListener('scroll', onScroll)
      removeEventListener('resize', onResize)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      apiRef.current?.dispose()
      apiRef.current = null
    }
  }, [])

  useEffect(() => { motionRef.current = motion; apiRef.current?.setMotion(motion) }, [motion, ready])
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setMotion(!preference.matches)
    preference.addEventListener('change', change)
    return () => preference.removeEventListener('change', change)
  }, [])

  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })

  return (
    <div className={`portfolio ${ready ? 'is-ready' : ''} ${fallback ? 'is-fallback' : ''}`} data-zone={zone}>
      <a className="skip-link" href="#reef">Skip to portfolio content</a>
      <div className="still-ocean" aria-hidden="true" />
      <canvas id="sea" ref={canvasRef} aria-hidden="true" />
      <div className="ocean-grade" aria-hidden="true" />
      <div className="film-grain" aria-hidden="true" />

      <header className={`site-header floating-nav ${navHidden ? 'is-diving' : ''}`} data-scroll-state={navHidden ? 'scrolling' : 'idle'}>
        <a className="wordmark" href="#surface" aria-label="FIHH9 home"><span className="brand-symbol">f<span>9</span></span>FIHH9<span className="brand-period">®</span></a>
        <nav className="chapter-nav" aria-label="Main navigation">
          {CHAPTERS.slice(1).map((c, i) => <button key={c.id} onClick={() => go(c.id)} aria-current={zone === i + 1 ? 'location' : undefined}><span className="nav-number">0{i + 1}</span>{c.label === 'Hire' ? 'Contact' : c.label}</button>)}
        </nav>
        <a className="header-cta" href="#abyss">LET’S TALK <Icon name="arrow" size={15} /></a>
      </header>

      <aside className="depth-rail" aria-label={`Ocean depth: ${depth} meters`}>
        <span className="rail-label">BELOW THE SURFACE</span>
        <div className="ruler"><i className="ruler-marker" style={{ top: `${depth / MAX_DEPTH * 100}%` }} />{[0, 30, 60, 90, 120].map(n => <span key={n}>{String(n).padStart(3, '0')}</span>)}</div>
        <span className="rail-value">{String(depth).padStart(3, '0')}<small>m</small></span>
      </aside>

      <main>
        <section className="chapter hero" id="surface" aria-labelledby="hero-title">
          <div className="hero-content">
            <p className="availability"><span className="status-dot" /> AVAILABLE FOR WORK <span className="availability-line" /></p>
            <p className="hero-eyebrow">INDEPENDENT MIND. LIMITLESS CURIOSITY.</p>
            <h1 id="hero-title">FIHH9<span className="title-period">.</span></h1>
            <div className="hero-role"><span>DEVELOPER</span><i>&</i><span>BUILDER</span></div>
            <p className="hero-intro">I’m a developer open to hire, collaboration, and ambitious projects. Have an idea? <em>Let’s build something extraordinary.</em></p>
            <div className="hero-actions"><a className="primary-button" href="#abyss">LET’S BUILD SOMETHING <Icon name="arrow" size={19} /></a><button className="text-button" onClick={() => go('blue')}>Explore my work <span>↗</span></button></div>
            <div className="hero-tags"><span>Developer.</span><span>Builder.</span><span>Minecraft addict.</span></div>
          </div>
          <div className="island-caption" aria-hidden="true"><span>01 / THE ISLAND</span><i /><p>A little curiosity.<br /><em>An ocean of possibilities.</em></p></div>
          <div className="hero-bottom"><div className="location-label"><Icon name="wave" size={23} /><span>ABOVE THE ORDINARY<small>One island. A whole world beneath it.</small></span></div><button className="scroll-invitation" onClick={() => go('reef')}>SCROLL TO DIVE <span><Icon name="down" size={17} /></span></button></div>
          <div className="dive-passage" aria-hidden="true"><span>LEAVE THE SHORE BEHIND</span><p>There’s more<br /><em>beneath the surface.</em></p><i>↓</i></div>
        </section>

        <section className="chapter reef" id="reef" aria-labelledby="about-title">
          <div className="section-intro"><p className="overline"><span>02</span> THE COLORFUL REEF / ABOUT ME</p><h2 id="about-title">A curious mind.<br />A builder <em>at heart.</em></h2><p className="section-deck">The person behind the pixels.<br />And occasionally, behind a Minecraft sword.</p><div className="tiny-coordinate">IDEAS → EXPERIMENTS → REAL THINGS</div></div>
          <div className="about-panel glass" onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--light-x', `${e.clientX - r.left}px`); e.currentTarget.style.setProperty('--light-y', `${e.clientY - r.top}px`) }}>
            <div className="panel-topline"><span className="overline">HELLO, I’M FIHH9</span><span className="mono">PLAYER / BUILDER</span></div>
            <div className="profile-heading"><div className="portrait" aria-hidden="true">f9<span className="status-dot" /></div><div><h3>Not just a developer.</h3><p>Someone who really likes making things.</p></div></div>
            <div className="about-copy">{PROFILE.about.map(p => <p key={p}>{p}</p>)}</div>
            <div className="personality"><h3 className="overline">INTERESTS & PERSONALITY</h3><div className="interest-tags">{PROFILE.interests.map((i, n) => <span key={i} className={n === 0 ? 'minecraft-tag' : ''}>{n === 0 && <Icon name="cube" size={14} />}{i}</span>)}</div></div>
            <div className="panel-foot"><span className="status-dot" /> OPEN TO GOOD IDEAS & GOOD PEOPLE <span>↗</span></div>
          </div>
        </section>

        <section className="chapter blue" id="blue" aria-labelledby="work-title">
          <div className="work-content"><p className="overline"><span>03</span> THE DEEP BLUE / WHAT I BUILD</p><div className="work-heading"><h2 id="work-title">Less talking.<br /><em>More making.</em></h2><p>From a random “what if” to something you can actually use. I’m interested in the space between an idea and a working product.</p></div>
            <div className="build-types">{BUILD_TYPES.map((type, i) => <span key={type}><small>0{i + 1}</small>{type}<span>↗</span></span>)}</div>
            <div className="stack-heading"><h3 className="overline">SKILLS & TECHNOLOGIES</h3><span className="quiet">The tools behind this experience. No made-up ratings.</span></div>
            <div className="stack-grid">{STACK.map(s => <div className="stack-item" key={s.name}><span className="stack-mark">{s.mark}</span><div><h4>{s.name}</h4><p>{s.detail}</p></div></div>)}</div>
            <div className="selected-heading"><h3 className="overline">SELECTED PROJECT / 001</h3><span className="quiet">The experience you’re exploring</span></div>
            <article className="project-card"><div className="project-art" aria-hidden="true"><div className="orbital-ring" /><div className="project-orb"><span>f9</span></div><span className="project-art-label">FIHH9 / BELOW THE SURFACE</span><div className="art-depth">Y ↓<span>120m</span></div></div><div className="project-copy"><span className="project-status"><span className="status-dot" /> LIVE EXPERIENCE</span><h3>A personal ocean.</h3><p>An interactive developer portfolio in a living underwater world. A real-time ecosystem, a vertical descent, and a little personality at every depth.</p><div className="project-tags"><span>React</span><span>TypeScript</span><span>Three.js</span></div><button className="text-button" onClick={() => setSourceOpen(!sourceOpen)} aria-expanded={sourceOpen} aria-controls="project-details">{sourceOpen ? 'Close field notes' : 'Explore the build'} <span>{sourceOpen ? '−' : '↗'}</span></button></div></article>
            {sourceOpen && <div className="project-details glass" id="project-details"><h4>Built for the descent.</h4><p>A single native scroll position maps to the camera’s vertical Y coordinate, from {CAMERA_START_Y} above the water to {CAMERA_START_Y - CAMERA_TRAVEL} below it. Fish use shared geometry, species-specific materials, and coordinated schooling. The interface stays readable without WebGL.</p><p>This portfolio is the only project available in this checkout. More work can be added here when there’s something real to share.</p></div>}
          </div>
        </section>

        <section className="chapter twilight" id="twilight" aria-labelledby="into-title"><div className="into-content"><p className="overline"><span>04</span> THE TWILIGHT ZONE / OFF THE CLOCK</p><div className="into-heading"><h2 id="into-title">CURRENTLY <em>INTO</em><span>↙</span></h2><p>A small snapshot of what keeps my brain busy.<br />Not an algorithm. Just me.</p></div><div className="into-grid">{CURRENTLY_INTO.map((item, i) => <article className={`into-card tone-${item.tone}`} key={item.title}><div className="into-card-top"><span className="interest-icon"><Icon name={item.icon} size={30} /></span><span className="mono">0{i + 1} / {item.category}</span></div><h3>{item.title}</h3><p>{item.description}</p><span className="card-corner" aria-hidden="true">↗</span></article>)}</div><p className="into-footnote"><span className="status-dot" /> ALWAYS CURIOUS. OCCASIONALLY AFK.</p></div></section>

        <section className="chapter abyss-section" id="abyss" aria-labelledby="contact-title"><div className="contact-content"><p className="overline"><span>05</span> THE ABYSS / THE START OF SOMETHING</p><p className="availability"><span className="status-dot" /> AVAILABLE FOR WORK</p><h2 id="contact-title">GOT AN IDEA?<br />LET’S BUILD<br /><em>extraordinary.</em></h2><p className="contact-intro">I’m open to hire. Ready to build, experiment, and take on something interesting. Bring the idea. Let’s see how far it goes.</p><div className="opportunities">{OPPORTUNITIES.map(o => <span key={o}>{o}</span>)}</div>{PROFILE.contact ? <a className="primary-button" href={PROFILE.contact.href}>{PROFILE.contact.label}<Icon name="arrow" /></a> : <p className="contact-note"><Icon name="wave" size={21} /><span>A direct contact route hasn’t been published here yet.<br />Already know me? Send your idea through our existing channel.</span></p>}<button className="return-button" onClick={() => go('surface')}>BACK TO THE SURFACE <span>↑</span></button></div><footer className="page-footer"><a href="#surface">FIHH9<span>®</span></a><span>DEVELOPER. BUILDER. MINECRAFT ADDICT.</span><span>MADE WITH CURIOSITY.</span></footer></section>
      </main>

      <div className="instrument-bar"><div className="environment"><span className="status-dot" /><span>{fallback ? 'STATIC OCEAN' : ready ? 'LIVE OCEAN' : 'ENTERING THE OCEAN'}<i />{CHAPTERS[zone].zone.toUpperCase()}</span></div><div className="chapter-progress" aria-label="Jump to ocean zone">{CHAPTERS.map((c, i) => <button key={c.id} className={zone === i ? 'active' : ''} onClick={() => go(c.id)} aria-label={c.zone} aria-current={zone === i ? 'location' : undefined}><span /></button>)}</div><button className="motion-toggle" onClick={() => setMotion(!motion)} aria-label={fallback ? 'STATIC EXPERIENCE' : motion ? 'PAUSE OCEAN' : 'RESUME OCEAN'} aria-pressed={!motion} disabled={fallback}>{!fallback && <span className="motion-glyph" aria-hidden="true">{motion ? 'Ⅱ' : '▷'}</span>}{fallback ? 'STATIC EXPERIENCE' : motion ? 'PAUSE OCEAN' : 'RESUME OCEAN'}</button></div>
    </div>
  )
}
