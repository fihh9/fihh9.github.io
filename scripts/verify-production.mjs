import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await chromium.launch({channel:'msedge',headless:true})
const prefix=process.env.ARTIFACT_PREFIX||'production'
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1.5})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  // Controlled slow-frame stimulus, not a claim about native device performance.
  await page.addInitScript(()=>{
    const original=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=callback=>original(()=>setTimeout(()=>callback(performance.now()),65))
  })
  await page.goto(process.env.TEST_URL||'http://127.0.0.1:4173')
  await page.waitForSelector('.is-ready:not(.is-fallback)',{timeout:90000})
  const initial=await page.locator('canvas').evaluate(c=>c.width)
  await page.waitForFunction(initial=>document.querySelector('canvas').width<initial,initial,{timeout:60000})
  const adapted=await page.locator('canvas').evaluate(c=>c.width)
  assert.ok(adapted<initial,'Production adaptive quality actually runs without DEV diagnostics')
  await page.evaluate(()=>scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}))
  await page.waitForTimeout(1300)
  assert.ok(await page.locator('#contact-title').isVisible())
  await page.getByRole('button',{name:'PAUSE OCEAN',exact:true}).click()
  assert.ok(await page.getByRole('button',{name:'RESUME OCEAN',exact:true}).isVisible())
  await page.screenshot({path:`artifacts/${prefix}-abyss.png`})
  assert.deepEqual(errors,[])
  const result={passed:true,initialCanvasWidth:initial,adaptedCanvasWidth:adapted,productionQualityReduction:true,errors,note:'Frame scheduling was deliberately slowed to trigger the production quality policy.'}
  await writeFile(`artifacts/${prefix}-verification.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2))
}finally{await browser.close()}
