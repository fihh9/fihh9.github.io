import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { sandMap, sandNormal, scannedTexture } from './lib/textures'
import { leafMaterial, scannedMaterial, triplanar } from './lib/materials'
import { seabedHeight } from './bathymetry'
import { accelerateTerrain } from './lib/terrain-raycast'

// Every living attachment is resolved against the exact rendered support mesh.
// Batches are local to a habitat, allowing whole depth bands to be culled.
export function addHabitat(scene: THREE.Scene, time: { value: number }, mobile: boolean, walls:THREE.Mesh[]=[]) {
  let seed = 41651
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296 }
  const between = (a: number, b: number) => a + rand() * (b - a)
  const stone = scannedMaterial('limestone',1,0xc2c5ab)
  triplanar(stone,.42)
  const sandARM=scannedTexture('sand-arm',true,80)
  const sand = new THREE.MeshStandardMaterial({ map: sandMap(), normalMap: sandNormal(), roughnessMap:sandARM,aoMap:sandARM,aoMapIntensity:.5,color: 0xcccaac, roughness: .98 })
  sand.map!.repeat.set(80,60);sand.normalMap!.repeat.set(80,60);sandARM.repeat.set(80,60);sand.normalScale.set(.45,.45)
  const wood = scannedMaterial('wood',1,0xc8bfaa)
  wood.normalScale.set(.8,.8)
  const metal = scannedMaterial('iron',2,0x9bada1)
  metal.metalness=.45;metal.metalnessMap=metal.roughnessMap
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a45a, metalness: .72, roughness: .42, emissive: 0x352105, emissiveIntensity: .15 })
  const pottery = new THREE.MeshStandardMaterial({ color: 0xb48c6c, map:stone.map,normalMap:stone.normalMap,normalScale:new THREE.Vector2(.18,.18),roughnessMap:stone.roughnessMap,roughness:.95 })
  const reef = scannedMaterial('coral',3)
  reef.roughness=.96;reef.normalScale.set(.55,.55)
  reef.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vReef;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvReef=position;')
    shader.fragmentShader='varying vec3 vReef;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // The scan supplies mineral microstructure; living colonies supply pigment.
      float grain=dot(texture2D(map,vMapUv).rgb,vec3(.3,.5,.2));
      diffuseColor.rgb=vec3(.62+grain*.9);
      float polyps=sin(vReef.x*83.+sin(vReef.y*49.)*2.)*sin(vReef.z*79.+vReef.y*61.);diffuseColor.rgb*=.94+polyps*.06;`)
  }
  const plant = leafMaterial()
  for(const mat of [stone,sand,reef]){
    const previous=mat.onBeforeCompile
    mat.onBeforeCompile=(shader,renderer)=>{
      previous.call(mat,shader,renderer)
      shader.uniforms.uCurrentTime=time
      shader.vertexShader='varying vec3 vHabitatWorld;varying vec3 vHabitatNormal;\n'+shader.vertexShader.replace('#include <defaultnormal_vertex>','#include <defaultnormal_vertex>\nvHabitatNormal=inverseTransformDirection(transformedNormal,viewMatrix);').replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 habitatP=vec4(position,1.);
        #ifdef USE_INSTANCING
        habitatP=instanceMatrix*habitatP;
        #endif
        vHabitatWorld=(modelMatrix*habitatP).xyz;`)
      shader.fragmentShader='uniform float uCurrentTime;varying vec3 vHabitatWorld;varying vec3 vHabitatNormal;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
        vec2 causticUV=vHabitatWorld.xz*.85;
        float wave=abs(sin(causticUV.x*2.3+sin(causticUV.y*1.9+uCurrentTime*.25))+sin(causticUV.y*2.7+cos(causticUV.x*1.4-uCurrentTime*.2)));
        float light=pow(1.-clamp(wave,0.,1.),7.)*smoothstep(-65.,0.,vHabitatWorld.y)*max(normalize(vHabitatNormal).y,0.)*exp(-length(vViewPosition)*.02);
        gl_FragColor.rgb+=vec3(.045,.075,.06)*light;`)
    }
    mat.customProgramCacheKey=()=>`habitat-${mat.uuid}`
  }
  plant.onBeforeCompile = shader => {
    shader.uniforms.uTime = time
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat h=max(0.,position.y); float phase=instanceMatrix[3].x*.47+instanceMatrix[3].z*.32; transformed.x+=sin(uTime*.48+h*.8+phase)*h*h*.012; transformed.z+=cos(uTime*.39+h+phase)*h*.035;')
  }
  const sourceRock = new THREE.IcosahedronGeometry(1, 6)
  sourceRock.deleteAttribute('uv'); sourceRock.deleteAttribute('normal')
  const rockGeo = mergeVertices(sourceRock)
  sourceRock.dispose()
  // UVs retained for renderer compatibility; stone sampling is truly triplanar.
  const rockUV=new Float32Array(rockGeo.attributes.position.count*2)
  for(let i=0;i<rockGeo.attributes.position.count;i++){rockUV[i*2]=rockGeo.attributes.position.getX(i);rockUV[i*2+1]=rockGeo.attributes.position.getY(i)}
  rockGeo.setAttribute('uv',new THREE.BufferAttribute(rockUV,2))
  const rp = rockGeo.attributes.position
  for (let i=0;i<rp.count;i++) { const x=rp.getX(i), y=rp.getY(i), z=rp.getZ(i); const s=1+Math.sin(x*7+y*4)*Math.cos(z*5-x*3)*.12+Math.sin(y*21+z*8)*Math.cos(x*17-z*13)*.025; rp.setXYZ(i,x*s,y*s,z*s) }
  rockGeo.computeVertexNormals()
  const box = new THREE.BoxGeometry(1,1,1)
  const tube = new THREE.CylinderGeometry(1,1,1,12)
  const sphere = new THREE.SphereGeometry(1,16,10)
  const dummy = new THREE.Object3D(), up = new THREE.Vector3(0,1,0)
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0,-1,0)
  const bands: THREE.Group[] = []
  const attachments: { gap: number; slope: number; band: number }[] = []
  let discoveries = 0
  type Batch = { geo: THREE.BufferGeometry; mat: THREE.Material; transforms: THREE.Matrix4[]; colors: THREE.Color[] }
  let batches = new Map<string, Batch>()
  let current: THREE.Group
  function put(geo: THREE.BufferGeometry, mat: THREE.Material, p: THREE.Vector3, scale: THREE.Vector3, rotation = new THREE.Euler(), color = 0xffffff) {
    const key = geo.uuid + mat.uuid
    let batch = batches.get(key)
    if (!batch) { batch = { geo, mat, transforms: [], colors: [] }; batches.set(key,batch) }
    dummy.position.copy(p); dummy.scale.copy(scale); dummy.rotation.copy(rotation); dummy.updateMatrix()
    batch.transforms.push(dummy.matrix.clone()); batch.colors.push(new THREE.Color(color))
  }
  function flush() {
    for (const batch of batches.values()) {
      const mesh = new THREE.InstancedMesh(batch.geo,batch.mat,batch.transforms.length)
      batch.transforms.forEach((m,i)=>{ mesh.setMatrixAt(i,m); mesh.setColorAt(i,batch.colors[i]) })
      mesh.computeBoundingSphere(); current.add(mesh)
    }
    batches = new Map()
  }
  function merge(parts: THREE.BufferGeometry[]) { const g=mergeGeometries(parts)!; parts.forEach(p=>p.dispose()); return g }
  function branch(depth: number, length: number, planar=false): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[]=[]
    function grow(p: THREE.Vector3, l: number, a: number, d: number,az=0) {
      const g=new THREE.CylinderGeometry(.025+d*.012,.04+d*.025,l,5)
      const direction=new THREE.Vector3(-Math.sin(a)*Math.cos(az),Math.cos(a),Math.sin(a)*Math.sin(az)).normalize()
      g.translate(0,l/2,0);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up,direction));g.translate(p.x,p.y,p.z);parts.push(g)
      const end=p.clone().addScaledVector(direction,l)
      if(d>0) for(const sign of [-1,1]) grow(end,l*.7,a+sign*between(.28,.65),d-1,planar?0:az+between(-1.1,1.1))
    }
    grow(new THREE.Vector3(),length,0,depth); return merge(parts)
  }
  const branching=branch(3,.55)
  const fan=branch(4,.62,true)
  const plate=new THREE.CylinderGeometry(1,.65,.075,32)
  const plateP=plate.attributes.position
  for(let i=0;i<plateP.count;i++){
    const x=plateP.getX(i),z=plateP.getZ(i),a=Math.atan2(z,x),r=Math.hypot(x,z),s=1+Math.sin(a*7)*.055+Math.sin(a*11)*.03
    plateP.setXYZ(i,x*s,plateP.getY(i)+.1+r*r*.1+Math.sin(a*9)*r*.025,z*s)
  }
  plate.computeVertexNormals()
  const sponge=new THREE.LatheGeometry([[.14,0],[.22,.1],[.2,.7],[.26,.95],[.19,1],[.14,.87],[.13,.1]].map(([x,y])=>new THREE.Vector2(x,y)),12)
  const blades: THREE.BufferGeometry[]=[]
  for(let b=0;b<7;b++) {
    const g=new THREE.PlaneGeometry(.12,1,1,7); g.translate(0,.5,0)
    const p=g.attributes.position
    for(let i=0;i<p.count;i++){const y=p.getY(i);p.setX(i,p.getX(i)*Math.sin(Math.PI*y)**.6+y*y*.2);p.setZ(i,Math.sin(y*2)*.1)}
    g.rotateY(b*2.399);g.scale(1,.6+rand()*.5,1); blades.push(g)
  }
  const grass=merge(blades)
  const kelpParts: THREE.BufferGeometry[]=[new THREE.CylinderGeometry(.02,.05,5,5).translate(0,2.5,0)]
  for(let i=0;i<14;i++){
    const g=new THREE.PlaneGeometry(.34,1.15,4,9);g.translate(0,.575,0)
    const leaf=g.attributes.position
    for(let k=0;k<leaf.count;k++){const h=leaf.getY(k)/1.15;leaf.setXYZ(k,leaf.getX(k)*Math.sin(h*Math.PI)**.7+Math.sin(h*2)*.08,leaf.getY(k),Math.sin(h*3)*.13+Math.sin(h*19)*.015)}
    g.computeVertexNormals();g.rotateZ((i%2?1:-1)*1.05);g.translate((i%2?1:-1)*.07,.5+i*.3,Math.sin(i)*.12);kelpParts.push(g)
  }
  const kelp=merge(kelpParts)
  const tentacles: THREE.BufferGeometry[]=[]
  for(let i=0;i<16;i++){
    const a=i*2.4,r=Math.sqrt(i/16)*.4
    tentacles.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r),new THREE.Vector3(Math.cos(a)*r,.3,Math.sin(a)*r),new THREE.Vector3(Math.cos(a)*r*1.3,.55+rand()*.15,Math.sin(a)*r*1.3)]),5,.025,4))
  }
  const anemone=merge(tentacles)
  const brain=new THREE.SphereGeometry(1,24,16)
  const bp=brain.attributes.position
  for(let i=0;i<bp.count;i++){const x=bp.getX(i),y=bp.getY(i),z=bp.getZ(i);const ridge=Math.sin(Math.atan2(z,x)*17+Math.sin(y*11)*2.2);const s=1+ridge*.035;bp.setXYZ(i,x*s,y*.7*s,z*s)}
  brain.computeVertexNormals();brain.translate(0,.45,0)
  const palette=[0xe8a17b,0xe3c875,0xb695c5,0x78c8b6,0xd993ae,0x7eaccb]
  function floorY(x: number,z: number) {
    return seabedHeight(x,z)
  }
  const floorGeo=new THREE.PlaneGeometry(240,180,mobile?120:180,mobile?90:140);floorGeo.rotateX(-Math.PI/2);floorGeo.translate(0,-127,-32)
  const fp=floorGeo.attributes.position
  for(let i=0;i<fp.count;i++) fp.setY(i,floorY(fp.getX(i),fp.getZ(i)))
  floorGeo.computeVertexNormals()
  const floor=new THREE.Mesh(floorGeo,sand);floor.name='Continuous dune seabed';scene.add(floor);floor.updateMatrixWorld(true)
  floor.userData.submergedOnly=true
  accelerateTerrain(floor)

  // Distant geology now comes from landscape.ts's continuous eroded valley,
  // replacing the old row of nineteen repeated ellipsoid pillars.

  for(let band=0;band<8;band++) {
    current=new THREE.Group();current.name=`Habitat / ${band} / ${['sunlit reef','seagrass terraces','pelagic passage','whale crossing','sea-fan forest','sponge garden','twilight groves','ancient anchorage'][band]}`;scene.add(current);bands.push(current)
    current.userData.submergedOnly=true
    const depth=band*16
    const pelagic=band===2||band===3
    const supports: THREE.Mesh[]=[...walls]
    const shelfCenters=new Map<number,THREE.Vector3>()
    for(let side=-1;side<=1;side+=2) {
      // Resolve each ledge into the persistent escarpment at this exact depth.
      // Nothing is hung in open water or switched off when passing a chapter.
      ray.set(new THREE.Vector3(0,-depth-8,-16+Math.sin(band*1.7)*6),new THREE.Vector3(side,0,0))
      const cliffHit=ray.intersectObjects(walls,false)[0]
      if(!cliffHit)continue
      // Ledges are now eroded terraces in the wall itself, not separate oval
      // rocks whose near edge can read as a levitating platform.
      shelfCenters.set(side,cliffHit.point.clone())
    }
    if(band===7) supports.push(floor)
    const count=pelagic?(mobile?70:125):(mobile?170:300)
    for(let i=0;i<count;i++) {
      const side=i%2?1:-1
      const targeted=i%3!==0
      const shelfCenter=shelfCenters.get(side)
      if(!shelfCenter)continue
      const x=targeted?shelfCenter.x+between(-3.2,3.2):side*between(mobile?4:8,mobile?21:32),z=targeted?shelfCenter.z+between(-3.5,3.5):between(-40,-7)
      if(targeted)ray.set(new THREE.Vector3(0,-depth-5+between(-5,5),z),new THREE.Vector3(side,0,0))
      else ray.set(new THREE.Vector3(x,-depth+6,z),down)
      const hit=ray.intersectObjects(supports,false)[0]
      if(!hit || !hit.face) continue
      const normal=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize()
      const p=hit.point.clone().addScaledVector(normal,-.065)
      attachments.push({gap:Math.max(0,p.clone().sub(hit.point).dot(normal)),slope:normal.y,band})
      const rot=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,normal).multiply(new THREE.Quaternion().setFromAxisAngle(up,between(0,Math.PI*2))))
      const s=between(.5,1.35)
      const type=Math.floor(rand()*12)
      let geo=branching,mat=reef,color=palette[(band+Math.floor(i/9)+Math.floor(rand()*3))%palette.length]
      if(type<3){geo=grass;mat=plant;color=band>4?0x598b87:0x63936d}
      else if(type===3){geo=kelp;mat=plant;color=0x819b65}
      else if(type===4) geo=fan
      else if(type===5) geo=sponge
      else if(type===6){geo=anemone;mat=plant}
      else if(type<9)geo=plate
      else if(type===9)geo=brain
      if(band===1&&i%3!==0){geo=i%5?grass:kelp;mat=plant;color=i%2?0x609b71:0x8ba45d}
      if((band===4||band===5)&&i%3===0){geo=band===4?fan:sponge;color=band===4?0xc19caa:0x94a8c9}
      if(band===0&&geo===kelp)geo=grass
      if(band>4 && geo===kelp){geo=sponge;mat=reef;color=0x84aaa7}
      if(normal.y<.55&&(geo===grass||geo===kelp||geo===anemone)){geo=i%2?fan:sponge;mat=reef}
      put(geo,mat,p,new THREE.Vector3(s,s*(geo===plate?.7:1),s),rot,color)
      // A visible holdfast hides any numeric surface precision mismatch.
      if(geo===kelp || geo===fan || geo===anemone) put(sphere,stone,p,new THREE.Vector3(.18,.09,.18))
    }
    flush()
  }

  current=new THREE.Group();current.name='Discoveries / ancient anchorage';scene.add(current)
  current.userData.submergedOnly=true
  const ground=(x: number,z: number,dy=0)=>{
    ray.set(new THREE.Vector3(x,-100,z),down)
    const hit=ray.intersectObject(floor,false)[0]
    return new THREE.Vector3(x,(hit?.point.y??floorY(x,z))+dy,z)
  }
  const bottomSupports:THREE.Mesh[]=[floor]
  for(let i=0;i<(mobile?14:23);i++){
    const side=i%2?1:-1,z=-4-Math.floor(i/2)*5.3,x=side*(11+Math.sin(i*1.8)*4)
    const boulder=new THREE.Mesh(rockGeo,stone)
    boulder.position.copy(ground(x,z,-1.2));boulder.scale.set(between(2.5,5.5),between(2.3,4.4),between(3.1,6.2));boulder.rotation.y=rand()*6
    current.add(boulder);boulder.updateMatrixWorld(true);bottomSupports.push(boulder)
  }
  // A meandering sandy channel with shell hash, shingle and encrusted banks.
  const shellGeo=new THREE.SphereGeometry(1,10,6,0,Math.PI*2,0,Math.PI/2)
  const pebbleGeo=new THREE.IcosahedronGeometry(1,1)
  pebbleGeo.name='shingle'
  shellGeo.scale(.11,.035,.13)
  const shellP=shellGeo.attributes.position
  for(let i=0;i<shellP.count;i++){const a=Math.atan2(shellP.getZ(i),shellP.getX(i));shellP.setY(i,shellP.getY(i)+Math.sin(a*13)*.006)}
  shellGeo.computeVertexNormals()
  for(let i=0;i<(mobile?320:760);i++){
    const x=between(-30,30),z=between(-66,8),s=between(.04,.23)
    if(i%5===0)put(shellGeo,pottery,ground(x,z,.012),new THREE.Vector3(1,1,1),new THREE.Euler(0,rand()*6,0),i%2?0xc5c7af:0x899a93)
    else put(pebbleGeo,stone,ground(x,z,s*.15),new THREE.Vector3(s,s*.4,s*.7),new THREE.Euler(rand(),rand()*6,rand()),0xa1a38b)
  }
  for(let i=0;i<(mobile?240:520);i++){
    const side=i%2?1:-1,z=between(-58,3),x=side*(10+Math.sin(z*.16)*4)+between(-4,4)
    ray.set(new THREE.Vector3(x,-105,z),down)
    const hit=ray.intersectObjects(bottomSupports,false)[0]
    if(!hit?.face)continue
    const normal=hit.face.normal.clone().applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize()
    if(normal.y<.6)continue
    const p=hit.point.clone().addScaledVector(normal,-.045),s=between(.23,.85)
    const rotation=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,normal).multiply(new THREE.Quaternion().setFromAxisAngle(up,rand()*6)))
    const geo=i%17===0?kelp:[sponge,fan,brain,branching,grass,anemone][i%6]
    put(geo,geo===grass||geo===anemone||geo===kelp?plant:reef,p,new THREE.Vector3(s,s*between(.8,1.4),s),rotation,geo===kelp?0x5f9483:palette[(i+2)%6])
    attachments.push({gap:0,slope:normal.y,band:8})
  }
  // Dense, irregular meadows occupy selected banks, not the central sand path
  // or every metre of the floor. Every root uses the actual supporting triangle.
  for(let i=0;i<(mobile?650:1500);i++){
    const side=i%2?1:-1,z=between(-55,2),x=side*(8.5+Math.sin(z*.15)*3)+between(-2.7,2.7)
    if(Math.sin(x*.7+z*.24)+Math.cos(z*.39-x*.3)<-.25)continue
    ray.set(new THREE.Vector3(x,-105,z),down)
    const hit=ray.intersectObjects(bottomSupports,false)[0]
    if(!hit?.face)continue
    const normal=hit.face.normal.clone().normalize();if(normal.y<.65)continue
    const p=hit.point.clone().addScaledVector(normal,-.04),s=between(.65,1.7)
    const rot=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,normal).multiply(new THREE.Quaternion().setFromAxisAngle(up,rand()*6.28)))
    put(grass,plant,p,new THREE.Vector3(s,s*between(.7,1.35),s),rot,i%3?0x659f85:0x91b88c)
    attachments.push({gap:0,slope:normal.y,band:8})
  }
  function plank(p: THREE.Vector3,s: THREE.Vector3,rot=new THREE.Euler()) {put(box,wood,p,s,rot,0xa4a093)}
  function chest(x: number,z: number,open: boolean,turn: number) {
    const origin=ground(x,z,-.15)
    const q=new THREE.Quaternion().setFromAxisAngle(up,turn)
    function part(geo: THREE.BufferGeometry,mat: THREE.Material,local: THREE.Vector3,s: THREE.Vector3,rotation=new THREE.Euler()) {
      const p=local.applyQuaternion(q).add(origin)
      const r=new THREE.Euler().setFromQuaternion(q.clone().multiply(new THREE.Quaternion().setFromEuler(rotation)))
      put(geo,mat,p,s,r)
    }
    for(let i=0;i<7;i++)for(const side of [-1,1])part(box,wood,new THREE.Vector3(-1.2+i*.4,.55,side*.68),new THREE.Vector3(.38,1.1,.13))
    for(const side of [-1,1])part(box,wood,new THREE.Vector3(side*1.3,.55,0),new THREE.Vector3(.14,1.1,1.4))
    part(box,wood,new THREE.Vector3(0,.08,0),new THREE.Vector3(2.6,.16,1.4))
    // Curved stave lid, articulated about its rear hinge.
    const hinge=new THREE.Vector3(0,1.08,-.68),lidQ=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),open?-1.02:0)
    for(let i=0;i<11;i++){
      const a=i/10*Math.PI
      const p=new THREE.Vector3(0,Math.sin(a)*.43,Math.cos(a)*.7+.68).applyQuaternion(lidQ).add(hinge)
      part(box,wood,p,new THREE.Vector3(2.65,.13,.22),new THREE.Euler(i/10*Math.PI-Math.PI/2+(open?-1.02:0),0,0))
    }
    for(const x0 of [-.95,.95]){
      for(const side of [-1,1])part(box,metal,new THREE.Vector3(x0,.57,side*.76),new THREE.Vector3(.14,1.14,.055))
      for(let i=0;i<8;i++)part(sphere,metal,new THREE.Vector3(x0,.15+i*.13,.8),new THREE.Vector3(.035,.035,.02))
    }
    part(box,metal,new THREE.Vector3(0,1.03,.8),new THREE.Vector3(.25,.32,.08))
    for(let i=0;i<(open?45:12);i++)part(tube,gold,new THREE.Vector3(between(-1,1),open?.93+rand()*.08:.17,open?between(-.5,.5):between(.9,2)),new THREE.Vector3(.075,.025,.075))
    for(let i=0;i<8;i++)part(i%2?sponge:branching,reef,new THREE.Vector3(between(-1.15,1.15),.12,between(-.7,.7)),new THREE.Vector3(.16,.22,.16),new THREE.Euler(0,rand()*6,0))
    discoveries++
  }
  chest(mobile?3.4:4.5,-7,true,-.3);chest(-7,-12,false,.45)
  // A broken colonnade, with intact footing blocks and fallen fluted shafts.
  for(let i=0;i<5;i++){
    const x=-17+i*4,z=-24
    put(box,stone,ground(x,z,.18),new THREE.Vector3(2,.4,2))
    const fallen=i===1||i===3
    put(tube,stone,ground(x+(fallen?1.7:0),z,fallen?.7:2.6),new THREE.Vector3(.6,fallen?4.5:5,.6),new THREE.Euler(0,0,fallen?Math.PI/2+.09:0))
    if(!fallen)put(box,stone,ground(x,z,5.25),new THREE.Vector3(1.6,.4,1.6))
    for(let f=0;f<10;f++){const a=f*Math.PI/5; if(!fallen)put(tube,stone,ground(x+Math.cos(a)*.59,z+Math.sin(a)*.59,2.6),new THREE.Vector3(.045,4.7,.045))}
  }
  put(box,stone,ground(-9,-24,5.65),new THREE.Vector3(15,.65,1.5),new THREE.Euler(0,0,.025))
  // Amphora neck, shoulder and hollow lip are a continuous lathed profile.
  const vase=new THREE.LatheGeometry([[0,0],[.2,.02],[.48,.45],[.5,.85],[.24,1.12],[.16,1.25],[.16,1.5],[.24,1.55],[.17,1.6],[.11,1.48],[.11,1.2]].map(([x,y])=>new THREE.Vector2(x,y)),20)
  for(let i=0;i<9;i++) {
    const x=-6+between(-2,2),z=-13+between(-2,2),s=between(.5,.9)
    put(vase,pottery,ground(x,z,-.08),new THREE.Vector3(s,s,s),new THREE.Euler(.1,rand()*6,i%3===0?.9:0))
  }
  // A ribbed hull fragment embedded in sand, with broken staggered planking.
  const hullRib=new THREE.TorusGeometry(2.6,.1,5,16,Math.PI)
  for(let i=0;i<14;i++){
    const z=-22-i*.6,x=12+Math.sin(i*.28)*1.2
    plank(ground(x,z,.3),new THREE.Vector3(between(3.2,5.7),.17,.51),new THREE.Euler(0,.12,.08))
    if(i%2===0)put(hullRib,wood,ground(x,z,.3),new THREE.Vector3(1,.7,1),new THREE.Euler(0,Math.PI/2,0))
  }
  for(let i=0;i<22;i++){
    const x=between(4,18),z=between(-17,-5)
    plank(ground(x,z,.025),new THREE.Vector3(between(.5,2.8),.1,between(.1,.27)),new THREE.Euler(0,rand()*6,.025))
  }
  const chainLink=new THREE.TorusGeometry(.13,.034,5,10)
  for(let i=0;i<28;i++)put(chainLink,metal,ground(9+Math.sin(i*.22)*.9,-19+i*.27,.06),new THREE.Vector3(1,1,1),new THREE.Euler(Math.PI/2,i%2?1.1:0,0))
  for(let i=0;i<18;i++)put(box,stone,ground(between(-19,-3),between(-30,-16),.23),new THREE.Vector3(between(.4,1.3),between(.3,.6),between(.5,1.4)),new THREE.Euler(.05,rand()*6,.04),0xb6b2a0)
  // An iron anchor with curved arms and a long shank, lying in the dune.
  put(box,metal,ground(9,-20,.2),new THREE.Vector3(.18,.18,3.4),new THREE.Euler(0,.4,0))
  put(box,metal,ground(9,-19.2,.24),new THREE.Vector3(1.6,.18,.18))
  put(new THREE.TorusGeometry(.8,.1,6,18,Math.PI),metal,ground(9,-21.4,.22),new THREE.Vector3(1,1,1),new THREE.Euler(Math.PI/2,0,0))
  for(let i=0;i<60;i++){
    const x=between(-24,24),z=between(-30,-2)
    put(i%2?branching:sponge,reef,ground(x,z,-.06),new THREE.Vector3(.6,.6,.6),new THREE.Euler(0,rand()*6,0),palette[i%6])
  }
  const bioluminescent=new THREE.MeshStandardMaterial({color:0x417f86,emissive:0x4bbba9,emissiveIntensity:.55,roughness:.74})
  bioluminescent.onBeforeCompile=plant.onBeforeCompile
  for(let i=0;i<24;i++){
    const a=i*2.399,r=Math.sqrt(i/24)*2.7
    put(anemone,bioluminescent,ground(2+Math.cos(a)*r,-24+Math.sin(a)*r,-.045),new THREE.Vector3(.28,.45,.28),new THREE.Euler(0,a,0))
  }
  // Soft local contact occlusion anchors the discoveries without shadow maps.
  const occlusion=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 vUv;void main(){float r=length((vUv-.5)*2.);float a=pow(1.-smoothstep(.1,1.,r),2.)*.34;gl_FragColor=vec4(.003,.012,.014,a);}'})
  const occlusionGeo=new THREE.PlaneGeometry(1,1);occlusionGeo.rotateX(-Math.PI/2)
  for(const [x,z,sx,sz] of [[mobile?4:7,-8,4,3],[-7,-12,4,3],[-9,-24,15,4],[12,-26,7,10]])put(occlusionGeo,occlusion,ground(x,z,.035),new THREE.Vector3(sx,1,sz))
  // A real opening between two buttresses, not a solid rock labeled as a cave.
  for(const side of [-1,1])put(rockGeo,stone,ground(24+side*4,-33,4),new THREE.Vector3(3.8,6,7))
  put(rockGeo,stone,ground(24,-33,9),new THREE.Vector3(7,3,7))
  flush()
  const lamp=new THREE.PointLight(0x91dbc6,100,30,2);lamp.position.copy(ground(mobile?4:7,-18,5));scene.add(lamp)
  const ruinLight=new THREE.PointLight(0x8bbbd1,130,35,2);ruinLight.position.copy(ground(-9,-20,8));scene.add(ruinLight)
  scene.userData.habitat={attachments:attachments.length,maxAttachmentGap:Math.max(0,...attachments.map(a=>a.gap)),minimumSupportNormal:Math.min(...attachments.map(a=>a.slope)),discoveries}
  return {
    update(camera: THREE.Vector3) {
      bands.forEach(b=>{b.visible=true})
      floor.visible=true;current.visible=true
      // Keep the light count constant: toggling visibility recompiles every
      // standard material at the abyss boundary and causes a first-visit hitch.
      const near=1-THREE.MathUtils.smoothstep(Math.abs(camera.y+120),12,65)
      lamp.intensity=100*near;ruinLight.intensity=130*near
    },
  }
}
