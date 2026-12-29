import { writeFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const mobile=process.env.PROFILE_MOBILE==='1'
const viewport=mobile?{width:390,height:844}:{width:1440,height:1000}
const page = await browser.newPage({ viewport, deviceScaleFactor:1 })
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
const loadStart=Date.now()
await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173', { waitUntil:'domcontentloaded', timeout:60000 })
await page.waitForSelector('.is-ready:not(.is-fallback)', {timeout:90000})
const readyMs=Date.now()-loadStart
await page.waitForTimeout(4500)
const cdp = await page.context().newCDPSession(page)
const samples = []
for (const id of ['surface', 'reef', 'blue', 'twilight', 'abyss']) {
  await page.evaluate(id => { document.getElementById(id)?.scrollIntoView({ behavior: 'instant' }); if (id === 'abyss') scrollTo(0, document.documentElement.scrollHeight) }, id)
  await page.waitForTimeout(1800)
  samples.push(await page.evaluate(async id => {
    const frames = [], start = performance.now()
    let previous = start
    await new Promise(resolve => { function tick(now) { frames.push(now - previous); previous = now; if (now - start < 3500) requestAnimationFrame(tick); else resolve() } requestAnimationFrame(tick) })
    frames.sort((a,b) => a-b)
    return { id, ...document.querySelector('canvas').dataset, medianMs: frames[Math.floor(frames.length*.5)], p95Ms: frames[Math.floor(frames.length*.95)], fps: frames.length * 1000 / (previous-start), heap: performance.memory?.usedJSHeapSize }
  }, id))
}
// Sample CPU hot functions separately so profiler overhead is not in the FPS run.
await cdp.send('Profiler.enable')
await cdp.send('Profiler.start')
await page.waitForTimeout(2000)
const { profile } = await cdp.send('Profiler.stop')
const counts = new Map()
for (const sample of profile.samples || []) counts.set(sample, (counts.get(sample)||0)+1)
const hot = profile.nodes.map(n => ({ name: n.callFrame.functionName, url: n.callFrame.url, hits: counts.get(n.id)||0 })).sort((a,b)=>b.hits-a.hits).slice(0,25)
const report = { capturedAt: new Date().toISOString(), browser:browser.version(), viewport, deviceScaleFactor:1, readyMs, notes:'Headless Edge on this desktop, one measured viewport at a time. CPU profile collected separately. Not a phone-GPU benchmark; texture bytes are estimates excluding render targets and driver overhead.', errors, samples, hot }
await writeFile(`artifacts/${process.argv[2] || 'world-profile'}.json`, JSON.stringify(report,null,2))
console.log(JSON.stringify(report,null,2))
await browser.close()
