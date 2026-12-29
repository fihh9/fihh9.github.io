import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await chromium.launch({channel:'msedge',headless:true})
const url=process.env.TEST_URL||'http://127.0.0.1:5175'
const report={errors:[],warnings:[],requests:[],viewports:[],animation:[]}
function watch(page){
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());if(m.type()==='warning'){report.warnings.push(m.text());console.log('Warning:',m.text())}})
  page.on('response',r=>{if(r.status()>=400)report.requests.push(`${r.status()} ${r.url()}`)})
}
try{
  for(const [name,width,height] of process.env.ANIMATION_ONLY?[]:[['desktop',1440,1000],['mobile',390,844]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1});watch(page)
    const start=Date.now()
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.waitForSelector('.is-ready:not(.is-fallback)',{timeout:180000})
    const readyMs=Date.now()-start
    console.log(`${name} ready after ${readyMs}ms`)
    await page.waitForFunction(()=>document.querySelector('#sea').dataset.animalSurfaceClearance!==undefined)
    const sample=()=>page.locator('#sea').evaluate(c=>({...c.dataset}))
    await page.addStyleTag({content:'.site-header,.depth-rail,main,.instrument-bar,.ocean-grade,.film-grain{visibility:hidden!important}'})
    const shots=[]
    for(const y of [10,2,.3,-.3,-2,-8,-17,-29,-42,-43,-44,-60,-80,-100,-120]){
      await page.evaluate(y=>{
        const ids=['surface','reef','blue','twilight','abyss'],stops=ids.map(id=>document.getElementById(id).offsetTop);stops.push(document.documentElement.scrollHeight-innerHeight)
        const depths=[-10,20,44,78,104,120],d=-y;let i=0;while(i<4&&d>depths[i+1])i++
        scrollTo({top:stops[i]+(stops[i+1]-stops[i])*(d-depths[i])/(depths[i+1]-depths[i]),behavior:'instant'})
      },y)
      await page.waitForFunction(y=>Math.abs(Number(document.querySelector('#sea').dataset.cameraY)-y)<.12,y,{timeout:30000})
      await page.screenshot({path:`artifacts/world-${name}-y${y}.jpg`,type:'jpeg',quality:92})
      const s=await sample();assert.equal(s.islandVisible,'true');assert.equal(+s.cameraX,0);assert.equal(+s.cameraZ,name==='desktop'?12:17)
      assert.ok(+s.animalSurfaceClearance>0,'Every conservative animal sphere remains below water')
      assert.ok(+s.animalSolidClearance>=0,'Every conservative animal sphere stays outside island')
      shots.push({target:y,...s})
    }
    assert.equal(new Set(shots.map(s=>s.foundationUuid)).size,1,'The same foundation stays alive at every depth')
    // Native scrolling on animation frames: inspect every emitted render sample
    // through the previous cutoff and the entire ascent, not only settled stops.
    const sweep=await page.evaluate(async()=>{
      const c=document.querySelector('#sea'),samples=[],max=document.documentElement.scrollHeight-innerHeight
      for(const dir of [-1,1]){
        const start=performance.now()
        await new Promise(resolve=>{function step(t){const p=Math.min(1,(t-start)/11000);scrollTo({top:(dir===-1?1-p:p)*max,behavior:'instant'});samples.push({...c.dataset});if(p<1)requestAnimationFrame(step);else resolve()}requestAnimationFrame(step)})
      }
      return samples
    })
    assert.ok(sweep.length>100)
    for(const s of sweep){assert.equal(s.islandVisible,'true');assert.equal(s.foundationUuid,shots[0].foundationUuid);assert.ok(+s.animalSurfaceClearance>0);assert.ok(+s.animalSolidClearance>=0)}
    report.viewports.push({name,readyMs,elapsedMs:Date.now()-start,shots,sweepSamples:sweep.length,minimumWaterClearance:Math.min(...sweep.map(s=>+s.animalSurfaceClearance)),minimumSolidClearance:Math.min(...sweep.map(s=>+s.animalSolidClearance))})
    await page.close()
  }
  // Stress the exact production marine updater over a much larger animation
  // phase interval. No random or surrogate movement model is used here.
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:{width:mobile?390:1440,height:mobile?844:1000}});watch(page)
    await page.route('**/world-validator',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}))
    await page.goto(`${url}/world-validator`)
    const result=await page.evaluate(async mobile=>{
      const {THREE,addCreatures,addIsland}=await import('/scripts/world-harness.ts')
      const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),island=addIsland(scene,{value:0},mobile),bounds=island.shape,creatures=addCreatures({scene,camera,bounds})
      let surface=Infinity,solid=Infinity,floor=Infinity,checked=0,finite=true,triangleChecks=0,triangleOverlaps=0
      const matrix=new THREE.Matrix4(),position=new THREE.Vector3(),scale=new THREE.Vector3(),q=new THREE.Quaternion(),sphere=new THREE.Sphere(),overlapExamples=[]
      for(let frame=0;frame<1800;frame++){
        camera.position.set(0,-(frame%120),12);creatures.update(frame*.25,1/30,0)
        surface=Math.min(surface,creatures.stats.minimumSurfaceClearance);solid=Math.min(solid,creatures.stats.minimumSolidClearance);floor=Math.min(floor,creatures.stats.minimumFloorClearance);checked+=creatures.stats.validatedAnimals
        if(frame%60===0)scene.traverse(o=>{if(o.isInstancedMesh)finite&&=Array.from(o.instanceMatrix.array).every(Number.isFinite)})
        if(frame%20===0)scene.getObjectByName('FIHH9 / living ecosystem').traverse(o=>{
          const r=o.userData.swimRadius;if(!r)return
          const check=()=>{sphere.center.copy(position);sphere.radius=r*Math.max(scale.x,scale.y,scale.z);triangleChecks++;if(island.terrain.geometry.boundsTree.intersectsSphere(sphere)){triangleOverlaps++;if(overlapExamples.length<5)overlapExamples.push({name:o.name,t:frame*.25,p:position.toArray(),radius:sphere.radius})}}
          if(o.isInstancedMesh)for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);matrix.decompose(position,q,scale);check()}
          else{position.copy(o.position);scale.setScalar(1);check()}
        })
      }
      creatures.dispose();return{mobile,phaseSeconds:449.75,frames:1800,checked,surface,solid,floor,finite,triangleChecks,triangleOverlaps,overlapExamples}
    },mobile)
    report.animation.push(result);console.log('Animation volume:',result)
    assert.ok(result.surface>0);assert.ok(result.solid>=0);assert.ok(result.floor>=0);assert.ok(result.finite)
    assert.equal(result.triangleOverlaps,0,'Independent BVH queries must not find animal-sphere overlap with rendered island triangles')
    await page.close()
  }
  assert.deepEqual(report.errors,[]);assert.deepEqual(report.requests,[])
  console.log('PASS: continuous native descent/ascent, persistent island mesh, transmitted water views, marine bounding volumes and finite animations.')
}finally{
  await writeFile('artifacts/world-continuity.json',JSON.stringify(report,null,2));await browser.close()
}
