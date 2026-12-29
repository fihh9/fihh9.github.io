import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await chromium.launch({channel:'msedge',headless:true})
const page=await browser.newPage({viewport:{width:1440,height:1000}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
try{
  await page.route('**/island-inspector',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><body style="margin:0"><canvas id="sea" style="width:100vw;height:100vh"></canvas></body></html>'}))
  await page.goto(`${process.env.TEST_URL||'http://127.0.0.1:5175'}/island-inspector`)
  await page.evaluate(async()=>{const {createOceanScene}=await import('/src/ocean.ts');window.world=createOceanScene(document.querySelector('canvas'));window.world.update(0,0)})
  await page.waitForTimeout(2500)
  await page.waitForFunction(()=>{let ready=true;window.world.scene.traverse(o=>{for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[])for(const v of Object.values(m))if(v?.isTexture&&!v.isRenderTargetTexture)ready&&=!!v.image&&v.image.width>0&&v.image.complete!==false});return ready},{},{timeout:60000})
  const opticalRouting=await page.evaluate(()=>{
    const w=window.world;w.setMotion(false);w.update(0,0)
    const gl=w.renderer.getContext(),width=gl.drawingBufferWidth,height=gl.drawingBufferHeight,length=width*height*4
    const before=new Uint8Array(length),after=new Uint8Array(length)
    w.renderer.shadowMap.needsUpdate=false
    w.camera.layers.enable(1);w.renderer.info.reset();w.renderer.render(w.scene,w.camera)
    const redundantTriangles=w.renderer.info.render.triangles;gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,before)
    w.camera.layers.disable(1);w.renderer.info.reset();w.renderer.render(w.scene,w.camera)
    const routedTriangles=w.renderer.info.render.triangles;gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,after)
    let changedChannels=0,maxChannelDelta=0
    for(let i=0;i<length;i++){const delta=Math.abs(before[i]-after[i]);if(delta)changedChannels++;maxChannelDelta=Math.max(maxChannelDelta,delta)}
    return{redundantTriangles,routedTriangles,changedChannels,maxChannelDelta}
  })
  assert.ok(opticalRouting.routedTriangles<opticalRouting.redundantTriangles)
  assert.equal(opticalRouting.maxChannelDelta,0,'Optical routing must preserve every above-water output pixel')
  await page.evaluate(()=>{window.world.setMotion(false);window.world.update(0,27/130)})
  for(const mode of ['all','without-distant-islands','without-water','without-rays']){
    await page.evaluate(mode=>{
      const w=window.world
      w.scene.traverse(o=>{
        if(o.name.startsWith('Archipelago /'))o.visible=mode!=='without-distant-islands'
        if(o.name==='Ocean / actual Y=0 waterline')o.visible=mode!=='without-water'
        if(o.isInstancedMesh&&o.count===9&&o.geometry.type==='PlaneGeometry'&&o.material.blending===2)o.visible=mode!=='without-rays'
      })
      w.renderer.render(w.scene,w.camera)
    },mode)
    await page.screenshot({path:`artifacts/world-layer-${mode}.jpg`,type:'jpeg',quality:94})
  }
  await page.evaluate(()=>{window.world.scene.traverse(o=>{if(o.name.startsWith('Archipelago /')||o.name==='Ocean / actual Y=0 waterline'||(o.isInstancedMesh&&o.count===9&&o.geometry.type==='PlaneGeometry'&&o.material.blending===2))o.visible=true})})
  // Geometry review only: hide the planar water, whose reflection is tied to the
  // production camera, while examining the same island from alternate angles.
  for(const [name,position] of [['east',[38,13,2]],['west',[-12,11,-8]]]){
    await page.evaluate(position=>{const w=window.world;w.setMotion(false);w.scene.getObjectByName('Ocean / actual Y=0 waterline').visible=false;w.camera.position.set(...position);w.camera.lookAt(14,5,-32);w.camera.updateMatrixWorld();w.renderer.render(w.scene,w.camera)},position)
    await page.screenshot({path:`artifacts/island-geometry-${name}.png`})
  }
  await page.evaluate(()=>{const w=window.world;w.scene.getObjectByName('Ocean / actual Y=0 waterline').visible=true;w.setMotion(true);w.update(0,54/130)})
  await page.waitForTimeout(1700)
  const before=await page.locator('canvas').evaluate(c=>({...c.dataset}))
  await page.waitForTimeout(2200)
  const after=await page.locator('canvas').evaluate(c=>({...c.dataset}))
  const a=before.whalePosition.split(',').map(Number),b=after.whalePosition.split(',').map(Number),heading=after.whaleHeading.split(',').map(Number)
  const delta=b.map((v,i)=>v-a[i]),distance=Math.hypot(...delta),headingDot=delta.reduce((n,v,i)=>n+v*heading[i],0)/distance
  assert.ok(distance>1);assert.ok(headingDot>.95);assert.notEqual(before.whaleFluke,after.whaleFluke)
  const finite=await page.evaluate(()=>{let finite=true;window.world.scene.traverse(o=>{if(o.isInstancedMesh)finite&&=Array.from(o.instanceMatrix.array).every(Number.isFinite)});return finite})
  assert.ok(finite)
  await page.evaluate(()=>window.world.dispose())
  assert.deepEqual(errors,[])
  const result={whaleTravel:distance,headingDot,flukeArticulates:true,finiteInstances:finite,opticalRouting,errors,notes:'Alternate angles inspect actual production geometry; water hidden for those two captures, not reflection validation. Optical routing compares identical frozen frames with and without redundant submerged draws.'}
  await writeFile('artifacts/island-inspection.json',JSON.stringify(result,null,2));console.log(result)
}finally{await browser.close()}
