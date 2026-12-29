import * as THREE from 'three'
import { addCreatures } from './creatures'
import { addHabitat } from './habitat'
import { CAMERA_START_Y, CAMERA_TRAVEL } from './dive'
import { addIsland } from './island'
import { addCoast } from './coast'
import { addLandscape } from './landscape'
import type { Pointer } from './types'

export interface OceanAPI {
  update(dt: number, progress: number, pointer?: Pointer): void
  setMotion(enabled: boolean): void
  resize(): void
  dispose(): void
  readonly scene: THREE.Scene
  readonly camera: THREE.Camera
  readonly renderer: THREE.WebGLRenderer
}

export function createOceanScene(canvas: HTMLCanvasElement, onFrame?: (t: number,dt: number,p: number)=>void): OceanAPI {
  const mobile=Math.min(innerWidth,innerHeight)<640 || /Mobi|Android/i.test(navigator.userAgent)
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  const initialDpr=Math.min(devicePixelRatio,mobile?1.5:1.75)
  renderer.setPixelRatio(initialDpr)
  renderer.outputColorSpace=THREE.SRGBColorSpace
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  renderer.info.autoReset=false
  renderer.shadowMap.enabled=!mobile
  renderer.shadowMap.type=THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const scene=new THREE.Scene()
  scene.background=new THREE.Color(0x086580)
  scene.fog=new THREE.FogExp2(0x086580,.017)
  const camera=new THREE.PerspectiveCamera(mobile?58:52,innerWidth/innerHeight,.08,1600)
  camera.layers.enable(1)
  camera.position.set(0,CAMERA_START_Y,mobile?17:12)
  const ambient=new THREE.HemisphereLight(0xb6e3e4,0x354d54,1.6)
  const sun=new THREE.DirectionalLight(0xffe9c8,2.7);sun.position.set(10,25,14)
  const fill=new THREE.DirectionalLight(0x6ac6eb,1.1);fill.position.set(-15,4,12)
  sun.castShadow=!mobile;sun.shadow.mapSize.set(2048,2048)
  sun.shadow.camera.left=-33;sun.shadow.camera.right=33;sun.shadow.camera.top=30;sun.shadow.camera.bottom=-30
  sun.shadow.camera.near=1;sun.shadow.camera.far=130;sun.shadow.normalBias=.055;sun.shadow.bias=-.00015;sun.shadow.radius=2
  sun.shadow.camera.layers.enable(1)
  scene.add(ambient,sun,fill,sun.target)
  const time={value:0},submerged={value:0},mediumDepth={value:0}
  const island=addIsland(scene,time,mobile)
  const landscape=addLandscape(scene,time,mobile)
  const habitat=addHabitat(scene,time,mobile,landscape.walls)
  const creatures=addCreatures({scene,camera,bounds:island.shape})
  const coast=addCoast(scene,camera,renderer,time,submerged,island.shape,mobile)
  scene.userData.coast=island.shape
  const marine=scene.getObjectByName('FIHH9 / living ecosystem')
  if(marine){marine.userData.submergedOnly=true;marine.traverse(o=>{const m=o as THREE.Mesh;if(m.material)for(const mat of Array.isArray(m.material)?m.material:[m.material])mat.userData.marine=true})}
  // Optical pass routing, not depth-based world removal. Underwater-only
  // objects stay alive and visible; the water's transmission contains their
  // above-water image. Don't also submit them behind that opaque water, or to
  // an air-only reflection pass where millions of triangles get clipped away.
  scene.traverse(o=>{if(o.userData.submergedOnly)o.traverse(child=>child.layers.set(1))})

  // Low-frequency ocean radiance gives rough metal and wet biological surfaces
  // a coherent reflection field without a downloaded HDR or an extra frame pass.
  const envCanvas=document.createElement('canvas');envCanvas.width=256;envCanvas.height=128
  const ctx=envCanvas.getContext('2d')!,gradient=ctx.createLinearGradient(0,0,0,128)
  gradient.addColorStop(0,'#d7edff');gradient.addColorStop(.2,'#77b9df');gradient.addColorStop(.48,'#d6e6df');gradient.addColorStop(.6,'#3c9391');gradient.addColorStop(1,'#173f47')
  ctx.fillStyle=gradient;ctx.fillRect(0,0,256,128)
  const envSource=new THREE.CanvasTexture(envCanvas);envSource.mapping=THREE.EquirectangularReflectionMapping;envSource.colorSpace=THREE.SRGBColorSpace
  const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(envSource)
  scene.environment=environment.texture;scene.environmentIntensity=.24;envSource.dispose();pmrem.dispose()
  const treated=new Set<THREE.Material>()
  scene.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return
    const mats=Array.isArray(o.material)?o.material:[o.material]
    if(mats.some(m=>m instanceof THREE.MeshStandardMaterial))o.receiveShadow=true
    if(!island.root.getObjectById(o.id))o.castShadow=o.name.startsWith('Continuous')||o.geometry.name==='shingle'?false:mats.some(m=>m.name.startsWith('CC0'))
    for(const mat of mats){
      if(!(mat instanceof THREE.MeshStandardMaterial)||treated.has(mat))continue
      treated.add(mat)
      const previous=mat.onBeforeCompile,cache=mat.customProgramCacheKey()
      mat.onBeforeCompile=(shader,r)=>{
        previous.call(mat,shader,r)
        shader.uniforms.uSubmerged=submerged
        shader.uniforms.uWaterTime=time
        shader.uniforms.uMediumDepth=mediumDepth
        shader.vertexShader='varying vec3 vMediumWorld;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          vec4 mediumP=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          mediumP=instanceMatrix*mediumP;
          #endif
          vMediumWorld=(modelMatrix*mediumP).xyz;`)
        shader.fragmentShader='uniform float uSubmerged;uniform float uWaterTime;uniform float uMediumDepth;varying vec3 vMediumWorld;\n'+shader.fragmentShader
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`#include <opaque_fragment>
          // Attenuate linear light, before tone mapping or output conversion.
          float waterDistance=length(vViewPosition);
          float waterFraction=cameraPosition.y>=0.?clamp(-vMediumWorld.y/max(.001,cameraPosition.y-vMediumWorld.y),0.,1.):clamp(-cameraPosition.y/max(.001,vMediumWorld.y-cameraPosition.y),0.,1.);
          if(cameraPosition.y<0.&&vMediumWorld.y<0.)waterFraction=1.;
          gl_FragColor.rgb*=exp(-vec3(.014,.004,.0018)*waterDistance*waterFraction);
          ${mat.userData.marine?`float actualSurface=sin(vMediumWorld.x*.15+vMediumWorld.z*.1-uWaterTime*.6)*.065+sin(vMediumWorld.z*.21-uWaterTime*.47)*.035;
          if(vMediumWorld.y>actualSurface-.03)discard;`:''}`)
        shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
          #ifdef USE_FOG
          vec3 mediumDirection=normalize(vMediumWorld-cameraPosition);
          vec3 mediumRadiance=mix(vec3(.002,.018,.035),vec3(.025,.27,.34),clamp(mediumDirection.y*.6+.45,0.,1.));
          mediumRadiance=mix(mediumRadiance,mediumRadiance*vec3(.3,.37,.5),uMediumDepth);
          float mediumShaft=pow(max(0.,sin(mediumDirection.x*31.+mediumDirection.z*13.+sin(mediumDirection.z*9.+uWaterTime*.035))),20.);
          mediumRadiance+=vec3(.014,.054,.055)*mediumShaft*smoothstep(-.25,.8,mediumDirection.y)*(1.-uMediumDepth);
          #ifdef TONE_MAPPING
          mediumRadiance=toneMapping(mediumRadiance);
          #endif
          mediumRadiance=linearToOutputTexel(vec4(mediumRadiance,1.)).rgb;
          #ifdef FOG_EXP2
          float mediumFogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
          #else
          float mediumFogFactor=smoothstep(fogNear,fogFar,vFogDepth);
          #endif
          gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(fogColor,mediumRadiance,uSubmerged),mediumFogFactor);
          #endif`)
      }
      mat.customProgramCacheKey=()=>cache+'-coherent-medium-v2'
    }
  })

  // A single instanced ray draw; fixed in the world, never following the diver.
  const rayGeo=new THREE.PlaneGeometry(1,1)
  const rayMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,uniforms:{uTime:time},
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:'uniform float uTime;varying vec2 vUv;void main(){float a=exp(-pow((vUv.x-.5)*5.,2.))*sin(vUv.y*3.14159)*.035;gl_FragColor=vec4(.55,.85,.88,a);}'})
  const rays=new THREE.InstancedMesh(rayGeo,rayMat,9),dummy=new THREE.Object3D()
  for(let i=0;i<9;i++){dummy.position.set(-28+i*7,-12,-6-i*4);dummy.scale.set(2+i%3,70,1);dummy.rotation.z=-.3;dummy.updateMatrix();rays.setMatrixAt(i,dummy.matrix)}
  rays.computeBoundingSphere();scene.add(rays)
  // GPU-only particulate drift: constant buffers, no per-frame uploads or creation.
  function particles(count: number,bubbles: boolean){
    const g=new THREE.BufferGeometry(),p=new Float32Array(count*3)
    let seed=bubbles?759:531
    const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)|0;return(seed>>>0)/4294967296}
    for(let i=0;i<count;i++){p[i*3]=(rand()-.5)*65;p[i*3+1]=rand()*145-130;p[i*3+2]=rand()*65-55}
    g.setAttribute('position',new THREE.BufferAttribute(p,3))
    const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uTime:time,uDpr:{value:renderer.getPixelRatio()}},
      vertexShader:`uniform float uTime;uniform float uDpr;varying float vFade;void main(){vec3 p=position;float speed=${bubbles?'.22':'.055'}+fract(position.x*13.7)*.08;p.y=mod(p.y+130.+uTime*speed,130.)-130.;p.x+=sin(uTime*.18+position.z)*.3;vec4 mv=modelViewMatrix*vec4(p,1.);vFade=exp(-length(mv.xyz)*.025);gl_PointSize=clamp(${bubbles?'65.':'20.'}*uDpr/max(1.,-mv.z),1.,${bubbles?'7.':'3.'});gl_Position=projectionMatrix*mv;}`,
      fragmentShader:`varying float vFade;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float a=${bubbles?'exp(-pow((r-.74)*9.,2.))*.3':'pow(1.-r,2.)*.35'};gl_FragColor=vec4(.65,.9,1.,a*vFade);}`})
    const points=new THREE.Points(g,mat);points.frustumCulled=false;points.name='Underwater / suspended particles';scene.add(points)
    return points
  }
  const silt=particles(mobile?420:950,false),bubbles=particles(mobile?40:90,true)

  let motion=!matchMedia('(prefers-reduced-motion: reduce)').matches,disposed=false
  let lastT=performance.now(),elapsed=0,target=0,progress=0,frames=0,lastShadowY=Infinity
  let quality=mobile?'balanced':'high',windowFrames=0,windowTime=0,qualityWindows=0
  const pointer={x:0,y:0},smoothed={x:0,y:0}
  const fogColor=new THREE.Color(),shallow=new THREE.Color(0x147d8b),deep=new THREE.Color(0x031724),air=new THREE.Color(0xbad9df)
  const timings=new Float32Array(180);let timingIndex=0,timingCount=0
  function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();coast.resize();if(!motion&&!disposed)frame()}
  function move(e: PointerEvent){if(motion&&e.pointerType!=='touch'){pointer.x=e.clientX/innerWidth*2-1;pointer.y=e.clientY/innerHeight*2-1}}
  function frame(){
    if(disposed)return
    const now=performance.now(),raw=(now-lastT)/1000,dt=motion?Math.min(raw,.05):0;lastT=now;elapsed+=dt
    progress=motion?THREE.MathUtils.damp(progress,target,7,dt):target
    const p=THREE.MathUtils.clamp(progress,0,1);time.value=elapsed;mediumDepth.value=p
    smoothed.x=THREE.MathUtils.damp(smoothed.x,pointer.x,3,dt);smoothed.y=THREE.MathUtils.damp(smoothed.y,pointer.y,3,dt)
    camera.position.set(0,CAMERA_START_Y-p*CAMERA_TRAVEL,mobile?17:12)
    // Keep both optical layers during the wave/near-plane crossing itself.
    if(camera.position.y>.2)camera.layers.disable(1);else camera.layers.enable(1)
    submerged.value=1-THREE.MathUtils.smoothstep(camera.position.y,-.45,.45)
    const wet=submerged.value
    const divePitch=THREE.MathUtils.lerp(.6,-3.2,THREE.MathUtils.smoothstep(p,.75,1))
    camera.lookAt(smoothed.x*.16,camera.position.y+THREE.MathUtils.lerp(mobile?-2.1:-2.8,divePitch,wet)+smoothed.y*.1,camera.position.z-28)
    camera.updateMatrixWorld()
    fogColor.copy(shallow).lerp(deep,THREE.MathUtils.smoothstep(p,.14,1));fogColor.lerp(air,1-wet);(scene.fog as THREE.FogExp2).color.copy(fogColor)
    ;(scene.fog as THREE.FogExp2).density=THREE.MathUtils.lerp(.00065,.0075+p*.003,wet)
    ambient.intensity=THREE.MathUtils.lerp(1.4,1.05-p*.48,wet);sun.intensity=THREE.MathUtils.lerp(3.2,2.8-p*2.25,wet);fill.intensity=THREE.MathUtils.lerp(.4,.7-p*.3,wet)
    scene.environmentIntensity=THREE.MathUtils.lerp(.55,.22-p*.12,wet)
    sun.position.set(THREE.MathUtils.lerp(-24,18,wet),camera.position.y+45,25);sun.target.position.set(THREE.MathUtils.lerp(10,-6,wet),THREE.MathUtils.lerp(0,camera.position.y-10,wet),-27)
    if(Math.abs(camera.position.y-lastShadowY)>.4||(camera.position.y>0&&frames%90===0)){renderer.shadowMap.needsUpdate=true;lastShadowY=camera.position.y}
    renderer.toneMappingExposure=THREE.MathUtils.lerp(.95,1.08-p*.1,wet)
    rays.visible=camera.position.y<0&&p<.65;silt.visible=wet>.5;bubbles.visible=wet>.2
    habitat.update(camera.position);creatures.update(elapsed,dt,p);coast.update(camera.position.y,p)
    onFrame?.(elapsed,dt,p)
    const cpuStart=performance.now()
    renderer.info.reset();coast.reflect(!motion);coast.transmit();renderer.render(scene,camera)
    if(motion&&raw>0&&raw<.5){
      timings[timingIndex++%180]=raw*1000;timingCount=Math.min(180,timingCount+1)
      if(frames>120){windowFrames++;windowTime+=raw}
      if(windowFrames>=300&&qualityWindows<1){
        const avg=windowTime/windowFrames
        if(avg>.05){quality='balanced';renderer.setPixelRatio(Math.max(.85,renderer.getPixelRatio()*.9));qualityWindows++;resize()}
        windowFrames=0;windowTime=0
      }
    }
    frames++
    if(import.meta.env.DEV){
      const d=canvas.dataset
      d.oceanTime=elapsed.toFixed(3);d.renderFrames=String(frames);d.drawCalls=String(renderer.info.render.calls);d.triangles=String(renderer.info.render.triangles)
      d.gpuGeometries=String(renderer.info.memory.geometries);d.gpuTextures=String(renderer.info.memory.textures)
      d.cameraDepth=p.toFixed(3);d.cameraY=camera.position.y.toFixed(4);d.cameraX=camera.position.x.toFixed(4);d.cameraZ=camera.position.z.toFixed(4)
      d.realm=camera.position.y>.45?'island':camera.position.y<-.45?'underwater':'waterline';d.submerged=wet.toFixed(3);d.palms=String(island.stats.palms);d.islandAttachments=String(island.stats.grounded);d.reflectionFrames=String(coast.stats().reflectionFrames);d.reflectionSubmitMs=coast.stats().reflectionMs.toFixed(2)
      d.islandVisible=String(island.root.visible);d.foundationUuid=island.terrain.uuid;d.foundationBottom=String(island.terrain.userData.bottomY);d.transmissionFrames=String(coast.stats().transmissionFrames);d.distantIslands=String(scene.userData.landscape.distantIslands)
      d.animalSurfaceClearance=creatures.stats.minimumSurfaceClearance.toFixed(4);d.animalSolidClearance=creatures.stats.minimumSolidClearance.toFixed(4);d.validatedAnimals=String(creatures.stats.validatedAnimals)
      d.animalFloorClearance=creatures.stats.minimumFloorClearance.toFixed(4)
      d.schoolCount=String(creatures.stats.schools);d.fishCount=String(creatures.stats.fish);d.quality=quality
      d.whalePosition=creatures.stats.whalePosition;d.whaleHeading=creatures.stats.whaleHeading;d.whaleFluke=creatures.stats.whaleFluke
      d.attachments=String(scene.userData.habitat.attachments);d.attachmentGap=String(scene.userData.habitat.maxAttachmentGap);d.discoveries=String(scene.userData.habitat.discoveries)
      d.renderSubmitMs=(performance.now()-cpuStart).toFixed(2)
      if(frames%60===0&&timingCount){
        const sorted=Array.from(timings.subarray(0,timingCount)).sort((a,b)=>a-b);d.frameMedianMs=sorted[Math.floor(timingCount*.5)].toFixed(2);d.frameP95Ms=sorted[Math.floor(timingCount*.95)].toFixed(2)
        const buffers=new Set<ArrayBufferLike>(),textures=new Set<THREE.Texture>();let geometryBytes=0,textureBytes=0,visibleObjects=0
        scene.traverseVisible(o=>{if(o instanceof THREE.Mesh||o instanceof THREE.Points)visibleObjects++})
        scene.traverse(o=>{
          const m=o as THREE.Mesh
          if(m.geometry){for(const attr of [...Object.values(m.geometry.attributes),m.geometry.index])if(attr&&!buffers.has(attr.array.buffer)){buffers.add(attr.array.buffer);geometryBytes+=attr.array.byteLength}}
          if(m.material)for(const mat of Array.isArray(m.material)?m.material:[m.material])for(const v of Object.values(mat))if(v instanceof THREE.Texture&&!textures.has(v)){textures.add(v);textureBytes+=(v.image?.width||0)*(v.image?.height||0)*4*4/3}
        })
        d.geometryBytes=String(geometryBytes);d.textureBytesEstimate=String(Math.round(textureBytes));d.visibleObjects=String(visibleObjects)
      }
    }
  }
  function setMotion(enabled: boolean){motion=enabled;lastT=performance.now();renderer.setAnimationLoop(enabled&&!document.hidden?frame:null);if(!enabled&&!disposed)frame()}
  function visibility(){lastT=performance.now();renderer.setAnimationLoop(motion&&!document.hidden?frame:null)}
  function textureReady(){if(!motion&&!disposed)frame()}
  resize()
  // Compile hidden depth-band materials up front using parallel shader
  // compilation where available, rather than first encountering them mid-dive.
  habitat.update(camera.position)
  void renderer.compileAsync(scene,camera).catch(error=>{if(!disposed)console.warn('FIHH9 shader warm-up:',error)})
  addEventListener('resize',resize);addEventListener('pointermove',move);document.addEventListener('visibilitychange',visibility);addEventListener('abyss:texture-ready',textureReady);setMotion(motion)
  return {scene,camera,renderer,resize,setMotion,
    update(_dt,prog,ptr){target=prog;if(ptr){pointer.x=ptr.x;pointer.y=ptr.y}if(!motion)frame()},
    dispose(){
      disposed=true;renderer.setAnimationLoop(null);creatures.dispose()
      removeEventListener('resize',resize);removeEventListener('pointermove',move);document.removeEventListener('visibilitychange',visibility);removeEventListener('abyss:texture-ready',textureReady)
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>()
      scene.traverse(o=>{const m=o as THREE.Mesh;if(m.geometry)geometries.add(m.geometry);if(m.material){for(const mat of Array.isArray(m.material)?m.material:[m.material])materials.add(mat)}})
      materials.forEach(mat=>{Object.values(mat).forEach(v=>{if(v instanceof THREE.Texture)textures.add(v)});mat.dispose()});geometries.forEach(g=>{g.boundsTree=undefined;g.dispose()});textures.forEach(t=>t.dispose());coast.dispose();environment.dispose();sun.shadow.dispose();renderer.dispose()
    },
  }
}
