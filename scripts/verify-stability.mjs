import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' })
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.TEST_URL||'http://127.0.0.1:5173')
  await page.waitForSelector('.is-ready:not(.is-fallback)',{timeout:90000})
  const trip = async () => {
    for (const id of ['surface','reef','blue','twilight','abyss','surface']) {
      await page.evaluate(id => scrollTo({ top: id === 'abyss' ? document.documentElement.scrollHeight : document.getElementById(id).offsetTop, behavior: 'instant' }), id)
      await page.waitForTimeout(500)
    }
  }
  await trip()
  await trip()
  await trip()
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(()=>Number(document.querySelector('canvas').dataset.gpuGeometries)>0)
  const gpu = () => page.locator('canvas').evaluate(c => ({ geometries: +c.dataset.gpuGeometries, textures: +c.dataset.gpuTextures }))
  const before = await gpu()
  await trip()
  await trip()
  const after = await gpu()
  assert.ok(after.geometries <= before.geometries && after.textures <= before.textures, 'After shader/visibility warmup, repeated descents must not grow GPU assets')
  await page.getByRole('button', { name: 'PAUSE OCEAN', exact: true }).click()
  const supported = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    window.contextTest = gl.getExtension('WEBGL_lose_context')
    window.contextTest?.loseContext()
    return Boolean(window.contextTest)
  })
  assert.equal(supported, true)
  await page.waitForSelector('.is-fallback')
  await page.evaluate(() => window.contextTest.restoreContext())
  await page.waitForSelector('.is-ready:not(.is-fallback)',{timeout:90000})
  await page.waitForTimeout(300)
  const frames = await page.locator('canvas').getAttribute('data-render-frames')
  await page.waitForTimeout(300)
  assert.equal(await page.locator('canvas').getAttribute('data-render-frames'), frames, 'Context restoration respects visitor pause preference')
  await page.getByRole('button', { name: 'RESUME OCEAN', exact: true }).click()
  await page.waitForFunction(frames => +document.querySelector('canvas').dataset.renderFrames > +frames + 2, frames)
  assert.deepEqual(errors, [])
  const result = { passed: true, gpuBefore: before, gpuAfter: after, contextLossAndRestoration: true, pausedPreferencePreserved: true, errors, note: 'Stable GPU counts across repeated navigation; not a full long-duration heap leak proof.' }
  await writeFile(`artifacts/${process.env.ARTIFACT_PREFIX||'stability'}.json`, JSON.stringify(result,null,2))
  console.log(JSON.stringify(result,null,2))
} finally { await browser.close() }
