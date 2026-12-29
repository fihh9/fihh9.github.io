import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const report = { devices: [], errors: [], failedRequests: [] }
const prefix=process.env.ARTIFACT_PREFIX||'realism'
try {
  for (const [name, width, height] of [['desktop',1440,1000], ['mobile',390,844]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor:1 })
    page.on('pageerror', e => report.errors.push(`${name}: ${e.message}`))
    page.on('console', m => { if(m.type()==='error')report.errors.push(`${name}: ${m.text()}`) })
    page.on('response',r=>{if(r.status()>=400)report.failedRequests.push(`${r.status()} ${r.url()}`)})
    await page.goto(process.env.TEST_URL || 'http://127.0.0.1:5173/',{waitUntil:'domcontentloaded',timeout:60000})
    await page.waitForSelector('.is-ready:not(.is-fallback)',{timeout:90000})
    await page.waitForTimeout(1800)
    const device = { name, samples: [] }
    const nav = page.locator('.floating-nav')
    const state = () => nav.getAttribute('data-scroll-state')
    await page.evaluate(() => {
      window.navTransitions=[]
      new MutationObserver(()=>window.navTransitions.push({state:document.querySelector('.floating-nav').dataset.scrollState,t:performance.now()})).observe(document.querySelector('.floating-nav'),{attributes:true,attributeFilter:['data-scroll-state']})
    })
    await page.evaluate(()=>scrollTo({top:240,behavior:'instant'}))
    await page.waitForTimeout(100)
    assert.equal(await state(),'scrolling')
    await page.waitForTimeout(450)
    await page.evaluate(()=>scrollBy({top:20,behavior:'instant'}))
    await page.waitForTimeout(550)
    assert.equal(await state(),'scrolling','Further scrolling resets the idle timer')
    await page.waitForTimeout(420)
    assert.equal(await state(),'idle')
    device.navTransitions=await page.evaluate(()=>window.navTransitions)
    // Opacity-hidden navigation remains keyboard reachable and reveals on focus.
    await page.evaluate(()=>scrollBy({top:20,behavior:'instant'}))
    await page.waitForTimeout(70)
    await nav.locator('button').first().focus()
    await page.waitForTimeout(450)
    assert.equal(await nav.evaluate(n=>getComputedStyle(n).opacity),'1')
    await page.evaluate(()=>document.activeElement.blur())
    for (const id of ['surface','reef','blue','twilight','abyss']) {
      await page.evaluate(id=>{document.getElementById(id).scrollIntoView({behavior:'instant'});if(id==='abyss')scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})},id)
      await page.waitForTimeout(1700)
      const stats=await page.locator('#sea').evaluate(c=>({...c.dataset}))
      assert.equal(Number(stats.cameraX),0)
      assert.equal(Number(stats.cameraZ),name==='mobile'?17:12)
      assert.equal(Number(stats.attachmentGap),0)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
      await page.screenshot({path:`artifacts/${prefix}-${name}-${id}.png`})
      device.samples.push({id,...stats})
    }
    let previousY=Number(device.samples.find(s=>s.id==='abyss').cameraY)
    for(const id of ['twilight','blue','reef','surface']){
      await page.evaluate(id=>document.getElementById(id).scrollIntoView({behavior:'instant'}),id)
      await page.waitForTimeout(1300)
      const y=Number(await page.locator('#sea').getAttribute('data-camera-y'))
      assert.ok(y>previousY,'Every reverse-scroll step ascends')
      previousY=y
    }
    await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
    await page.waitForFunction(()=>Math.abs(Number(document.querySelector('#sea').dataset.cameraY)-10)<.1,{},{timeout:15000})
    assert.ok(Math.abs(Number(await page.locator('#sea').getAttribute('data-camera-y'))-10)<.1)
    assert.equal(await page.locator('#sea').getAttribute('data-realm'),'island')
    assert.equal(await page.locator('#sea').getAttribute('data-palms'),'8')
    assert.ok(Number(await page.locator('#sea').getAttribute('data-reflection-frames'))>0)
    device.waterline=[]
    for(const y of [1,.25,-.25,-1,-4]){
      await page.evaluate(y=>scrollTo({top:(10-y)/30*document.getElementById('reef').offsetTop,behavior:'instant'}),y)
      await page.waitForFunction(y=>Math.abs(Number(document.querySelector('#sea').dataset.cameraY)-y)<.12,y,{timeout:15000})
      const sample=await page.locator('#sea').evaluate(c=>({...c.dataset}))
      assert.ok(Math.abs(Number(sample.cameraY)-y)<.12)
      device.waterline.push({targetY:y,...sample})
      await page.screenshot({path:`artifacts/${prefix}-${name}-waterline-${y}.png`})
    }
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.waitForTimeout(250)
    const before=await page.locator('#sea').getAttribute('data-ocean-time')
    await page.waitForTimeout(250)
    assert.equal(await page.locator('#sea').getAttribute('data-ocean-time'),before)
    assert.equal(await nav.evaluate(n=>getComputedStyle(n).transitionDuration),'0s')
    device.reducedMotion=true
    const style=await page.addStyleTag({content:'.site-header,.depth-rail,main,.instrument-bar,.ocean-grade,.film-grain{visibility:hidden!important}'})
    await page.emulateMedia({reducedMotion:'no-preference'})
    for(const id of ['surface','reef','blue','twilight','abyss']){
      await page.evaluate(id=>{document.getElementById(id).scrollIntoView({behavior:'instant'});if(id==='abyss')scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})},id)
      await page.waitForTimeout(1500)
      await page.screenshot({path:`artifacts/${prefix}-world-${name}-${id}.png`})
    }
    await style.evaluate(s=>s.remove())
    report.devices.push(device)
    await page.close()
  }
  assert.deepEqual(report.errors,[])
  assert.deepEqual(report.failedRequests,[])
  console.log('PASS: desktop/mobile depth views, idle timer reset, keyboard reveal, Y-only descent/ascent, grounding, reduced motion, requests and console.')
} finally {
  await writeFile(`artifacts/${prefix}-verification.json`,JSON.stringify(report,null,2))
  await browser.close()
}
