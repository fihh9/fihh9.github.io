import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { leafMaterial, scannedMaterial, triplanar } from './lib/materials'
import { scannedTexture } from './lib/textures'
import { createBathymetry } from './bathymetry'
import { accelerateTerrain } from './lib/terrain-raycast'
export type { CoastShape } from './bathymetry'

/** A single indexed shoreline/foundation mesh rooted beneath the shared seabed. */
export function addIsland(scene:THREE.Scene,time:{value:number},mobile:boolean) {
  const root=new THREE.Group();root.name='Island / windswept cay and lagoon';scene.add(root)
  const shape=createBathymetry(mobile)
  const segments=mobile?192:288,beachRings=48,foundationRings=180,vertices:number[]=[],uvs:number[]=[],indices:number[]=[],vertexColors:number[]=[]
  const point=new THREE.Vector3(),color=new THREE.Color()
  for(let row=0;row<=beachRings+foundationRings;row++)for(let col=0;col<=segments;col++){
    const a=col/segments*Math.PI*2,r=Math.min(row/beachRings,1)*1.25
    const v=1+.075*Math.sin(a*3+.6)+.055*Math.sin(a*5-1)
    if(row<=beachRings){point.set(shape.x+Math.cos(a)*14*r/v,0,shape.z+Math.sin(a)*8*r/v);point.y=shape.height(point.x,point.z)}
    else shape.surfacePoint(-.55-(row-beachRings)/foundationRings*134,a,point)
    const {x,y,z}=point
    vertices.push(x,y,z);uvs.push((x-shape.x)/50,(z-shape.z)/50)
    const patch=Math.sin(x*.45+z*.21)*Math.sin(z*.5-x*.17)
    const green=THREE.MathUtils.smoothstep(y,1.05,2.2)*THREE.MathUtils.smoothstep(patch,-.5,.8)
    color.set(0xf6e6bc).lerp(new THREE.Color(0x7e9360),green*.65)
    if(y<.15)color.multiplyScalar(.84)
    if(row>beachRings)color.set(0xb9c2b0)
    vertexColors.push(color.r,color.g,color.b)
    if(row<beachRings+foundationRings&&col<segments){const i=row*(segments+1)+col;indices.push(i,i+1,i+segments+1,i+1,i+segments+2,i+segments+1)}
  }
  const terrainGeo=new THREE.BufferGeometry();terrainGeo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));terrainGeo.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(vertexColors,3));terrainGeo.setIndex(indices);terrainGeo.computeVertexNormals()
  terrainGeo.addGroup(0,beachRings*segments*6,0);terrainGeo.addGroup(beachRings*segments*6,foundationRings*segments*6,1)
  const sandARM=scannedTexture('sand-arm',true,33)
  const sand=new THREE.MeshStandardMaterial({map:scannedTexture('sand-diff',false,33),normalMap:scannedTexture('sand-nor_gl',true,33),normalScale:new THREE.Vector2(.35,.35),roughnessMap:sandARM,aoMap:sandARM,aoMapIntensity:.3,roughness:.98,vertexColors:true})
  sand.name='Island / photographic dune sand'
  const foundation=scannedMaterial('limestone',1,0xadb9ae);triplanar(foundation,.48)
  const rockCompile=foundation.onBeforeCompile
  foundation.onBeforeCompile=(shader,renderer)=>{
    rockCompile.call(foundation,shader,renderer);shader.uniforms.uCoastTime=time
    shader.fragmentShader='uniform float uCoastTime;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float algae=(sin(vRockWorld.x*.48+sin(vRockWorld.z*.41))*sin(vRockWorld.y*.39+vRockWorld.z*.21))*.5+.5;
      float depthGrowth=smoothstep(-40.,-3.,vRockWorld.y)*(1.-smoothstep(-1.,.2,vRockWorld.y));
      diffuseColor.rgb*=mix(vec3(.71,.84,.86),vec3(.53,.75,.51),algae*depthGrowth*.65);
      float strata=sin(vRockWorld.y*2.3+sin(vRockWorld.x*.27)*1.8+sin(vRockWorld.z*.35));
      diffuseColor.rgb*=.94+strata*.06;
      float shoal=pow(max(normalize(vRockNormal).y,0.),4.)*smoothstep(-18.,0.,vRockWorld.y);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.48,.45,.32),shoal*.65);`)
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
      vec2 cp=vRockWorld.xz+vRockWorld.y*vec2(.71,.43);
      float c=abs(sin(cp.x*2.8+sin(cp.y*2.2+uCoastTime*.6))+sin(cp.y*3.1+sin(cp.x*2.4+uCoastTime*.4)));
      gl_FragColor.rgb+=vec3(.035,.07,.06)*pow(1.-clamp(c,0.,1.),12.)*smoothstep(-23.,0.,vRockWorld.y);`)
  }
  foundation.customProgramCacheKey=()=> 'island-stratified-foundation-v2'
  const terrain=new THREE.Mesh(terrainGeo,[sand,foundation]);terrain.name='Island / continuous beach and submerged apron';terrain.receiveShadow=true;terrain.castShadow=true;root.add(terrain);terrain.updateMatrixWorld(true)
  terrain.userData.continuousFoundation=true;terrain.userData.bottomY=-134.55
  accelerateTerrain(terrain)
  const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0)
  let grounded=0,seed=9346,maxGap=0
  const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296}
  const ground=(x:number,z:number)=>{ray.set(new THREE.Vector3(x,35,z),down);const hit=ray.intersectObject(terrain,false)[0];return hit?.point.clone()??new THREE.Vector3(x,shape.height(x,z),z)}
  const object=new THREE.Object3D()
  function instances(geo:THREE.BufferGeometry,material:THREE.Material,parts:{p:THREE.Vector3;s:THREE.Vector3;r:THREE.Euler;color:number}[],name:string,shadow=false){
    const mesh=new THREE.InstancedMesh(geo,material,parts.length);mesh.name=name
    parts.forEach((part,i)=>{object.position.copy(part.p);object.scale.copy(part.s);object.rotation.copy(part.r);object.updateMatrix();mesh.setMatrixAt(i,object.matrix);mesh.setColorAt(i,new THREE.Color(part.color))})
    mesh.castShadow=shadow;mesh.receiveShadow=true;mesh.computeBoundingSphere();root.add(mesh);return mesh
  }
  const bark=scannedMaterial('palm',1,0xd9c7a7);bark.normalScale.set(.7,.7);bark.map!.repeat.set(1,4);bark.normalMap!.repeat.set(1,4);bark.roughnessMap!.repeat.set(1,4)
  const foliage=leafMaterial();foliage.color.set(0xffffff);foliage.roughness=.72
  foliage.onBeforeCompile=shader=>{
    shader.uniforms.uBreeze=time
    shader.vertexShader='uniform float uBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float windPhase=instanceMatrix[3].x*.7+instanceMatrix[3].z*.35;
      float w=clamp(position.x/5.,0.,1.);
      transformed.y+=sin(uBreeze*.65+windPhase+position.x*.6)*w*w*.18;
      transformed.z+=sin(uBreeze*.8+windPhase+position.x*.9)*w*.09;`)
  }
  // A pinnate frond: curved rachis, midribs and 52 individually tapered leaflets.
  const frondParts:THREE.BufferGeometry[]=[]
  const spine=(t:number)=>new THREE.Vector3(t*4.8,Math.sin(t*Math.PI)*.75-t*t*1.05,Math.sin(t*2.5)*.08)
  frondParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({length:12},(_,i)=>spine(i/11))),18,.018,4,false))
  for(let n=0;n<26;n++)for(const side of [-1,1]){
    const t=.075+n/29,base=spine(t),length=Math.sin(t*Math.PI)**.65*(.92+.16*Math.sin(n*3.7)),p:number[]=[],uv:number[]=[],idx:number[]=[]
    for(let row=0;row<=4;row++){
      const u=row/4,width=Math.sin(u*Math.PI)**.65*.075*(1-t*.38)
      const x=base.x+u*(.22+t*.4),y=base.y-.32*u*u+Math.sin(u*Math.PI)*.08,z=base.z+side*u*length
      for(let col=0;col<3;col++){p.push(x+(col-1)*width,y+(col===1?.026:0),z);uv.push(col/2,u)}
    }
    for(let row=0;row<4;row++)for(let col=0;col<2;col++){const a=row*3+col;idx.push(a,a+3,a+1,a+1,a+3,a+4)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();frondParts.push(g)
  }
  const frond=mergeGeometries(frondParts)!;frondParts.forEach(g=>g.dispose())
  const fronds:{p:THREE.Vector3;s:THREE.Vector3;r:THREE.Euler;color:number}[]=[],coconuts:typeof fronds=[]
  const trunkParts:THREE.BufferGeometry[]=[]
  const palms=[[-5,-1,11.2,-1.5,.3],[0,-2,13.1,1.2,.5],[5,-1.5,10.5,1.8,-.6],[7.5,1.7,8.5,.6,1.3],[-7,2,8.8,-1.6,.5],[2,2.7,10.1,-.5,1.4],[-1,-4,11.8,1,-.7],[8,-2.7,7.9,1.5,-.1]]
  for(const [dx,dz,height,leanX,leanZ] of palms){
    const base=ground(shape.x+dx,shape.z+dz);base.y-=.06;grounded++
    const curve=new THREE.CatmullRomCurve3([base,base.clone().add(new THREE.Vector3(leanX*.12,height*.3,leanZ*.1)),base.clone().add(new THREE.Vector3(leanX*.4,height*.68,leanZ*.4)),base.clone().add(new THREE.Vector3(leanX,height,leanZ))])
    const trunk=new THREE.TubeGeometry(curve,40,.22,12,false),tp=trunk.attributes.position
    for(let ring=0;ring<=40;ring++){
      const t=ring/40,center=curve.getPointAt(t),radius=(1-t*.48)*(1+.055*Math.sin(t*height*14))
      for(let j=0;j<=12;j++){const i=ring*13+j;const p=new THREE.Vector3().fromBufferAttribute(tp,i).sub(center).multiplyScalar(radius).add(center);tp.setXYZ(i,p.x,p.y,p.z)}
    }
    trunk.computeVertexNormals();trunkParts.push(trunk)
    const crown=curve.getPoint(1)
    for(let f=0;f<13;f++){
      const angle=f*2.399+dx,scale=.8+rand()*.3
      fronds.push({p:crown.clone().add(new THREE.Vector3(0,f<4?.16:0,0)),s:new THREE.Vector3(scale,scale,scale),r:new THREE.Euler(0,angle,(f<4?.3:-.06)-rand()*.18),color:[0x549133,0x679c3c,0x428039,0x8da94c][f%4]})
    }
    for(let c=0;c<4;c++){const a=c*2.4;const p=crown.clone().add(new THREE.Vector3(Math.cos(a)*.3,-.2+rand()*.12,Math.sin(a)*.3));coconuts.push({p,s:new THREE.Vector3(.17,.21,.17),r:new THREE.Euler(rand(),rand(),rand()),color:c%2?0x7b8b3b:0x887349})}
  }
  const trunks=new THREE.Mesh(mergeGeometries(trunkParts)!,bark);trunks.name='Palms / curved ringed photographic trunks';trunks.castShadow=true;trunks.receiveShadow=true;root.add(trunks);trunkParts.forEach(g=>g.dispose())
  instances(frond,foliage,fronds,'Palms / individual pinnate fronds',true)
  instances(new THREE.SphereGeometry(1,10,8),new THREE.MeshStandardMaterial({roughness:.94,color:0xffffff}),coconuts,'Palms / coconut clusters',true)

  const reefParts:THREE.BufferGeometry[]=[]
  for(let b=0;b<17;b++){
    const a=b*2.399,base=new THREE.Vector3(Math.cos(a)*.17,0,Math.sin(a)*.17),tip=new THREE.Vector3(Math.cos(a)*.48,.55+(b%4)*.12,Math.sin(a)*.48)
    const curve=new THREE.CatmullRomCurve3([base,base.clone().lerp(tip,.55).add(new THREE.Vector3(0,.2,0)),tip])
    reefParts.push(new THREE.TubeGeometry(curve,9,.039,7,false))
    for(const sign of [-1,1]){
      const start=curve.getPoint(.48),end=tip.clone().add(new THREE.Vector3(Math.cos(a+sign*.8)*.23,.1,Math.sin(a+sign*.8)*.23))
      reefParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([start,start.clone().lerp(end,.5).add(new THREE.Vector3(0,.12,0)),end]),6,.025,6,false))
      reefParts.push(new THREE.SphereGeometry(.03,6,4).translate(end.x,end.y,end.z))
    }
  }
  const reefGeo=mergeGeometries(reefParts)!;reefParts.forEach(g=>g.dispose())
  const reefColonies:typeof fronds=[],reefMounds:typeof fronds=[]
  const normalMatrix=new THREE.Matrix3().getNormalMatrix(terrain.matrixWorld),up=new THREE.Vector3(0,1,0)
  for(let i=0;i<(mobile?1000:1800);i++){
    const a=rand()*Math.PI*2,y=-1.8-Math.pow(rand(),1.8)*101,p=shape.surfacePoint(y,a,new THREE.Vector3()),c=shape.centerAt(y)
    if(Math.sin(a*4+y*.11)+Math.cos(a*7-y*.09)<-.5)continue
    const outward=new THREE.Vector3(p.x-c.x,.18,p.z-c.z).normalize()
    ray.set(p.clone().addScaledVector(outward,4),outward.clone().negate());ray.far=9
    const hit=ray.intersectObject(terrain,false)[0];ray.far=Infinity
    if(!hit?.face)continue
    const normal=hit.face.normal.clone().applyMatrix3(normalMatrix).normalize()
    const attach=hit.point.clone().addScaledVector(normal,-.045);grounded++;maxGap=Math.max(maxGap,attach.clone().sub(hit.point).dot(normal))
    const scale=.25+rand()*.92,growth=normal.clone().addScaledVector(up,i%3?.55:0).normalize()
    const rotation=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,growth).multiply(new THREE.Quaternion().setFromAxisAngle(up,rand()*6.28)))
    const part={p:attach,s:new THREE.Vector3(scale,scale*(i%3?1:.8),scale),r:rotation,color:[0xf2af91,0x92cbb8,0xcba2d9,0x72c0b1,0xe1cd85][i%5]}
    if(i%3)reefColonies.push(part);else reefMounds.push(part)
  }
  const reefMaterial=scannedMaterial('coral',1,0xffffff);reefMaterial.roughness=.9;reefMaterial.color.setRGB(1.5,1.5,1.5)
  instances(reefGeo,reefMaterial,reefColonies,'Lagoon / grounded reef-edge coral gardens').userData.submergedOnly=true
  const foliose:THREE.BufferGeometry[]=[]
  for(let layer=0;layer<4;layer++){
    const cap=new THREE.SphereGeometry(1,40,18,0,Math.PI*2,0,Math.PI*.62),p=cap.attributes.position,s=1-layer*.18
    for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x),r=1+.1*Math.sin(a*9)+.04*Math.sin(a*17);p.setXYZ(i,x*r*s,y*.16*s+layer*.13+.07*Math.sin(a*7)*(1-y),z*r*s)}
    cap.computeVertexNormals();foliose.push(cap)
  }
  const mound=mergeGeometries(foliose)!;foliose.forEach(g=>g.dispose());mound.translate(0,.04,0)
  instances(mound,reefMaterial,reefMounds,'Lagoon / reef-edge massive coral colonies').userData.submergedOnly=true

  const shrubParts:THREE.BufferGeometry[]=[]
  for(let l=0;l<7;l++){
    const g=new THREE.PlaneGeometry(.44,1.8,2,9);g.translate(0,.9,0);const p=g.attributes.position
    for(let i=0;i<p.count;i++){const t=p.getY(i)/1.8;p.setXYZ(i,p.getX(i)*Math.sin(t*Math.PI)**.65,p.getY(i)*.65,Math.sin(t*1.7)*.6)}
    g.rotateY(l*2.399);g.computeVertexNormals();shrubParts.push(g)
  }
  const shrub=mergeGeometries(shrubParts)!;shrubParts.forEach(g=>g.dispose())
  const shrubs:typeof fronds=[]
  for(let n=0;n<(mobile?95:175);n++){
    const x=shape.x+(rand()-.5)*24,z=shape.z+(rand()-.5)*13,r=shape.radius(x,z)
    if(r>.8||r<.19||shape.height(x,z)<.65)continue
    const p=ground(x,z);p.y-=.025;grounded++
    const s=.35+rand()*.65
    shrubs.push({p,s:new THREE.Vector3(s,s,s),r:new THREE.Euler(0,rand()*6.28,0),color:[0x5c863f,0x789449,0x8c9e58,0x437d4b][n%4]})
  }
  const shrubMat=leafMaterial();shrubMat.onBeforeCompile=shader=>{shader.uniforms.uBreeze=time;shader.vertexShader='uniform float uBreeze;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sin(uBreeze*.7+instanceMatrix[3].x+position.y*2.)*position.y*.045;')}
  instances(shrub,shrubMat,shrubs,'Beach / rooted pandanus and broadleaf cover',true)
  const flowers:typeof fronds=[]
  shrubs.forEach((s,i)=>{if(i%3)return;flowers.push({p:s.p.clone().add(new THREE.Vector3(.08,s.s.y*.9,.08)),s:new THREE.Vector3(.075,.075,.075),r:new THREE.Euler(),color:i%2?0xfff2cb:0xf5bd83})})
  const petalParts:THREE.BufferGeometry[]=[]
  for(let p=0;p<5;p++){const g=new THREE.SphereGeometry(1,6,4);g.scale(.6,.18,1);g.translate(0,0,.65);g.rotateY(p*Math.PI*2/5);petalParts.push(g)}
  const flowerGeo=mergeGeometries(petalParts)!;petalParts.forEach(g=>g.dispose())
  instances(flowerGeo,new THREE.MeshStandardMaterial({color:0xffffff,roughness:.85,side:THREE.DoubleSide}),flowers,'Beach / small flowering groundcover')
  // Real attached contact shade under each crown, rather than random dark decals.
  const contactMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 vUv;void main(){float d=length(vUv-.5)*2.;float a=(1.-smoothstep(0.,1.,d))*.16;gl_FragColor=vec4(.12,.19,.08,a);}'})
  const shade=new THREE.PlaneGeometry(1,1);shade.rotateX(-Math.PI/2)
  instances(shade,contactMat,palms.map(([dx,dz])=>({p:ground(shape.x+dx,shape.z+dz).add(new THREE.Vector3(0,.018,0)),s:new THREE.Vector3(5,1,4),r:new THREE.Euler(),color:0xffffff})),'Beach / soft canopy contact shade')

  // Tiny, distant birds: GPU wing articulation and slow curved flight paths.
  const birdGeo=new THREE.BufferGeometry();birdGeo.setAttribute('position',new THREE.Float32BufferAttribute([0,0,.3,-.5,.03,0,-1.05,.14,-.08,0,0,.3,-1.05,.14,-.08,-.45,-.04,-.18,0,0,.3,1.05,.14,-.08,.5,.03,0,0,0,.3,.45,-.04,-.18,1.05,.14,-.08],3));birdGeo.computeVertexNormals()
  const birdMat=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{uTime:time},vertexShader:'uniform float uTime;void main(){vec3 p=position;float phase=instanceMatrix[3].x*.41; p.y+=sin(uTime*2.1+phase)*abs(p.x)*.12;vec4 w=instanceMatrix*vec4(p,1.);w.x+=sin(uTime*.065+phase)*22.;w.z+=cos(uTime*.065+phase)*9.;w.y+=sin(uTime*.24+phase)*.5;gl_Position=projectionMatrix*modelViewMatrix*w;}',fragmentShader:'void main(){gl_FragColor=vec4(.78,.85,.83,1.);}'})
  const birds:typeof fronds=[]
  for(let i=0;i<7;i++)birds.push({p:new THREE.Vector3(-35+i*12,21+i%3*2,-90-i%2*15),s:new THREE.Vector3(.5,.5,.5),r:new THREE.Euler(0,i*.8,0),color:0xffffff})
  const birdMesh=instances(birdGeo,birdMat,birds,'Sky / distant frigatebirds');birdMesh.frustumCulled=false
  scene.userData.island={palms:palms.length,fronds:fronds.length,grounded,attachmentGap:maxGap}
  return {shape,root,terrain,stats:scene.userData.island}
}
